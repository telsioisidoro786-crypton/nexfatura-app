/**
 * fiscal-saft.test.mjs — Builder SAF-T (AO) 1.01: Header, MasterFiles,
 * SalesInvoices (FT/NC, linhas, totais, hash), GeneralLedgerEntries, escapes.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, loadModule } from './helpers/env.mjs';

const sandbox = createSandbox();
['fiscal/sha256.js', 'fiscal/money.js', 'fiscal/tax-rules.js', 'fiscal/saft-ao.js'].forEach((f) =>
  loadModule(sandbox, f)
);
const Saft = sandbox.window.FiscalSaft;
const Tax = sandbox.window.FiscalTaxRules;

const COMPANY = {
  name: 'Mercado & Filhos, Lda',
  nif: '541703483',
  address: 'Rua da Independência 12, Luanda',
};

const PERIOD = { fiscalYear: 2026, startDate: '2026-01-01', endDate: '2026-12-31' };

const SOFTWARE = {
  productID: 'NexFatura::MiniPDV',
  productVersion: '1.13.0',
  validationNumber: 'AGT-000/AGT/2026',
  companyNif: '541703483',
};

function docFixture() {
  const l1 = Tax.computeLine({ unitPriceCents: 450000, qtyMilli: 2000, rateKey: 'IVA_NOR' });
  l1.productCode = 'E2E1';
  l1.description = 'Arroz 5kg';
  l1.qtyMilli = 2000;
  l1.unitPriceCents = 450000;
  l1.issuedAt = '2026-03-14T10:30:00.000Z';
  const l2 = Tax.computeLine({ unitPriceCents: 50000, qtyMilli: 1000, rateKey: 'IVA_NOR' });
  l2.productCode = 'E2E2';
  l2.description = 'Água 1.5L <promo&>';
  l2.qtyMilli = 1000;
  l2.unitPriceCents = 50000;
  l2.issuedAt = '2026-03-14T10:30:00.000Z';
  const totals = Tax.computeTotals([l1, l2], { withholdingPct: 650 });
  return {
    seq: 1,
    docKey: 'FT|A|2026|1',
    docNo: 'FT 2026/1',
    type: 'FT',
    series: 'A',
    year: 2026,
    n: 1,
    issuedAt: '2026-03-14T10:30:00.000Z',
    systemEntryAt: '2026-03-14T10:30:05.000Z',
    customer: { id: 'CF', name: 'Consumidor final', taxId: '999999999' },
    lines: [l1, l2],
    netCents: totals.netCents,
    taxCents: totals.taxCents,
    grossCents: totals.grossCents,
    withholdingCents: totals.withholdingCents,
    currency: 'AOA',
    status: 'issued',
    hash: 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2',
  };
}

function ncFixture() {
  const l = Tax.computeLine({ unitPriceCents: 100000, qtyMilli: 1000, rateKey: 'IVA_NOR' });
  l.description = 'Devolução Água 1.5L';
  l.qtyMilli = 1000;
  l.unitPriceCents = 100000;
  l.issuedAt = '2026-03-15T09:00:00.000Z';
  const totals = Tax.computeTotals([l]);
  return {
    seq: 2,
    docKey: 'NC|A|2026|1',
    docNo: 'NC 2026/1',
    type: 'NC',
    series: 'A',
    year: 2026,
    n: 1,
    issuedAt: '2026-03-15T09:00:00.000Z',
    systemEntryAt: '2026-03-15T09:00:05.000Z',
    customer: null,
    lines: [l],
    netCents: totals.netCents,
    taxCents: totals.taxCents,
    grossCents: totals.grossCents,
    withholdingCents: 0,
    currency: 'AOA',
    status: 'issued',
    hash: 'b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4',
  };
}

function buildXml() {
  return Saft.buildAuditFile({
    company: COMPANY,
    period: PERIOD,
    customers: [{ id: 'CF', name: 'Consumidor final' }],
    products: [
      { code: 'E2E1', description: 'Arroz 5kg', type: 'P', uom: 'UN' },
      { code: 'E2E2', description: 'Água 1.5L', type: 'P', uom: 'UN' },
    ],
    docs: [docFixture(), ncFixture()],
    taxRates: Tax.rates,
    software: SOFTWARE,
  });
}

describe('SAF-T Header', () => {
  it('raiz com namespace AO_1.01_01', () => {
    const xml = buildXml();
    assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
    assert.ok(xml.includes('<AuditFile xmlns="urn:OECD:StandardAuditFile-Tax:AO_1.01_01">'));
    assert.ok(xml.trim().endsWith('</AuditFile>'));
  });
  it('empresa + NIF + exercício + moeda', () => {
    const xml = buildXml();
    assert.ok(xml.includes('<TaxRegistrationNumber>541703483</TaxRegistrationNumber>'));
    assert.ok(xml.includes('<FiscalYear>2026</FiscalYear>'));
    assert.ok(xml.includes('<StartDate>2026-01-01</StartDate>'));
    assert.ok(xml.includes('<EndDate>2026-12-31</EndDate>'));
    assert.ok(xml.includes('<CurrencyCode>AOA</CurrencyCode>'));
  });
  it('identificação do software (validação AGT)', () => {
    const xml = buildXml();
    assert.ok(xml.includes('<ProductID>NexFatura::MiniPDV</ProductID>'));
    assert.ok(
      xml.includes('<SoftwareValidationNumber>AGT-000/AGT/2026</SoftwareValidationNumber>')
    );
  });
  it('escapa XML no nome da empresa', () => {
    const xml = buildXml();
    assert.ok(xml.includes('<CompanyName>Mercado &amp; Filhos, Lda</CompanyName>'));
    assert.ok(!xml.includes('Mercado & Filhos'));
  });
  it('recusa company sem NIF (fail-closed)', () => {
    assert.throws(() =>
      Saft.buildAuditFile({
        company: { name: 'X', nif: '' },
        period: PERIOD,
        docs: [],
        taxRates: Tax.rates,
      })
    );
  });
});

describe('SAF-T MasterFiles', () => {
  it('Customer consumidor final com NIF 999999999', () => {
    const xml = buildXml();
    assert.ok(xml.includes('<CustomerTaxID>999999999</CustomerTaxID>'));
    assert.ok(xml.includes('<CustomerID>CF</CustomerID>'));
  });
  it('Produtos com ProductNumberCode (sem UoM no bloco Product)', () => {
    const xml = buildXml();
    assert.ok(xml.includes('<ProductCode>E2E1</ProductCode>'));
    assert.ok(xml.includes('<ProductNumberCode>E2E1</ProductNumberCode>'));
    assert.ok(!xml.includes('<UoM>UN</UoM>'));
  });
  it('Customers com AccountID e SelfBillingIndicator', () => {
    const xml = buildXml();
    assert.ok(xml.includes('<AccountID>Desconhecido</AccountID>'));
    assert.ok(xml.includes('<SelfBillingIndicator>0</SelfBillingIndicator>'));
    assert.ok(!xml.includes('<CustomerType>'));
  });
  it('TaxTable com TaxTableEntry e TaxCountryRegion', () => {
    const xml = buildXml();
    assert.ok(xml.includes('<TaxTableEntry>'));
    assert.ok(xml.includes('<TaxCountryRegion>AO</TaxCountryRegion>'));
    assert.ok(xml.includes('<TaxCode>NOR</TaxCode>'));
    assert.ok(xml.includes('<TaxPercentage>14</TaxPercentage>'));
    const tabela = xml.slice(xml.indexOf('<TaxTable>'), xml.indexOf('</TaxTable>'));
    assert.ok(!tabela.includes('<Tax>'));
  });
  it('validação estrutural fail-closed', () => {
    const xml = buildXml();
    const r = Saft.validarEstrutura(xml);
    assert.equal(r.ok, true);
    assert.equal(r.errors.length, 0);
    const ruim = xml.replace('<HashControl>1</HashControl>', '');
    assert.equal(Saft.validarEstrutura(ruim).ok, false);
  });
});

describe('SAF-T SalesInvoices', () => {
  it('contadores e totais de entrada', () => {
    const xml = buildXml();
    assert.ok(xml.includes('<NumberOfEntries>2</NumberOfEntries>'));
    // FT: credit; NC: debit (abate)
    assert.ok(xml.includes('<TotalCredit>' + Saft.amt(950000) + '</TotalCredit>'));
    assert.ok(xml.includes('<TotalDebit>' + Saft.amt(100000) + '</TotalDebit>'));
  });
  it('Invoice: nº, tipo, hash, datas, cliente', () => {
    const xml = buildXml();
    assert.ok(xml.includes('<InvoiceNo>FT 2026/1</InvoiceNo>'));
    assert.ok(xml.includes('<InvoiceType>FT</InvoiceType>'));
    assert.ok(xml.includes('<InvoiceType>NC</InvoiceType>'));
    assert.ok(
      xml.includes('<Hash>a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2</Hash>')
    );
    assert.ok(xml.includes('<SystemEntryDate>2026-03-14 10:30:05</SystemEntryDate>'));
    assert.ok(xml.includes('<CustomerTaxID>999999999</CustomerTaxID>'));
  });
  it('Invoice conforme 1.01_01: DocumentStatus, HashControl, SpecialRegimes', () => {
    const xml = buildXml();
    assert.ok(xml.includes('<HashControl>1</HashControl>'));
    assert.ok(xml.includes('<SpecialRegimes>'));
    assert.ok(xml.includes('<SelfBillingIndicator>0</SelfBillingIndicator>'));
    assert.ok(xml.includes('<CashVATSchemeIndicator>0</CashVATSchemeIndicator>'));
    assert.ok(xml.includes('<ThirdPartiesBillingIndicator>0</ThirdPartiesBillingIndicator>'));
    assert.ok(xml.includes('<SourceID>POS</SourceID>'));
    // InvoiceStatus não pode aparecer duplicado fora de DocumentStatus.
    const primeira = xml.indexOf('<Invoice>');
    const docStatus = xml.indexOf('<DocumentStatus>', primeira);
    assert.ok(xml.indexOf('<InvoiceStatus>') > docStatus);
  });
  it('Linhas com UnitOfMeasure e Description', () => {
    const xml = buildXml();
    assert.ok(xml.includes('<UnitOfMeasure>UN</UnitOfMeasure>'));
    assert.ok(xml.includes('<Description>Arroz 5kg</Description>'));
  });
  it('Linhas: Quantity 3 casas, UnitPrice, CreditAmount (FT) / DebitAmount (NC)', () => {
    const xml = buildXml();
    assert.ok(xml.includes('<Quantity>2.000</Quantity>'));
    assert.ok(xml.includes('<UnitPrice>4500.00</UnitPrice>'));
    assert.ok(xml.includes('<CreditAmount>' + Saft.amt(789474) + '</CreditAmount>'));
    assert.ok(xml.includes('<DebitAmount>' + Saft.amt(87719) + '</DebitAmount>'));
  });
  it('escape de descrição com <promo&>', () => {
    const xml = buildXml();
    assert.ok(xml.includes('Água 1.5L &lt;promo&amp;&gt;'));
  });
  it('DocumentTotals coerentes (net+tax==gross) + retenção IRT', () => {
    const xml = buildXml();
    assert.ok(xml.includes('<NetTotal>8333.34</NetTotal>'));
    assert.ok(xml.includes('<GrossTotal>9500.00</GrossTotal>'));
    assert.ok(xml.includes('<WithholdingTaxAmount>541.67</WithholdingTaxAmount>'));
  });
  it('ExemptionReason presente em linha isenta', () => {
    const doc = docFixture();
    const lise = Tax.computeLine({
      unitPriceCents: 100000,
      qtyMilli: 1000,
      rateKey: 'IVA_ISE',
      exemptionReason: 'CIVA art. 9.º',
    });
    lise.description = 'Serviço isento';
    lise.qtyMilli = 1000;
    lise.unitPriceCents = 100000;
    lise.issuedAt = doc.issuedAt;
    doc.lines = [lise];
    doc.netCents = 100000;
    doc.taxCents = 0;
    doc.grossCents = 100000;
    doc.withholdingCents = 0;
    const xml = Saft.buildAuditFile({
      company: COMPANY,
      period: PERIOD,
      customers: [],
      products: [],
      docs: [doc],
      taxRates: Tax.rates,
      software: SOFTWARE,
    });
    assert.ok(xml.includes('<ExemptionReason>CIVA art. 9.º</ExemptionReason>'));
  });
});

describe('SAF-T GeneralLedgerEntries', () => {
  it('partidas dobradas por documento (clientes/vendas/IVA)', () => {
    const xml = buildXml();
    assert.ok(xml.includes('<NumberOfEntries>2</NumberOfEntries>'));
    assert.ok(xml.includes('<AccountID>212</AccountID>')); // clientes (FT)
    assert.ok(xml.includes('<AccountID>431</AccountID>')); // abate clientes (NC)
    assert.ok(xml.includes('<AccountID>711</AccountID>')); // vendas
    assert.ok(xml.includes('<AccountID>2433</AccountID>')); // IVA liquidado
  });
});

describe('amt/formatos decimais SAF-T', () => {
  it('amt: centavos → "1234.56" (ponto decimal)', () => {
    assert.equal(Saft.amt(123456), '1234.56');
    assert.equal(Saft.amt(5), '0.05');
    assert.equal(Saft.amt(0), '0.00');
  });
});
