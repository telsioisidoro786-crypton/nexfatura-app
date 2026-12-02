/** Testes de batches.js (v1.24). */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let Batches;
let linhas;

function load() {
  linhas = [];
  globalThis.window = globalThis;
  globalThis.db = {
    stockBatches: {
      where: (campo) => ({
        equals: (v) => ({
          first: async () => linhas.find((l) => l[campo] === v) || undefined,
          toArray: async () => linhas.filter((l) => l[campo] === v),
        }),
      }),
      add: async (r) => { const id = linhas.length + 1; linhas.push({ id, ...r }); return id; },
      update: async (id, patch) => { const l = linhas.find((x) => x.id === id); if (l) Object.assign(l, patch); },
      toArray: async () => linhas,
    },
  };
  delete require.cache[require.resolve('../../www/js/batches.js')];
  require('../../www/js/batches.js');
  Batches = globalThis.Batches;
}

describe('Batches.coverage', () => {
  beforeEach(load);

  it('regista lote com validade', async () => {
    await Batches.registrar({ productId: 1, batch: 'L1', expiry: '2026-12-31', qty: 10, purchaseId: 5 });
    assert.equal(linhas.length, 1);
    assert.equal(linhas[0].batch, 'L1');
    assert.equal(linhas[0].qty, 10);
  });

  it('não regista quando não há lote nem validade', async () => {
    await Batches.registrar({ productId: 1, qty: 10 });
    assert.equal(linhas.length, 0);
  });

  it('soma quantidade ao mesmo lote da mesma compra', async () => {
    await Batches.registrar({ productId: 1, batch: 'L1', expiry: '2026-12-31', qty: 10, purchaseId: 5 });
    await Batches.registrar({ productId: 1, batch: 'L1', expiry: '2026-12-31', qty: 5, purchaseId: 5 });
    assert.equal(linhas.length, 1);
    assert.equal(linhas[0].qty, 15);
  });

  it('deteta stock expirado', async () => {
    await Batches.registrar({ productId: 1, batch: 'L-OLD', expiry: '2020-01-01', qty: 3 });
    const e = await Batches.estado(1);
    assert.equal(e.status, 'expirado');
  });

  it('deteta lote próximo de expirar', async () => {
    const perto = new Date(Date.now() + 5 * 24 * 3600 * 1000).toISOString().slice(0, 10);
    await Batches.registrar({ productId: 2, batch: 'L-NEW', expiry: perto, qty: 5 });
    const e = await Batches.estado(2);
    assert.equal(e.status, 'proximo');
  });

  it('alertas globais incluem só lotes a expirar', async () => {
    await Batches.registrar({ productId: 1, batch: 'A', expiry: '2020-01-01', qty: 2 });
    await Batches.registrar({ productId: 2, batch: 'B', expiry: '2099-01-01', qty: 2 });
    const a = await Batches.alertas();
    assert.equal(a.length, 1);
    assert.equal(a[0].batch, 'A');
  });
});
