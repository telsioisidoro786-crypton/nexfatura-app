/**
 * pdv-coverage.test.mjs — Cobertura do módulo pdv.js
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadModule, resetModuleGlobals } from '../helpers/coverage-loader.mjs';

let PDV;

function loadPDV() {
  resetModuleGlobals();
  loadModule('app.js');
  loadModule('db.js');
  loadModule('pdv.js');
  PDV = globalThis.PDV;
}

describe('PDV.coverage — module loaded', () => {
  beforeEach(loadPDV);

  it('PDV object exists', () => {
    assert.ok(PDV);
    assert.equal(typeof PDV.init, 'function');
  });
});
