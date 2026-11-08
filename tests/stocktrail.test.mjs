/**
 * stocktrail.test.mjs — Trilha de inventário (app.js v1.10 F2)
 * Helpers puros: buildStockMovement, settleSplit (payables), labels.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, loadModule } from './helpers/env.mjs';

const sandbox = createSandbox();
loadModule(sandbox, 'app.js');
const App = sandbox.window.App;

// ── buildStockMovement ──────────────────────────────────────────────

describe('buildStockMovement — registo de trilha', () => {
  it('saída de stock (venda) com saldo resultante', () => {
    const m = App.buildStockMovement(1, 'sale', -5, 45, {
      refType: 'sale',
      userName: 'Ana',
      note: 'MPD-20260825-001',
    });
    assert.equal(m.productId, 1);
    assert.equal(m.type, 'sale');
    assert.equal(m.delta, -5);
    assert.equal(m.resultingStock, 45);
    assert.equal(m.userName, 'Ana');
    assert.equal(m.note, 'MPD-20260825-001');
    assert.equal(m.refType, 'sale');
  });

  it('entrada (compra) delta positivo', () => {
    const m = App.buildStockMovement(2, 'purchase', 20, 20, { refType: 'purchase', refId: 99 });
    assert.equal(m.delta, 20);
    assert.equal(m.refId, 99);
    assert.equal(m.type, 'purchase');
  });

  it('estorno / devolução / ajuste / edição / inicial — todos aceites', () => {
    for (const type of ['storno', 'return', 'adjust', 'edit', 'initial']) {
      const m = App.buildStockMovement(1, type, 1, 10);
      assert.equal(m.type, type);
    }
  });

  it('delta zero → null (não registra ruído)', () => {
    assert.equal(App.buildStockMovement(1, 'sale', 0, 50), null);
  });

  it('tipo desconhecido → null', () => {
    assert.equal(App.buildStockMovement(1, 'inexistente', 5, 55), null);
  });

  it('productId faltando → null', () => {
    assert.equal(App.buildStockMovement(null, 'sale', -3, 47), null);
  });

  it('resultingStock é preservado como fornecido (não recalculado)', () => {
    const m = App.buildStockMovement(1, 'adjust', -10, 0);
    assert.equal(m.resultingStock, 0);
  });

  it('createdAt é ISO recente (< 3 s atrás)', () => {
    const m = App.buildStockMovement(1, 'sale', -1, 9);
    const age = Date.now() - new Date(m.createdAt).getTime();
    assert.ok(age < 3000, 'createdAt demasiado antigo');
  });

  it('opts omitted → campos null/default', () => {
    const m = App.buildStockMovement(3, 'return', 2, 12);
    assert.equal(m.userName, null);
    assert.equal(m.note, null);
    assert.equal(m.refType, null);
    assert.equal(m.refId, null);
  });
});

describe('STOCK_MOVEMENT_LABELS', () => {
  it('contém as 7 chaves esperadas', () => {
    const keys = Object.keys(App.STOCK_MOVEMENT_LABELS);
    assert.equal(keys.length, 7);
    assert.ok(keys.includes('sale'));
    assert.ok(keys.includes('purchase'));
    assert.ok(keys.includes('initial'));
  });
});
