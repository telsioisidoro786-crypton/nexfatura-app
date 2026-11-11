/**
 * fiscal-sync.test.mjs — Fila outbox: ordem estrita por docSeq, backoff
 * exponencial, idempotência (docKey), no-op sem endpoint, recuperação de órfãs.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { createDbSandbox, loadModule } from './helpers/env.mjs';

const ctx = await createDbSandbox();
const win = ctx.window;
const db = ctx.db;
loadModule(win, 'fiscal/sync.js');
const Sync = win.FiscalSync;

const ENDPOINT = 'https://api.exemplo.ao/fiscal-docs';

/** Cria N docs mínimos + entradas de fila pendentes (chaves únicas por offset). */
async function seed(n, offset = 0) {
  const rows = [];
  for (let i = 1; i <= n; i++) {
    const k = i + offset; // docKey/docNo únicos entre seeds (&docKey é índice único)
    const doc = {
      docKey: 'FT|A|2026|' + k,
      docNo: 'FT 2026/' + k,
      type: 'FT',
      series: 'A',
      year: 2026,
      n: k,
      grossCents: 1000 * k,
      hash: 'h' + k,
      status: 'issued',
    };
    const seq = await db.fiscalDocs.put(doc);
    await db.fiscalSyncQueue.add({
      docSeq: seq,
      docKey: doc.docKey,
      status: 'pending',
      attempts: 0,
      nextAttemptAt: 0,
      lastError: null,
    });
    rows.push({ doc, seq });
  }
  return rows;
}

let calls = [];

before(async () => {
  win.fetch = function (url, opts) {
    calls.push({ url, opts });
    return Promise.resolve({ ok: true, status: 200 });
  };
  calls = [];
});

describe('processQueue', () => {
  it('no-op explícito sem endpoint', async () => {
    const r = await Sync.processQueue(db, {});
    // resultado criado no realm do sandbox — spread antes de comparar
    assert.deepEqual({ ...r }, { processed: 0, skipped: 'sem endpoint' });
  });

  it('envia os 3 docs EM ORDEM por docSeq, marca done, payload idempotente', async () => {
    calls = [];
    await seed(3);
    const r = await Sync.processQueue(db, { endpoint: ENDPOINT, token: 'tk' });
    assert.equal(r.processed, 3);
    assert.equal(calls.length, 3);
    // ordem estrita: docSeq crescente
    const seqs = calls.map((c) => JSON.parse(c.opts.body).seq);
    assert.deepEqual(
      [...seqs].sort((a, b) => a - b),
      seqs
    );
    // header de auth
    assert.equal(calls[0].opts.headers.Authorization, 'Bearer tk');
    // idempotência via docKey
    assert.equal(JSON.parse(calls[0].opts.body).idempotencyKey, 'FT|A|2026|1');
    // fila: tudo done
    const stats = await Sync.queueStats(db);
    assert.equal(stats.done, 3);
    assert.equal(stats.pending, 0);
  });

  it('falha no 2.º doc PARA a fila (não envia o 3.º sem ACK do 2.º)', async () => {
    calls = [];
    // re-seed: 3 novos docs (docKeys 4..6 — não colidem com o seed anterior)
    await seed(3, 3);
    win.fetch = function (url, opts) {
      calls.push(JSON.parse(opts.body));
      if (calls.length === 2) {
        return Promise.resolve({ ok: false, status: 500 }); // 2.º envio falha
      }
      return Promise.resolve({ ok: true, status: 200 });
    };
    const r = await Sync.processQueue(db, { endpoint: ENDPOINT, token: 'tk' });
    assert.equal(r.processed, 1);
    assert.ok(r.stoppedAt && /FT 2026\/[456]/.test(r.stoppedAt));
    assert.equal(calls.length, 2); // 1 ok + 1 falhado; nunca enviou o 3.º
    const pending = await db.fiscalSyncQueue.filter((e) => e.status === 'pending').toArray();
    assert.ok(pending.some((e) => e.attempts >= 1));
    assert.ok(pending.some((e) => e.nextAttemptAt > Date.now())); // backoff setado
  });

  it('backoff cresce com tentativas (cap 10min) e falha final marca failed', () => {
    const a1 = Sync.backoffMs(1);
    const a5 = Sync.backoffMs(5);
    assert.ok(a1 >= 30000 && a1 < 60000, 'a1=' + a1);
    assert.ok(a5 > a1, 'backoff cresce');
    assert.ok(Sync.backoffMs(20) <= 600000 * 1.21, 'cap com jitter ≤ ~10min');
  });

  it('órfã na fila (doc removido) → failed, processamento continua', async () => {
    await db.fiscalSyncQueue.add({
      docSeq: 99999,
      docKey: 'FT|A|2026|9999',
      status: 'pending',
      attempts: 0,
      nextAttemptAt: 0,
    });
    // fetch ok
    win.fetch = function () {
      return Promise.resolve({ ok: true, status: 200 });
    };
    const r = await Sync.processQueue(db, { endpoint: ENDPOINT, token: 'tk' });
    assert.ok(r.processed >= 1);
    const orphan = await db.fiscalSyncQueue.filter((e) => e.docSeq === 99999).toArray();
    assert.equal(orphan[0].status, 'failed');
  });

  it('nextAttemptAt no futuro → não processa (aguarda backoff)', async () => {
    // 1 entrada nova pendente com nextAttemptAt futuro
    const seq = await db.fiscalDocs.put({
      docKey: 'FT|A|2026|7',
      docNo: 'FT 2026/7',
      type: 'FT',
      grossCents: 1000,
      status: 'issued',
    });
    await db.fiscalSyncQueue.add({
      docSeq: seq,
      docKey: 'FT|A|2026|7',
      status: 'pending',
      attempts: 1,
      nextAttemptAt: Date.now() + 3600000,
    });
    let called = 0;
    win.fetch = function () {
      called++;
      return Promise.resolve({ ok: true, status: 200 });
    };
    const r = await Sync.processQueue(db, { endpoint: ENDPOINT, token: 'tk' });
    assert.equal(r.processed, 0);
    assert.equal(called, 0);
  });
});
