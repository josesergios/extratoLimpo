/* ==========================================================================
   ExtratoLimpo — Vanilla JS Core Engine (100% Client-Side PWA)
   ========================================================================== */

(() => {
  'use strict';

  // ==================== CONSTANTS & CATEGORIES ====================
  const STORAGE_KEYS = {
    TX: 'extratolimpo_transactions_v1',
    RULES: 'extratolimpo_rules_v1',
    GOAL: 'extratolimpo_monthly_goal_v1',
    INIT: 'extratolimpo_initialized_v1'
  };

  const CATEGORIES = [
    { id: 'Alimentação', label: 'Alimentação', icon: '🛒', color: '#10B981' },
    { id: 'Transporte',  label: 'Transporte',  icon: '🚗', color: '#3B82F6' },
    { id: 'Casa',        label: 'Casa',        icon: '🏠', color: '#F97316' },
    { id: 'Lazer',       label: 'Lazer',       icon: '🎬', color: '#A855F7' },
    { id: 'Saúde',       label: 'Saúde',       icon: '💊', color: '#EC4899' },
    { id: 'Assinaturas', label: 'Assinaturas', icon: '🔁', color: '#06B6D4' },
    { id: 'Outros',      label: 'Outros',      icon: '📦', color: '#71717A' }
  ];

  const PENDING_CATEGORY = 'Pendente';

  const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));
  CATEGORY_MAP[PENDING_CATEGORY] = {
    id: PENDING_CATEGORY,
    label: 'Outros/Pendente',
    icon: '⏳',
    color: '#F59E0B'
  };

  const DEFAULT_PT_RULES = [
    // Alimentação
    { keyword: 'continente', category: 'Alimentação' },
    { keyword: 'pingo doce', category: 'Alimentação' },
    { keyword: 'lidl', category: 'Alimentação' },
    { keyword: 'mercadona', category: 'Alimentação' },
    { keyword: 'aldi', category: 'Alimentação' },
    { keyword: 'auchan', category: 'Alimentação' },
    { keyword: 'intermarche', category: 'Alimentação' },
    { keyword: 'mini preco', category: 'Alimentação' },
    { keyword: 'uber eats', category: 'Alimentação' },
    { keyword: 'glovo', category: 'Alimentação' },
    // Transporte
    { keyword: 'via verde', category: 'Transporte' },
    { keyword: 'galp', category: 'Transporte' },
    { keyword: 'repsol', category: 'Transporte' },
    { keyword: 'bp', category: 'Transporte' },
    { keyword: 'prio', category: 'Transporte' },
    { keyword: 'cepsa', category: 'Transporte' },
    { keyword: 'cp', category: 'Transporte' },
    { keyword: 'metro', category: 'Transporte' },
    { keyword: 'uber', category: 'Transporte' },
    { keyword: 'bolt', category: 'Transporte' },
    // Casa
    { keyword: 'edp', category: 'Casa' },
    { keyword: 'endesa', category: 'Casa' },
    { keyword: 'goldenergy', category: 'Casa' },
    { keyword: 'iberdrola', category: 'Casa' },
    { keyword: 'meo', category: 'Casa' },
    { keyword: 'nos', category: 'Casa' },
    { keyword: 'vodafone', category: 'Casa' },
    { keyword: 'digi', category: 'Casa' },
    { keyword: 'aguas', category: 'Casa' },
    { keyword: 'ikea', category: 'Casa' },
    { keyword: 'leroy merlin', category: 'Casa' },
    // Saúde
    { keyword: 'farmacia', category: 'Saúde' },
    { keyword: 'wells', category: 'Saúde' },
    { keyword: 'cuf', category: 'Saúde' },
    { keyword: 'lusiadas', category: 'Saúde' },
    { keyword: 'luz saude', category: 'Saúde' },
    // Assinaturas
    { keyword: 'spotify', category: 'Assinaturas' },
    { keyword: 'netflix', category: 'Assinaturas' },
    { keyword: 'google', category: 'Assinaturas' },
    { keyword: 'apple', category: 'Assinaturas' },
    { keyword: 'amazon', category: 'Assinaturas' },
    { keyword: 'openai', category: 'Assinaturas' },
    { keyword: 'claude', category: 'Assinaturas' }
  ];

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
    activeTab: 'resumo',
    selectedYear: now.getFullYear(),
    selectedMonth: now.getMonth(), // 0-indexed
    categoryFilter: null,
    chart: null,
    // Import preview session
    importSession: {
      fileName: '',
      fileType: '',
      rawRows: [],
      headers: [],
      headerRowIndex: 0,
      candidates: []
    }
  };

  // ==================== DOM CACHE ====================
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  // ==================== UTILITIES ====================
  function normalizeText(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function cleanBankDescription(raw) {
    if (!raw) return 'Sem descrição';
    let s = String(raw).trim();
    // Remove common Portuguese bank statement prefixes (Novo Banco / Multibanco / POS)
    s = s
      .replace(/^(compra\s+c\.?\s*deb\.?|compra\s+mb|pag\.?\s*serv\.?|pagamento\s+servicos|tpa|pos|mb\s+way|mbway|deb\.?\s*dir\.?|debito\s+direto|transf\.?\s*sepa|transferencia)\s*[-:/]?\s*/i, '')
      .replace(/\b\d{4}\*+\d{4}\b/g, '')
      .replace(/\bcartao\s*\*?\d+\b/gi, '')
      .replace(/\b\d{2}[/-]\d{2}[/-]\d{2,4}\b/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();

    if (!s) s = String(raw).trim();
    // Format ALL CAPS descriptions nicely while keeping short acronyms
    if (s === s.toUpperCase() && s.length > 4) {
      s = s
        .toLowerCase()
        .replace(/(^|\s)\S/g, (ch) => ch.toUpperCase());
    }
    return s;
  }

  function suggestRuleKeyword(description) {
    const norm = normalizeText(cleanBankDescription(description));
    if (!norm) return '';
    // Trim common trailing location / legal suffixes without breaking interior words
    const trailingNoise = new Set(['lda', 'sa', 'unipessoal', 'portugal', 'lisboa', 'porto', 'coimbra', 'braga', 'faro', 'loja', 'online', 'pt', 'eur']);
    const tokens = norm.split(' ').filter(Boolean);
    while (tokens.length > 1 && (trailingNoise.has(tokens[tokens.length - 1]) || /^\d+$/.test(tokens[tokens.length - 1]))) {
      tokens.pop();
    }
    return tokens.slice(0, 3).join(' ').slice(0, 32).trim();
  }

  function generateTxHash(dateISO, amount, description) {
    const cents = Math.round(Math.abs(Number(amount) || 0) * 100);
    const normDesc = normalizeText(description).slice(0, 64);
    const payload = `${dateISO}|${cents}|${normDesc}`;
    // Deterministic FNV-1a 32-bit hash (fast, zero-dependency)
    let h = 2166136261;
    for (let i = 0; i < payload.length; i++) {
      h ^= payload.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return 'h_' + (h >>> 0).toString(36);
  }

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

  function formatDatePT(isoDate) {
    if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || '';
    const [y, m, d] = isoDate.split('-');
    return `${d}/${m}/${y}`;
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

  function escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  // ==================== RULES ENGINE ====================
  function matchRule(description, rules = state.rules) {
    const normDesc = normalizeText(description);
    if (!normDesc) return null;

    // Sort longer/more specific keywords first (e.g., "uber eats" before "uber")
    const sorted = [...rules].sort((a, b) => b.keyword.length - a.keyword.length);

    for (const rule of sorted) {
      const kw = normalizeText(rule.keyword);
      if (!kw) continue;

      if (kw.length <= 3) {
        // Short keywords (bp, cp, nos, edp, meo) require word boundaries
        const re = new RegExp(`(?:^|\\s)${escapeRegex(kw)}(?:$|\\s)`, 'i');
        if (re.test(normDesc)) return rule.category;
      } else {
        if (normDesc.includes(kw)) return rule.category;
      }
    }
    return null;
  }

  function categorizeDescription(description) {
    return matchRule(description) || PENDING_CATEGORY;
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

      state.rules = savedRules ? JSON.parse(savedRules) : DEFAULT_PT_RULES.map((r) => ({ ...r }));
      state.monthlyGoal = savedGoal ? Math.max(1, Number(savedGoal) || 800) : 800;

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

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEYS.TX, JSON.stringify(state.transactions));
      localStorage.setItem(STORAGE_KEYS.RULES, JSON.stringify(state.rules));
      localStorage.setItem(STORAGE_KEYS.GOAL, String(state.monthlyGoal));
    } catch (err) {
      console.error('Erro ao guardar localStorage:', err);
      showToast('Espaço local cheio. Faça backup JSON nos Ajustes.', 'error');
    }
  }

  // ==================== TOAST NOTIFICATIONS ====================
  function showToast(message, type = 'success', duration = 3600) {
    const container = $('#toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `<span class="toast-dot"></span><span>${escapeHTML(message)}</span>`;
    container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(-6px)';
      toast.style.transition = 'opacity 0.2s ease, transform 0.2s ease';
      setTimeout(() => toast.remove(), 220);
    }, duration);
  }

  // ==================== DATE & NUMBER PARSERS (PT / NOVO BANCO) ====================
  function parseDateFlexible(raw) {
    if (raw === null || raw === undefined || raw === '') return null;

    // Excel serial date number
    if (typeof raw === 'number' && raw > 25000 && raw < 80000) {
      const utcDays = Math.floor(raw - 25569);
      const d = new Date(utcDays * 86400 * 1000);
      if (!isNaN(d.getTime())) {
        const y = d.getUTCFullYear();
        const m = String(d.getUTCMonth() + 1).padStart(2, '0');
        const day = String(d.getUTCDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
      }
    }

    if (raw instanceof Date && !isNaN(raw.getTime())) {
      const y = raw.getFullYear();
      const m = String(raw.getMonth() + 1).padStart(2, '0');
      const day = String(raw.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }

    const s = String(raw).trim();
    // YYYY-MM-DD
    let match = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (match) {
      const [, y, m, d] = match;
      return validateISODate(Number(y), Number(m), Number(d));
    }
    // DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
    match = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
    if (match) {
      let [, d, m, y] = match;
      let year = Number(y);
      if (year < 100) year += 2000;
      return validateISODate(year, Number(m), Number(d));
    }
    return null;
  }

  function validateISODate(y, m, d) {
    if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  function parseEuroNumber(raw) {
    if (typeof raw === 'number' && !isNaN(raw)) return raw;
    if (raw === null || raw === undefined) return NaN;

    let s = String(raw)
      .replace(/[€EUR\s\u00A0]/gi, '')
      .replace(/−/g, '-')
      .trim();

    if (!s) return NaN;

    // Handle trailing minus (e.g. "45,20-")
    let negative = false;
    if (s.endsWith('-')) {
      negative = true;
      s = s.slice(0, -1);
    } else if (s.startsWith('-')) {
      negative = true;
      s = s.slice(1);
    } else if (s.startsWith('(') && s.endsWith(')')) {
      negative = true;
      s = s.slice(1, -1);
    }

    // European format: 1.234,56 -> 1234.56
    if (s.includes(',') && s.includes('.')) {
      if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
        s = s.replace(/\./g, '').replace(',', '.');
      } else {
        s = s.replace(/,/g, '');
      }
    } else if (s.includes(',')) {
      const parts = s.split(',');
      if (parts.length === 2 && parts[1].length <= 2) {
        s = parts[0].replace(/\./g, '') + '.' + parts[1];
      } else {
        s = s.replace(/,/g, '');
      }
    }

    const num = Number(s);
    if (isNaN(num)) return NaN;
    return negative ? -Math.abs(num) : num;
  }

  // ==================== FILE IMPORT ENGINE (CSV / XLSX / PDF) ====================
  async function handleFileUpload(file) {
    if (!file) return;
    const ext = (file.name.split('.').pop() || '').toLowerCase();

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
    }
  }

  async function parseSpreadsheetStatement(file, ext) {
    if (typeof window.XLSX === 'undefined') {
      throw new Error('Biblioteca SheetJS ainda não carregou. Verifique a ligação.');
    }

    const buffer = await file.arrayBuffer();
    let workbook;

    if (ext === 'csv') {
      // Decode UTF-8 or Latin-1 cleanly for Portuguese accented characters
      let text = new TextDecoder('utf-8').decode(buffer);
      if (text.includes('\uFFFD')) {
        text = new TextDecoder('iso-8859-1').decode(buffer);
      }
      // raw: true prevents SheetJS from misreading European decimal commas (-32,45) as US thousands (-3245)
      workbook = window.XLSX.read(text, { type: 'string', raw: true });
    } else {
      workbook = window.XLSX.read(buffer, { type: 'array', cellDates: true });
    }

    const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = window.XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '', raw: true });

    // Remove completely empty rows
    const nonEmpty = rows.filter((r) => Array.isArray(r) && r.some((cell) => String(cell).trim() !== ''));
    if (nonEmpty.length < 2) {
      throw new Error('O ficheiro não contém linhas suficientes.');
    }

    // Auto-detect header row (Novo Banco XLSX/CSV often has account metadata in the first 5-10 rows)
    let headerIdx = 0;
    for (let i = 0; i < Math.min(20, nonEmpty.length); i++) {
      const joined = normalizeText(nonEmpty[i].join(' '));
      if (
        (joined.includes('data') && (joined.includes('desc') || joined.includes('movimento') || joined.includes('montante') || joined.includes('debito') || joined.includes('valor')))
      ) {
        headerIdx = i;
        break;
      }
    }

    const headerRow = nonEmpty[headerIdx].map((h, idx) => String(h || '').trim() || `Coluna ${idx + 1}`);
    const dataRows = nonEmpty.slice(headerIdx + 1);

    state.importSession = {
      fileName: file.name,
      fileType: ext,
      rawRows: dataRows,
      headers: headerRow,
      headerRowIndex: headerIdx,
      candidates: []
    };

    // Guess columns
    const normHeaders = headerRow.map((h) => normalizeText(h));
    let dateCol = normHeaders.findIndex((h) => h.includes('data mov') || h === 'data' || h.includes('data'));
    let descCol = normHeaders.findIndex((h) => h.includes('descritivo') || h.includes('descricao') || h.includes('movimento') || h.includes('estabelecimento'));
    let debitCol = normHeaders.findIndex((h) => h.includes('debito') || h.includes('saida'));
    let amountCol = debitCol !== -1
      ? debitCol
      : normHeaders.findIndex((h) => h.includes('montante') || h.includes('valor') || h.includes('importancia') || h.includes('quantia'));

    if (dateCol === -1) dateCol = 0;
    if (descCol === -1) descCol = Math.min(1, headerRow.length - 1);
    if (amountCol === -1) amountCol = Math.min(2, headerRow.length - 1);

    // Determine default sign mode
    let defaultMode = 'negative';
    if (debitCol !== -1) {
      // Check if debit column has positive numbers
      const sampleNums = dataRows.slice(0, 20).map((r) => parseEuroNumber(r[debitCol])).filter((n) => !isNaN(n) && n !== 0);
      if (sampleNums.length > 0 && sampleNums.every((n) => n > 0)) {
        defaultMode = 'positive';
      }
    } else {
      const sampleNums = dataRows.slice(0, 20).map((r) => parseEuroNumber(r[amountCol])).filter((n) => !isNaN(n) && n !== 0);
      if (sampleNums.length > 0 && !sampleNums.some((n) => n < 0)) {
        defaultMode = 'positive';
      }
    }

    openImportModal(true, { dateCol, descCol, amountCol, mode: defaultMode });
  }

  function rebuildCandidatesFromMapping() {
    const { rawRows } = state.importSession;
    const dateCol = Number($('#map-date').value);
    const descCol = Number($('#map-desc').value);
    const amountCol = Number($('#map-amount').value);
    const mode = $('#map-mode').value;

    const existingHashes = new Set(state.transactions.map((t) => t.hash));
    const batchHashes = new Set();
    const candidates = [];

    for (const row of rawRows) {
      const dateISO = parseDateFlexible(row[dateCol]);
      const rawDesc = String(row[descCol] || '').trim();
      const num = parseEuroNumber(row[amountCol]);

      if (!dateISO || !rawDesc || isNaN(num) || num === 0) continue;

      // Ignore summary/balance lines
      const normRaw = normalizeText(rawDesc);
      if (/^(saldo|transporte|total)/.test(normRaw)) continue;

      if (mode === 'negative' && num > 0) continue;
      if (mode === 'positive' && num < 0) continue;

      const amount = Math.round(Math.abs(num) * 100) / 100;
      const cleanDesc = cleanBankDescription(rawDesc);
      const hash = generateTxHash(dateISO, amount, cleanDesc);
      const isDuplicate = existingHashes.has(hash) || batchHashes.has(hash);
      batchHashes.add(hash);

      const category = categorizeDescription(cleanDesc);
      candidates.push({
        selected: !isDuplicate,
        isDuplicate,
        date: dateISO,
        description: cleanDesc,
        rawDescription: rawDesc,
        amount,
        category,
        hash
      });
    }

    state.importSession.candidates = candidates;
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

    const lines = [];

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const content = await page.getTextContent();

      // Group text items into visual lines by Y coordinate
      const rowsByY = [];
      for (const item of content.items) {
        const str = (item.str || '').trim();
        if (!str) continue;
        const x = item.transform[4];
        const y = item.transform[5];

        let line = rowsByY.find((l) => Math.abs(l.y - y) < 3.2);
        if (!line) {
          line = { y, items: [] };
          rowsByY.push(line);
        }
        line.items.push({ x, str });
      }

      // Sort top-to-bottom (higher Y first in PDF coordinates), then left-to-right
      rowsByY.sort((a, b) => b.y - a.y);
      for (const row of rowsByY) {
        row.items.sort((a, b) => a.x - b.x);
        const text = row.items.map((i) => i.str).join(' ').replace(/\s+/g, ' ').trim();
        if (text) lines.push(text);
      }
    }

    const existingHashes = new Set(state.transactions.map((t) => t.hash));
    const batchHashes = new Set();
    const candidates = [];

    // Pattern for Novo Banco PT and standard Portuguese bank PDFs:
    // Starts with DD/MM/YYYY or DD-MM-YYYY (optionally followed by a second value date)
    const dateStartRegex = /^(\d{2}[/-]\d{2}[/-]\d{2,4})(?:\s+\d{2}[/-]\d{2}[/-]\d{2,4})?\s+(.+)$/;
    // European money tokens: -45,20 | 1.234,56 | 45,20-
    const amountTokenRegex = /(?:-?\d{1,3}(?:\.\d{3})*,\d{2}-?|-?\d+,\d{2}-?)/g;
    const ignoreLineRegex = /(saldo\s+(anterior|final|contabilistico|disponivel)|transporte|total\s+(debitos|creditos)|iban|pagina\s+\d|extrato\s+integrado|novo\s+banco|data\s+mov)/i;

    for (const line of lines) {
      if (ignoreLineRegex.test(normalizeText(line))) continue;

      const m = line.match(dateStartRegex);
      if (!m) continue;

      const dateISO = parseDateFlexible(m[1]);
      if (!dateISO) continue;

      const rest = m[2];
      const moneyMatches = [...rest.matchAll(amountTokenRegex)];
      if (moneyMatches.length === 0) continue;

      // Determine which numeric token is the debit (ignoring trailing running balance)
      let chosenMatch = null;
      let chosenVal = NaN;

      if (moneyMatches.length >= 2) {
        // Typically: [transaction amount, running balance]
        // Prefer an explicitly negative token if present among non-balance tokens
        const candidateMatches = moneyMatches.slice(0, moneyMatches.length - 1);
        const negMatch = candidateMatches.find((tok) => parseEuroNumber(tok[0]) < 0);
        if (negMatch) {
          chosenMatch = negMatch;
          chosenVal = parseEuroNumber(negMatch[0]);
        } else {
          // If no minus sign, check if line looks like a debit/purchase (skip credits like "vencimento", "transf recebida")
          const firstCandidate = candidateMatches[candidateMatches.length - 1];
          const val = parseEuroNumber(firstCandidate[0]);
          const normRest = normalizeText(rest);
          const looksLikeCredit = /(credito|vencimento|ordenado|juros|reembolso|devolucao|transf\s+receb)/.test(normRest);
          if (!looksLikeCredit && val > 0) {
            chosenMatch = firstCandidate;
            chosenVal = -val;
          }
        }
      } else {
        const single = moneyMatches[0];
        const val = parseEuroNumber(single[0]);
        if (val < 0) {
          chosenMatch = single;
          chosenVal = val;
        }
      }

      if (!chosenMatch || isNaN(chosenVal) || chosenVal === 0) continue;

      const rawDesc = rest.slice(0, chosenMatch.index).trim();
      if (!rawDesc || rawDesc.length < 2) continue;

      const amount = Math.round(Math.abs(chosenVal) * 100) / 100;
      const cleanDesc = cleanBankDescription(rawDesc);
      const hash = generateTxHash(dateISO, amount, cleanDesc);
      const isDuplicate = existingHashes.has(hash) || batchHashes.has(hash);
      batchHashes.add(hash);

      candidates.push({
        selected: !isDuplicate,
        isDuplicate,
        date: dateISO,
        description: cleanDesc,
        rawDescription: rawDesc,
        amount,
        category: categorizeDescription(cleanDesc),
        hash
      });
    }

    state.importSession = {
      fileName: file.name,
      fileType: 'pdf',
      rawRows: [],
      headers: [],
      headerRowIndex: 0,
      candidates
    };

    if (candidates.length === 0) {
      showToast('Nenhum débito encontrado no PDF. Experimente exportar o extrato em CSV/XLSX.', 'info', 4800);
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

    const selectedNew = candidates.filter((c) => c.selected && !c.isDuplicate);
    const dupCount = candidates.filter((c) => c.isDuplicate).length;
    const pendingCount = selectedNew.filter((c) => c.category === PENDING_CATEGORY).length;

    $('#import-new-count').textContent = `${selectedNew.length} novos`;
    $('#import-dup-count').textContent = `${dupCount} duplicados`;
    $('#import-pending-count').textContent = `${pendingCount} p/ triagem`;
    $('#btn-confirm-import').disabled = selectedNew.length === 0;

    if (candidates.length === 0) {
      list.innerHTML = `<div class="empty-state" style="padding:20px"><p>Nenhuma transação de débito detetada com este mapeamento. Ajuste as colunas ou o tipo de valores acima.</p></div>`;
      return;
    }

    list.innerHTML = candidates
      .map((c, idx) => {
        const catObj = CATEGORY_MAP[c.category] || CATEGORY_MAP.Outros;
        const badge = c.isDuplicate
          ? `<span class="tx-cat-tag">Duplicado</span>`
          : `<span class="tx-cat-tag ${c.category === PENDING_CATEGORY ? 'pending' : ''}">${catObj.icon} ${escapeHTML(catObj.label)}</span>`;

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
            <div class="preview-val tabular-nums">-${formatEuro(c.amount)}</div>
          </label>
        `;
      })
      .join('');
  }

  function confirmImport() {
    const candidates = state.importSession.candidates;
    const toImport = candidates.filter((c) => c.selected && !c.isDuplicate);
    const dupCount = candidates.filter((c) => c.isDuplicate).length;

    if (toImport.length === 0) {
      closeModal('modal-import');
      showToast(`0 novos gastos importados, ${dupCount} duplicados ignorados.`, 'info');
      return;
    }

    // Remove sample transactions automatically on first real import if user kept them
    const newRecords = toImport.map((c) => ({
      id: generateId(),
      date: c.date,
      description: c.description,
      rawDescription: c.rawDescription,
      amount: c.amount,
      category: c.category,
      hash: c.hash,
      isSample: false
    }));

    state.transactions.push(...newRecords);
    saveState();

    // Jump month view to the most recent imported transaction's month
    const latestDate = toImport.map((c) => c.date).sort().pop();
    if (latestDate) {
      const [y, m] = latestDate.split('-').map(Number);
      state.selectedYear = y;
      state.selectedMonth = m - 1;
      state.categoryFilter = null;
    }

    closeModal('modal-import');
    renderAll();

    showToast(
      `${newRecords.length} novos gastos importados, ${dupCount} duplicados ignorados.`,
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

  function renderResumo() {
    $('#btn-current-month').textContent = `${MONTH_NAMES_PT[state.selectedMonth]} ${state.selectedYear}`;

    // Sample banner visibility
    const hasSamples = state.transactions.some((tx) => tx.isSample);
    $('#sample-banner').classList.toggle('hidden', !hasSamples);

    const monthTxs = getMonthTransactions();
    const total = monthTxs.reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);

    $('#month-total').textContent = formatEuro(total);
    $('#month-tx-count').textContent = `${monthTxs.length} ${monthTxs.length === 1 ? 'gasto' : 'gastos'}`;

    // Goal progress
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

    // Category aggregation for Chart.js
    renderChart(monthTxs, total);

    // Filter bar
    const filterBar = $('#filter-bar');
    if (state.categoryFilter) {
      const catObj = CATEGORY_MAP[state.categoryFilter] || CATEGORY_MAP.Outros;
      $('#filter-category-name').textContent = `${catObj.icon} ${catObj.label}`;
      filterBar.classList.remove('hidden');
    } else {
      filterBar.classList.add('hidden');
    }

    // Filtered transaction list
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
        const catObj = CATEGORY_MAP[tx.category] || CATEGORY_MAP.Outros;
        const isPending = tx.category === PENDING_CATEGORY;
        return `
          <article class="tx-card" data-tx-id="${tx.id}">
            <div class="tx-icon" aria-hidden="true">${catObj.icon}</div>
            <div class="tx-body">
              <div class="tx-desc" title="${escapeHTML(tx.description)}">${escapeHTML(tx.description)}</div>
              <div class="tx-meta">
                <span class="tabular-nums">${formatDatePT(tx.date)}</span>
                <span class="tx-cat-tag ${isPending ? 'pending' : ''}">${escapeHTML(catObj.label)}</span>
              </div>
            </div>
            <div class="tx-right">
              <div class="tx-amount tabular-nums">-${formatEuro(tx.amount)}</div>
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

    // Update center label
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

    // Legend buttons (clickable to filter)
    legendEl.innerHTML = entries
      .slice(0, 5)
      .map((e) => {
        const isActive = state.categoryFilter === e.catId;
        const isDimmed = state.categoryFilter && !isActive;
        return `
          <button type="button" class="legend-item ${isActive ? 'active' : ''} ${isDimmed ? 'dimmed' : ''}" data-filter-cat="${escapeHTML(e.catId)}">
            <span class="legend-left">
              <span class="legend-dot" style="background:${e.meta.color}"></span>
              <span class="legend-name">${escapeHTML(e.meta.label)}</span>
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

    if (state.chart) {
      state.chart.destroy();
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
        animation: { duration: 260 },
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
              label: (ctx) => ` ${formatEuro(ctx.parsed)} (${entries[ctx.dataIndex].pct}%)`
            }
          }
        },
        onClick: (_evt, elements) => {
          if (elements && elements.length > 0) {
            const idx = elements[0].index;
            const clickedCat = entries[idx].catId;
            state.categoryFilter = state.categoryFilter === clickedCat ? null : clickedCat;
            renderResumo();
          }
        }
      }
    });
  }

  // ==================== RENDERING: TRIAGEM (INBOX) ====================
  function renderTriagem() {
    const pending = state.transactions
      .filter((tx) => tx.category === PENDING_CATEGORY)
      .sort((a, b) => (a.date < b.date ? 1 : -1));

    // Update badge on bottom nav
    const badge = $('#nav-triage-badge');
    if (pending.length > 0) {
      badge.textContent = pending.length > 99 ? '99+' : String(pending.length);
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }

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

            <div class="triage-rule-box">
              <label class="checkbox-row">
                <input type="checkbox" class="triage-rule-check" checked />
                <span>Criar regra automática para este estabelecimento</span>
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

    const createRule = cardEl.querySelector('.triage-rule-check')?.checked ?? true;
    const keywordInput = cardEl.querySelector('.triage-keyword-input')?.value || tx.description;
    const cleanKw = normalizeText(keywordInput);

    tx.category = category;
    let cascadedCount = 0;

    if (createRule && cleanKw.length >= 2) {
      addOrUpdateRule(cleanKw, category);
      // Immediately apply rule to any other pending items matching it
      for (const other of state.transactions) {
        if (other.id !== tx.id && other.category === PENDING_CATEGORY) {
          const matched = matchRule(other.description, [{ keyword: cleanKw, category }]);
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

    const header = ['Data', 'Descrição', 'Categoria', 'Valor (EUR)'];
    const sorted = [...state.transactions].sort((a, b) => (a.date < b.date ? 1 : -1));
    const lines = [header.join(';')];

    for (const tx of sorted) {
      const safeDesc = `"${String(tx.description || '').replace(/"/g, '""')}"`;
      const catLabel = (CATEGORY_MAP[tx.category] || CATEGORY_MAP.Outros).label;
      const euroVal = (-Math.abs(Number(tx.amount) || 0)).toFixed(2).replace('.', ',');
      lines.push([formatDatePT(tx.date), safeDesc, catLabel, euroVal].join(';'));
    }

    // UTF-8 with BOM for Portuguese Excel compatibility
    const csvContent = '\uFEFF' + lines.join('\r\n');
    downloadBlob(
      new Blob([csvContent], { type: 'text/csv;charset=utf-8;' }),
      `extratolimpo-${todayISO()}.csv`
    );
    showToast('CSV exportado com sucesso!', 'success');
  }

  function exportBackupJSON() {
    const payload = {
      app: 'ExtratoLimpo',
      version: 1,
      exportedAt: new Date().toISOString(),
      monthlyGoal: state.monthlyGoal,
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
      if (!Array.isArray(data.transactions) || !Array.isArray(data.rules)) {
        throw new Error('Estrutura de backup inválida.');
      }
      state.transactions = data.transactions;
      state.rules = data.rules;
      if (data.monthlyGoal) state.monthlyGoal = Number(data.monthlyGoal) || 800;
      saveState();
      renderAll();
      showToast(`Backup restaurado (${state.transactions.length} lançamentos).`, 'success');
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
  function openModal(id) {
    $(`#${id}`).classList.remove('hidden');
  }

  function closeModal(id) {
    $(`#${id}`).classList.add('hidden');
  }

  function openTransactionModal(tx = null) {
    if (tx) {
      $('#modal-tx-title').textContent = 'Editar Lançamento';
      $('#tx-id').value = tx.id;
      $('#tx-amount').value = Number(tx.amount).toFixed(2);
      $('#tx-description').value = tx.description;
      $('#tx-date').value = tx.date;
      $('#tx-category').value = CATEGORY_MAP[tx.category] && tx.category !== PENDING_CATEGORY ? tx.category : 'Outros';
    } else {
      $('#modal-tx-title').textContent = 'Novo Gasto Manual';
      $('#tx-id').value = '';
      $('#tx-amount').value = '';
      $('#tx-description').value = '';
      $('#tx-date').value = todayISO();
      $('#tx-category').value = 'Alimentação';
    }
    openModal('modal-transaction');
    setTimeout(() => $('#tx-amount').focus(), 60);
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    $$('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${tabName}`));
    $$('.nav-item').forEach((btn) => {
      const active = btn.dataset.tab === tabName;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    // Show month bar & FAB primarily on Resumo
    $('#month-bar').classList.toggle('hidden', tabName !== 'resumo');
    $('#fab-add').classList.toggle('hidden', tabName !== 'resumo');
  }

  function populateCategorySelects() {
    const html = CATEGORIES.map(
      (c) => `<option value="${c.id}">${c.icon} ${c.label}</option>`
    ).join('');
    $('#tx-category').innerHTML = html;
    $('#rule-category-select').innerHTML = html;
  }

  function renderAll() {
    renderResumo();
    renderTriagem();
    renderAjustes();
  }

  // ==================== EVENT LISTENERS ====================
  function bindEvents() {
    // Bottom Navigation
    $$('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // Month Selector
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

    // Import Statement Button
    $('#btn-import-trigger').addEventListener('click', () => {
      $('#file-import-input').value = '';
      $('#file-import-input').click();
    });

    $('#file-import-input').addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) handleFileUpload(file);
    });

    // Column Mapping live updates
    ['#map-date', '#map-desc', '#map-amount', '#map-mode'].forEach((sel) => {
      $(sel).addEventListener('change', rebuildCandidatesFromMapping);
    });

    // Import Preview checkboxes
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

    // Clear Sample Data
    $('#btn-clear-samples').addEventListener('click', () => {
      state.transactions = state.transactions.filter((tx) => !tx.isSample);
      saveState();
      renderAll();
      showToast('Lançamentos de exemplo removidos.', 'info');
    });

    // Chart Legend click to filter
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

    // Transaction List Edit / Delete
    $('#tx-list').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const id = btn.dataset.id;
      const action = btn.dataset.action;

      if (action === 'edit') {
        const tx = state.transactions.find((t) => t.id === id);
        if (tx) openTransactionModal(tx);
      } else if (action === 'delete') {
        state.transactions = state.transactions.filter((t) => t.id !== id);
        saveState();
        renderAll();
        showToast('Lançamento excluído.', 'info');
      }
    });

    // FAB Manual Entry
    $('#fab-add').addEventListener('click', () => openTransactionModal(null));

    // Save Transaction Form
    $('#form-transaction').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = $('#tx-id').value;
      const amount = Math.round(Math.abs(Number($('#tx-amount').value)) * 100) / 100;
      const description = $('#tx-description').value.trim();
      const date = $('#tx-date').value;
      const category = $('#tx-category').value;

      if (!amount || !description || !date) {
        showToast('Preencha todos os campos.', 'error');
        return;
      }

      if (id) {
        const existing = state.transactions.find((t) => t.id === id);
        if (existing) {
          existing.amount = amount;
          existing.description = description;
          existing.date = date;
          existing.category = category;
          existing.hash = generateTxHash(date, amount, description);
        }
        showToast('Lançamento atualizado.', 'success');
      } else {
        const newTx = {
          id: generateId(),
          date,
          description,
          rawDescription: description,
          amount,
          category,
          hash: generateTxHash(date, amount, description),
          isSample: false
        };
        state.transactions.push(newTx);

        // Switch to that transaction's month so user sees it immediately
        const [y, m] = date.split('-').map(Number);
        state.selectedYear = y;
        state.selectedMonth = m - 1;
        showToast('Gasto manual adicionado.', 'success');
      }

      saveState();
      closeModal('modal-transaction');
      renderAll();
    });

    // Edit Monthly Goal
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

    // Triagem category chip clicks
    $('#triage-list').addEventListener('click', (e) => {
      const chip = e.target.closest('[data-triage-tx]');
      if (!chip) return;
      const txId = chip.dataset.triageTx;
      const cat = chip.dataset.triageCat;
      const card = chip.closest('.triage-card');
      handleTriageCategorize(txId, cat, card);
    });

    // Settings: Add Rule
    $('#form-add-rule').addEventListener('submit', (e) => {
      e.preventDefault();
      const kw = $('#rule-keyword-input').value.trim();
      const cat = $('#rule-category-select').value;
      if (!kw) return;

      addOrUpdateRule(kw, cat);
      // Apply immediately to pending items
      let updated = 0;
      for (const tx of state.transactions) {
        if (tx.category === PENDING_CATEGORY && matchRule(tx.description, [{ keyword: kw, category: cat }])) {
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

    // Settings: Search & Delete Rule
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

    // Settings: Reset PT Default Rules
    $('#btn-reset-rules').addEventListener('click', () => {
      if (!confirm('Repor todas as regras padrão de Portugal?')) return;
      state.rules = DEFAULT_PT_RULES.map((r) => ({ ...r }));
      saveState();
      renderAjustes();
      showToast('Regras padrão de Portugal repostas.', 'success');
    });

    // Settings: Export / Backup / Import / Clear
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
      if (!confirm('Tem a certeza que deseja apagar todos os lançamentos? As suas regras serão mantidas.')) return;
      state.transactions = [];
      state.categoryFilter = null;
      saveState();
      renderAll();
      showToast('Todos os lançamentos foram apagados.', 'info');
    });

    // Modal Close Handlers (button + backdrop + Escape)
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
        $$('.modal-overlay:not(.hidden)').forEach((m) => m.classList.add('hidden'));
      }
    });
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
    registerServiceWorker();
  });
})();
