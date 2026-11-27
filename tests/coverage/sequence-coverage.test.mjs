/** Cobertura de sequence.js (v1.20) — contadores coordenados. */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

let Sequence;
let store;
let reservas;

function load() {
  store = {};
  reservas = [];
  globalThis.window = globalThis;
  globalThis.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
  };
  globalThis.Activation = {
    isActive: () => true,
    installationId: () => 'apk-123',
    endpoint: () => 'http://127.0.0.1:8787',
  };
  globalThis.fetch = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    reservas.push(body);
    const from = reservas.length === 1 ? 1 : 11;
    return { ok: true, json: async () => ({ ok: true, from, to: from + 9, count: 10, kind: body.kind }) };
  };
  delete require.cache[require.resolve('../../www/js/sequence.js')];
  require('../../www/js/sequence.js');
  Sequence = globalThis.Sequence;
}

describe('Sequence.coverage', () => {
  beforeEach(load);

  it('consome blocos do cache sem chamar o servidor', async () => {
    const a = await Sequence.next('receipt', '');
    const b = await Sequence.next('receipt', '');
    assert.equal(a, 1);
    assert.equal(b, 2);
    assert.equal(reservas.length, 1);
  });

  it('pede novo bloco quando o atual se esgota', async () => {
    for (let i = 1; i <= 10; i++) await Sequence.next('receipt', '');
    const n = await Sequence.next('receipt', '');
    assert.equal(n, 11);
    assert.equal(reservas.length, 2);
  });

  it('marcarLocal avança o bloco para não reusar número local', async () => {
    await Sequence.next('receipt', '');
    Sequence.marcarLocal('receipt', '', 5);
    const n = await Sequence.next('receipt', '');
    assert.equal(n, 6);
  });

  it('resetar descarta o bloco atual', async () => {
    await Sequence.next('fiscal', 'A|2026');
    Sequence.resetar('fiscal', 'A|2026');
    const n = await Sequence.next('fiscal', 'A|2026');
    assert.equal(n, 11);
    assert.equal(reservas.length, 2);
  });

  it('offline (fetch falha) devolve null para fallback local', async () => {
    globalThis.fetch = async () => { throw new Error('offline'); };
    const n = await Sequence.next('receipt', '');
    assert.equal(n, null);
  });
});
