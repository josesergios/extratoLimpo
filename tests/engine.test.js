'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const engine = require('../engine.js');

describe('Text normalization & bank description cleanup', () => {
  it('normalizes Portuguese accents, punctuation, and whitespace', () => {
    assert.equal(engine.normalizeText('  Farmácia São João — Lisboa! '), 'farmacia sao joao lisboa');
    assert.equal(engine.normalizeText('Intermarché / Mini Preço'), 'intermarche mini preco');
    assert.equal(engine.normalizeText('Águas do Porto'), 'aguas do porto');
  });

  it('cleans common Novo Banco / Multibanco prefixes and card masks', () => {
    assert.equal(engine.cleanBankDescription('COMPRA C.DEB PINGO DOCE CHIADO'), 'Pingo Doce Chiado');
    assert.equal(engine.cleanBankDescription('DEB.DIR. VIA VERDE PORTUGAL'), 'Via Verde Portugal');
    assert.equal(engine.cleanBankDescription('COMPRA MB 4123****9876 LIDL PORTO'), 'Lidl Porto');
    assert.equal(engine.cleanBankDescription('MB WAY - Café Central'), 'Café Central');
    assert.equal(engine.cleanBankDescription(''), 'Sem descrição');
  });

  it('suggests contiguous merchant keywords so cascade rules always match', () => {
    assert.equal(engine.suggestRuleKeyword('COMPRA MB TASCA DO ZE LISBOA'), 'tasca do ze');
    assert.equal(engine.suggestRuleKeyword('PADARIA ARTESANAL DO BAIRRO LDA'), 'padaria artesanal do');
    assert.equal(engine.suggestRuleKeyword('RESTAURANTE O SOL PORTO 1234'), 'restaurante o sol');
  });
});

describe('Date parsing (PT, ISO, Excel serial)', () => {
  it('parses DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY, and YYYY-MM-DD', () => {
    assert.equal(engine.parseDateFlexible('28/12/2026'), '2026-12-28');
    assert.equal(engine.parseDateFlexible('05-01-2026'), '2026-01-05');
    assert.equal(engine.parseDateFlexible('9.3.26'), '2026-03-09');
    assert.equal(engine.parseDateFlexible('2026-07-15'), '2026-07-15');
  });

  it('parses Excel serial dates and Date objects', () => {
    // 2026-12-28 is Excel serial 46384
    assert.equal(engine.parseDateFlexible(46384), '2026-12-28');
    assert.equal(engine.parseDateFlexible(new Date(2026, 11, 25)), '2026-12-25');
  });

  it('rejects invalid calendar dates', () => {
    assert.equal(engine.parseDateFlexible('31/02/2026'), null);
    assert.equal(engine.parseDateFlexible('32/13/2026'), null);
    assert.equal(engine.parseDateFlexible('not-a-date'), null);
    assert.equal(engine.parseDateFlexible(''), null);
  });
});

describe('European & Euro number parsing', () => {
  it('parses Portuguese decimal commas and thousands dots', () => {
    assert.equal(engine.parseEuroNumber('-32,45'), -32.45);
    assert.equal(engine.parseEuroNumber('-1.234,56'), -1234.56);
    assert.equal(engine.parseEuroNumber('1.234,56 €'), 1234.56);
    assert.equal(engine.parseEuroNumber('45,20-'), -45.2);
    assert.equal(engine.parseEuroNumber('(19,90)'), -19.9);
    assert.equal(engine.parseEuroNumber('−12,00 EUR'), -12);
  });

  it('handles US dot decimals and native numbers', () => {
    assert.equal(engine.parseEuroNumber('-18.50'), -18.5);
    assert.equal(engine.parseEuroNumber(-9.6), -9.6);
    assert.ok(Number.isNaN(engine.parseEuroNumber('')));
    assert.ok(Number.isNaN(engine.parseEuroNumber('abc')));
  });
});

describe('Categorization rules engine (Portugal defaults)', () => {
  const rules = engine.DEFAULT_PT_RULES;

  it('categorizes standard Portuguese merchants accurately', () => {
    assert.equal(engine.categorizeDescription('Continente Modelo', rules), 'Alimentação');
    assert.equal(engine.categorizeDescription('Pingo Doce Chiado', rules), 'Alimentação');
    assert.equal(engine.categorizeDescription('Via Verde Portugal', rules), 'Transporte');
    assert.equal(engine.categorizeDescription('EDP Comercial', rules), 'Casa');
    assert.equal(engine.categorizeDescription('Farmácia Central', rules), 'Saúde');
    assert.equal(engine.categorizeDescription('Spotify AB', rules), 'Assinaturas');
  });

  it('prioritizes more specific rules (uber eats -> Alimentação vs uber -> Transporte)', () => {
    assert.equal(engine.categorizeDescription('UBER EATS HELP.UBER.COM', rules), 'Alimentação');
    assert.equal(engine.categorizeDescription('UBER TRIP LISBOA', rules), 'Transporte');
  });

  it('prevents false positives on short keywords (bp, cp, nos, edp, meo)', () => {
    assert.equal(engine.categorizeDescription('Subproduto Industrial', rules), engine.PENDING_CATEGORY);
    assert.equal(engine.categorizeDescription('Recepcao Hotel', rules), engine.PENDING_CATEGORY);
    assert.equal(engine.categorizeDescription('Nossos Sabores Restaurante', rules), engine.PENDING_CATEGORY);
    assert.equal(engine.categorizeDescription('Posto BP Alfragide', rules), 'Transporte');
    assert.equal(engine.categorizeDescription('CP Comboios de Portugal', rules), 'Transporte');
    assert.equal(engine.categorizeDescription('NOS Comunicacoes', rules), 'Casa');
  });
});

describe('Deduplication hash', () => {
  it('generates identical hashes for equivalent normalized transactions', () => {
    const h1 = engine.generateTxHash('2026-12-28', 32.45, 'Pingo Doce Chiado');
    const h2 = engine.generateTxHash('2026-12-28', -32.45, '  PINGO DOCE   CHIADO! ');
    assert.equal(h1, h2);
  });

  it('generates distinct hashes when date, amount, or description differs', () => {
    const base = engine.generateTxHash('2026-12-28', 32.45, 'Pingo Doce');
    assert.notEqual(base, engine.generateTxHash('2026-12-27', 32.45, 'Pingo Doce'));
    assert.notEqual(base, engine.generateTxHash('2026-12-28', 32.46, 'Pingo Doce'));
    assert.notEqual(base, engine.generateTxHash('2026-12-28', 32.45, 'Lidl'));
  });
});

describe('Spreadsheet (CSV/XLSX) Novo Banco detection & extraction', () => {
  const rows = [
    ['Novo Banco - Extrato de Conta'],
    ['IBAN', 'PT50000700000000000000000'],
    ['Data Mov.', 'Data Valor', 'Descritivo', 'Débito', 'Crédito', 'Saldo'],
    ['28/12/2026', '28/12/2026', 'COMPRA C.DEB PINGO DOCE CHIADO', '-32,45', '', '1.450,20'],
    ['27/12/2026', '27/12/2026', 'DEB.DIR. VIA VERDE PORTUGAL', '-14,80', '', '1.482,65'],
    ['26/12/2026', '26/12/2026', 'COMPRA MB TASCA DO ZE LISBOA', '-24,00', '', '1.497,45'],
    ['24/12/2026', '24/12/2026', 'VENCIMENTO MENSAL', '', '2.100,00', '1.539,95'],
    ['24/12/2026', '24/12/2026', 'SALDO ANTERIOR', '-100,00', '', '1.539,95']
  ];

  it('skips bank metadata rows and auto-detects columns (preferring Data Valor and never matching Data Valor as amount)', () => {
    const detected = engine.detectSpreadsheetMapping(rows);
    assert.equal(detected.headerIdx, 2);
    assert.equal(detected.dateCol, 1); // Data Valor
    assert.equal(detected.descCol, 2); // Descritivo
    assert.equal(detected.amountCol, 3); // Débito
    assert.equal(detected.creditCol, 4); // Crédito
    assert.equal(detected.mode, 'negative');
  });

  it('extracts debits and credits, ignores balances, categorizes, and deduplicates', () => {
    const detected = engine.detectSpreadsheetMapping(rows);
    const firstPass = engine.extractSpreadsheetCandidates(
      detected.dataRows,
      detected,
      engine.DEFAULT_PT_RULES,
      new Set()
    );

    assert.equal(firstPass.length, 4); // 3 debits + 1 credit (VENCIMENTO MENSAL)
    assert.equal(firstPass[0].description, 'Pingo Doce Chiado');
    assert.equal(firstPass[0].type, 'debit');
    assert.equal(firstPass[0].amount, 32.45);
    assert.equal(firstPass[0].category, 'Alimentação');
    assert.equal(firstPass[1].category, 'Transporte');
    assert.equal(firstPass[2].category, engine.PENDING_CATEGORY);
    assert.equal(firstPass[3].type, 'credit');
    assert.equal(firstPass[3].category, engine.INCOME_CATEGORY);
    assert.equal(firstPass[3].amount, 2100);

    const existing = new Set(firstPass.map((c) => c.hash));
    const secondPass = engine.extractSpreadsheetCandidates(
      detected.dataRows,
      detected,
      engine.DEFAULT_PT_RULES,
      existing
    );
    assert.equal(secondPass.filter((c) => c.isDuplicate).length, 4);
    assert.equal(secondPass.filter((c) => c.selected).length, 0);
  });

  it('extracts Contabilístico, Cativo, Disponível, Autorizado, and derived Limite de Crédito from Novo Banco .xls top rows', () => {
    const nbXlsRows = [
      ['Conta:', '0000 0000 0000'],
      ['Moeda:', 'EUR'],
      ['Data:', '30/12/2026'],
      ['Contabilístico:', '-1.265,97'],
      ['Cativo:', '99,19'],
      ['Disponível:', '-1.365,16'],
      ['Autorizado:', '534,84'],
      ['Data Operação', 'Data Valor', 'Tipo', 'Descrição', 'Débito', 'Crédito', 'Saldo Controlo']
    ];
    const detected = engine.detectSpreadsheetMapping(nbXlsRows);
    const meta = engine.extractSpreadsheetMeta(nbXlsRows, detected.headerIdx);
    assert.equal(meta.accountingBalance, -1265.97);
    assert.equal(meta.pendingHolds, 99.19);
    assert.equal(meta.availableBalance, -1365.16);
    assert.equal(meta.authorizedBalance, 534.84);
    assert.equal(meta.creditLimit, 1900);
  });
});

describe('PDF line parser (Novo Banco PT patterns)', () => {
  it('extracts debits from structured PDF lines while ignoring headers, credits, and running balances', () => {
    const row = (y, cols) => cols.map(([x, str]) => ({ x, y, str }));
    const page = [
      ...row(760, [[40, 'NOVO BANCO - EXTRATO INTEGRADO']]),
      ...row(740, [[40, 'IBAN PT50 0007 0000 0000 0000 0000 0']]),
      ...row(720, [[40, 'Data Mov.'], [110, 'Data Valor'], [180, 'Descritivo'], [420, 'Montante'], [510, 'Saldo']]),
      ...row(700, [[40, '01/12/2026'], [180, 'SALDO ANTERIOR'], [510, '1.500,00']]),
      ...row(680, [[40, '12/12/2026'], [110, '12/12/2026'], [180, 'COMPRA C.DEB CONTINENTE MODELO'], [420, '-64,85'], [510, '1.435,15']]),
      ...row(660, [[40, '14-12-2026'], [110, '14-12-2026'], [180, 'DEB.DIR. EDP COMERCIAL'], [420, '-48,90'], [510, '1.386,25']]),
      ...row(640, [[40, '15/12/2026'], [110, '15/12/2026'], [180, 'VENCIMENTO EMPRESA'], [420, '+2.100,00'], [510, '3.486,25']]),
      ...row(620, [[40, '16/12/2026'], [110, '16/12/2026'], [180, 'COMPRA MB RESTAURANTE O FAROL'], [420, '-28,50'], [510, '3.457,75']]),
      ...row(40, [[480, 'Página 1 de 1']])
    ];

    const parsed = engine.parsePDFStructuredPages([page], engine.DEFAULT_PT_RULES, new Set());
    assert.equal(parsed.length, 3);

    assert.equal(parsed[0].date, '2026-12-12');
    assert.equal(parsed[0].description, 'Continente Modelo');
    assert.equal(parsed[0].amount, 64.85);
    assert.equal(parsed[0].category, 'Alimentação');

    assert.equal(parsed[1].date, '2026-12-14');
    assert.equal(parsed[1].amount, 48.9);
    assert.equal(parsed[1].category, 'Casa');

    assert.equal(parsed[2].date, '2026-12-16');
    assert.equal(parsed[2].amount, 28.5);
    assert.equal(parsed[2].category, engine.PENDING_CATEGORY);
  });

  it('parses real Novo Banco Extrato Integrado structured PDF (DD.MM.YY, 2-line desc, Débito vs Crédito X-columns, repeated same-day debits)', () => {
    const row = (y, cols) => cols.map(([x, str]) => ({ x, y, str }));

    const page1 = [
      ...row(760, [[40, 'POSIÇÃO FINANCEIRA (consulte em detalhe nas páginas seguintes)']]),
      ...row(720, [[40, 'Depósitos à Ordem'], [240, '-1.831,12']]),
      ...row(680, [[40, 'TOTAL'], [240, '-1.831,12']]),
      ...row(60, [[200, 'O Novo Banco, S.A. é uma entidade detida pelo BPCE S.A.']]),
      ...row(40, [[430, 'Extrato Integrado nº 12/2026'], [520, 'Página 1|8']])
    ];

    // Column X geometry matching real Novo Banco Extrato Integrado:
    // Note: "Descritivo" header is CENTERED (x=220) while row descriptions start at x=120!
    const page2 = [
      ...row(780, [[30, 'MOVIMENTOS DE CONTA']]),
      ...row(755, [[30, 'CONTA 100% DUPLA VANTAGEM DO nº 0000 de 05.11.2026 a 05.12.2026']]),
      ...row(735, [[30, 'Data'], [75, 'Data Valor'], [220, 'Descritivo'], [365, 'Débito'], [445, 'Crédito'], [520, 'Saldo (Euros)']]),
      ...row(715, [[30, '05.11.26'], [120, 'SALDO ANTERIOR'], [520, '-988,58']]),

      // Two identical 0,30 purchases on the same day (must BOTH be imported, not dropped!)
      ...row(695, [[30, '06.11.26'], [75, '04.11.26'], [120, 'Compra Mb Cartão ****171* A Super 2000'], [375, '0,30'], [520, '-988,88']]),
      ...row(684, [[120, 'Vale De S']]),
      ...row(668, [[30, '06.11.26'], [75, '04.11.26'], [120, 'Compra Mb Cartão ****171* A Super 2000'], [375, '0,30'], [520, '-989,18']]),
      ...row(657, [[120, 'Vale De S']]),

      // 2-line Intermarche debit -> Alimentação
      ...row(640, [[30, '06.11.26'], [75, '04.11.26'], [120, 'Compra Mb Cartão ****171* Intermarche'], [375, '24,51'], [520, '-1.013,69']]),
      ...row(629, [[120, 'Trofa']]),

      // Crédito (Estorno) -> must be ignored via saldo delta & Crédito column
      ...row(612, [[30, '10.11.26'], [75, '10.11.26'], [120, 'Estorno Compra Cartão **** 207* A Super 2000'], [455, '0,75'], [520, '-1.012,94']]),
      ...row(601, [[120, 'Sao Cosm']]),

      // Crédito (Trf Cred Sepa+) -> must be ignored
      ...row(584, [[30, '12.11.26'], [75, '12.11.26'], [120, 'Trf Cred Sepa+ De Centro Formacao'], [455, '264,15'], [520, '-748,79']]),

      // 2-line Pingo Doce debit -> Alimentação
      ...row(564, [[30, '12.11.26'], [75, '10.11.26'], [120, 'Compra Mb Cartão ****171* Pingo Doce'], [375, '32,95'], [520, '-781,74']]),
      ...row(553, [[120, 'Edf Europ']]),

      // Cobrança Sdd Meo, Sa with Adc code touching 61,38 in the same text run -> Casa!
      ...row(536, [[30, '04.12.26'], [75, '04.12.26'], [120, 'Cobrança Sdd Meo, Sa'], [290, 'Adc 42677175874 61,38'], [520, '-843,12']]),

      // Debit containing "Seguros" -> MUST NOT be dropped by section ignore filter!
      ...row(526, [[30, '01.12.26'], [75, '29.11.26'], [120, 'Cobrança Sdd Tranquilidade Seguros'], [375, '100,66'], [520, '-943,78']]),

      // Crédito (Transferencia Imediata Cartao Visa) -> must be ignored
      ...row(510, [[30, '04.12.26'], [75, '04.12.26'], [120, 'Transferencia Imediata Cartao Visa'], [455, '1,40'], [520, '-942,38']]),

      // Footer / summary / non-movement sections -> must all be ignored
      ...row(495, [[300, 'TOTAL'], [375, '3.107,44'], [455, '2.264,90']]),
      ...row(475, [[30, '05.12.26'], [120, 'SALDO CONTABILÍSTICO'], [520, '-1.831,12']]),
      ...row(430, [[30, 'DETALHE DO PATRIMÓNIO FINANCEIRO']]),
      ...row(400, [[30, 'SEGUROS']]),
      ...row(380, [[30, '13.06.2025'], [120, 'SEGURO AUTO M'], [375, '250,00'], [520, '0,00']])
    ];

    const parsed = engine.parsePDFStructuredPages([page1, page2], engine.DEFAULT_PT_RULES, new Set());
    assert.equal(parsed.length, 6);

    // 1st & 2nd: two genuine 0,30 purchases using Data Valor (04.11.26) with distinct occurrence hashes
    assert.equal(parsed[0].date, '2026-11-04');
    assert.equal(parsed[0].description, 'A Super 2000 Vale De S');
    assert.equal(parsed[0].amount, 0.3);
    assert.equal(parsed[1].date, '2026-11-04');
    assert.equal(parsed[1].amount, 0.3);
    assert.notEqual(parsed[0].hash, parsed[1].hash);

    // 3rd: Intermarche Trofa (2-line join + Alimentação)
    assert.equal(parsed[2].description, 'Intermarche Trofa');
    assert.equal(parsed[2].amount, 24.51);
    assert.equal(parsed[2].category, 'Alimentação');

    // 4th: Pingo Doce Edf Europ (Data Valor 10.11.26 + 2-line join + Alimentação)
    assert.equal(parsed[3].date, '2026-11-10');
    assert.equal(parsed[3].description, 'Pingo Doce Edf Europ');
    assert.equal(parsed[3].amount, 32.95);
    assert.equal(parsed[3].category, 'Alimentação');

    // 5th: Meo, Sa (Cobrança Sdd + Adc stripped + Casa)
    assert.equal(parsed[4].date, '2026-12-04');
    assert.equal(parsed[4].description, 'Meo, Sa');
    assert.equal(parsed[4].amount, 61.38);
    assert.equal(parsed[4].category, 'Casa');

    // 6th: Tranquilidade Seguros (posted 01.12.26, Data Valor 29.11.26 -> belongs to November!)
    assert.equal(parsed[5].date, '2026-11-29');
    assert.equal(parsed[5].description, 'Tranquilidade Seguros');
    assert.equal(parsed[5].amount, 100.66);

    // Re-importing the exact same PDF marks all 6 (including both 0,30 rows) as duplicates!
    const existing = new Set(parsed.map((p) => p.hash));
    const reimport = engine.parsePDFStructuredPages([page1, page2], engine.DEFAULT_PT_RULES, existing);
    assert.equal(reimport.filter((p) => p.isDuplicate).length, 6);
    assert.equal(reimport.filter((p) => p.selected).length, 0);
  });
});

describe('Account Position (Novo Banco formula)', () => {
  it('calculates owedToBank, availableBalance, and authorizedBalance matching Novo Banco to the cent', () => {
    const pos = engine.computeAccountPosition({
      creditLimit: 1900,
      accountingBalance: -1265.97,
      pendingHolds: 99.19
    });
    assert.equal(pos.availableBalance, -1365.16);
    assert.equal(pos.owedToBank, 1365.16);
    assert.equal(pos.authorizedBalance, 534.84);
    assert.equal(pos.limitUsedPct, 72);
  });

  it('handles positive account balances with zero debt owed', () => {
    const pos = engine.computeAccountPosition({
      creditLimit: 2500,
      accountingBalance: 450,
      pendingHolds: 50
    });
    assert.equal(pos.availableBalance, 400);
    assert.equal(pos.owedToBank, 0);
    assert.equal(pos.authorizedBalance, 2900);
    assert.equal(pos.limitUsedPct, 0);
  });
});

describe('Detailed PDF parser (debits + credits + balances + TOTAL reconciliation)', () => {
  it('extracts both debits and credits and captures official Novo Banco balances and TOTALs', () => {
    const row = (y, cols) => cols.map(([x, str]) => ({ x, y, str }));
    const page = [
      ...row(780, [[30, 'MOVIMENTOS DE CONTA']]),
      ...row(735, [[30, 'Data'], [75, 'Data Valor'], [220, 'Descritivo'], [365, 'Débito'], [445, 'Crédito'], [520, 'Saldo (Euros)']]),
      ...row(715, [[30, '05.11.26'], [120, 'SALDO ANTERIOR'], [520, '-988,58']]),
      ...row(695, [[30, '12.11.26'], [75, '12.11.26'], [120, 'Trf Cred Sepa+ De Centro Formacao'], [455, '264,15'], [520, '-724,43']]),
      ...row(675, [[30, '12.11.26'], [75, '10.11.26'], [120, 'Compra Mb Cartão ****171* Pingo Doce'], [375, '32,95'], [520, '-757,38']]),
      ...row(640, [[300, 'TOTAL'], [375, '32,95'], [455, '264,15']]),
      ...row(620, [[30, '05.12.26'], [120, 'SALDO CONTABILÍSTICO'], [520, '-1.831,12']]),
      ...row(605, [[120, 'SALDO DISPONÍVEL'], [520, '-1.885,02']]),
      ...row(590, [[120, 'SALDO AUTORIZADO'], [520, '14,98']]),
      ...row(575, [[120, 'LIMITE DE CRÉDITO'], [520, '1.900,00']])
    ];

    const { candidates, statementMeta } = engine.parsePDFStatementDetailed([page], engine.DEFAULT_PT_RULES, new Set());
    assert.equal(candidates.length, 2);
    assert.equal(candidates[0].type, 'credit');
    assert.equal(candidates[0].category, engine.INCOME_CATEGORY);
    assert.equal(candidates[0].amount, 264.15);

    assert.equal(candidates[1].type, 'debit');
    assert.equal(candidates[1].category, 'Alimentação');
    assert.equal(candidates[1].amount, 32.95);

    assert.equal(statementMeta.pdfTotalDebits, 32.95);
    assert.equal(statementMeta.pdfTotalCredits, 264.15);
    assert.equal(statementMeta.extractedDebits, 32.95);
    assert.equal(statementMeta.extractedCredits, 264.15);
    assert.equal(statementMeta.accountingBalance, -1831.12);
    assert.equal(statementMeta.availableBalance, -1885.02);
    assert.equal(statementMeta.pendingHolds, 53.9);
    assert.equal(statementMeta.creditLimit, 1900);
  });

  it('parses Novo Banco "Movimentos - EUR" PDF format (spaced "- 11,13 €" / "+ 31,00 €" and top Resumo de Conta)', () => {
    const row = (y, cols) => cols.map(([x, str]) => ({ x, y, str }));
    const page = [
      ...row(780, [[30, 'Resumo de Conta']]),
      ...row(760, [[30, 'Saldo Contabilistico'], [220, '- 1.265,97 €']]),
      ...row(745, [[30, 'Saldo Cativo'], [220, '+ 99,19 €']]),
      ...row(730, [[30, 'Saldo Disponível'], [220, '- 1.365,16 €']]),
      ...row(715, [[30, 'Saldo Autorizado*'], [220, '+ 534,84 €']]),
      ...row(690, [[30, 'Movimentos - EUR']]),
      ...row(660, [[30, 'DATA'], [90, 'DATA VALOR'], [160, 'DESCRIÇÃO'], [420, 'MOVIMENTO'], [500, 'SALDO CONTROLO']]),
      ...row(640, [[30, '30-12-2026'], [90, '28-12-2026'], [160, 'COMPRA MB CARTAO ****171* CONTINENTE MODELO TROFA'], [420, '- 15,48 €'], [500, '- 1.254,84 €']]),
      ...row(620, [[30, '29-12-2026'], [90, '29-12-2026'], [160, 'TRF IMEDIATA SEPA+ DE IANCA OLIVEIRA CUNHA'], [420, '+ 31,00 €'], [500, '- 1.224,46 €']])
    ];

    const { candidates, statementMeta } = engine.parsePDFStatementDetailed([page], engine.DEFAULT_PT_RULES, new Set());
    assert.equal(candidates.length, 2);
    assert.equal(candidates[0].type, 'debit');
    assert.equal(candidates[0].date, '2026-12-28');
    assert.equal(candidates[0].amount, 15.48);
    assert.equal(candidates[0].category, 'Alimentação');

    assert.equal(candidates[1].type, 'credit');
    assert.equal(candidates[1].date, '2026-12-29');
    assert.equal(candidates[1].amount, 31);
    assert.equal(candidates[1].category, engine.INCOME_CATEGORY);

    assert.equal(statementMeta.accountingBalance, -1265.97);
    assert.equal(statementMeta.pendingHolds, 99.19);
    assert.equal(statementMeta.availableBalance, -1365.16);
    assert.equal(statementMeta.authorizedBalance, 534.84);
    assert.equal(statementMeta.creditLimit, 1900);
  });

  it('handles Unicode hyphens, split sign tokens, and vertical Y-offset (>3.8px) between columns', () => {
    const page = [
      { x: 30, y: 640, str: '30\u201112\u20112026' },
      { x: 90, y: 640, str: '28\u201112\u20112026' },
      { x: 160, y: 638, str: 'COMPRA MB CARTAO ****171* ALDI TROFA' },
      { x: 420, y: 634, str: '\u2212' },
      { x: 428, y: 634, str: '15,66\u00A0€' },
      { x: 500, y: 634, str: '\u2212 1.112,81 €' }
    ];

    const { candidates } = engine.parsePDFStatementDetailed([page], engine.DEFAULT_PT_RULES, new Set());
    assert.equal(candidates.length, 1);
    assert.equal(candidates[0].type, 'debit');
    assert.equal(candidates[0].date, '2026-12-28');
    assert.equal(candidates[0].amount, 15.66);
    assert.equal(candidates[0].category, 'Alimentação');
  });

  it('falls back to reading-order stream extraction when PDF cells are stacked on separate Y lines', () => {
    const page = [
      { x: 30, y: 700, str: '30-12-2026' },
      { x: 30, y: 680, str: '28-12-2026' },
      { x: 30, y: 660, str: 'COMPRA MB CARTAO ****171* MERCADONA TROFA' },
      { x: 30, y: 640, str: '- 9,00 €' },
      { x: 30, y: 620, str: '- 1.169,79 €' }
    ];

    const { candidates } = engine.parsePDFStatementDetailed([page], engine.DEFAULT_PT_RULES, new Set());
    assert.equal(candidates.length, 1);
    assert.equal(candidates[0].type, 'debit');
    assert.equal(candidates[0].date, '2026-12-28');
    assert.equal(candidates[0].amount, 9);
    assert.equal(candidates[0].category, 'Alimentação');
  });
});

describe('CSV export builder (Excel PT)', () => {
  it('outputs UTF-8 BOM, semicolon delimiter, Portuguese decimals, signed credits, and escaped quotes', () => {
    const csv = engine.buildCSVContent([
      { type: 'debit', date: '2026-12-28', description: 'Café "Central"', category: 'Alimentação', amount: 4.5 },
      { type: 'credit', date: '2026-12-29', description: 'Salário', category: 'Entradas', amount: 1200 }
    ]);

    assert.ok(csv.startsWith('\uFEFFData;Descrição;Categoria;Valor (EUR)\r\n'));
    const lines = csv.replace('\uFEFF', '').split('\r\n');
    assert.equal(lines.length, 3);
    assert.equal(lines[1], '29/12/2026;"Salário";Entradas;1200,00');
    assert.equal(lines[2], '28/12/2026;"Café ""Central""";Alimentação;-4,50');
  });

  it('guards against CSV Formula Injection for descriptions starting with =, +, -, @', () => {
    const csv = engine.buildCSVContent([
      { type: 'debit', date: '2026-12-28', description: '=SUM(A1:A2)', category: 'Outros', amount: 10 },
      { type: 'debit', date: '2026-12-27', description: '+1234', category: 'Outros', amount: 5 }
    ]);
    const lines = csv.replace('\uFEFF', '').split('\r\n');
    assert.equal(lines[1], '28/12/2026;"\'=SUM(A1:A2)";Outros;-10,00');
    assert.equal(lines[2], '27/12/2026;"\'+1234";Outros;-5,00');
  });
});

describe('suggestRuleKeyword — bank transfer boilerplate stripping', () => {
  it('extracts beneficiary name from Novo Banco MBWay instant transfers instead of generic prefix', () => {
    const kw = engine.suggestRuleKeyword('Trf Imediata C/cartao (mbway)-app Terceiros P/ Paulo P Conce');
    assert.equal(kw, 'paulo p conce');
  });

  it('falls back safely when description only contains transfer boilerplate', () => {
    const kw = engine.suggestRuleKeyword('Com S/ Trf Imediata C/cartao (mbway)-app Terceiros');
    assert.ok(kw.length >= 2);
  });
});

