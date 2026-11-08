/**
 * pdv-core-coverage.test.mjs — Cobertura extra de pdv-core.js
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadModule, resetModuleGlobals } from '../helpers/coverage-loader.mjs';

let PdvCore;

function loadPdvCore() {
  resetModuleGlobals();
  loadModule('pdv-core.js');
  PdvCore = globalThis.PdvCore;
}

describe('PdvCore.coverage — phoneForWhatsApp', () => {
  beforeEach(loadPdvCore);

  it('local Angola number gets country code (no + prefix)', () => {
    // phoneForWhatsApp returns digits only, no '+'
    const result = PdvCore.phoneForWhatsApp('923456789');
    assert.equal(result, '244923456789');
  });

  it('leading zero discarded', () => {
    const result = PdvCore.phoneForWhatsApp('0923456789');
    // 10 digits, >9, starts with 0 → stripped → 923456789 (9 digits) → +244
    assert.equal(result, '244923456789');
  });

  it('already international (>9 digits) preserved', () => {
    assert.equal(PdvCore.phoneForWhatsApp('244923456789'), '244923456789');
  });

  it('empty returns empty', () => {
    assert.equal(PdvCore.phoneForWhatsApp(''), '');
  });

  it('null returns empty', () => {
    assert.equal(PdvCore.phoneForWhatsApp(null), '');
  });

  it('foreign format (8 digits, not starting with 9)', () => {
    // 8 digits → not 9, not >9 → returned as-is
    const result = PdvCore.phoneForWhatsApp('15551234');
    assert.equal(result, '15551234');
  });

  it('long number with leading zeros', () => {
    // 00244923... → strip zeros → still >9 → return
    const result = PdvCore.phoneForWhatsApp('0024492300000');
    assert.equal(result, '24492300000');
  });
});

describe('PdvCore.coverage — buildReminderMessage', () => {
  beforeEach(loadPdvCore);

  it('includes amount with .toFixed(2)', () => {
    const msg = PdvCore.buildReminderMessage('João', 5000);
    assert.ok(msg.includes('5000.00'));
    assert.ok(msg.includes('Kz'));
  });

  it('includes customer name', () => {
    const msg = PdvCore.buildReminderMessage('Maria', 100);
    assert.ok(msg.includes('Maria'));
  });

  it('invalid balance treated as zero', () => {
    const msg = PdvCore.buildReminderMessage('João', null);
    assert.ok(msg.includes('0.00'));
  });

  it('negative balance clamped to zero', () => {
    const msg = PdvCore.buildReminderMessage('João', -1000);
    assert.ok(msg.includes('0.00'));
  });

  it('extra text is not a parameter (3rd arg is companyName)', () => {
    const msg = PdvCore.buildReminderMessage('João', 5000, 'LojaX');
    assert.ok(msg.includes('João'));
  });
});

describe('PdvCore.coverage — buildDeliveryFromSale', () => {
  beforeEach(loadPdvCore);

  it('links delivery to sale with customer', () => {
    const sale = { id: 's1', customerId: 'c1', items: [{ name: 'A', qty: 2 }] };
    const d = PdvCore.buildDeliveryFromSale(
      sale,
      {},
      { username: 'admin' },
      '2024-01-01T00:00:00Z'
    );
    assert.equal(d.saleId, 's1');
    assert.equal(d.customerId, 'c1');
  });

  it('sale without customerId creates standalone', () => {
    const sale = { id: 's2', items: [] };
    const d = PdvCore.buildDeliveryFromSale(
      sale,
      {},
      { username: 'admin' },
      '2024-01-01T00:00:00Z'
    );
    assert.equal(d.saleId, 's2');
    assert.equal(d.customerId, null);
  });

  it('invalid delivery fee falls back to 0', () => {
    const sale = { id: 's3', items: [] };
    const d = PdvCore.buildDeliveryFromSale(
      sale,
      { deliveryFee: 'abc' },
      { username: 'admin' },
      '2024-01-01T00:00:00Z'
    );
    assert.equal(d.fee, 0);
  });

  it('valid delivery fee', () => {
    const sale = { id: 's4', items: [] };
    const d = PdvCore.buildDeliveryFromSale(
      sale,
      { fee: 500 },
      { username: 'admin' },
      '2024-01-01T00:00:00Z'
    );
    assert.equal(d.fee, 500);
  });
});

describe('PdvCore.coverage — computeTotals edge cases', () => {
  beforeEach(loadPdvCore);

  it('discount in percent > 100 is clamped', () => {
    const r = PdvCore.computeTotals(100, 0, 150, 'percent');
    assert.ok(r.discount >= 0);
    assert.ok(r.total >= 0);
  });

  it('discount in amount exceeds subtotal', () => {
    const r = PdvCore.computeTotals(100, 0, 200, 'amount');
    assert.ok(r.total >= 0);
  });

  it('negative discount is zero', () => {
    const r = PdvCore.computeTotals(100, 0, -50, 'amount');
    assert.equal(r.discount, 0);
  });

  it('line discounts sum with global', () => {
    const r = PdvCore.computeTotals(1000, [100, 200], 100, 'amount');
    assert.ok(r.total <= 1000);
  });

  it('zero subtotal', () => {
    const r = PdvCore.computeTotals(0, [], 0, 'amount');
    assert.equal(r.total, 0);
  });

  it('default type (no type param)', () => {
    const r = PdvCore.computeTotals(100, [], 10);
    assert.ok(r.total <= 100);
  });
});

describe('PdvCore.coverage — itemsToText', () => {
  beforeEach(loadPdvCore);

  it('empty cart', () => assert.equal(PdvCore.itemsToText([]), ''));
  it('null cart', () => assert.equal(PdvCore.itemsToText(null), ''));
  it('undefined cart', () => assert.equal(PdvCore.itemsToText(undefined), ''));
  it('single item', () => {
    const text = PdvCore.itemsToText([{ name: 'Beer', qty: 2 }]);
    assert.ok(text.includes('2'));
    assert.ok(text.includes('Beer'));
  });
  it('multiple items joined', () => {
    const text = PdvCore.itemsToText([
      { name: 'A', qty: 1 },
      { name: 'B', qty: 3 },
    ]);
    assert.ok(text.includes('A'));
    assert.ok(text.includes('B'));
  });
});
