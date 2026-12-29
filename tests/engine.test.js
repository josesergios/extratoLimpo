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

  it('skips bank metadata rows and auto-detects columns', () => {
    const detected = engine.detectSpreadsheetMapping(rows);
    assert.equal(detected.headerIdx, 2);
    assert.equal(detected.dateCol, 0);
    assert.equal(detected.descCol, 2);
    assert.equal(detected.amountCol, 3);
    assert.equal(detected.mode, 'negative');
  });

  it('extracts debits, ignores credits/balances, categorizes, and deduplicates', () => {
    const detected = engine.detectSpreadsheetMapping(rows);
    const firstPass = engine.extractSpreadsheetCandidates(
      detected.dataRows,
      detected,
      engine.DEFAULT_PT_RULES,
      new Set()
    );

    assert.equal(firstPass.length, 3);
    assert.equal(firstPass[0].description, 'Pingo Doce Chiado');
    assert.equal(firstPass[0].amount, 32.45);
    assert.equal(firstPass[0].category, 'Alimentação');
    assert.equal(firstPass[1].category, 'Transporte');
    assert.equal(firstPass[2].category, engine.PENDING_CATEGORY);

    const existing = new Set(firstPass.map((c) => c.hash));
    const secondPass = engine.extractSpreadsheetCandidates(
      detected.dataRows,
      detected,
      engine.DEFAULT_PT_RULES,
      existing
    );
    assert.equal(secondPass.filter((c) => c.isDuplicate).length, 3);
    assert.equal(secondPass.filter((c) => c.selected).length, 0);
  });
});

describe('PDF line parser (Novo Banco PT patterns)', () => {
  it('extracts debits from reconstructed PDF lines while ignoring headers, credits, and running balances', () => {
    const pdfLines = [
      'NOVO BANCO - EXTRATO INTEGRADO',
      'IBAN PT50 0007 0000 0000 0000 0000 0',
      'Data Mov. Data Valor Descritivo Montante Saldo',
      '01/12/2026 SALDO ANTERIOR 1.500,00',
      '12/12/2026 12/12/2026 COMPRA C.DEB CONTINENTE MODELO -64,85 1.435,15',
      '14-12-2026 14-12-2026 DEB.DIR. EDP COMERCIAL -48,90 1.386,25',
      '15/12/2026 15/12/2026 VENCIMENTO EMPRESA 2.100,00 3.486,25',
      '16/12/2026 16/12/2026 COMPRA MB RESTAURANTE O FAROL 28,50 3.457,75',
      'Página 1 de 1'
    ];

    const parsed = engine.parsePDFTextLines(pdfLines, engine.DEFAULT_PT_RULES, new Set());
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
});

describe('CSV export builder (Excel PT)', () => {
  it('outputs UTF-8 BOM, semicolon delimiter, Portuguese decimals, and escaped quotes', () => {
    const csv = engine.buildCSVContent([
      { date: '2026-12-28', description: 'Café "Central"', category: 'Alimentação', amount: 4.5 },
      { date: '2026-12-29', description: 'Galp', category: 'Transporte', amount: 50 }
    ]);

    assert.ok(csv.startsWith('\uFEFFData;Descrição;Categoria;Valor (EUR)\r\n'));
    const lines = csv.replace('\uFEFF', '').split('\r\n');
    assert.equal(lines.length, 3);
    assert.equal(lines[1], '29/12/2026;"Galp";Transporte;-50,00');
    assert.equal(lines[2], '28/12/2026;"Café ""Central""";Alimentação;-4,50');
  });
});
