/* ==========================================================================
   ExtratoLimpo — Pure Core Engine (Browser + Node.js UMD)
   Zero dependencies: parsers, deduplication, categorization rules, CSV builder
   ========================================================================== */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ExtratoEngine = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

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
  const INCOME_CATEGORY = 'Entradas';

  const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));
  CATEGORY_MAP[PENDING_CATEGORY] = {
    id: PENDING_CATEGORY,
    label: 'Outros/Pendente',
    icon: '⏳',
    color: '#F59E0B'
  };
  CATEGORY_MAP[INCOME_CATEGORY] = {
    id: INCOME_CATEGORY,
    label: 'Entradas',
    icon: '💰',
    color: '#10B981'
  };

  function computeAccountPosition(account) {
    const creditLimit = Math.max(0, Number(account?.creditLimit) || 0);
    const accountingBalance = Number(account?.accountingBalance) || 0;
    const pendingHolds = Math.max(0, Number(account?.pendingHolds) || 0);
    const round2 = (v) => Math.round(v * 100) / 100;

    // Novo Banco formula:
    // Saldo Disponível = Saldo Contabilístico - Saldo Cativo
    // Saldo Autorizado = Limite de Crédito + Saldo Contabilístico - Saldo Cativo
    const availableBalance = round2(accountingBalance - pendingHolds);
    const authorizedBalance = round2(creditLimit + accountingBalance - pendingHolds);
    const owedToBank = availableBalance < 0 ? round2(Math.abs(availableBalance)) : 0;
    const limitUsedPct = creditLimit > 0 ? Math.min(100, Math.round((owedToBank / creditLimit) * 100)) : 0;

    return {
      creditLimit: round2(creditLimit),
      accountingBalance: round2(accountingBalance),
      pendingHolds: round2(pendingHolds),
      availableBalance,
      authorizedBalance,
      owedToBank,
      limitUsedPct
    };
  }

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

  function normalizeText(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function escapeRegex(str) {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function cleanBankDescription(raw) {
    if (!raw) return 'Sem descrição';
    let s = String(raw).trim();
    // Remove common Portuguese bank / Novo Banco statement prefixes & masked card numbers
    s = s
      .replace(/^(compra\s+(?:mb\s*way|mbway|mb|c\.?\s*deb\.?)\s+cart[aã]o\s*\*+\s*\d+\*?|compra\s+cart[aã]o\s*\*+\s*\d+\*?|compra\s+c\.?\s*deb\.?|compra\s+mb|pag\.?\s*serv\.?|pagamento\s+servi[cç]os|cobran[cç]a\s+sdd|tpa|pos|mb\s+way|mbway|deb\.?\s*dir\.?|d[eé]bito\s+direto|transf\.?\s*sepa)\s*[-:/]?\s*/i, '')
      .replace(/\bcart[aã]o\s*\*+\s*\d+\*?/gi, '')
      .replace(/\b\d{4}\*+\d{4}\b/g, '')
      .replace(/\*+\s*\d+\*/g, '')
      .replace(/\badc\s+\d+\b/gi, '')
      .replace(/\b\d{2}[/-]\d{2}[/-]\d{2,4}\b/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();

    if (!s) s = String(raw).trim();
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
    const trailingNoise = new Set([
      'lda', 'sa', 'unipessoal', 'portugal', 'lisboa', 'porto',
      'coimbra', 'braga', 'faro', 'loja', 'online', 'pt', 'eur'
    ]);
    const tokens = norm.split(' ').filter(Boolean);
    while (
      tokens.length > 1 &&
      (trailingNoise.has(tokens[tokens.length - 1]) || /^\d+$/.test(tokens[tokens.length - 1]))
    ) {
      tokens.pop();
    }
    return tokens.slice(0, 3).join(' ').slice(0, 32).trim();
  }

  function generateTxHash(dateISO, amount, description, occurrence = 1) {
    const cents = Math.round(Math.abs(Number(amount) || 0) * 100);
    const normDesc = normalizeText(description).slice(0, 64);
    const suffix = occurrence > 1 ? `|#${occurrence}` : '';
    const payload = `${dateISO}|${cents}|${normDesc}${suffix}`;
    let h = 2166136261;
    for (let i = 0; i < payload.length; i++) {
      h ^= payload.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return 'h_' + (h >>> 0).toString(36);
  }

  function formatDatePT(isoDate) {
    if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || '';
    const [y, m, d] = isoDate.split('-');
    return `${d}/${m}/${y}`;
  }

  function validateISODate(y, m, d) {
    if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
    const probe = new Date(Date.UTC(y, m - 1, d));
    if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) {
      return null;
    }
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  function parseDateFlexible(raw) {
    if (raw === null || raw === undefined || raw === '') return null;

    if (typeof raw === 'number' && raw > 25000 && raw < 80000) {
      const utcDays = Math.floor(raw - 25569);
      const d = new Date(utcDays * 86400 * 1000);
      if (!isNaN(d.getTime())) {
        return validateISODate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
      }
    }

    if (raw instanceof Date && !isNaN(raw.getTime())) {
      return validateISODate(raw.getFullYear(), raw.getMonth() + 1, raw.getDate());
    }

    const s = String(raw).trim();
    let match = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (match) {
      const [, y, m, d] = match;
      return validateISODate(Number(y), Number(m), Number(d));
    }

    match = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
    if (match) {
      const [, d, m, y] = match;
      let year = Number(y);
      if (year < 100) year += 2000;
      return validateISODate(year, Number(m), Number(d));
    }

    return null;
  }

  function parseEuroNumber(raw) {
    if (typeof raw === 'number' && !isNaN(raw)) return raw;
    if (raw === null || raw === undefined) return NaN;

    let s = String(raw)
      .replace(/[€EUR\s\u00A0]/gi, '')
      .replace(/−/g, '-')
      .trim();

    if (!s) return NaN;

    let negative = false;
    if (s.endsWith('-')) {
      negative = true;
      s = s.slice(0, -1);
    } else if (s.startsWith('-')) {
      negative = true;
      s = s.slice(1);
    } else if (s.startsWith('+')) {
      s = s.slice(1);
    } else if (s.startsWith('(') && s.endsWith(')')) {
      negative = true;
      s = s.slice(1, -1);
    }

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

  function matchRule(description, rules) {
    const normDesc = normalizeText(description);
    if (!normDesc || !Array.isArray(rules)) return null;

    const sorted = [...rules].sort((a, b) => b.keyword.length - a.keyword.length);

    for (const rule of sorted) {
      const kw = normalizeText(rule.keyword);
      if (!kw) continue;

      if (kw.length <= 3) {
        const re = new RegExp(`(?:^|\\s)${escapeRegex(kw)}(?:$|\\s)`, 'i');
        if (re.test(normDesc)) return rule.category;
      } else if (normDesc.includes(kw)) {
        return rule.category;
      }
    }
    return null;
  }

  function categorizeDescription(description, rules) {
    return matchRule(description, rules) || PENDING_CATEGORY;
  }

  function detectSpreadsheetMapping(nonEmptyRows) {
    let headerIdx = 0;
    for (let i = 0; i < Math.min(20, nonEmptyRows.length); i++) {
      const joined = normalizeText(nonEmptyRows[i].join(' '));
      if (
        joined.includes('data') &&
        (joined.includes('desc') ||
          joined.includes('movimento') ||
          joined.includes('montante') ||
          joined.includes('debito') ||
          joined.includes('credito') ||
          joined.includes('saldo'))
      ) {
        headerIdx = i;
        break;
      }
    }

    const headers = nonEmptyRows[headerIdx].map(
      (h, idx) => String(h || '').trim() || `Coluna ${idx + 1}`
    );
    const dataRows = nonEmptyRows.slice(headerIdx + 1);
    const normHeaders = headers.map((h) => normalizeText(h));

    // Prefer Data Valor (actual purchase date), fallback to Data Operação / Data Mov. / Data
    let dateCol = normHeaders.findIndex((h) => h.includes('data valor'));
    if (dateCol === -1) {
      dateCol = normHeaders.findIndex(
        (h) => h.includes('data oper') || h.includes('data mov') || h === 'data' || h.includes('data')
      );
    }

    let descCol = normHeaders.findIndex(
      (h) =>
        h.includes('descritivo') ||
        h.includes('descricao') ||
        h.includes('descri') ||
        h.includes('movimento') ||
        h.includes('estabelecimento')
    );

    const debitCol = normHeaders.findIndex(
      (h) => !h.includes('data') && (h.includes('debito') || h.includes('saida'))
    );
    const creditCol = normHeaders.findIndex(
      (h) => !h.includes('data') && (h.includes('credito') || h.includes('entrada'))
    );

    // Never match "Data Valor" as an amount column!
    let amountCol =
      debitCol !== -1
        ? debitCol
        : normHeaders.findIndex(
            (h) =>
              !h.includes('data') &&
              !h.includes('saldo') &&
              (h.includes('montante') ||
                h.includes('valor') ||
                h.includes('importancia') ||
                h.includes('quantia'))
          );

    if (dateCol === -1) dateCol = 0;
    if (descCol === -1) descCol = Math.min(2, headers.length - 1);
    if (amountCol === -1) amountCol = Math.min(3, headers.length - 1);

    let mode = 'negative';
    const sampleNums = dataRows
      .slice(0, 20)
      .map((r) => parseEuroNumber(r[amountCol]))
      .filter((n) => !isNaN(n) && n !== 0);

    if (debitCol !== -1) {
      if (sampleNums.length > 0 && sampleNums.every((n) => n > 0)) {
        mode = 'positive';
      }
    } else if (sampleNums.length > 0 && !sampleNums.some((n) => n < 0)) {
      mode = 'positive';
    }

    return { headerIdx, headers, dataRows, dateCol, descCol, amountCol, creditCol, mode };
  }

  function extractSpreadsheetMeta(nonEmptyRows, headerIdx) {
    const meta = {
      accountingBalance: null,
      availableBalance: null,
      authorizedBalance: null,
      creditLimit: null,
      pendingHolds: null,
      pdfTotalDebits: null,
      pdfTotalCredits: null,
      extractedDebits: 0,
      extractedCredits: 0
    };

    const topRows = nonEmptyRows.slice(0, Math.max(0, headerIdx));
    for (const row of topRows) {
      if (!Array.isArray(row) || row.length < 2) continue;
      const label = normalizeText(row[0]);
      // Find first numeric value in remaining cells of the metadata row
      let val = NaN;
      for (let i = 1; i < row.length; i++) {
        const parsed = parseEuroNumber(row[i]);
        if (!isNaN(parsed)) {
          val = parsed;
          break;
        }
      }
      if (isNaN(val)) continue;

      if (label.includes('contabilistico')) meta.accountingBalance = Math.round(val * 100) / 100;
      else if (label.includes('cativo')) meta.pendingHolds = Math.round(Math.abs(val) * 100) / 100;
      else if (label.includes('disponivel')) meta.availableBalance = Math.round(val * 100) / 100;
      else if (label.includes('autorizado')) meta.authorizedBalance = Math.round(val * 100) / 100;
      else if (label.includes('limite')) meta.creditLimit = Math.round(Math.abs(val) * 100) / 100;
    }

    // Derive Limite de Crédito when Autorizado and Disponível are both present (e.g. 534.84 - (-1365.16) = 1900.00)
    if (meta.creditLimit === null && meta.authorizedBalance !== null && meta.availableBalance !== null) {
      const derived = Math.round((meta.authorizedBalance - meta.availableBalance) * 100) / 100;
      if (derived >= 0) meta.creditLimit = derived;
    }

    // Derive Cativo if missing but Contabilístico & Disponível are present
    if (meta.pendingHolds === null && meta.accountingBalance !== null && meta.availableBalance !== null) {
      const holds = Math.round((meta.accountingBalance - meta.availableBalance) * 100) / 100;
      meta.pendingHolds = holds > 0 ? holds : 0;
    }

    const hasAny =
      meta.accountingBalance !== null ||
      meta.pendingHolds !== null ||
      meta.creditLimit !== null;
    return hasAny ? meta : null;
  }

  function finalizeCandidate(rawEntry, rules, existingHashes, batchCounts) {
    const type = rawEntry.type === 'credit' ? 'credit' : 'debit';
    const cleanDesc = cleanBankDescription(rawEntry.rawDescription);
    const baseKey = `${type}|${rawEntry.date}|${Math.round(rawEntry.amount * 100)}|${normalizeText(cleanDesc).slice(0, 64)}`;
    const occ = (batchCounts.get(baseKey) || 0) + 1;
    batchCounts.set(baseKey, occ);

    // Keep debit hashes backward-compatible with v1-v6; prefix credit hashes
    const hashSeedDesc = type === 'credit' ? `cr:${cleanDesc}` : cleanDesc;
    const hash = generateTxHash(rawEntry.date, rawEntry.amount, hashSeedDesc, occ);
    const isDuplicate = existingHashes.has(hash);

    return {
      selected: !isDuplicate,
      isDuplicate,
      type,
      date: rawEntry.date,
      description: cleanDesc,
      rawDescription: rawEntry.rawDescription.trim(),
      amount: rawEntry.amount,
      category: type === 'credit' ? INCOME_CATEGORY : categorizeDescription(cleanDesc, rules),
      hash
    };
  }

  function extractSpreadsheetCandidates(rawRows, mapping, rules, existingHashesSet) {
    const { dateCol, descCol, amountCol, creditCol, mode } = mapping;
    const hasCreditCol = typeof creditCol === 'number' && creditCol >= 0 && creditCol !== amountCol;
    const existingHashes = existingHashesSet || new Set();
    const batchCounts = new Map();
    const candidates = [];

    for (const row of rawRows) {
      const dateISO = parseDateFlexible(row[dateCol]);
      const rawDesc = String(row[descCol] || '').trim();
      if (!dateISO || !rawDesc) continue;

      const normRaw = normalizeText(rawDesc);
      if (/^(saldo|transporte|total)/.test(normRaw)) continue;

      const num = parseEuroNumber(row[amountCol]);
      if (!isNaN(num) && num !== 0) {
        if (mode === 'negative' && num > 0) {
          // Skip positive values in negative-only debit mode (unless captured by creditCol below)
        } else if (mode === 'positive' && num < 0) {
          // Skip negative values in positive-only debit mode
        } else {
          const amount = Math.round(Math.abs(num) * 100) / 100;
          candidates.push(
            finalizeCandidate(
              { type: 'debit', date: dateISO, amount, rawDescription: rawDesc },
              rules,
              existingHashes,
              batchCounts
            )
          );
          continue;
        }
      }

      if (hasCreditCol) {
        const cNum = parseEuroNumber(row[creditCol]);
        if (!isNaN(cNum) && cNum > 0) {
          const amount = Math.round(Math.abs(cNum) * 100) / 100;
          candidates.push(
            finalizeCandidate(
              { type: 'credit', date: dateISO, amount, rawDescription: rawDesc },
              rules,
              existingHashes,
              batchCounts
            )
          );
        }
      }
    }

    return candidates;
  }

  const PDF_DATE_START_RE = /^(\d{2}[./-]\d{2}[./-]\d{2,4})(?:\s+(\d{2}[./-]\d{2}[./-]\d{2,4}))?\s+(.+)$/;
  const PDF_AMOUNT_TOKEN_RE = /(?:[+-]\s*)?(?:\d{1,3}(?:[.\s]\d{3})*,\d{2}-?|\d+,\d{2}-?)/g;
  const PDF_BALANCE_LINE_RE = /(saldo\s+(anterior|final|contabilistico|disponivel|autorizado|cativo)|limite\s+de\s+credito|a\s+transportar|transporte\s+de\s+saldo)/i;
  const PDF_IGNORE_LINE_RE = /(saldo\s+(anterior|final|contabilistico|disponivel|autorizado|cativo)|limite\s+de\s+credito|a\s+transportar|total\s+(debitos|creditos|em\s+euros)?\b|^total\b|iban|pagina\s+\d|extrato\s+integrado|o\s+novo\s+banco|groupe\s+bpce|sede\s+campus|capital\s+social|numero\s+unico|swift\s+address|data\s+mov|data\s+valor|movimentos\s+de\s+conta|movimentos\s+eur|resumo\s+de\s+conta|posicao\s+financeira|detalhe\s+do\s+patrimonio|depositos\s+a\s+ordem|depositos\s+poupanca|^seguros$|informacoes\s+importantes|perfil\s+de\s+investidor|conta\s+\d+%|processado\s+por\s+computador|extn)/i;
  const PDF_CREDIT_HINT_RE = /(estorno|trf\s+cred|credito|vencimento|ordenado|juros|reembolso|devolucao|transf\s+receb|transferencia\s+imediata\s+cartao\s+visa)/;

  function normalizePDFStr(str) {
    return String(str || '')
      .replace(/[\u2010-\u2015\u2212]/g, '-')
      .replace(/[\u00A0\u202F\u2007]/g, ' ')
      .trim();
  }

  function mergeSplitSignItems(sortedItems) {
    const merged = [];
    for (let i = 0; i < sortedItems.length; i++) {
      const cur = sortedItems[i];
      const next = sortedItems[i + 1];
      if ((cur.str === '-' || cur.str === '+') && next && /^\d/.test(next.str)) {
        merged.push({ x: cur.x, str: `${cur.str} ${next.str}` });
        i++;
      } else {
        merged.push(cur);
      }
    }
    return merged;
  }

  function runPDFPassWithTolerance(pages, rules, existingHashes, yTol) {
    const batchCounts = new Map();
    const rawEntries = [];

    const statementMeta = {
      accountingBalance: null,
      availableBalance: null,
      authorizedBalance: null,
      creditLimit: null,
      pendingHolds: null,
      pdfTotalDebits: null,
      pdfTotalCredits: null,
      extractedDebits: 0,
      extractedCredits: 0
    };

    let colBounds = null; // { descX, debitX, creditX, saldoX }
    let inNonMovementsSection = false;
    let inSecondaryEmptyAccount = false;
    let prevSaldo = null;

    for (const pageItems of pages) {
      if (!Array.isArray(pageItems) || pageItems.length === 0) continue;

      const rowsByY = [];
      for (const item of pageItems) {
        const str = normalizePDFStr(item.str);
        if (!str) continue;
        if (/^(processado por computador|dn-digital|extn\d+)/i.test(str)) continue;

        let row = rowsByY.find((r) => Math.abs(r.y - item.y) < yTol);
        if (!row) {
          row = { y: item.y, items: [] };
          rowsByY.push(row);
        }
        row.items.push({ x: item.x, str });
      }

      rowsByY.sort((a, b) => b.y - a.y);

      let currentEntry = null;
      let lastEntryY = null;

      for (const row of rowsByY) {
        row.items.sort((a, b) => a.x - b.x);
        const mergedItems = mergeSplitSignItems(row.items);
        const lineText = mergedItems.map((i) => i.str).join(' ').replace(/\s+/g, ' ').trim();
        if (!lineText) continue;

        const normLine = normalizeText(lineText);

        // Track major sections in Novo Banco PDFs
        if (normLine.includes('movimentos de conta') || normLine.includes('movimentos eur') || normLine.includes('resumo de conta')) {
          inNonMovementsSection = false;
          inSecondaryEmptyAccount = false;
          currentEntry = null;
          continue;
        }
        if (
          normLine.includes('detalhe do patrimonio') ||
          normLine.includes('posicao financeira') ||
          normLine === 'seguros' ||
          normLine.includes('informacoes importantes')
        ) {
          inNonMovementsSection = true;
          currentEntry = null;
          continue;
        }

        // Detect secondary savings/poupança account block (e.g. "CONTA 100% DUPLA VANTAGEM PP")
        if (/conta\s+.*\bpp\b/i.test(normLine)) {
          inSecondaryEmptyAccount = true;
          currentEntry = null;
          continue;
        }

        // Detect table header row for both Extrato Integrado (Descritivo/Débito/Crédito/Saldo)
        // and Movimentos - EUR (Descrição/Movimento/Saldo Controlo)
        if (
          (normLine.includes('descritivo') || normLine.includes('descricao')) &&
          (normLine.includes('debito') || normLine.includes('montante') || normLine.includes('movimento')) &&
          normLine.includes('saldo')
        ) {
          const findX = (kw) => {
            const found = mergedItems.find((i) => normalizeText(i.str).includes(kw));
            return found ? found.x : null;
          };
          const descX = findX('descritivo') ?? findX('descricao');
          const debitX = findX('debito') ?? findX('montante') ?? findX('movimento');
          const creditX = findX('credito');
          const saldoX = findX('saldo');
          if (debitX !== null && saldoX !== null) {
            colBounds = {
              descX: descX ?? 80,
              debitX,
              creditX,
              saldoX
            };
          }
          inNonMovementsSection = false;
          currentEntry = null;
          continue;
        }

        if (inNonMovementsSection) continue;

        // Capture official Novo Banco summary balances & TOTAL (for primary checking account only)
        if (!inSecondaryEmptyAccount) {
          if (/^total\b/.test(normLine)) {
            const mTotals = [...lineText.matchAll(PDF_AMOUNT_TOKEN_RE)];
            if (mTotals.length >= 2 && statementMeta.pdfTotalDebits === null) {
              const dVal = Math.abs(parseEuroNumber(mTotals[0][0]));
              const cVal = Math.abs(parseEuroNumber(mTotals[1][0]));
              if (!isNaN(dVal)) statementMeta.pdfTotalDebits = Math.round(dVal * 100) / 100;
              if (!isNaN(cVal)) statementMeta.pdfTotalCredits = Math.round(cVal * 100) / 100;
            }
            currentEntry = null;
            continue;
          }
          if (normLine.includes('saldo contabilistico') && statementMeta.accountingBalance === null) {
            const mVal = [...lineText.matchAll(PDF_AMOUNT_TOKEN_RE)];
            if (mVal.length > 0) statementMeta.accountingBalance = parseEuroNumber(mVal[mVal.length - 1][0]);
            currentEntry = null;
            continue;
          }
          if (normLine.includes('saldo cativo') && statementMeta.pendingHolds === null) {
            const mVal = [...lineText.matchAll(PDF_AMOUNT_TOKEN_RE)];
            if (mVal.length > 0) statementMeta.pendingHolds = Math.abs(parseEuroNumber(mVal[mVal.length - 1][0]));
            currentEntry = null;
            continue;
          }
          if (normLine.includes('saldo disponivel') && statementMeta.availableBalance === null) {
            const mVal = [...lineText.matchAll(PDF_AMOUNT_TOKEN_RE)];
            if (mVal.length > 0) statementMeta.availableBalance = parseEuroNumber(mVal[mVal.length - 1][0]);
            currentEntry = null;
            continue;
          }
          if (normLine.includes('saldo autorizado') && statementMeta.authorizedBalance === null) {
            const mVal = [...lineText.matchAll(PDF_AMOUNT_TOKEN_RE)];
            if (mVal.length > 0) statementMeta.authorizedBalance = parseEuroNumber(mVal[mVal.length - 1][0]);
            currentEntry = null;
            continue;
          }
          if (normLine.includes('limite de credito') && statementMeta.creditLimit === null) {
            const mVal = [...lineText.matchAll(PDF_AMOUNT_TOKEN_RE)];
            if (mVal.length > 0) statementMeta.creditLimit = Math.abs(parseEuroNumber(mVal[mVal.length - 1][0]));
            currentEntry = null;
            continue;
          }
        }

        // Capture SALDO ANTERIOR to seed prevSaldo for delta verification
        if (normLine.includes('saldo anterior')) {
          const mSaldo = [...lineText.matchAll(PDF_AMOUNT_TOKEN_RE)];
          if (mSaldo.length > 0) {
            prevSaldo = parseEuroNumber(mSaldo[mSaldo.length - 1][0]);
          }
          currentEntry = null;
          continue;
        }

        // Check if this row starts a new transaction (leading date) BEFORE section keyword ignores
        const dateMatch = lineText.match(PDF_DATE_START_RE);
        if (dateMatch) {
          if (PDF_BALANCE_LINE_RE.test(normLine)) {
            currentEntry = null;
            continue;
          }

          const dateISO = parseDateFlexible(dateMatch[2] || dateMatch[1]) || parseDateFlexible(dateMatch[1]);
          if (!dateISO) {
            currentEntry = null;
            continue;
          }

          const moneyItems = [];
          for (const it of mergedItems) {
            const matches = [...it.str.matchAll(PDF_AMOUNT_TOKEN_RE)];
            for (const tok of matches) {
              const rawTok = tok[0].trim();
              const val = parseEuroNumber(rawTok);
              if (!isNaN(val)) {
                const approxX = it.x + tok.index * 4.5;
                moneyItems.push({
                  x: approxX,
                  rawX: it.x,
                  str: rawTok,
                  hasExplicitPlus: rawTok.startsWith('+'),
                  hasExplicitMinus: rawTok.startsWith('-') || rawTok.endsWith('-'),
                  val
                });
              }
            }
          }

          if (moneyItems.length === 0) {
            currentEntry = null;
            continue;
          }

          let amountVal = null;
          let entryType = 'debit';
          let currSaldo = null;

          if (moneyItems.length >= 2) {
            currSaldo = moneyItems[moneyItems.length - 1].val;
            const candidate = moneyItems[moneyItems.length - 2];
            amountVal = Math.abs(candidate.val);

            // 1) Explicit +/- sign (used in Novo Banco "Movimentos - EUR" PDFs: "- 11,13 €" / "+ 31,00 €")
            if (candidate.hasExplicitMinus) {
              entryType = 'debit';
            } else if (candidate.hasExplicitPlus) {
              entryType = 'credit';
            } else {
              // 2) Mathematical oracle for unsigned Extrato Integrado: compare previous Saldo vs current Saldo
              let decidedBySaldo = false;
              if (prevSaldo !== null && currSaldo !== null) {
                const diffCents = Math.round((prevSaldo - currSaldo) * 100);
                const amtCents = Math.round(amountVal * 100);
                if (amtCents > 0 && Math.abs(diffCents - amtCents) <= 2) {
                  entryType = 'debit';
                  decidedBySaldo = true;
                } else if (amtCents > 0 && Math.abs(diffCents + amtCents) <= 2) {
                  entryType = 'credit';
                  decidedBySaldo = true;
                }
              }

              // 3) Secondary oracle: X-coordinate column geometry (Débito | Crédito | Saldo)
              if (!decidedBySaldo) {
                if (colBounds && colBounds.creditX !== null) {
                  const debitCreditMid = (colBounds.debitX + colBounds.creditX) / 2;
                  const creditSaldoMid = (colBounds.creditX + colBounds.saldoX) / 2;
                  entryType =
                    candidate.x >= debitCreditMid && candidate.x < creditSaldoMid
                      ? 'credit'
                      : 'debit';
                } else if (PDF_CREDIT_HINT_RE.test(normLine)) {
                  entryType = 'credit';
                } else {
                  entryType = 'debit';
                }
              }
            }
          } else {
            const single = moneyItems[0];
            amountVal = Math.abs(single.val);
            entryType = single.hasExplicitPlus ? 'credit' : single.val < 0 ? 'debit' : 'credit';
          }

          if (currSaldo !== null) {
            prevSaldo = currSaldo;
          }

          if (!amountVal || amountVal === 0) {
            currentEntry = null;
            continue;
          }

          const rest = dateMatch[3];
          const restMoney = [...rest.matchAll(PDF_AMOUNT_TOKEN_RE)];
          let rawDesc = rest.trim();
          if (restMoney.length >= 2) {
            rawDesc = rest.slice(0, restMoney[restMoney.length - 2].index).trim();
          } else if (restMoney.length === 1) {
            rawDesc = rest.slice(0, restMoney[0].index).trim();
          }

          if (!rawDesc || rawDesc.length < 2) {
            currentEntry = null;
            continue;
          }

          currentEntry = {
            type: entryType,
            date: dateISO,
            amount: Math.round(amountVal * 100) / 100,
            rawDescription: rawDesc
          };
          lastEntryY = row.y;
          rawEntries.push(currentEntry);
        } else if (PDF_IGNORE_LINE_RE.test(normLine)) {
          currentEntry = null;
          continue;
        } else if (currentEntry && lastEntryY !== null && Math.abs(lastEntryY - row.y) < 22) {
          const hasMoney = PDF_AMOUNT_TOKEN_RE.test(lineText);
          PDF_AMOUNT_TOKEN_RE.lastIndex = 0;
          if (!hasMoney && lineText.length >= 2 && lineText.length <= 70) {
            currentEntry.rawDescription += ' ' + lineText;
            lastEntryY = row.y;
          } else {
            currentEntry = null;
          }
        } else {
          currentEntry = null;
        }
      }
    }

    // Derive pending holds (Saldo Cativo = Saldo Contabilístico - Saldo Disponível)
    if (statementMeta.pendingHolds === null && statementMeta.accountingBalance !== null && statementMeta.availableBalance !== null) {
      const holds = Math.round((statementMeta.accountingBalance - statementMeta.availableBalance) * 100) / 100;
      statementMeta.pendingHolds = holds > 0 ? holds : 0;
    }

    // Derive Limite de Crédito when Autorizado and Disponível are both present (e.g. Movimentos - EUR PDF)
    if (statementMeta.creditLimit === null && statementMeta.authorizedBalance !== null && statementMeta.availableBalance !== null) {
      const derived = Math.round((statementMeta.authorizedBalance - statementMeta.availableBalance) * 100) / 100;
      if (derived >= 0) statementMeta.creditLimit = derived;
    }

    const candidates = rawEntries.map((entry) =>
      finalizeCandidate(entry, rules, existingHashes, batchCounts)
    );

    statementMeta.extractedDebits =
      Math.round(
        candidates
          .filter((c) => c.type === 'debit')
          .reduce((s, c) => s + c.amount, 0) * 100
      ) / 100;

    statementMeta.extractedCredits =
      Math.round(
        candidates
          .filter((c) => c.type === 'credit')
          .reduce((s, c) => s + c.amount, 0) * 100
      ) / 100;

    return { candidates, statementMeta };
  }

  /**
   * Reading-order stream fallback for PDFs where table cells are stacked vertically
   * or split across non-aligned Y coordinates.
   */
  function runPDFStreamFallback(pages, rules, existingHashes, baseMeta) {
    const tokens = [];
    for (const pageItems of pages) {
      if (!Array.isArray(pageItems)) continue;
      for (const it of pageItems) {
        const s = normalizePDFStr(it.str);
        if (s) tokens.push(s);
      }
    }
    const fullText = tokens.join(' ').replace(/\s+/g, ' ');
    const recordRe = /(\d{2}[./-]\d{2}[./-]\d{2,4})(?:\s+(\d{2}[./-]\d{2}[./-]\d{2,4}))?\s+(.+?)\s+([+-]\s*(?:\d{1,3}(?:[.\s]\d{3})*,\d{2}|\d+,\d{2}))\s*€?(?:\s+[+-]?\s*(?:\d{1,3}(?:[.\s]\d{3})*,\d{2}|\d+,\d{2})\s*€?)?(?=\s+\d{2}[./-]\d{2}[./-]\d{2,4}\b|$)/g;

    const batchCounts = new Map();
    const rawEntries = [];
    let m;
    while ((m = recordRe.exec(fullText)) !== null) {
      const dateISO = parseDateFlexible(m[2] || m[1]) || parseDateFlexible(m[1]);
      if (!dateISO) continue;
      const rawDesc = m[3].trim();
      const normDesc = normalizeText(rawDesc);
      if (!rawDesc || rawDesc.length < 2 || PDF_BALANCE_LINE_RE.test(normDesc)) continue;
      const rawAmt = m[4].trim();
      const amt = parseEuroNumber(rawAmt);
      if (isNaN(amt) || amt === 0) continue;
      rawEntries.push({
        type: rawAmt.startsWith('+') ? 'credit' : 'debit',
        date: dateISO,
        amount: Math.round(Math.abs(amt) * 100) / 100,
        rawDescription: rawDesc
      });
    }

    const candidates = rawEntries.map((entry) =>
      finalizeCandidate(entry, rules, existingHashes, batchCounts)
    );
    const statementMeta = { ...baseMeta };
    statementMeta.extractedDebits =
      Math.round(candidates.filter((c) => c.type === 'debit').reduce((s, c) => s + c.amount, 0) * 100) / 100;
    statementMeta.extractedCredits =
      Math.round(candidates.filter((c) => c.type === 'credit').reduce((s, c) => s + c.amount, 0) * 100) / 100;

    return { candidates, statementMeta };
  }

  /**
   * Detailed Novo Banco PDF parser supporting BOTH formats:
   * 1) "Extrato Integrado" (DD.MM.YY, separate Débito / Crédito / Saldo columns, 2-line descriptions)
   * 2) "Movimentos - EUR" (DD-MM-YYYY, signed Movimento column "- 11,13 €" / "+ 31,00 €", top Resumo de Conta)
   * Automatically adapts Y-tolerance and falls back to reading-order stream extraction if needed.
   */
  function parsePDFStatementDetailed(pages, rules, existingHashesSet) {
    const existingHashes = existingHashesSet || new Set();
    let best = runPDFPassWithTolerance(pages, rules, existingHashes, 3.8);
    if (best.candidates.length > 0) return best;

    for (const tol of [7.5, 12]) {
      const attempt = runPDFPassWithTolerance(pages, rules, existingHashes, tol);
      if (attempt.candidates.length > 0) return attempt;
    }

    const fallback = runPDFStreamFallback(pages, rules, existingHashes, best.statementMeta);
    if (fallback.candidates.length > 0) return fallback;

    return best;
  }

  /**
   * Backward-compatible wrapper returning debit candidates only.
   */
  function parsePDFStructuredPages(pages, rules, existingHashesSet) {
    return parsePDFStatementDetailed(pages, rules, existingHashesSet).candidates.filter(
      (c) => c.type === 'debit'
    );
  }

  function parsePDFTextLines(lines, rules, existingHashesSet) {
    const existingHashes = existingHashesSet || new Set();
    const batchCounts = new Map();
    const rawEntries = [];

    let prevSaldo = null;
    let currentEntry = null;

    for (const line of lines) {
      const normLine = normalizeText(line);
      if (!normLine) continue;

      if (normLine.includes('saldo anterior')) {
        const mSaldo = [...line.matchAll(PDF_AMOUNT_TOKEN_RE)];
        if (mSaldo.length > 0) prevSaldo = parseEuroNumber(mSaldo[mSaldo.length - 1][0]);
        currentEntry = null;
        continue;
      }

      const m = line.match(PDF_DATE_START_RE);
      if (!m) {
        if (PDF_IGNORE_LINE_RE.test(normLine)) {
          currentEntry = null;
          continue;
        }
        const hasMoney = PDF_AMOUNT_TOKEN_RE.test(line);
        PDF_AMOUNT_TOKEN_RE.lastIndex = 0;
        if (currentEntry && !hasMoney && line.trim().length >= 2 && line.trim().length <= 70) {
          currentEntry.rawDescription += ' ' + line.trim();
        } else {
          currentEntry = null;
        }
        continue;
      }

      if (PDF_BALANCE_LINE_RE.test(normLine)) {
        currentEntry = null;
        continue;
      }

      const dateISO = parseDateFlexible(m[2] || m[1]) || parseDateFlexible(m[1]);
      if (!dateISO) {
        currentEntry = null;
        continue;
      }

      const rest = m[3];
      const moneyMatches = [...rest.matchAll(PDF_AMOUNT_TOKEN_RE)];
      if (moneyMatches.length === 0) {
        currentEntry = null;
        continue;
      }

      let chosenMatch = null;
      let chosenVal = NaN;
      let currSaldo = null;

      if (moneyMatches.length >= 2) {
        currSaldo = parseEuroNumber(moneyMatches[moneyMatches.length - 1][0]);
        const candidateMatches = moneyMatches.slice(0, moneyMatches.length - 1);
        const negMatch = candidateMatches.find((tok) => parseEuroNumber(tok[0]) < 0);

        if (negMatch) {
          chosenMatch = negMatch;
          chosenVal = parseEuroNumber(negMatch[0]);
        } else {
          const lastCand = candidateMatches[candidateMatches.length - 1];
          const val = parseEuroNumber(lastCand[0]);
          let isDebit = false;

          if (prevSaldo !== null && !isNaN(currSaldo)) {
            const diff = Math.round((prevSaldo - currSaldo) * 100);
            const amtCents = Math.round(Math.abs(val) * 100);
            if (Math.abs(diff - amtCents) <= 2) isDebit = true;
            else if (Math.abs(diff + amtCents) <= 2) isDebit = false;
            else isDebit = !PDF_CREDIT_HINT_RE.test(normalizeText(rest)) && val > 0;
          } else {
            isDebit = !PDF_CREDIT_HINT_RE.test(normalizeText(rest)) && val > 0;
          }

          if (isDebit) {
            chosenMatch = lastCand;
            chosenVal = -Math.abs(val);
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

      if (currSaldo !== null && !isNaN(currSaldo)) {
        prevSaldo = currSaldo;
      }

      if (!chosenMatch || isNaN(chosenVal) || chosenVal === 0) {
        currentEntry = null;
        continue;
      }

      const rawDesc = rest.slice(0, chosenMatch.index).trim();
      if (!rawDesc || rawDesc.length < 2) {
        currentEntry = null;
        continue;
      }

      currentEntry = {
        type: 'debit',
        date: dateISO,
        amount: Math.round(Math.abs(chosenVal) * 100) / 100,
        rawDescription: rawDesc
      };
      rawEntries.push(currentEntry);
    }

    return rawEntries.map((entry) =>
      finalizeCandidate(entry, rules, existingHashes, batchCounts)
    );
  }

  function buildCSVContent(transactions) {
    const header = ['Data', 'Descrição', 'Categoria', 'Valor (EUR)'];
    const sorted = [...transactions].sort((a, b) => (a.date < b.date ? 1 : -1));
    const lines = [header.join(';')];

    for (const tx of sorted) {
      const safeDesc = `"${String(tx.description || '').replace(/"/g, '""')}"`;
      const catLabel = (CATEGORY_MAP[tx.category] || CATEGORY_MAP.Outros).label;
      const signed = tx.type === 'credit' ? Math.abs(Number(tx.amount) || 0) : -Math.abs(Number(tx.amount) || 0);
      const euroVal = signed.toFixed(2).replace('.', ',');
      lines.push([formatDatePT(tx.date), safeDesc, catLabel, euroVal].join(';'));
    }

    return '\uFEFF' + lines.join('\r\n');
  }

  return {
    CATEGORIES,
    PENDING_CATEGORY,
    INCOME_CATEGORY,
    CATEGORY_MAP,
    DEFAULT_PT_RULES,
    computeAccountPosition,
    normalizeText,
    escapeRegex,
    cleanBankDescription,
    suggestRuleKeyword,
    generateTxHash,
    formatDatePT,
    validateISODate,
    parseDateFlexible,
    parseEuroNumber,
    matchRule,
    categorizeDescription,
    detectSpreadsheetMapping,
    extractSpreadsheetMeta,
    extractSpreadsheetCandidates,
    parsePDFStatementDetailed,
    parsePDFStructuredPages,
    parsePDFTextLines,
    buildCSVContent
  };
});
