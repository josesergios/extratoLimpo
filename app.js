/* ==========================================================================
   ExtratoLimpo — UI Controller & Storage Layer (100% Client-Side PWA)
   Depends on ./engine.js (window.ExtratoEngine)
   ========================================================================== */

(() => {
  'use strict';

  const {
    CATEGORIES,
    PENDING_CATEGORY,
    INCOME_CATEGORY,
    CATEGORY_MAP,
    DEFAULT_PT_RULES,
    computeAccountPosition,
    normalizeText,
    suggestRuleKeyword,
    generateTxHash,
    formatDatePT,
    matchRule,
    detectSpreadsheetMapping,
    extractSpreadsheetMeta,
    extractSpreadsheetCandidates,
    parsePDFStatementDetailed,
    buildCSVContent
  } = window.ExtratoEngine;

  // ==================== CONSTANTS ====================
  const STORAGE_KEYS = {
    TX: 'extratolimpo_transactions_v1',
    RULES: 'extratolimpo_rules_v1',
    GOAL: 'extratolimpo_monthly_goal_v1',
    ACCOUNT: 'extratolimpo_account_v1',
    INIT: 'extratolimpo_initialized_v1'
  };

  const MONTH_NAMES_PT = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
  ];

  // ==================== APP STATE ====================
  const now = new Date();
  const state = {
    transactions: [],
    rules: [],
    monthlyGoal: 800,
    account: {
      creditLimit: 1900,
      accountingBalance: 0,
      pendingHolds: 0
    },
    activeTab: 'resumo',
    selectedYear: now.getFullYear(),
    selectedMonth: now.getMonth(), // 0-indexed
    categoryFilter: null,
    chart: null,
    importSession: {
      fileName: '',
      fileType: '',
      rawRows: [],
      headers: [],
      headerRowIndex: 0,
      candidates: [],
      statementMeta: null
    }
  };

  // ==================== DOM HELPERS ====================
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function generateId() {
    return 'tx_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function formatEuro(amount) {
    const val = Math.abs(Number(amount) || 0);
    return new Intl.NumberFormat('pt-PT', {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(val);
  }

  function formatSignedEuro(amount, showPlus = false) {
    const n = Number(amount) || 0;
    if (n < 0) return `-${formatEuro(Math.abs(n))}`;
    if (n > 0 && showPlus) return `+${formatEuro(n)}`;
    return formatEuro(n);
  }

  function todayISO() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function escapeHTML(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function addOrUpdateRule(keyword, category) {
    const cleanKw = normalizeText(keyword);
    if (!cleanKw || !CATEGORY_MAP[category]) return false;

    const existing = state.rules.find((r) => normalizeText(r.keyword) === cleanKw);
    if (existing) {
      existing.category = category;
    } else {
      state.rules.unshift({ keyword: cleanKw, category });
    }
    saveState();
    return true;
  }

  // ==================== PERSISTENCE & INITIAL SEED ====================
  function buildSampleTransactions() {
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const maxDay = Math.min(now.getDate(), 28);
    const d1 = String(Math.max(1, maxDay - 1)).padStart(2, '0');
    const d2 = String(Math.max(1, maxDay - 3)).padStart(2, '0');
    const d3 = String(Math.max(1, maxDay - 5)).padStart(2, '0');
    const d4 = String(Math.max(1, maxDay - 7)).padStart(2, '0');

    const samples = [
      { date: `${y}-${m}-${d1}`, description: 'Continente Modelo', amount: 64.85, category: 'Alimentação' },
      { date: `${y}-${m}-${d2}`, description: 'Galp Energia Lisboa', amount: 52.40, category: 'Transporte' },
      { date: `${y}-${m}-${d3}`, description: 'EDP Comercial', amount: 48.90, category: 'Casa' },
      { date: `${y}-${m}-${d4}`, description: 'Padaria Artesanal do Bairro', amount: 9.60, category: PENDING_CATEGORY }
    ];

    return samples.map((item) => ({
      id: generateId(),
      type: 'debit',
      date: item.date,
      description: item.description,
      rawDescription: item.description,
      amount: item.amount,
      category: item.category,
      hash: generateTxHash(item.date, item.amount, item.description),
      isSample: true
    }));
  }

  function loadState() {
    try {
      const initialized = localStorage.getItem(STORAGE_KEYS.INIT);
      const savedRules = localStorage.getItem(STORAGE_KEYS.RULES);
      const savedTx = localStorage.getItem(STORAGE_KEYS.TX);
      const savedGoal = localStorage.getItem(STORAGE_KEYS.GOAL);
      const savedAcc = localStorage.getItem(STORAGE_KEYS.ACCOUNT);

      state.rules = savedRules ? JSON.parse(savedRules) : DEFAULT_PT_RULES.map((r) => ({ ...r }));
      state.monthlyGoal = savedGoal ? Math.max(1, Number(savedGoal) || 800) : 800;
      if (savedAcc) {
        const parsedAcc = JSON.parse(savedAcc);
        state.account = {
          creditLimit: Math.max(0, Number(parsedAcc.creditLimit) || 0),
          accountingBalance: Number(parsedAcc.accountingBalance) || 0,
          pendingHolds: Math.max(0, Number(parsedAcc.pendingHolds) || 0)
        };
      }

      if (!initialized) {
        state.transactions = buildSampleTransactions();
        localStorage.setItem(STORAGE_KEYS.INIT, '1');
        saveState();
      } else {
        state.transactions = savedTx ? JSON.parse(savedTx) : [];
      }
    } catch (err) {
      console.error('Erro ao carregar localStorage:', err);
      state.rules = DEFAULT_PT_RULES.map((r) => ({ ...r }));
      state.transactions = [];
      showToast('Não foi possível ler dados guardados. A iniciar limpo.', 'error');
    }
  }

  function saveState(skipCloud = false) {
    try {
      localStorage.setItem(STORAGE_KEYS.TX, JSON.stringify(state.transactions));
      localStorage.setItem(STORAGE_KEYS.RULES, JSON.stringify(state.rules));
      localStorage.setItem(STORAGE_KEYS.GOAL, String(state.monthlyGoal));
      localStorage.setItem(STORAGE_KEYS.ACCOUNT, JSON.stringify(state.account));
    } catch (err) {
      console.error('Erro ao guardar localStorage:', err);
      showToast('Espaço local cheio. Faça backup JSON nos Ajustes.', 'error');
    }
    if (!skipCloud && window.ExtratoCloud && window.ExtratoCloud.isSignedIn()) {
      window.ExtratoCloud.pushState(state);
    }
  }

  // ==================== TOAST NOTIFICATIONS ====================
  function showToast(message, type = 'success', duration = 3600, action = null) {
    const container = $('#toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.setAttribute('role', 'status');
    const actionBtnHTML =
      action && action.label
        ? `<button type="button" class="toast-action">${escapeHTML(action.label)}</button>`
        : '';
    toast.innerHTML = `
      <span class="toast-dot"></span>
      <span class="toast-msg">${escapeHTML(message)}</span>
      ${actionBtnHTML}
      <button type="button" class="toast-close" aria-label="Fechar notificação" title="Fechar">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    `;
    container.appendChild(toast);

    let dismissed = false;
    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      clearTimeout(timer);
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(-6px)';
      toast.style.transition = 'opacity 0.18s ease, transform 0.18s ease';
      setTimeout(() => toast.remove(), 200);
    };

    const timer = setTimeout(dismiss, duration);
    if (action && typeof action.onClick === 'function') {
      toast.querySelector('.toast-action')?.addEventListener('click', (e) => {
        e.stopPropagation();
        action.onClick();
        dismiss();
      });
    }
    toast.querySelector('.toast-close').addEventListener('click', (e) => {
      e.stopPropagation();
      dismiss();
    });
    toast.addEventListener('click', dismiss);
  }

  // ==================== FILE IMPORT ENGINE (CSV / XLSX / PDF) ====================
  async function handleFileUpload(file) {
    if (!file) return;
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const importBtn = $('#btn-import-trigger');
    const importLabel = importBtn?.querySelector('span');
    const prevLabel = importLabel?.textContent || 'Importar Extrato';

    if (importBtn) importBtn.disabled = true;
    if (importLabel) importLabel.textContent = 'A ler...';

    try {
      if (ext === 'pdf') {
        await parsePDFStatement(file);
      } else if (['csv', 'xlsx', 'xls'].includes(ext)) {
        await parseSpreadsheetStatement(file, ext);
      } else {
        showToast('Formato não suportado. Use PDF, CSV ou XLSX.', 'error');
      }
    } catch (err) {
      console.error('Erro na importação:', err);
      showToast(`Erro ao ler ficheiro: ${err.message || 'formato inválido'}`, 'error', 4500);
    } finally {
      if (importBtn) importBtn.disabled = false;
      if (importLabel) importLabel.textContent = prevLabel;
    }
  }

  async function parseSpreadsheetStatement(file, ext) {
    if (typeof window.XLSX === 'undefined') {
      throw new Error('Biblioteca SheetJS ainda não carregou. Verifique a ligação.');
    }

    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const isZip = bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b; // .xlsx (PK)
    const isOle2 =
      bytes.length >= 4 &&
      bytes[0] === 0xd0 &&
      bytes[1] === 0xcf &&
      bytes[2] === 0x11 &&
      bytes[3] === 0xe0; // binary .xls (BIFF)

    let workbook;

    if (ext === 'csv' || (!isZip && !isOle2)) {
      // Handles CSV as well as Portuguese bank ".xls" exports that are actually HTML/TSV in Windows-1252
      let text = new TextDecoder('utf-8').decode(buffer);
      if (text.includes('\uFFFD')) {
        text = new TextDecoder('windows-1252').decode(buffer);
      }
      workbook = window.XLSX.read(text, { type: 'string', raw: true });
    } else if (isOle2) {
      // Binary .xls: force Western European codepage 1252 so Portuguese accents (ç, ã, é) never become CJK mojibake
      workbook = window.XLSX.read(buffer, { type: 'array', cellDates: true, codepage: 1252 });
    } else {
      workbook = window.XLSX.read(buffer, { type: 'array', cellDates: true });
    }

    const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = window.XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '', raw: true });

    const nonEmpty = rows.filter((r) => Array.isArray(r) && r.some((cell) => String(cell).trim() !== ''));
    if (nonEmpty.length < 2) {
      throw new Error('O ficheiro não contém linhas suficientes.');
    }

    const detected = detectSpreadsheetMapping(nonEmpty);
    const spreadsheetMeta = extractSpreadsheetMeta(nonEmpty, detected.headerIdx);

    state.importSession = {
      fileName: file.name,
      fileType: ext,
      rawRows: detected.dataRows,
      headers: detected.headers,
      headerRowIndex: detected.headerIdx,
      creditCol: detected.creditCol,
      candidates: [],
      statementMeta: spreadsheetMeta
    };

    openImportModal(true, {
      dateCol: detected.dateCol,
      descCol: detected.descCol,
      amountCol: detected.amountCol,
      mode: detected.mode
    });
  }

  function rebuildCandidatesFromMapping() {
    const existingHashes = new Set(state.transactions.map((t) => t.hash));
    state.importSession.candidates = extractSpreadsheetCandidates(
      state.importSession.rawRows,
      {
        dateCol: Number($('#map-date').value),
        descCol: Number($('#map-desc').value),
        amountCol: Number($('#map-amount').value),
        creditCol: state.importSession.creditCol,
        mode: $('#map-mode').value
      },
      state.rules,
      existingHashes
    );
    renderImportPreview();
  }

  async function parsePDFStatement(file) {
    if (typeof window.pdfjsLib === 'undefined') {
      throw new Error('Biblioteca PDF.js ainda não carregou. Verifique a ligação.');
    }

    window.pdfjsLib.GlobalWorkerOptions.workerSrc =
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

    const buffer = await file.arrayBuffer();
    const pdf = await window.pdfjsLib.getDocument({ data: buffer }).promise;
    const pages = [];

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const content = await page.getTextContent();
      const items = content.items
        .filter((it) => it && typeof it.str === 'string' && it.str.trim() !== '')
        .map((it) => ({
          x: it.transform[4],
          y: it.transform[5],
          str: it.str
        }));
      pages.push(items);
    }

    const existingHashes = new Set(state.transactions.map((t) => t.hash));
    const { candidates, statementMeta } = parsePDFStatementDetailed(pages, state.rules, existingHashes);

    state.importSession = {
      fileName: file.name,
      fileType: 'pdf',
      rawRows: [],
      headers: [],
      headerRowIndex: 0,
      candidates,
      statementMeta
    };

    if (candidates.length === 0) {
      const totalChars = pages.reduce(
        (sum, pg) => sum + pg.reduce((s, it) => s + (it.str ? it.str.trim().length : 0), 0),
        0
      );
      if (totalChars < 20) {
        showToast(
          'Este PDF é uma imagem (sem texto selecionável). Exporte o PDF original pelo site/app do Novo Banco ou use XLS/CSV.',
          'error',
          6500
        );
      } else {
        showToast(
          'Nenhum movimento reconhecido neste PDF. Tente exportar em XLS/CSV ou envie o modelo.',
          'info',
          5500
        );
      }
      return;
    }

    openImportModal(false);
  }

  function openImportModal(showMapping, defaults = null) {
    const modal = $('#modal-import');
    const mappingPanel = $('#import-mapping-panel');
    $('#import-file-meta').textContent = state.importSession.fileName;

    if (showMapping && defaults) {
      mappingPanel.classList.remove('hidden');
      const opts = state.importSession.headers
        .map((h, i) => `<option value="${i}">${escapeHTML(h)}</option>`)
        .join('');

      $('#map-date').innerHTML = opts;
      $('#map-desc').innerHTML = opts;
      $('#map-amount').innerHTML = opts;

      $('#map-date').value = String(defaults.dateCol);
      $('#map-desc').value = String(defaults.descCol);
      $('#map-amount').value = String(defaults.amountCol);
      $('#map-mode').value = defaults.mode;

      rebuildCandidatesFromMapping();
    } else {
      mappingPanel.classList.add('hidden');
      renderImportPreview();
    }

    modal.classList.remove('hidden');
  }

  function renderImportPreview() {
    const list = $('#import-preview-list');
    const candidates = state.importSession.candidates;
    const meta = state.importSession.statementMeta;

    const selectedNew = candidates.filter((c) => c.selected && !c.isDuplicate);
    const dupCount = candidates.filter((c) => c.isDuplicate).length;
    const pendingCount = selectedNew.filter(
      (c) => c.type !== 'credit' && c.category === PENDING_CATEGORY
    ).length;

    $('#import-new-count').textContent = `${selectedNew.length} novos`;
    $('#import-dup-count').textContent = `${dupCount} duplicados`;
    $('#import-pending-count').textContent = `${pendingCount} p/ triagem`;
    $('#btn-confirm-import').disabled = selectedNew.length === 0;

    // Totals & per-month breakdown
    const totalsBar = $('#import-totals-bar');
    if (selectedNew.length > 0) {
      const selectedDebits = selectedNew.filter((c) => c.type !== 'credit');
      const selectedCredits = selectedNew.filter((c) => c.type === 'credit');
      const totalDebits = selectedDebits.reduce((s, c) => s + (Number(c.amount) || 0), 0);
      const totalCredits = selectedCredits.reduce((s, c) => s + (Number(c.amount) || 0), 0);

      const byMonth = new Map();
      for (const c of selectedDebits) {
        const key = (c.date || '').slice(0, 7);
        byMonth.set(key, (byMonth.get(key) || 0) + (Number(c.amount) || 0));
      }
      const monthParts = [...byMonth.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([ym, sum]) => {
          const [y, m] = ym.split('-').map(Number);
          const shortMonth = (MONTH_NAMES_PT[(m || 1) - 1] || '').slice(0, 3);
          return `<span>${shortMonth} ${y}: <strong>${formatEuro(sum)}</strong></span>`;
        });

      const creditsSnippet =
        totalCredits > 0
          ? `<span>Entradas: <strong style="color:var(--accent)">+${formatEuro(totalCredits)}</strong></span>`
          : '';

      totalsBar.innerHTML = `
        <span>Gastos: <strong>${formatEuro(totalDebits)}</strong></span>
        ${creditsSnippet}
        ${monthParts.length > 1 ? `<div class="import-month-pills">${monthParts.join(' · ')}</div>` : ''}
      `;
      totalsBar.classList.remove('hidden');
    } else {
      totalsBar.classList.add('hidden');
      totalsBar.innerHTML = '';
    }

    // PDF Official TOTAL Reconciliation Banner
    const reconBar = $('#import-recon-bar');
    if (meta && meta.pdfTotalDebits !== null) {
      const diffDebits = Math.round((meta.pdfTotalDebits - meta.extractedDebits) * 100) / 100;
      const diffCredits =
        meta.pdfTotalCredits !== null
          ? Math.round((meta.pdfTotalCredits - meta.extractedCredits) * 100) / 100
          : 0;
      const exact = Math.abs(diffDebits) <= 0.02 && Math.abs(diffCredits) <= 0.02;
      reconBar.className = `import-recon-bar tabular-nums ${exact ? 'ok' : 'warn'}`;
      reconBar.textContent = exact
        ? `✓ Conferência PDF 100% exata (TOTAL Débitos: ${formatEuro(meta.pdfTotalDebits)})`
        : `⚠ Diferença de ${formatEuro(Math.abs(diffDebits))} face ao TOTAL Débitos do PDF (${formatEuro(meta.pdfTotalDebits)})`;
      reconBar.classList.remove('hidden');
    } else {
      reconBar.classList.add('hidden');
    }

    // Account Sync Checkbox (when PDF includes Saldo Contabilístico or Limite de Crédito)
    const syncRow = $('#import-sync-row');
    if (meta && (meta.accountingBalance !== null || meta.creditLimit !== null)) {
      const parts = [];
      if (meta.accountingBalance !== null) parts.push(`Contab.: ${formatSignedEuro(meta.accountingBalance)}`);
      if (meta.creditLimit !== null) parts.push(`Limite: ${formatEuro(meta.creditLimit)}`);
      $('#import-sync-label').textContent = `Atualizar Posição da Conta (${parts.join(' · ')})`;
      syncRow.classList.remove('hidden');
    } else {
      syncRow.classList.add('hidden');
    }

    if (candidates.length === 0) {
      list.innerHTML = `<div class="empty-state" style="padding:20px"><p>Nenhuma transação detetada com este mapeamento. Ajuste as colunas ou o tipo de valores acima.</p></div>`;
      return;
    }

    list.innerHTML = candidates
      .map((c, idx) => {
        const isCredit = c.type === 'credit';
        const catObj = CATEGORY_MAP[c.category] || CATEGORY_MAP.Outros;
        const badgeLabel = c.category === PENDING_CATEGORY ? 'Pendente' : catObj.label;
        const badgeClass = isCredit
          ? 'credit'
          : c.category === PENDING_CATEGORY
            ? 'pending'
            : '';
        const badge = c.isDuplicate
          ? `<span class="tx-cat-tag">Duplicado</span>`
          : `<span class="tx-cat-tag ${badgeClass}">${catObj.icon} ${escapeHTML(badgeLabel)}</span>`;

        return `
          <label class="preview-row ${c.isDuplicate ? 'is-dup' : ''}">
            <input type="checkbox" data-preview-idx="${idx}" ${c.selected ? 'checked' : ''} ${c.isDuplicate ? 'disabled' : ''} />
            <div class="preview-info">
              <div class="preview-desc">${escapeHTML(c.description)}</div>
              <div class="preview-meta">
                <span class="tabular-nums">${formatDatePT(c.date)}</span>
                ${badge}
              </div>
            </div>
            <div class="preview-val ${isCredit ? 'credit' : ''} tabular-nums">${isCredit ? '+' : '-'}${formatEuro(c.amount)}</div>
          </label>
        `;
      })
      .join('');
  }

  function confirmImport() {
    const candidates = state.importSession.candidates;
    const meta = state.importSession.statementMeta;
    const toImport = candidates.filter((c) => c.selected && !c.isDuplicate);
    const dupCount = candidates.filter((c) => c.isDuplicate).length;

    if (toImport.length === 0) {
      closeModal('modal-import');
      showToast(`0 novos gastos importados, ${dupCount} duplicados ignorados.`, 'info');
      return;
    }

    const newRecords = toImport.map((c) => ({
      id: generateId(),
      type: c.type === 'credit' ? 'credit' : 'debit',
      date: c.date,
      description: c.description,
      rawDescription: c.rawDescription,
      amount: c.amount,
      category: c.category,
      hash: c.hash,
      isSample: false
    }));

    state.transactions.push(...newRecords);

    // Sync Account Position from PDF if available & checked
    const shouldSync = $('#import-sync-account')?.checked && !$('#import-sync-row').classList.contains('hidden');
    if (shouldSync && meta) {
      if (meta.creditLimit !== null) state.account.creditLimit = meta.creditLimit;
      if (meta.accountingBalance !== null) state.account.accountingBalance = meta.accountingBalance;
      if (meta.pendingHolds !== null) state.account.pendingHolds = meta.pendingHolds;
    }

    saveState();

    const latestDate = toImport.map((c) => c.date).sort().pop();
    if (latestDate) {
      const [y, m] = latestDate.split('-').map(Number);
      state.selectedYear = y;
      state.selectedMonth = m - 1;
      state.categoryFilter = null;
    }

    closeModal('modal-import');
    renderAll();

    const pendingImported = newRecords.filter(
      (r) => r.type !== 'credit' && r.category === PENDING_CATEGORY
    ).length;
    const pendingSnippet = pendingImported > 0 ? ` (${pendingImported} p/ triagem)` : '';

    showToast(
      `${newRecords.length} novos movimentos importados, ${dupCount} duplicados ignorados.${pendingSnippet}`,
      'success',
      4500
    );
  }

  // ==================== RENDERING: RESUMO ====================
  function getMonthTransactions() {
    const prefix = `${state.selectedYear}-${String(state.selectedMonth + 1).padStart(2, '0')}`;
    return state.transactions
      .filter((tx) => tx.date && tx.date.startsWith(prefix))
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }

  function renderAccountCard() {
    const pos = computeAccountPosition(state.account);
    const owedEl = $('#acc-owed-val');
    owedEl.textContent = formatEuro(pos.owedToBank);
    owedEl.classList.toggle('danger', pos.owedToBank > 0);
    owedEl.classList.toggle('accent', pos.owedToBank === 0);

    $('#acc-accounting-sub').textContent = `Contab.: ${formatSignedEuro(pos.accountingBalance)}`;

    const authEl = $('#acc-authorized-val');
    authEl.textContent = formatSignedEuro(pos.authorizedBalance);
    authEl.classList.toggle('accent', pos.authorizedBalance >= 0);
    authEl.classList.toggle('danger', pos.authorizedBalance < 0);

    $('#acc-limit-sub').textContent = `Limite: ${formatEuro(pos.creditLimit)} · Cativo: ${formatEuro(pos.pendingHolds)}`;

    const fill = $('#acc-limit-fill');
    fill.style.width = `${pos.limitUsedPct}%`;
    fill.classList.remove('warn', 'over');
    if (pos.limitUsedPct >= 90) fill.classList.add('over');
    else if (pos.limitUsedPct >= 70) fill.classList.add('warn');
    $('#acc-limit-track')?.setAttribute('aria-valuenow', String(Math.round(pos.limitUsedPct)));
  }

  function renderResumo() {
    $('#btn-current-month').textContent = `${MONTH_NAMES_PT[state.selectedMonth]} ${state.selectedYear}`;

    const hasSamples = state.transactions.some((tx) => tx.isSample);
    $('#sample-banner').classList.toggle('hidden', !hasSamples);

    renderAccountCard();

    const monthTxs = getMonthTransactions();
    const debitTxs = monthTxs.filter((tx) => tx.type !== 'credit');
    const creditTxs = monthTxs.filter((tx) => tx.type === 'credit');

    const total = debitTxs.reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
    const totalIncome = creditTxs.reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
    const netBalance = Math.round((totalIncome - total) * 100) / 100;

    $('#month-total').textContent = formatEuro(total);
    $('#month-tx-count').textContent = `${debitTxs.length} ${debitTxs.length === 1 ? 'gasto' : 'gastos'}`;

    $('#month-income').textContent = `+${formatEuro(totalIncome)}`;
    const netEl = $('#month-net');
    netEl.textContent = formatSignedEuro(netBalance, true);
    netEl.classList.toggle('pos', netBalance > 0);
    netEl.classList.toggle('neg', netBalance < 0);

    const goal = state.monthlyGoal || 800;
    const pct = Math.round((total / goal) * 100);
    const barPct = Math.min(100, pct);
    const fill = $('#goal-progress-fill');

    $('#goal-value-label').textContent = formatEuro(goal);
    fill.style.width = `${barPct}%`;
    fill.classList.remove('warn', 'over');
    if (pct >= 100) fill.classList.add('over');
    else if (pct >= 80) fill.classList.add('warn');

    $('#goal-progress-track').setAttribute('aria-valuenow', String(barPct));
    $('#goal-status-text').textContent = `${pct}% utilizado`;

    const remainingEl = $('#goal-remaining-text');
    if (total <= goal) {
      remainingEl.classList.remove('over-text');
      remainingEl.textContent = `${formatEuro(goal - total)} disponíveis`;
    } else {
      remainingEl.classList.add('over-text');
      remainingEl.textContent = `Excedido em ${formatEuro(total - goal)}`;
    }

    renderChart(debitTxs, total);

    const filterBar = $('#filter-bar');
    if (state.categoryFilter) {
      const catObj = CATEGORY_MAP[state.categoryFilter] || CATEGORY_MAP.Outros;
      $('#filter-category-name').textContent = `${catObj.icon} ${catObj.label}`;
      filterBar.classList.remove('hidden');
    } else {
      filterBar.classList.add('hidden');
    }

    const displayed = state.categoryFilter
      ? monthTxs.filter((tx) => tx.category === state.categoryFilter)
      : monthTxs;

    const txList = $('#tx-list');
    const emptyEl = $('#resumo-empty');

    if (displayed.length === 0) {
      txList.innerHTML = '';
      emptyEl.classList.remove('hidden');
      $('#list-subtitle').textContent = '0 registos';
      return;
    }

    emptyEl.classList.add('hidden');
    $('#list-subtitle').textContent = `${displayed.length} ${displayed.length === 1 ? 'registo' : 'registos'} · mais recentes primeiro`;

    txList.innerHTML = displayed
      .map((tx) => {
        const isCredit = tx.type === 'credit';
        const catObj = CATEGORY_MAP[tx.category] || (isCredit ? CATEGORY_MAP[INCOME_CATEGORY] : CATEGORY_MAP.Outros);
        const isPending = !isCredit && tx.category === PENDING_CATEGORY;
        const tagClass = isCredit ? 'credit' : isPending ? 'pending' : '';
        return `
          <article class="tx-card" data-tx-id="${tx.id}">
            <div class="tx-icon" aria-hidden="true">${catObj.icon}</div>
            <div class="tx-body">
              <div class="tx-desc" title="${escapeHTML(tx.description)}">${escapeHTML(tx.description)}</div>
              <div class="tx-meta">
                <span class="tabular-nums">${formatDatePT(tx.date)}</span>
                <span class="tx-cat-tag ${tagClass}">${escapeHTML(catObj.label)}</span>
              </div>
            </div>
            <div class="tx-right">
              <div class="tx-amount ${isCredit ? 'credit' : ''} tabular-nums">${isCredit ? '+' : '-'}${formatEuro(tx.amount)}</div>
              <div class="tx-actions">
                <button type="button" class="tx-action-btn edit" data-action="edit" data-id="${tx.id}" aria-label="Editar lançamento" title="Editar">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                </button>
                <button type="button" class="tx-action-btn delete" data-action="delete" data-id="${tx.id}" aria-label="Excluir lançamento" title="Excluir">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>
                </button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function renderChart(monthTxs, total) {
    const chartSection = $('#chart-section');
    const legendEl = $('#chart-legend');

    if (monthTxs.length === 0 || total <= 0) {
      chartSection.classList.add('hidden');
      if (state.chart) {
        state.chart.destroy();
        state.chart = null;
      }
      return;
    }

    chartSection.classList.remove('hidden');

    const totalsByCat = {};
    for (const tx of monthTxs) {
      const key = tx.category || PENDING_CATEGORY;
      totalsByCat[key] = (totalsByCat[key] || 0) + (Number(tx.amount) || 0);
    }

    const entries = Object.entries(totalsByCat)
      .sort((a, b) => b[1] - a[1])
      .map(([catId, sum]) => ({
        catId,
        sum,
        pct: Math.round((sum / total) * 100),
        meta: CATEGORY_MAP[catId] || CATEGORY_MAP.Outros
      }));

    if (state.categoryFilter) {
      const found = entries.find((e) => e.catId === state.categoryFilter);
      if (found) {
        $('#chart-center-pct').textContent = `${found.pct}%`;
        $('#chart-center-cat').textContent = found.meta.label;
      } else {
        state.categoryFilter = null;
        $('#chart-center-pct').textContent = '100%';
        $('#chart-center-cat').textContent = 'Total';
      }
    } else {
      $('#chart-center-pct').textContent = '100%';
      $('#chart-center-cat').textContent = 'Total';
    }

    legendEl.innerHTML = entries
      .map((e) => {
        const isActive = state.categoryFilter === e.catId;
        const isDimmed = state.categoryFilter && !isActive;
        const shortLabel = e.catId === PENDING_CATEGORY ? 'Pendente' : e.meta.label;
        return `
          <button type="button" class="legend-item ${isActive ? 'active' : ''} ${isDimmed ? 'dimmed' : ''}" data-filter-cat="${escapeHTML(e.catId)}">
            <span class="legend-left">
              <span class="legend-dot" style="background:${e.meta.color}"></span>
              <span class="legend-name">${escapeHTML(shortLabel)}</span>
            </span>
            <span class="legend-val tabular-nums">${formatEuro(e.sum)}</span>
          </button>
        `;
      })
      .join('');

    if (typeof window.Chart === 'undefined') return;

    const canvas = $('#category-chart');
    const labels = entries.map((e) => e.meta.label);
    const data = entries.map((e) => Math.round(e.sum * 100) / 100);
    const colors = entries.map((e) =>
      state.categoryFilter && state.categoryFilter !== e.catId
        ? `${e.meta.color}44`
        : e.meta.color
    );

    state.chartEntries = entries;

    if (state.chart) {
      state.chart.data.labels = labels;
      state.chart.data.datasets[0].data = data;
      state.chart.data.datasets[0].backgroundColor = colors;
      state.chart.update('active');
      return;
    }

    state.chart = new window.Chart(canvas.getContext('2d'), {
      type: 'doughnut',
      data: {
        labels,
        datasets: [
          {
            data,
            backgroundColor: colors,
            borderColor: '#121215',
            borderWidth: 2,
            hoverOffset: 4
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: true,
        cutout: '70%',
        animation: { duration: 220 },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#18181D',
            titleColor: '#FAFAFA',
            bodyColor: '#A1A1AA',
            borderColor: '#27272A',
            borderWidth: 1,
            padding: 10,
            callbacks: {
              label: (ctx) => {
                const entry = state.chartEntries?.[ctx.dataIndex];
                const pctStr = entry ? ` (${entry.pct}%)` : '';
                return ` ${formatEuro(ctx.parsed)}${pctStr}`;
              }
            }
          }
        },
        onClick: (_evt, elements) => {
          if (elements && elements.length > 0) {
            const idx = elements[0].index;
            const entry = state.chartEntries?.[idx];
            if (!entry) return;
            state.categoryFilter = state.categoryFilter === entry.catId ? null : entry.catId;
            renderResumo();
          }
        }
      }
    });
  }

  // ==================== RENDERING: TRIAGEM (INBOX) ====================
  function updateTriageBadge() {
    const pendingCount = state.transactions.filter(
      (tx) => tx.type !== 'credit' && tx.category === PENDING_CATEGORY
    ).length;

    const badge = $('#nav-triage-badge');
    if (pendingCount > 0) {
      badge.textContent = pendingCount > 99 ? '99+' : String(pendingCount);
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
    return pendingCount;
  }

  function renderTriagem() {
    const pending = state.transactions
      .filter((tx) => tx.type !== 'credit' && tx.category === PENDING_CATEGORY)
      .sort((a, b) => (a.date < b.date ? 1 : -1));

    updateTriageBadge();

    $('#triage-count-pill').textContent = `${pending.length} ${pending.length === 1 ? 'pendente' : 'pendentes'}`;

    const list = $('#triage-list');
    const emptyEl = $('#triage-empty');

    if (pending.length === 0) {
      list.innerHTML = '';
      emptyEl.classList.remove('hidden');
      return;
    }

    emptyEl.classList.add('hidden');

    list.innerHTML = pending
      .map((tx) => {
        const suggestedKw = suggestRuleKeyword(tx.description);
        const chipsHTML = CATEGORIES.map(
          (cat) => `
            <button type="button" class="cat-chip" data-triage-tx="${tx.id}" data-triage-cat="${cat.id}">
              <span>${cat.icon}</span>
              <span>${cat.label}</span>
            </button>
          `
        ).join('');

        return `
          <article class="triage-card" data-triage-card="${tx.id}">
            <div class="triage-top">
              <div>
                <div class="triage-desc">${escapeHTML(tx.description)}</div>
                <div class="triage-sub tabular-nums">${formatDatePT(tx.date)}</div>
              </div>
              <div class="triage-amount tabular-nums">-${formatEuro(tx.amount)}</div>
            </div>

            <div class="triage-name-row">
              <label for="triage-name-${tx.id}">Nome:</label>
              <input
                type="text"
                id="triage-name-${tx.id}"
                class="triage-name-input"
                data-triage-name-tx="${tx.id}"
                value="${escapeHTML(tx.description)}"
                placeholder="Nome do lançamento"
                aria-label="Nome do lançamento"
              />
            </div>

            <div class="triage-rule-box">
              <label class="checkbox-row">
                <input type="checkbox" class="triage-rule-check" checked />
                <span>Criar regra automática para futuras importações</span>
              </label>
              <div class="triage-keyword-row">
                <span>Regra:</span>
                <input type="text" class="triage-keyword-input" value="${escapeHTML(suggestedKw)}" aria-label="Palavra-chave da regra" />
              </div>
            </div>

            <div class="chips-wrap">${chipsHTML}</div>
          </article>
        `;
      })
      .join('');
  }

  function handleTriageCategorize(txId, category, cardEl) {
    const tx = state.transactions.find((t) => t.id === txId);
    if (!tx) return;

    const editedName = cardEl.querySelector('.triage-name-input')?.value.trim();
    if (editedName) {
      tx.description = editedName;
    }

    const createRule = cardEl.querySelector('.triage-rule-check')?.checked ?? true;
    const keywordInput = cardEl.querySelector('.triage-keyword-input')?.value || tx.rawDescription || tx.description;
    const cleanKw = normalizeText(keywordInput);

    tx.category = category;
    let cascadedCount = 0;

    if (createRule && cleanKw.length >= 2) {
      addOrUpdateRule(cleanKw, category);
      for (const other of state.transactions) {
        if (other.id !== tx.id && other.type !== 'credit' && other.category === PENDING_CATEGORY) {
          const matched = matchRule(other.rawDescription || other.description, [{ keyword: cleanKw, category }]);
          if (matched) {
            other.category = category;
            cascadedCount++;
          }
        }
      }
    }

    saveState();
    renderAll();

    if (createRule && cleanKw.length >= 2) {
      const extra = cascadedCount > 0 ? ` (+${cascadedCount} pendentes atualizados)` : '';
      showToast(`Regra "${cleanKw}" → ${category} guardada${extra}.`, 'success');
    } else {
      showToast(`Categorizado como ${category}.`, 'success');
    }
  }

  // ==================== RENDERING: AJUSTES ====================
  function renderAjustes() {
    $('#rules-count-label').textContent = `${state.rules.length} regras ativas`;

    const query = normalizeText($('#rule-search-input').value);
    const filtered = query
      ? state.rules.filter(
          (r) => normalizeText(r.keyword).includes(query) || normalizeText(r.category).includes(query)
        )
      : state.rules;

    const list = $('#rules-list');
    if (filtered.length === 0) {
      list.innerHTML = `<div class="label-muted" style="text-align:center;padding:16px">Nenhuma regra encontrada.</div>`;
      return;
    }

    list.innerHTML = filtered
      .map((rule) => {
        const catObj = CATEGORY_MAP[rule.category] || CATEGORY_MAP.Outros;
        return `
          <div class="rule-item">
            <div class="rule-item-left">
              <span class="rule-kw">${escapeHTML(rule.keyword)}</span>
              <span class="rule-cat-pill">${catObj.icon} ${escapeHTML(catObj.label)}</span>
            </div>
            <button type="button" class="tx-action-btn delete" data-delete-rule="${escapeHTML(rule.keyword)}" aria-label="Excluir regra ${escapeHTML(rule.keyword)}" title="Excluir regra">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
        `;
      })
      .join('');
  }

  // ==================== EXPORT / BACKUP / IMPORT JSON ====================
  function exportCSV() {
    if (state.transactions.length === 0) {
      showToast('Não há lançamentos para exportar.', 'info');
      return;
    }

    const csvContent = buildCSVContent(state.transactions);
    downloadBlob(
      new Blob([csvContent], { type: 'text/csv;charset=utf-8;' }),
      `extratolimpo-${todayISO()}.csv`
    );
    showToast('CSV exportado com sucesso!', 'success');
  }

  function exportBackupJSON() {
    const payload = {
      app: 'ExtratoLimpo',
      version: 2,
      exportedAt: new Date().toISOString(),
      monthlyGoal: state.monthlyGoal,
      account: state.account,
      rules: state.rules,
      transactions: state.transactions
    };
    downloadBlob(
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
      `extratolimpo-backup-${todayISO()}.json`
    );
    showToast('Backup JSON descarregado!', 'success');
  }

  async function importBackupJSON(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (!data || typeof data !== 'object' || !Array.isArray(data.transactions) || !Array.isArray(data.rules)) {
        throw new Error('Estrutura de backup inválida.');
      }

      const validCategoryIds = new Set(Object.keys(CATEGORY_MAP));
      const sanitizedTxs = [];
      for (const raw of data.transactions.slice(0, 10000)) {
        if (!raw || typeof raw !== 'object') continue;
        const dateStr = typeof raw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : null;
        const amount = Math.round(Math.abs(Number(raw.amount)) * 100) / 100;
        const desc = typeof raw.description === 'string' ? raw.description.trim().slice(0, 200) : '';
        if (!dateStr || !Number.isFinite(amount) || amount <= 0 || amount > 10000000 || !desc) continue;

        const type = raw.type === 'credit' ? 'credit' : 'debit';
        const rawCat = typeof raw.category === 'string' ? raw.category.trim() : '';
        const category =
          type === 'credit'
            ? INCOME_CATEGORY
            : validCategoryIds.has(rawCat)
              ? rawCat
              : PENDING_CATEGORY;
        const id =
          typeof raw.id === 'string' && raw.id.trim()
            ? raw.id.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80)
            : generateId();
        const rawDesc =
          typeof raw.rawDescription === 'string' && raw.rawDescription.trim()
            ? raw.rawDescription.trim().slice(0, 300)
            : desc;
        const hash =
          typeof raw.hash === 'string' && raw.hash.trim()
            ? raw.hash.trim().slice(0, 64)
            : generateTxHash(dateStr, amount, type === 'credit' ? `cr:${rawDesc}` : rawDesc);

        sanitizedTxs.push({
          id,
          type,
          date: dateStr,
          description: desc,
          rawDescription: rawDesc,
          amount,
          category,
          hash,
          isSample: Boolean(raw.isSample)
        });
      }

      const seenKw = new Set();
      const sanitizedRules = [];
      for (const r of data.rules.slice(0, 300)) {
        if (!r || typeof r !== 'object') continue;
        const kw = normalizeText(typeof r.keyword === 'string' ? r.keyword : '').slice(0, 80);
        const cat = typeof r.category === 'string' ? r.category.trim() : '';
        if (kw.length < 2 || !validCategoryIds.has(cat) || cat === PENDING_CATEGORY || cat === INCOME_CATEGORY) continue;
        if (seenKw.has(kw)) continue;
        seenKw.add(kw);
        sanitizedRules.push({ keyword: kw, category: cat });
      }

      state.transactions = sanitizedTxs;
      state.rules = sanitizedRules;
      if (data.monthlyGoal !== undefined) {
        const g = Number(data.monthlyGoal);
        if (Number.isFinite(g) && g >= 1 && g <= 1000000) {
          state.monthlyGoal = Math.round(g * 100) / 100;
        }
      }
      if (data.account && typeof data.account === 'object') {
        state.account = {
          creditLimit: Math.min(10000000, Math.max(0, Number(data.account.creditLimit) || 0)),
          accountingBalance: Math.min(10000000, Math.max(-10000000, Number(data.account.accountingBalance) || 0)),
          pendingHolds: Math.min(10000000, Math.max(0, Number(data.account.pendingHolds) || 0))
        };
      }
      saveState();
      renderAll();
      showToast(`Backup restaurado (${state.transactions.length} lançamentos, ${state.rules.length} regras).`, 'success');
    } catch (err) {
      showToast(`Erro ao importar JSON: ${err.message}`, 'error');
    }
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ==================== MODALS & NAVIGATION ====================
  let lastModalTrigger = null;

  function openModal(id) {
    if (document.activeElement && document.activeElement instanceof HTMLElement) {
      lastModalTrigger = document.activeElement;
    }
    $(`#${id}`).classList.remove('hidden');
  }

  function closeModal(id) {
    $(`#${id}`).classList.add('hidden');
    if (lastModalTrigger && document.contains(lastModalTrigger)) {
      lastModalTrigger.focus();
      lastModalTrigger = null;
    }
  }

  function setTransactionTypeUI(type) {
    const isCredit = type === 'credit';
    $('#tx-type').value = isCredit ? 'credit' : 'debit';
    $('#btn-type-debit').classList.toggle('active', !isCredit);
    $('#btn-type-credit').classList.toggle('active', isCredit);
    $('#tx-category-field').classList.toggle('hidden', isCredit);
  }

  function openTransactionModal(tx = null) {
    if (tx) {
      const isCredit = tx.type === 'credit';
      $('#modal-tx-title').textContent = 'Editar Lançamento';
      $('#tx-id').value = tx.id;
      $('#tx-amount').value = Number(tx.amount).toFixed(2);
      $('#tx-description').value = tx.description;
      $('#tx-date').value = tx.date;
      $('#tx-category').value = CATEGORY_MAP[tx.category] && tx.category !== PENDING_CATEGORY && tx.category !== INCOME_CATEGORY ? tx.category : 'Outros';
      setTransactionTypeUI(isCredit ? 'credit' : 'debit');
    } else {
      $('#modal-tx-title').textContent = 'Novo Movimento Manual';
      $('#tx-id').value = '';
      $('#tx-amount').value = '';
      $('#tx-description').value = '';
      $('#tx-date').value = todayISO();
      $('#tx-category').value = 'Alimentação';
      setTransactionTypeUI('debit');
    }
    openModal('modal-transaction');
    setTimeout(() => $('#tx-amount').focus(), 60);
  }

  function updateAccountModalPreview() {
    const pos = computeAccountPosition({
      creditLimit: Number($('#acc-limit-input').value) || 0,
      accountingBalance: Number($('#acc-accounting-input').value) || 0,
      pendingHolds: Number($('#acc-holds-input').value) || 0
    });
    $('#acc-prev-owed').textContent = formatEuro(pos.owedToBank);
    $('#acc-prev-auth').textContent = formatSignedEuro(pos.authorizedBalance);
  }

  function openAccountModal() {
    $('#acc-limit-input').value = Number(state.account.creditLimit).toFixed(2);
    $('#acc-accounting-input').value = Number(state.account.accountingBalance).toFixed(2);
    $('#acc-holds-input').value = Number(state.account.pendingHolds).toFixed(2);
    updateAccountModalPreview();
    openModal('modal-account');
    $('#acc-limit-input').focus();
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    $$('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${tabName}`));
    $$('.nav-item').forEach((btn) => {
      const active = btn.dataset.tab === tabName;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    $('#month-bar').classList.toggle('hidden', tabName !== 'resumo');
    $('#fab-add').classList.toggle('hidden', tabName !== 'resumo');

    if (tabName === 'resumo') renderResumo();
    else if (tabName === 'triagem') renderTriagem();
    else if (tabName === 'ajustes') renderAjustes();
  }

  function populateCategorySelects() {
    const html = CATEGORIES.map(
      (c) => `<option value="${c.id}">${c.icon} ${c.label}</option>`
    ).join('');
    $('#tx-category').innerHTML = html;
    $('#rule-category-select').innerHTML = html;
  }

  function renderAll() {
    updateTriageBadge();
    if (state.activeTab === 'resumo') renderResumo();
    else if (state.activeTab === 'triagem') renderTriagem();
    else if (state.activeTab === 'ajustes') renderAjustes();
  }

  // ==================== EVENT LISTENERS ====================
  function bindEvents() {
    $$('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    $('#btn-prev-month').addEventListener('click', () => {
      state.selectedMonth--;
      if (state.selectedMonth < 0) {
        state.selectedMonth = 11;
        state.selectedYear--;
      }
      state.categoryFilter = null;
      renderResumo();
    });

    $('#btn-next-month').addEventListener('click', () => {
      state.selectedMonth++;
      if (state.selectedMonth > 11) {
        state.selectedMonth = 0;
        state.selectedYear++;
      }
      state.categoryFilter = null;
      renderResumo();
    });

    $('#btn-current-month').addEventListener('click', () => {
      const today = new Date();
      state.selectedYear = today.getFullYear();
      state.selectedMonth = today.getMonth();
      state.categoryFilter = null;
      renderResumo();
    });

    $('#btn-import-trigger').addEventListener('click', () => {
      $('#file-import-input').value = '';
      $('#file-import-input').click();
    });

    $('#file-import-input').addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (file) handleFileUpload(file);
    });

    ['#map-date', '#map-desc', '#map-amount', '#map-mode'].forEach((sel) => {
      $(sel).addEventListener('change', rebuildCandidatesFromMapping);
    });

    $('#import-preview-list').addEventListener('change', (e) => {
      const cb = e.target.closest('input[data-preview-idx]');
      if (!cb) return;
      const idx = Number(cb.dataset.previewIdx);
      if (state.importSession.candidates[idx]) {
        state.importSession.candidates[idx].selected = cb.checked;
        renderImportPreview();
      }
    });

    $('#btn-confirm-import').addEventListener('click', confirmImport);

    $('#btn-clear-samples').addEventListener('click', () => {
      state.transactions = state.transactions.filter((tx) => !tx.isSample);
      saveState();
      renderAll();
      showToast('Lançamentos de exemplo removidos.', 'info');
    });

    $('#chart-legend').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-filter-cat]');
      if (!btn) return;
      const cat = btn.dataset.filterCat;
      state.categoryFilter = state.categoryFilter === cat ? null : cat;
      renderResumo();
    });

    $('#btn-clear-filter').addEventListener('click', () => {
      state.categoryFilter = null;
      renderResumo();
    });

    $('#tx-list').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const id = btn.dataset.id;
      const action = btn.dataset.action;

      if (action === 'edit') {
        const tx = state.transactions.find((t) => t.id === id);
        if (tx) openTransactionModal(tx);
      } else if (action === 'delete') {
        const removedIdx = state.transactions.findIndex((t) => t.id === id);
        if (removedIdx === -1) return;
        const [removedTx] = state.transactions.splice(removedIdx, 1);
        saveState();
        renderAll();
        showToast('Lançamento excluído.', 'info', 5500, {
          label: 'Desfazer',
          onClick: () => {
            if (!state.transactions.some((t) => t.id === removedTx.id)) {
              state.transactions.splice(Math.min(removedIdx, state.transactions.length), 0, removedTx);
              saveState();
              renderAll();
              showToast('Lançamento restaurado.', 'success', 2500);
            }
          }
        });
      }
    });

    // Account Position Modal
    $('#btn-edit-account').addEventListener('click', openAccountModal);
    $('#btn-settings-account').addEventListener('click', openAccountModal);
    ['#acc-limit-input', '#acc-accounting-input', '#acc-holds-input'].forEach((sel) => {
      $(sel).addEventListener('input', updateAccountModalPreview);
    });

    $('#form-account').addEventListener('submit', (e) => {
      e.preventDefault();
      state.account = {
        creditLimit: Math.max(0, Number($('#acc-limit-input').value) || 0),
        accountingBalance: Number($('#acc-accounting-input').value) || 0,
        pendingHolds: Math.max(0, Number($('#acc-holds-input').value) || 0)
      };
      saveState();
      closeModal('modal-account');
      renderAccountCard();
      showToast('Posição da conta atualizada.', 'success');
    });

    // FAB Manual Entry & Type Toggle
    $('#fab-add').addEventListener('click', () => openTransactionModal(null));
    $('#btn-type-debit').addEventListener('click', () => setTransactionTypeUI('debit'));
    $('#btn-type-credit').addEventListener('click', () => setTransactionTypeUI('credit'));

    $('#form-transaction').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = $('#tx-id').value;
      const type = $('#tx-type').value === 'credit' ? 'credit' : 'debit';
      const amount = Math.round(Math.abs(Number($('#tx-amount').value)) * 100) / 100;
      const description = $('#tx-description').value.trim();
      const date = $('#tx-date').value;
      const category = type === 'credit' ? INCOME_CATEGORY : $('#tx-category').value;

      if (!amount || !description || !date) {
        showToast('Preencha todos os campos.', 'error');
        return;
      }

      const hashSeed = type === 'credit' ? `cr:${description}` : description;

      if (id) {
        const existing = state.transactions.find((t) => t.id === id);
        if (existing) {
          existing.type = type;
          existing.amount = amount;
          existing.description = description;
          existing.date = date;
          existing.category = category;
          if (!existing.hash) {
            existing.hash = generateTxHash(date, amount, hashSeed);
          }
        }
        showToast('Lançamento atualizado.', 'success');
      } else {
        const newTx = {
          id: generateId(),
          type,
          date,
          description,
          rawDescription: description,
          amount,
          category,
          hash: generateTxHash(date, amount, hashSeed),
          isSample: false
        };
        state.transactions.push(newTx);

        const [y, m] = date.split('-').map(Number);
        state.selectedYear = y;
        state.selectedMonth = m - 1;
        showToast(type === 'credit' ? 'Entrada adicionada.' : 'Gasto manual adicionado.', 'success');
      }

      saveState();
      closeModal('modal-transaction');
      renderAll();
    });

    $('#btn-edit-goal').addEventListener('click', () => {
      $('#goal-input').value = String(state.monthlyGoal);
      openModal('modal-goal');
      setTimeout(() => $('#goal-input').focus(), 60);
    });

    $('#form-goal').addEventListener('submit', (e) => {
      e.preventDefault();
      const val = Number($('#goal-input').value);
      if (!val || val <= 0) {
        showToast('Indique um valor válido para a meta.', 'error');
        return;
      }
      state.monthlyGoal = Math.round(val * 100) / 100;
      saveState();
      closeModal('modal-goal');
      renderResumo();
      showToast(`Meta mensal atualizada para ${formatEuro(state.monthlyGoal)}.`, 'success');
    });

    $('#triage-list').addEventListener('click', (e) => {
      const chip = e.target.closest('[data-triage-tx]');
      if (!chip) return;
      const txId = chip.dataset.triageTx;
      const cat = chip.dataset.triageCat;
      const card = chip.closest('.triage-card');
      handleTriageCategorize(txId, cat, card);
    });

    $('#triage-list').addEventListener('input', (e) => {
      const nameInput = e.target.closest('.triage-name-input');
      if (!nameInput) return;
      const card = nameInput.closest('.triage-card');
      const descEl = card?.querySelector('.triage-desc');
      const val = nameInput.value.trim();
      if (descEl && val) descEl.textContent = val;
    });

    $('#triage-list').addEventListener('change', (e) => {
      const nameInput = e.target.closest('.triage-name-input');
      if (nameInput) {
        const txId = nameInput.dataset.triageNameTx;
        const tx = state.transactions.find((t) => t.id === txId);
        const val = nameInput.value.trim();
        if (tx && val && val !== tx.description) {
          tx.description = val;
          saveState();
          renderResumo();
        } else if (tx && !val) {
          nameInput.value = tx.description;
          const descEl = nameInput.closest('.triage-card')?.querySelector('.triage-desc');
          if (descEl) descEl.textContent = tx.description;
        }
        return;
      }

      const ruleCheck = e.target.closest('.triage-rule-check');
      if (ruleCheck) {
        const box = ruleCheck.closest('.triage-rule-box');
        const kwRow = box?.querySelector('.triage-keyword-row');
        const kwInput = box?.querySelector('.triage-keyword-input');
        const enabled = ruleCheck.checked;
        if (kwRow) kwRow.classList.toggle('is-disabled', !enabled);
        if (kwInput) kwInput.disabled = !enabled;
      }
    });

    $('#form-add-rule').addEventListener('submit', (e) => {
      e.preventDefault();
      const kw = $('#rule-keyword-input').value.trim();
      const cat = $('#rule-category-select').value;
      if (!kw) return;

      addOrUpdateRule(kw, cat);
      let updated = 0;
      for (const tx of state.transactions) {
        if (tx.type !== 'credit' && tx.category === PENDING_CATEGORY && matchRule(tx.description, [{ keyword: kw, category: cat }])) {
          tx.category = cat;
          updated++;
        }
      }
      saveState();
      $('#rule-keyword-input').value = '';
      renderAll();
      showToast(
        updated > 0
          ? `Regra adicionada e aplicada a ${updated} pendentes.`
          : `Regra "${normalizeText(kw)}" adicionada.`,
        'success'
      );
    });

    $('#rule-search-input').addEventListener('input', renderAjustes);

    $('#rules-list').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-delete-rule]');
      if (!btn) return;
      const kw = btn.dataset.deleteRule;
      state.rules = state.rules.filter((r) => r.keyword !== kw);
      saveState();
      renderAjustes();
      showToast(`Regra "${kw}" removida.`, 'info');
    });

    $('#btn-reset-rules').addEventListener('click', () => {
      if (!confirm('Repor todas as regras padrão de Portugal?')) return;
      state.rules = DEFAULT_PT_RULES.map((r) => ({ ...r }));
      saveState();
      renderAjustes();
      showToast('Regras padrão de Portugal repostas.', 'success');
    });

    $('#btn-export-csv').addEventListener('click', exportCSV);
    $('#btn-backup-json').addEventListener('click', exportBackupJSON);

    $('#btn-import-json').addEventListener('click', () => {
      $('#file-json-input').value = '';
      $('#file-json-input').click();
    });

    $('#file-json-input').addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) importBackupJSON(file);
    });

    $('#btn-clear-all').addEventListener('click', () => {
      if (!confirm('Tem a certeza que deseja apagar todos os lançamentos e zerar os saldos da conta? As suas regras e limite serão mantidos.')) return;
      state.transactions = [];
      state.categoryFilter = null;
      state.account.accountingBalance = 0;
      state.account.pendingHolds = 0;
      saveState();
      renderAll();
      showToast('Lançamentos e saldos da conta foram limpos.', 'info');
    });

    $$('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });

    $$('.modal-overlay').forEach((overlay) => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) closeModal(overlay.id);
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        $$('.modal-overlay:not(.hidden)').forEach((m) => closeModal(m.id));
      }
    });

    // Cloud Sync controls
    $('#btn-header-cloud')?.addEventListener('click', () => {
      switchTab('ajustes');
      $('#cloud-sync-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    $('#btn-cloud-signin')?.addEventListener('click', async () => {
      const btn = $('#btn-cloud-signin');
      if (!window.ExtratoCloud) {
        showToast('Módulo de nuvem indisponível offline.', 'error');
        return;
      }
      if (btn) btn.disabled = true;
      try {
        await window.ExtratoCloud.signIn();
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    $('#btn-cloud-signout')?.addEventListener('click', async () => {
      if (!confirm('Terminar sessão Google neste dispositivo? Os seus dados continuam guardados na nuvem.')) return;
      await window.ExtratoCloud?.signOut();
    });

    $('#btn-home-cloud-action')?.addEventListener('click', async () => {
      if (window.ExtratoCloud && window.ExtratoCloud.isSignedIn()) {
        switchTab('ajustes');
        $('#cloud-sync-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      const btn = $('#btn-home-cloud-action');
      if (!window.ExtratoCloud) {
        showToast('Módulo de nuvem indisponível offline.', 'error');
        return;
      }
      if (btn) btn.disabled = true;
      try {
        await window.ExtratoCloud.signIn();
      } finally {
        if (btn) btn.disabled = false;
      }
    });
  }

  // ==================== CLOUD SYNC BRIDGE (FIREBASE) ====================
  function renderCloudStatus(status) {
    const headerBtn = $('#btn-header-cloud');
    const headerLabel = $('#header-cloud-label');
    const badge = $('#cloud-badge');
    const sub = $('#cloud-status-sub');
    const signedOutBox = $('#cloud-signed-out');
    const signedInBox = $('#cloud-signed-in');
    const userNameEl = $('#cloud-user-name');
    const userEmailEl = $('#cloud-user-email');
    const avatarEl = $('#cloud-user-avatar');

    const homeBar = $('#home-cloud-bar');
    const homeTitle = $('#home-cloud-title');
    const homeSub = $('#home-cloud-sub');
    const homeActionBtn = $('#btn-home-cloud-action');
    const homeActionLabel = $('#home-cloud-action-label');

    if (!headerBtn || !badge) return;

    const mode = status?.mode || 'local';
    const user = status?.user || null;

    headerBtn.classList.remove('is-synced', 'is-syncing', 'is-error');
    badge.classList.remove('is-synced', 'is-syncing', 'is-error');
    homeBar?.classList.remove('is-synced', 'is-syncing', 'is-error');

    if (mode === 'synced') {
      headerBtn.classList.add('is-synced');
      badge.classList.add('is-synced');
      homeBar?.classList.add('is-synced');
      headerLabel.textContent = 'Sincronizado';
      badge.textContent = 'Sincronizado';
      if (homeTitle) homeTitle.textContent = 'Sincronizado na nuvem';
      if (homeSub) homeSub.textContent = user?.email || 'Conta Google conectada';
    } else if (mode === 'syncing' || mode === 'connecting') {
      headerBtn.classList.add('is-syncing');
      badge.classList.add('is-syncing');
      homeBar?.classList.add('is-syncing');
      headerLabel.textContent = 'A sincronizar';
      badge.textContent = 'A sincronizar...';
      if (homeTitle) homeTitle.textContent = 'A sincronizar com a nuvem...';
      if (homeSub) homeSub.textContent = user?.email || 'A ligar à sua conta Google';
    } else if (mode === 'error') {
      headerBtn.classList.add('is-error');
      badge.classList.add('is-error');
      homeBar?.classList.add('is-error');
      headerLabel.textContent = 'Erro nuvem';
      badge.textContent = 'Erro';
      if (homeTitle) homeTitle.textContent = 'Erro na sincronização';
      if (homeSub) homeSub.textContent = user?.email || 'Os seus dados locais estão seguros';
    } else {
      headerLabel.textContent = 'Local';
      badge.textContent = 'Local';
      if (homeTitle) homeTitle.textContent = 'Não sincronizado (Local)';
      if (homeSub) homeSub.textContent = 'Entre com Google para guardar na nuvem';
    }

    if (homeActionBtn && homeActionLabel) {
      if (user) {
        homeActionBtn.classList.add('is-account-btn');
        homeActionLabel.textContent = 'Conta';
      } else {
        homeActionBtn.classList.remove('is-account-btn');
        homeActionLabel.textContent = 'Entrar';
      }
    }

    if (sub) {
      sub.textContent = status?.message || 'Apenas neste dispositivo · Grátis';
    }

    const storageSub = $('#storage-mode-sub');
    if (storageSub) {
      storageSub.textContent = user
        ? 'Sincronizado na nuvem privada + cópia local'
        : 'Armazenamento 100% local no dispositivo';
    }

    if (user && signedInBox && signedOutBox) {
      signedOutBox.classList.add('hidden');
      signedInBox.classList.remove('hidden');
      if (userNameEl) userNameEl.textContent = user.displayName || 'Conta Google';
      if (userEmailEl) userEmailEl.textContent = user.email || '';
      if (avatarEl) {
        if (user.photoURL) {
          avatarEl.innerHTML = `<img src="${escapeHTML(user.photoURL)}" alt="" referrerpolicy="no-referrer" />`;
        } else {
          const initial = (user.displayName || user.email || 'G').trim().charAt(0).toUpperCase();
          avatarEl.textContent = initial;
        }
      }
    } else if (signedInBox && signedOutBox) {
      signedInBox.classList.add('hidden');
      signedOutBox.classList.remove('hidden');
    }
  }

  function applyRemoteCloudState({ userDoc, transactions }) {
    if (userDoc) {
      if (typeof userDoc.monthlyGoal === 'number' && userDoc.monthlyGoal > 0) {
        state.monthlyGoal = userDoc.monthlyGoal;
      }
      if (userDoc.account && typeof userDoc.account === 'object') {
        state.account = {
          creditLimit: Math.max(0, Number(userDoc.account.creditLimit) || 0),
          accountingBalance: Number(userDoc.account.accountingBalance) || 0,
          pendingHolds: Math.max(0, Number(userDoc.account.pendingHolds) || 0)
        };
      }
      if (Array.isArray(userDoc.rules)) {
        state.rules = userDoc.rules.map((r) => ({
          keyword: String(r.keyword || ''),
          category: String(r.category || 'Outros')
        }));
      }
    }

    if (Array.isArray(transactions)) {
      state.transactions = transactions.map((tx) => ({
        id: tx.id,
        type: tx.type === 'credit' ? 'credit' : 'debit',
        date: tx.date,
        description: tx.description,
        rawDescription: tx.rawDescription || tx.description,
        amount: Number(tx.amount) || 0,
        category: tx.category || PENDING_CATEGORY,
        hash: tx.hash || tx.id,
        isSample: Boolean(tx.isSample)
      }));
    }

    saveState(true);
    renderAll();
  }

  let cloudRegistered = false;
  function initCloudSync() {
    if (cloudRegistered || !window.ExtratoCloud) return;
    cloudRegistered = true;
    window.ExtratoCloud.registerHooks({
      getState: () => state,
      applyRemoteState: applyRemoteCloudState,
      onStatusChange: renderCloudStatus,
      notify: (msg, type, duration) => showToast(msg, type, duration)
    });
  }

  // ==================== PWA INSTALL PROMPT (ANDROID / DESKTOP / IOS GUIDE) ====================
  let deferredInstallPrompt = null;

  function isAppInstalled() {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true
    );
  }

  function updateInstallUI() {
    const banner = $('#pwa-install-bar');
    const settingsBtn = $('#btn-settings-install');
    const installed = isAppInstalled();

    if (installed) {
      banner?.classList.add('hidden');
      settingsBtn?.classList.add('hidden');
      return;
    }

    settingsBtn?.classList.remove('hidden');
    if (deferredInstallPrompt && !sessionStorage.getItem('extratolimpo_install_dismissed')) {
      banner?.classList.remove('hidden');
    } else {
      banner?.classList.add('hidden');
    }
  }

  async function triggerPWAInstall() {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      const { outcome } = await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      updateInstallUI();
      if (outcome === 'accepted') {
        showToast('A instalar o ExtratoLimpo no seu telemóvel...', 'success');
      }
      return;
    }

    const ua = navigator.userAgent || '';
    const isIOS = /iPad|iPhone|iPod/i.test(ua);
    if (isIOS) {
      showToast('No iPhone (Safari): toque em Partilhar (↑) e depois em "Adicionar ao Ecrã Principal".', 'info', 6500);
    } else {
      showToast('No Chrome (Android): abra o link diretamente no Chrome, toque nos 3 pontos (⋮) e escolha "Instalar app" ou "Adicionar à tela inicial".', 'info', 6500);
    }
  }

  function initPWAInstall() {
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      updateInstallUI();
    });

    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      updateInstallUI();
      showToast('ExtratoLimpo instalado com sucesso!', 'success');
    });

    $('#btn-pwa-install')?.addEventListener('click', triggerPWAInstall);
    $('#btn-settings-install')?.addEventListener('click', triggerPWAInstall);
    $('#btn-pwa-dismiss')?.addEventListener('click', () => {
      sessionStorage.setItem('extratolimpo_install_dismissed', '1');
      $('#pwa-install-bar')?.classList.add('hidden');
    });

    updateInstallUI();
  }

  // ==================== SERVICE WORKER REGISTRATION ====================
  function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch((err) => {
          console.warn('Service Worker não registado:', err);
        });
      });
    }
  }

  // ==================== BOOTSTRAP ====================
  document.addEventListener('DOMContentLoaded', () => {
    populateCategorySelects();
    loadState();
    bindEvents();
    renderAll();
    initCloudSync();
    window.addEventListener('extratolimpo-cloud-ready', initCloudSync);
    initPWAInstall();
    registerServiceWorker();
  });
})();
