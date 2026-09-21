/**
 * customers-coverage.test.mjs — Cobertura do módulo customers.js
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadModule, resetModuleGlobals } from '../helpers/coverage-loader.mjs';

let Customers;

function loadCustomers() {
  resetModuleGlobals();
  loadModule('app.js');
  loadModule('db.js');
  loadModule('customers.js');
  Customers = globalThis.Customers;
}

describe('Customers.coverage — module loaded', () => {
  beforeEach(loadCustomers);

  it('Customers object exists', () => {
    assert.ok(Customers);
    assert.equal(typeof Customers.init, 'function');
  });
});
