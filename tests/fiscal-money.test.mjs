/**
 * fiscal-money.test.mjs — Módulos puros do motor fiscal:
 * FiscalSha256 (vetores FIPS), FiscalMoney (centavos), FiscalTaxRules, FiscalValidate.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, loadModule } from './helpers/env.mjs';

const sandbox = createSandbox();
loadModule(sandbox, 'fiscal/sha256.js');
loadModule(sandbox, 'fiscal/money.js');
loadModule(sandbox, 'fiscal/tax-rules.js');
loadModule(sandbox, 'fiscal/validate.js');
const Sha = sandbox.window.FiscalSha256;
const M = sandbox.window.FiscalMoney;
const T = sandbox.window.FiscalTaxRules;
const V = sandbox.window.FiscalValidate;

describe('FiscalSha256 — vetores FIPS 180-4', () => {
  it('"" → e3b0c44298fc1c14…', () =>
    assert.equal(
      Sha.sha256Hex(''),
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
    ));
  it('"abc" → ba7816bf8f01cfea…', () =>
    assert.equal(
      Sha.sha256Hex('abc'),
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    ));
  it('bloco > 1 chunk (padding multi-bloco)', () =>
    assert.equal(
      Sha.sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'),
      // Vetor FIPS 180-4 (verificado contra crypto.createHash do Node)
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1'
    ));
  it('~1M bytes de "a" (comprimento ≥ 2^20 bits)', () =>
    assert.equal(
      Sha.sha256Hex('a'.repeat(1000000)),
      'cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0'
    ));
  it('UTF-8 (acentos pt-AO)', () => {
    // echo -n "ção" | sha256sum
    assert.equal(
      Sha.sha256Hex('ção'),
      '4ab2d81279c483cb89ff8224683c386fc9ad7837c9fe19a3f6c32af25384bdaf'
    );
  });
  it('bytes/ArrayBuffer ok', () => {
    const bytes = Sha.sha256Bytes('abc');
    assert.equal(bytes.length, 32);
    assert.equal(Sha.sha256Hex(new TextEncoder().encode('abc')), Sha.sha256Hex('abc'));
  });
  it('input inválido → throw', () => assert.throws(() => Sha.sha256Hex(42), /inválido/));
});

describe('FiscalMoney — centavos inteiros', () => {
  it('toCents: 4500 → 450000', () => assert.equal(M.toCents(4500), 450000));
  it('toCents: 0.29 → 29 (resíduo binário corrigido)', () => assert.equal(M.toCents(0.29), 29));
  it('toCents: "1.250,50" → 125050 (pt-AO)', () => assert.equal(M.toCents('1.250,50'), 125050));
  it('toCents: "0,85" → 85', () => assert.equal(M.toCents('0,85'), 85));
  it('toCents: "4500" → 450000', () => assert.equal(M.toCents('4500'), 450000));
  it('toCents: "1.250" → 125000 (milhares)', () => assert.equal(M.toCents('1.250'), 125000));
  it('toCents: NaN/undefined → 0', () => {
    assert.equal(M.toCents(NaN), 0);
    assert.equal(M.toCents(undefined), 0);
  });
  it('roundHalfUp simétrico: 2.5→3 e -2.5→-3', () => {
    assert.equal(M.roundHalfUp(2.5), 3);
    assert.equal(M.roundHalfUp(-2.5), -3);
    assert.equal(M.roundHalfUp(2.4), 2);
  });
  it('mulQty: 450000 × 2000 mili → 900000 (exato)', () =>
    assert.equal(M.mulQty(450000, 2000), 900000));
  it('mulQty: 500 × 850 mili (0,85 kg) → 425 (half-up)', () =>
    assert.equal(M.mulQty(500, 850), 425));
  it('mulQty: recusa floats', () => assert.throws(() => M.mulQty(10.5, 1000), /inteiro/));
  it('format: 125050 → "1.250,50"; -5 → "-0,05"; 5 → "0,05"', () => {
    assert.equal(M.format(125050), '1.250,50');
    assert.equal(M.format(-5), '-0,05');
    assert.equal(M.format(5), '0,05');
  });
  it('formatKz inclui sufixo', () => assert.equal(M.formatKz(450000), '4.500,00 Kz'));
  it('formatQty: 850 → "0,850"; 3500 → "3,500"', () => {
    assert.equal(M.formatQty(850), '0,850');
    assert.equal(M.formatQty(3500), '3,500');
  });
  it('toQtyMilli: "0,85" → 850; 2 → 2000', () => {
    assert.equal(M.toQtyMilli('0,85'), 850);
    assert.equal(M.toQtyMilli(2), 2000);
  });
});

describe('FiscalTaxRules — IVA 14% bruto-incluído', () => {
  it('4500 Kz × 2 un → net+tax == gross ao cêntimo', () => {
    const l = T.computeLine({ unitPriceCents: 450000, qtyMilli: 2000, rateKey: 'IVA_NOR' });
    assert.equal(l.grossCents, 900000);
    assert.equal(l.netCents + l.taxCents, l.grossCents);
    // 9000,00 / 1,14 = 7894,74 (net) → tax 1105,26
    assert.equal(l.netCents, 789474);
    assert.equal(l.taxCents, 110526);
    // l.rate vem do realm do sandbox — spread para o realm externo antes do deepEqual
    assert.deepEqual({ ...l.rate }, { type: 'IVA', code: 'NOR', pct: 14, key: 'IVA_NOR' });
  });
  it('isento sem motivo legal → throw (fail-closed)', () =>
    assert.throws(
      () => T.computeLine({ unitPriceCents: 100, qtyMilli: 1000, rateKey: 'IVA_ISE' }),
      /ISE exige/
    ));
  it('isento com motivo → net=gross, tax=0', () => {
    const l = T.computeLine({
      unitPriceCents: 100000,
      qtyMilli: 1000,
      rateKey: 'IVA_ISE',
      exemptionReason: 'CIVA art. 9.º',
    });
    assert.equal(l.netCents, 100000);
    assert.equal(l.taxCents, 0);
  });
  it('totals multi-linha somam em inteiros', () => {
    const a = T.computeLine({ unitPriceCents: 333333, qtyMilli: 1000, rateKey: 'IVA_NOR' });
    const b = T.computeLine({ unitPriceCents: 77777, qtyMilli: 3000, rateKey: 'IVA_NOR' });
    const t = T.computeTotals([a, b], { withholdingPct: 650 });
    assert.equal(t.netCents + t.taxCents, t.grossCents);
    assert.equal(t.withholdingCents, M.applyPct(t.netCents, 650));
  });
  it('configure: override de taxa', () => {
    T.configure({ rates: { IVA_NOR: { pct: 16 } } });
    const l = T.computeLine({ unitPriceCents: 100000, qtyMilli: 1000, rateKey: 'IVA_NOR' });
    assert.equal(l.rate.pct, 16);
    assert.equal(l.netCents + l.taxCents, l.grossCents);
    T.configure({ rates: { IVA_NOR: { pct: 14 } } }); // restaura
  });
});

describe('FiscalValidate — schemas e NIF', () => {
  it('NIF válido: 9 dígitos; 999999999 consumidor final', () => {
    assert.equal(V.isValidNIF('541703483'), true);
    assert.equal(V.isValidNIF('999999999'), true);
    assert.equal(V.isValidNIF('123'), false);
    assert.equal(V.isValidNIF('12345678A'), false);
  });
  it('invoiceInput válido passa', () => {
    assert.doesNotThrow(() =>
      V.assert(V.schemas.invoiceInput, {
        type: 'FT',
        lines: [{ description: 'Arroz', unitPriceCents: 100, qtyMilli: 1000, rateKey: 'IVA_NOR' }],
      })
    );
  });
  it('recusa tipo desconhecido, sem linhas, linha sem rateKey', () => {
    assert.throws(() => V.assert(V.schemas.invoiceInput, { type: 'XX', lines: [{}] }), /inválido/);
    assert.throws(() => V.assert(V.schemas.invoiceInput, { type: 'FT', lines: [] }), /mínimo 1/);
    assert.throws(
      () =>
        V.assert(V.schemas.invoiceInput, {
          type: 'FT',
          lines: [{ description: 'x', unitPriceCents: 100, qtyMilli: 1000, rateKey: 'IVA_XX' }],
        }),
      /rateKey/
    );
  });
  it('erro tem .errors com caminhos', () => {
    try {
      V.assert(V.schemas.invoiceInput, { type: 'FT', lines: [] });
      assert.fail('devia lançar');
    } catch (e) {
      assert.equal(e.name, 'FiscalValidationError');
      assert.ok(e.errors.some((er) => er.path === 'lines'));
    }
  });
});
