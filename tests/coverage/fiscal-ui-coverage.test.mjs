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
});
