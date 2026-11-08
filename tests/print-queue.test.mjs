/**
 * print-queue.test.mjs — PrintQueue (www/js/print-queue.js, v1.7)
 * Regressão da fila de impressão: serialização estrita, isolamento de
 * falhas (um job que rebenta não mata os seguintes) e contador pendente.
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, loadModule } from './helpers/env.mjs';

const sandbox = createSandbox();
loadModule(sandbox, 'print-queue.js');
const PrintQueue = sandbox.window.PrintQueue;

/** Deferred manual para controlar a ordem de resolução nos testes. */
function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('PrintQueue — fila de impressão', () => {
  beforeEach(() => PrintQueue._reset());

  it('executa um job de cada vez (concorrência máxima = 1)', async () => {
    let active = 0;
    let maxActive = 0;
    const jobs = [0, 1, 2].map(() =>
      PrintQueue.enqueue(async () => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        await new Promise((r) => setTimeout(r, 5));
        active -= 1;
      })
    );
    await Promise.all(jobs);
    assert.equal(maxActive, 1); // nunca houve dois em paralelo
  });

  it('respeita a ordem FIFO mesmo com durações diferentes', async () => {
    const order = [];
    // O 1.º demora mais, mas o 2.º tem de esperar pela vez dele.
    const first = deferred();
    const p1 = PrintQueue.enqueue(() =>
      first.promise.then(() => {
        order.push(1);
      })
    );
    const p2 = PrintQueue.enqueue(async () => {
      order.push(2);
    });
    setTimeout(() => first.resolve(), 10);
    await Promise.all([p1, p2]);
    assert.deepEqual(order, [1, 2]);
  });

  it('falha é isolada: job que rejeita não impede os seguintes', async () => {
    const results = [];
    const boom = PrintQueue.enqueue(async () => {
      throw new Error('impressora caiu');
    });
    const after = PrintQueue.enqueue(async () => {
      results.push('correu');
      return 'ok';
    });
    await assert.rejects(boom, /impressora caiu/);
    assert.equal(await after, 'ok'); // sobreviveu à falha anterior
    assert.deepEqual(results, ['correu']);
  });

  it('pending() reflete trabalhos em curso e zera no fim', async () => {
    const gate = deferred();
    assert.equal(PrintQueue.pending(), 0);
    const p1 = PrintQueue.enqueue(() => gate.promise);
    assert.equal(PrintQueue.pending(), 1);
    gate.resolve('x');
    assert.equal(await p1, 'x');
    assert.equal(PrintQueue.pending(), 0);
  });

  it('propaga o valor do job ao chamador e rejeita não-funções', async () => {
    assert.equal(await PrintQueue.enqueue(async () => 42), 42);
    await assert.rejects(PrintQueue.enqueue(null), /função/);
  });
});
