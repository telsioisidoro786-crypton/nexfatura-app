/**
 * purchases-coverage.test.mjs — Cobertura do módulo purchases.js
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadModule, resetModuleGlobals } from '../helpers/coverage-loader.mjs';

let Purchases;

function loadPurchases() {
  resetModuleGlobals();
  loadModule('app.js');
  loadModule('db.js');
  loadModule('purchases.js');
  Purchases = globalThis.Purchases;
}

describe('Purchases.coverage — module loaded', () => {
  beforeEach(loadPurchases);

  it('Purchases object exists', () => {
    assert.ok(Purchases);
    assert.equal(typeof Purchases.init, 'function');
  });
});
