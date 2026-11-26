/**
 * fiscal-ui-coverage.test.mjs — Cobertura de fiscal-ui.js
 * (helpers puros + carregamento standalone sem DOM/db)
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { loadModule, resetModuleGlobals } from '../helpers/coverage-loader.mjs';

describe('FiscalUI (fiscal-ui.js)', () => {
  it('carrega standalone e expõe a API', () => {
    resetModuleGlobals();
    loadModule('app.js');
    loadModule('fiscal-ui.js');
    assert.ok(globalThis.FiscalUI);
    for (const k of ['init', 'onShow', 'refresh']) {
      assert.equal(typeof globalThis.FiscalUI[k], 'function');
    }
  });

  it('_fmtDateTime formata ISO local', () => {
    resetModuleGlobals();
    loadModule('fiscal-ui.js');
    const out = globalThis.FiscalUI._fmtDateTime('2026-05-03T14:05:00.000Z');
    assert.match(out, /2026/);
    assert.match(out, /\d{2}:\d{2}/);
    assert.equal(globalThis.FiscalUI._fmtDateTime(null), '—');
  });

  it('_sigBadgeKey mapeia sigState → chave i18n', () => {
    resetModuleGlobals();
    loadModule('fiscal-ui.js');
    const b = globalThis.FiscalUI._sigBadgeKey;
    assert.equal(b('signed'), 'fiscal.doc.state_signed');
    assert.equal(b('pending-sign'), 'fiscal.doc.state_pending');
    assert.equal(b(undefined), 'fiscal.doc.state_unsigned');
  });

  it('_buildFiscalDocText inclui n.º, NIF, IVA, total e hash AGT', () => {
    resetModuleGlobals();
    loadModule('printer.js');
    loadModule('fiscal-ui.js');
    const texto = globalThis.FiscalUI._buildFiscalDocText(
      {
        type: 'FT',
        docNo: 'FT 2026/7',
        issuedAt: '2026-11-26T10:00:00.000Z',
        customer: { name: 'João', taxId: '123456789' },
        lines: [
          {
            description: 'Café',
            qtyMilli: 2000,
            unitPriceCents: 350,
            grossCents: 700,
          },
        ],
        netCents: 1000,
        taxCents: 140,
        grossCents: 1140,
        hash: 'abcdef0123456789ffffffff',
        sigState: 'signed',
      },
      { companyName: 'NexFatura', companyNIF: '999999999', paperWidth: '58' }
    );
    assert.match(texto, /FT 2026\/7/);
    assert.match(texto, /Contribuinte: 123456789/);
    assert.match(texto, /IVA: 1\.40/);
    assert.match(texto, /TOTAL: 11\.40/);
    assert.match(texto, /Hash AGT: abcdef0123456789/);
    assert.match(texto, /Assinado digitalmente/);
  });
});
