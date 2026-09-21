/**
 * products-coverage.test.mjs — Cobertura do módulo products.js
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadModule, resetModuleGlobals } from '../helpers/coverage-loader.mjs';

let Products;

function loadProducts() {
  resetModuleGlobals();
  loadModule('app.js');
  loadModule('db.js');
  loadModule('products.js');
  Products = globalThis.Products;
}

describe('Products.coverage — module loaded', () => {
  beforeEach(loadProducts);

  it('Products object exists', () => {
    assert.ok(Products);
    assert.equal(typeof Products.init, 'function');
  });
});
