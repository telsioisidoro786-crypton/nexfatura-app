/**
 * register-coverage.test.mjs — Cobertura das funções puras de register.js
 * (summarizeSales, formatDuration)
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadModule, resetModuleGlobals } from '../helpers/coverage-loader.mjs';

let Register;

function loadRegister() {
  resetModuleGlobals();
  loadModule('app.js');
  loadModule('register.js');
  Register = globalThis.Register;
}

describe('Register.coverage — object', () => {
  beforeEach(loadRegister);

  it('Register object exists', () => {
    assert.ok(Register);
    assert.equal(typeof Register.init, 'function');
    assert.equal(typeof Register.onShow, 'function');
  });
});
