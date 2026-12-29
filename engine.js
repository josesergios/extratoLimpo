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
    // Remove common Portuguese bank statement prefixes (Novo Banco / Multibanco / POS)
    s = s
      .replace(/^(compra\s+c\.?\s*deb\.?|compra\s+mb|pag\.?\s*serv\.?|pagamento\s+servicos|tpa|pos|mb\s+way|mbway|deb\.?\s*dir\.?|debito\s+direto|transf\.?\s*sepa|transferencia)\s*[-:/]?\s*/i, '')
      .replace(/\b\d{4}\*+\d{4}\b/g, '')
      .replace(/\bcartao\s*\*?\d+\b/gi, '')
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

  function generateTxHash(dateISO, amount, description) {
    const cents = Math.round(Math.abs(Number(amount) || 0) * 100);
    const normDesc = normalizeText(description).slice(0, 64);
    const payload = `${dateISO}|${cents}|${normDesc}`;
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
          joined.includes('valor'))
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

    let dateCol = normHeaders.findIndex(
      (h) => h.includes('data mov') || h === 'data' || h.includes('data')
    );
    let descCol = normHeaders.findIndex(
      (h) =>
        h.includes('descritivo') ||
        h.includes('descricao') ||
        h.includes('movimento') ||
        h.includes('estabelecimento')
    );
    const debitCol = normHeaders.findIndex((h) => h.includes('debito') || h.includes('saida'));
    let amountCol =
      debitCol !== -1
        ? debitCol
        : normHeaders.findIndex(
            (h) =>
              h.includes('montante') ||
              h.includes('valor') ||
              h.includes('importancia') ||
              h.includes('quantia')
          );

    if (dateCol === -1) dateCol = 0;
    if (descCol === -1) descCol = Math.min(1, headers.length - 1);
    if (amountCol === -1) amountCol = Math.min(2, headers.length - 1);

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

    return { headerIdx, headers, dataRows, dateCol, descCol, amountCol, mode };
  }

  function extractSpreadsheetCandidates(rawRows, mapping, rules, existingHashesSet) {
    const { dateCol, descCol, amountCol, mode } = mapping;
    const existingHashes = existingHashesSet || new Set();
    const batchHashes = new Set();
    const candidates = [];

    for (const row of rawRows) {
      const dateISO = parseDateFlexible(row[dateCol]);
      const rawDesc = String(row[descCol] || '').trim();
      const num = parseEuroNumber(row[amountCol]);

      if (!dateISO || !rawDesc || isNaN(num) || num === 0) continue;

      const normRaw = normalizeText(rawDesc);
      if (/^(saldo|transporte|total)/.test(normRaw)) continue;

      if (mode === 'negative' && num > 0) continue;
      if (mode === 'positive' && num < 0) continue;

      const amount = Math.round(Math.abs(num) * 100) / 100;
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
        category: categorizeDescription(cleanDesc, rules),
        hash
      });
    }

    return candidates;
  }

  function parsePDFTextLines(lines, rules, existingHashesSet) {
    const existingHashes = existingHashesSet || new Set();
    const batchHashes = new Set();
    const candidates = [];

    const dateStartRegex = /^(\d{2}[/-]\d{2}[/-]\d{2,4})(?:\s+\d{2}[/-]\d{2}[/-]\d{2,4})?\s+(.+)$/;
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

      let chosenMatch = null;
      let chosenVal = NaN;

      if (moneyMatches.length >= 2) {
        const candidateMatches = moneyMatches.slice(0, moneyMatches.length - 1);
        const negMatch = candidateMatches.find((tok) => parseEuroNumber(tok[0]) < 0);
        if (negMatch) {
          chosenMatch = negMatch;
          chosenVal = parseEuroNumber(negMatch[0]);
        } else {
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
        category: categorizeDescription(cleanDesc, rules),
        hash
      });
    }

    return candidates;
  }

  function buildCSVContent(transactions) {
    const header = ['Data', 'Descrição', 'Categoria', 'Valor (EUR)'];
    const sorted = [...transactions].sort((a, b) => (a.date < b.date ? 1 : -1));
    const lines = [header.join(';')];

    for (const tx of sorted) {
      const safeDesc = `"${String(tx.description || '').replace(/"/g, '""')}"`;
      const catLabel = (CATEGORY_MAP[tx.category] || CATEGORY_MAP.Outros).label;
      const euroVal = (-Math.abs(Number(tx.amount) || 0)).toFixed(2).replace('.', ',');
      lines.push([formatDatePT(tx.date), safeDesc, catLabel, euroVal].join(';'));
    }

    return '\uFEFF' + lines.join('\r\n');
  }

  return {
    CATEGORIES,
    PENDING_CATEGORY,
    CATEGORY_MAP,
    DEFAULT_PT_RULES,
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
    extractSpreadsheetCandidates,
    parsePDFTextLines,
    buildCSVContent
  };
});
