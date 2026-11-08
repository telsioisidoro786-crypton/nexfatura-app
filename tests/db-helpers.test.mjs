/**
 * db-helpers.test.mjs — helpers globais de www/js/db.js
 * hashPin: baseline de regressão ANTES da migração para PBKDF2/WebCrypto
 * (ver [[Segurança e Riscos]] no vault). Vetores calculados a partir do
 * algoritmo atual em 2026-08-23.
 *
 * db.js precisa de um global `Dexie` — usamos um stub mínimo que satisfaz o
 * encadeamento síncrono + cadeia dbReady, sem IndexedDB real.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, loadModule } from './helpers/env.mjs';

// Stub Dexie: apenas o necessário para db.js carregar sem erros.
class FakeTable {
  count() {
    return Promise.resolve(1);
  }
  add() {
    return Promise.resolve();
  }
  update() {
    return Promise.resolve();
  }
  get() {
    return Promise.resolve(undefined);
  }
  toArray() {
    return Promise.resolve([]);
  }
  filter() {
    return { modify: () => Promise.resolve() };
  }
  where() {
    return { equals: () => ({ first: () => Promise.resolve(null) }) };
  }
}

class DexieStub {
  constructor(name) {
    this.name = name;
    this._versions = [];
    const tables = [
      'products',
      'categories',
      'sales',
      'registerSessions',
      'registerMovements',
      'settings',
      'printers',
      'users',
      'customers',
      'creditTx',
      'suppliers',
      'purchases',
      'returns',
      'deliveries',
    ];
    for (const t of tables) this[t] = new FakeTable();
  }
  version(n) {
    this._versions.push(n);
    return { stores: () => {} };
  }
  on() {
    return this;
  }
  open() {
    return Promise.resolve();
  }
}

function loadDb() {
  const sandbox = createSandbox({ Dexie: DexieStub });
  loadModule(sandbox, 'db.js');
  return sandbox.window;
}

describe('hashPin — determinismo e formato', () => {
  const w = loadDb();

  it('é determinístico (mesmo PIN → mesmo hash)', () => {
    assert.equal(w.hashPin('1234'), w.hashPin('1234'));
    assert.equal(w.hashPin('0000'), w.hashPin('0000'));
  });

  it('PINs diferentes produzem hashes diferentes', () => {
    assert.notEqual(w.hashPin('1234'), w.hashPin('1235'));
    assert.notEqual(w.hashPin('0000'), w.hashPin('9999'));
  });

  it('devolve 16 caracteres hexadecimais (2×32-bit)', () => {
    assert.match(w.hashPin('1234'), /^[0-9a-f]{16}$/);
    assert.match(w.hashPin('abcd'), /^[0-9a-f]{16}$/);
  });

  it('vetores de referência (baseline pré-PBKDF2)', () => {
    assert.equal(w.hashPin('1234'), '2a849830d1429884');
    assert.equal(w.hashPin('0000'), '2a8513f4ed21830c');
    assert.equal(w.hashPin('9999'), '2a88d6342341dac0');
    assert.equal(w.hashPin('abcd'), '2a6b1c30f387ed34');
  });

  it('DEFAULT_ADMIN_PIN é «1234» (documentado — deve ser forçado a mudar)', () => {
    assert.equal(w.DEFAULT_ADMIN_PIN, '1234');
  });
});

describe('generateReceiptNumber — formato MPD-AAAAMMDD-NNNN', () => {
  const w = loadDb();

  it('usa a data local e zero-padding de 4 dígitos', () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    assert.equal(w.generateReceiptNumber(7), `MPD-${y}${m}${d}-0007`);
    assert.equal(w.generateReceiptNumber(0), `MPD-${y}${m}${d}-0000`);
    assert.equal(w.generateReceiptNumber(12345), `MPD-${y}${m}${d}-12345`);
  });
});

describe('generateBarcode — prefixo interno «2», 14 dígitos', () => {
  const w = loadDb();

  it('começa por 2 e tem 14 dígitos', () => {
    assert.match(w.generateBarcode(), /^2\d{13}$/);
  });

  it('dois códigos gerados em instantes distintos tendem a diferir', () => {
    const seen = new Set(Array.from({ length: 20 }, () => w.generateBarcode()));
    assert.ok(seen.size > 1, 'gerou sempre o mesmo código?!');
  });
});
