/* ==========================================================================
   ExtratoLimpo — Firebase Auth (Google Sign-In) & Cloud Firestore Sync
   100% Spark Free Tier · Private per-user data (/users/{uid})
   ========================================================================== */

const FALLBACK_FIREBASE_CONFIG = {
  projectId: 'extratolimpo-pt-2026',
  appId: '1:675220902222:web:db6d8cc4772d62e8dcce1f',
  apiKey: 'AIzaSyAsGADz_HfLDTI_YS68_oi0Vc-dY6BmkdY',
  authDomain: 'extratolimpo-pt-2026.firebaseapp.com',
  storageBucket: 'extratolimpo-pt-2026.firebasestorage.app',
  messagingSenderId: '675220902222',
  firestoreDatabaseId: '(default)'
};

const FIREBASE_SDK_VERSION = '11.6.0';
const SDK_BASE = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`;
const LIVE_APP_URL = 'https://josesergios.github.io/extratolimpo/';

let sdk = null;
let app = null;
let auth = null;
let db = null;
let currentUser = null;
let unsubUserDoc = null;
let unsubTxCol = null;
let isApplyingRemote = false;
let lastCloudTxMap = new Map();
let lastCloudUserHash = '';
let pushTimer = null;
let initPromise = null;

const hooks = {
  getState: null,
  applyRemoteState: null,
  onStatusChange: null,
  notify: null
};

const cloudStatus = {
  mode: 'local', // 'local' | 'connecting' | 'synced' | 'syncing' | 'error' | 'offline'
  user: null,
  message: 'Apenas neste dispositivo',
  lastSyncAt: null
};

function emitStatus(patch) {
  Object.assign(cloudStatus, patch);
  if (typeof hooks.onStatusChange === 'function') {
    hooks.onStatusChange({ ...cloudStatus });
  }
}

function notify(msg, type = 'info', duration = 3800) {
  if (typeof hooks.notify === 'function') {
    hooks.notify(msg, type, duration);
  }
}

function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    code: error?.code || 'unknown',
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  emitStatus({
    mode: 'error',
    message: 'Erro de sincronização na nuvem'
  });
}

// ==================== SCHEMA SANITIZERS (match firestore.rules) ====================
function clampNumber(val, min, max, fallback = 0) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n * 100) / 100));
}

function sanitizeUserDoc(uid, appState) {
  const acc = appState?.account || {};
  const rawRules = Array.isArray(appState?.rules) ? appState.rules : [];
  const rules = rawRules
    .filter((r) => r && typeof r.keyword === 'string' && typeof r.category === 'string')
    .slice(0, 300)
    .map((r) => ({
      keyword: r.keyword.trim().slice(0, 80),
      category: r.category.trim().slice(0, 40)
    }))
    .filter((r) => r.keyword.length > 0 && r.category.length > 0);

  return {
    uid: String(uid).slice(0, 128),
    monthlyGoal: clampNumber(appState?.monthlyGoal, 1, 1000000, 800),
    account: {
      creditLimit: clampNumber(acc.creditLimit, 0, 10000000, 1900),
      accountingBalance: clampNumber(acc.accountingBalance, -10000000, 10000000, 0),
      pendingHolds: clampNumber(acc.pendingHolds, 0, 10000000, 0)
    },
    rules,
    updatedAt: new Date().toISOString()
  };
}

function sanitizeTransactionDoc(uid, tx) {
  const today = new Date().toISOString().slice(0, 10);
  const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(String(tx?.date || '')) ? String(tx.date) : today;
  const desc = String(tx?.description || 'Movimento').trim().slice(0, 200) || 'Movimento';
  const amount = clampNumber(Math.abs(Number(tx?.amount) || 0), 0.01, 10000000, 0.01);
  const category = String(tx?.category || 'Pendente').trim().slice(0, 40) || 'Pendente';
  const hash = String(tx?.hash || tx?.id || 'tx').trim().slice(0, 64) || 'tx';

  const docData = {
    ownerId: String(uid).slice(0, 128),
    type: tx?.type === 'credit' ? 'credit' : 'debit',
    date: dateStr,
    description: desc,
    amount,
    category,
    hash,
    updatedAt: new Date().toISOString()
  };

  if (typeof tx?.rawDescription === 'string' && tx.rawDescription.length > 0) {
    docData.rawDescription = tx.rawDescription.slice(0, 300);
  }
  if (typeof tx?.isSample === 'boolean') {
    docData.isSample = tx.isSample;
  }

  return docData;
}

function txFingerprint(docData) {
  return JSON.stringify([
    docData.type,
    docData.date,
    docData.description,
    docData.rawDescription || '',
    docData.amount,
    docData.category,
    docData.hash,
    Boolean(docData.isSample)
  ]);
}

function userDocFingerprint(userDoc) {
  return JSON.stringify([
    userDoc.monthlyGoal,
    userDoc.account,
    userDoc.rules
  ]);
}

// ==================== FIREBASE INITIALIZATION ====================
async function loadConfig() {
  try {
    const res = await fetch('./firebase-applet-config.json', { cache: 'no-store' });
    if (res.ok) {
      const cfg = await res.json();
      if (cfg && cfg.projectId && cfg.apiKey) return cfg;
    }
  } catch {
    // Fallback to bundled config when offline or on restricted origins
  }
  return FALLBACK_FIREBASE_CONFIG;
}

async function ensureFirebase() {
  if (auth && db) return true;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      const [config, appMod, authMod, fsMod] = await Promise.all([
        loadConfig(),
        import(`${SDK_BASE}/firebase-app.js`),
        import(`${SDK_BASE}/firebase-auth.js`),
        import(`${SDK_BASE}/firebase-firestore.js`)
      ]);

      sdk = { ...appMod, ...authMod, ...fsMod };
      app = appMod.getApps().length > 0 ? appMod.getApp() : appMod.initializeApp(config);
      auth = authMod.getAuth(app);
      db = fsMod.getFirestore(app, config.firestoreDatabaseId || '(default)');

      authMod.onAuthStateChanged(auth, (user) => {
        handleAuthStateChange(user);
      });

      return true;
    } catch (err) {
      console.warn('Firebase SDK indisponível (modo offline/local):', err?.message || err);
      emitStatus({
        mode: 'offline',
        user: null,
        message: 'Modo local (sem ligação à nuvem)'
      });
      initPromise = null;
      return false;
    }
  })();

  return initPromise;
}

// ==================== AUTH & REALTIME SYNC ====================
function detachListeners() {
  if (unsubUserDoc) {
    unsubUserDoc();
    unsubUserDoc = null;
  }
  if (unsubTxCol) {
    unsubTxCol();
    unsubTxCol = null;
  }
  if (pushTimer) {
    clearTimeout(pushTimer);
    pushTimer = null;
  }
  lastCloudTxMap = new Map();
  lastCloudUserHash = '';
}

async function commitBatchedOps(ops) {
  const BATCH_LIMIT = 400;
  for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
    const chunk = ops.slice(i, i + BATCH_LIMIT);
    const batch = sdk.writeBatch(db);
    for (const op of chunk) {
      if (op.type === 'set') {
        batch.set(op.ref, op.data);
      } else if (op.type === 'delete') {
        batch.delete(op.ref);
      }
    }
    await batch.commit();
  }
}

async function handleAuthStateChange(user) {
  detachListeners();
  currentUser = user || null;

  if (!user) {
    emitStatus({
      mode: 'local',
      user: null,
      message: 'Apenas neste dispositivo'
    });
    return;
  }

  emitStatus({
    mode: 'connecting',
    user: {
      uid: user.uid,
      email: user.email || '',
      displayName: user.displayName || user.email || 'Conta Google',
      photoURL: user.photoURL || ''
    },
    message: 'A sincronizar com a nuvem...'
  });

  const uid = user.uid;
  const userRef = sdk.doc(db, 'users', uid);
  const txColRef = sdk.collection(db, 'users', uid, 'transactions');

  let initialUserSnap = null;
  let initialTxSnap = null;
  let initialHydrated = false;
  let hydrating = false;
  let latestUserDoc = null;
  let latestTxs = [];

  async function runInitialHydration() {
    if (initialHydrated || hydrating || !initialUserSnap || !initialTxSnap) return;
    if (!currentUser || currentUser.uid !== uid) return;
    hydrating = true;

    try {
      const localState = typeof hooks.getState === 'function' ? hooks.getState() : null;
      const cloudHasUser = initialUserSnap.exists();
      const cloudTxDocs = initialTxSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

      if (!cloudHasUser && cloudTxDocs.length === 0 && localState) {
        // First sign-in: migrate local data (excluding sample placeholders) to private Firestore
        const userDoc = sanitizeUserDoc(uid, localState);
        const ops = [{ type: 'set', ref: userRef, data: userDoc }];
        const realLocalTxs = (localState.transactions || []).filter((t) => !t.isSample);

        for (const tx of realLocalTxs) {
          const txId = String(tx.id || `tx_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
          const txDoc = sanitizeTransactionDoc(uid, tx);
          ops.push({ type: 'set', ref: sdk.doc(db, 'users', uid, 'transactions', txId), data: txDoc });
          lastCloudTxMap.set(txId, txFingerprint(txDoc));
        }

        lastCloudUserHash = userDocFingerprint(userDoc);
        latestUserDoc = userDoc;
        latestTxs = realLocalTxs;
        await commitBatchedOps(ops);
        notify(
          realLocalTxs.length > 0
            ? `Nuvem ativada! ${realLocalTxs.length} lançamentos enviados com segurança.`
            : 'Nuvem privada ativada com sucesso!',
          'success'
        );
      } else {
        // Cloud already has data: merge any unsynced real local transactions (by hash) and apply cloud state
        const cloudHashes = new Set(cloudTxDocs.map((t) => t.hash));
        const localRealUnsynced = (localState?.transactions || []).filter(
          (t) => !t.isSample && t.hash && !cloudHashes.has(t.hash)
        );

        if (localRealUnsynced.length > 0) {
          const uploadOps = [];
          for (const tx of localRealUnsynced) {
            const txId = String(tx.id || `tx_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
            const txDoc = sanitizeTransactionDoc(uid, tx);
            uploadOps.push({ type: 'set', ref: sdk.doc(db, 'users', uid, 'transactions', txId), data: txDoc });
            cloudTxDocs.push({ id: txId, ...txDoc });
          }
          await commitBatchedOps(uploadOps);
          notify(`${localRealUnsynced.length} lançamentos locais sincronizados para a nuvem.`, 'info');
        }

        lastCloudTxMap = new Map();
        for (const tx of cloudTxDocs) {
          lastCloudTxMap.set(tx.id, txFingerprint(tx));
        }

        const remoteUserData = cloudHasUser ? initialUserSnap.data() : null;
        if (remoteUserData) {
          lastCloudUserHash = userDocFingerprint(remoteUserData);
        }

        latestUserDoc = remoteUserData;
        latestTxs = cloudTxDocs;
        applyRemoteToApp(remoteUserData, cloudTxDocs);
      }

      initialHydrated = true;
      emitStatus({
        mode: 'synced',
        message: 'Sincronizado na nuvem',
        lastSyncAt: new Date().toISOString()
      });
    } catch (err) {
      handleFirestoreError(err, 'get', `users/${uid}`);
      notify('Não foi possível sincronizar agora. Os seus dados locais estão seguros.', 'error', 4500);
    } finally {
      hydrating = false;
    }
  }

  unsubUserDoc = sdk.onSnapshot(
    userRef,
    (snap) => {
      if (!initialHydrated) {
        initialUserSnap = snap;
        runInitialHydration();
        return;
      }
      if (!snap.exists()) return;
      const data = snap.data();
      const fp = userDocFingerprint(data);
      if (fp === lastCloudUserHash) return;
      lastCloudUserHash = fp;
      latestUserDoc = data;
      applyRemoteToApp(latestUserDoc, latestTxs);
      emitStatus({ mode: 'synced', message: 'Sincronizado', lastSyncAt: new Date().toISOString() });
    },
    (err) => handleFirestoreError(err, 'get', `users/${uid}`)
  );

  unsubTxCol = sdk.onSnapshot(
    txColRef,
    (snap) => {
      if (!initialHydrated) {
        initialTxSnap = snap;
        runInitialHydration();
        return;
      }
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      let changed = docs.length !== lastCloudTxMap.size;
      const nextMap = new Map();
      for (const tx of docs) {
        const fp = txFingerprint(tx);
        nextMap.set(tx.id, fp);
        if (lastCloudTxMap.get(tx.id) !== fp) changed = true;
      }
      if (!changed) return;
      lastCloudTxMap = nextMap;
      latestTxs = docs;
      applyRemoteToApp(latestUserDoc, latestTxs);
      emitStatus({ mode: 'synced', message: 'Sincronizado', lastSyncAt: new Date().toISOString() });
    },
    (err) => handleFirestoreError(err, 'list', `users/${uid}/transactions`)
  );
}

function applyRemoteToApp(userDoc, txDocs) {
  if (typeof hooks.applyRemoteState !== 'function') return;
  isApplyingRemote = true;
  try {
    hooks.applyRemoteState({
      userDoc: userDoc || null,
      transactions: Array.isArray(txDocs) ? txDocs : null
    });
  } finally {
    isApplyingRemote = false;
  }
}

// ==================== PUBLIC API ====================
async function signIn() {
  if (window.location.hostname === '127.0.0.1') {
    notify('Para login Google local, abra usando http://localhost em vez de 127.0.0.1.', 'error', 5000);
    return false;
  }

  emitStatus({ mode: 'connecting', message: 'A abrir login Google...' });
  const ready = await ensureFirebase();
  if (!ready) {
    notify('Sem ligação à internet para iniciar sessão no Google.', 'error');
    return false;
  }

  try {
    const provider = new sdk.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    await sdk.signInWithPopup(auth, provider);
    return true;
  } catch (err) {
    const code = err?.code || '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      emitStatus({ mode: 'local', message: 'Apenas neste dispositivo' });
      return false;
    }
    if (code === 'auth/popup-blocked' || code === 'auth/unauthorized-domain') {
      emitStatus({ mode: 'local', message: 'Abra no link oficial para login' });
      notify(
        `O login Google requer abrir diretamente em ${LIVE_APP_URL} (popups bloqueados nesta janela).`,
        'error',
        6000
      );
      return false;
    }
    console.error('Erro no login Google:', err);
    emitStatus({ mode: 'error', message: 'Falha ao iniciar sessão' });
    notify('Não foi possível entrar com o Google. Tente novamente.', 'error');
    return false;
  }
}

async function signOut() {
  if (!auth) return;
  try {
    detachListeners();
    await sdk.signOut(auth);
    notify('Sessão encerrada. Os seus dados continuam guardados na nuvem e neste dispositivo.', 'info');
  } catch (err) {
    console.error('Erro ao terminar sessão:', err);
    notify('Erro ao terminar sessão.', 'error');
  }
}

function schedulePushState(appState) {
  if (!currentUser || !db || isApplyingRemote) return;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    pushStateNow(appState);
  }, 450);
}

async function pushStateNow(appState) {
  if (!currentUser || !db || isApplyingRemote) return;
  const uid = currentUser.uid;
  emitStatus({ mode: 'syncing', message: 'A guardar na nuvem...' });

  try {
    const ops = [];
    const userDoc = sanitizeUserDoc(uid, appState);
    const nextUserHash = userDocFingerprint(userDoc);
    if (nextUserHash !== lastCloudUserHash) {
      ops.push({ type: 'set', ref: sdk.doc(db, 'users', uid), data: userDoc });
    }

    const nextTxMap = new Map();
    const txs = Array.isArray(appState?.transactions) ? appState.transactions : [];
    for (const tx of txs) {
      if (tx.isSample) continue;
      const txId = String(tx.id || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
      if (!txId) continue;
      const txDoc = sanitizeTransactionDoc(uid, tx);
      const fp = txFingerprint(txDoc);
      nextTxMap.set(txId, fp);
      if (lastCloudTxMap.get(txId) !== fp) {
        ops.push({ type: 'set', ref: sdk.doc(db, 'users', uid, 'transactions', txId), data: txDoc });
      }
    }

    for (const existingId of lastCloudTxMap.keys()) {
      if (!nextTxMap.has(existingId)) {
        ops.push({ type: 'delete', ref: sdk.doc(db, 'users', uid, 'transactions', existingId) });
      }
    }

    if (ops.length > 0) {
      await commitBatchedOps(ops);
      lastCloudUserHash = nextUserHash;
      lastCloudTxMap = nextTxMap;
    }

    emitStatus({
      mode: 'synced',
      message: 'Sincronizado na nuvem',
      lastSyncAt: new Date().toISOString()
    });
  } catch (err) {
    handleFirestoreError(err, 'write', `users/${uid}`);
  }
}

window.ExtratoCloud = {
  registerHooks(callbacks) {
    Object.assign(hooks, callbacks || {});
    emitStatus({});
    // Silently initialize Firebase Auth listener in background so returning users stay signed in
    ensureFirebase();
  },
  isSignedIn() {
    return Boolean(currentUser);
  },
  getStatus() {
    return { ...cloudStatus };
  },
  signIn,
  signOut,
  pushState: schedulePushState
};

window.dispatchEvent(new Event('extratolimpo-cloud-ready'));
