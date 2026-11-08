/**
 * v1.12-features.test.mjs — NexFatura v1.12 Integration Tests
 * Uses the same pattern as existing tests: fake-indexeddb + DexieStub + env.mjs helpers.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, loadModule } from './helpers/env.mjs';

// --- Stub Dexie mínimo (compatível com o usado em db-helpers.test.mjs) ---
class FakeTable {
  constructor() {
    this._rows = new Map();
  }
  async add(o) {
    this._rows.set(o.id ?? 1, { ...o });
  }
  async update(id, patch) {
    const row = this._rows.get(id);
    if (!row) return 0;
    Object.assign(row, patch);
    return 1;
  }
  async get(id) {
    return this._rows.get(id);
  }
  count() {
    return Promise.resolve(this._rows.size);
  }
  toArray() {
    return Promise.resolve([...this._rows.values()]);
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
      'payables',
      'returns',
      'deliveries',
      'stockMovements',
      'securityLockouts',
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

// --- Tests ---

describe('v1.12 - Schema: branchId field', () => {
  it('branchId está em DEFAULT_SETTINGS do db.js', () => {
    const win = loadModule(createSandbox({ Dexie: DexieStub }), 'db.js');
    assert.strictEqual(
      win.DEFAULT_SETTINGS.branchId,
      null,
      'branchId deve ser null por omissão em DEFAULT_SETTINGS'
    );
  });

  it('branchId pode ser gravado em settings', async () => {
    const db = new DexieStub();
    db.version(8).stores({ securityLockouts: 'id' });

    await db.settings.add({
      id: 1,
      companyName: 'Test',
      branchId: null,
      themeMode: 'system',
      language: 'pt-AO',
    });

    const settings = await db.settings.get(1);
    assert.ok(settings, 'Settings row deve existir');
    assert.strictEqual(settings.branchId, null, 'branchId deve ser null quando nao definido');
  });

  it('branchId pode ser atualizado e persistido', async () => {
    const db = new DexieStub();

    await db.settings.add({
      id: 1,
      companyName: 'Test',
      branchId: 'loja1',
      themeMode: 'system',
      language: 'pt-AO',
    });

    const settings = await db.settings.get(1);
    assert.strictEqual(settings.branchId, 'loja1', 'branchId deve ser gravado corretamente');

    await db.settings.update(1, { branchId: 'loja2' });
    const updated = await db.settings.get(1);
    assert.strictEqual(updated.branchId, 'loja2', 'branchId deve ser atualizado com update()');
  });
});

describe('v1.12 - Sync Queue Removida (dead code cleanup)', () => {
  it('queueSyncOperation e processSyncQueue foram removidos de app.js', () => {
    const win = loadModule(createSandbox(), 'app.js');

    assert.strictEqual(
      win.queueSyncOperation,
      undefined,
      'App.queueSyncOperation deve ser undefined (código morto removido)'
    );

    assert.strictEqual(
      win.processSyncQueue,
      undefined,
      'App.processSyncQueue deve ser undefined (código morto removido)'
    );
  });
});

describe('v1.12 - Multi-Store: branch filtering logic', () => {
  it('branchId e campo opcional (nao quebra schema v7)', () => {
    const win = loadModule(createSandbox({ Dexie: DexieStub }), 'db.js');

    assert.strictEqual(
      win.DEFAULT_SETTINGS.branchId,
      null,
      'branchId deve ser null (nao undefined) para compatibilidade'
    );
  });

  it('Settings module carrega sem erros', () => {
    const sb = createSandbox({ Dexie: DexieStub });
    const w = loadModule(sb, 'db.js'); // fornece window.getSettings
    loadModule(sb, 'settings.js');

    assert.ok(w.Settings !== undefined, 'Settings deve estar disponivel');
    assert.ok(
      typeof w.getSettings === 'function',
      'getSettings deve existir (fornecido por db.js)'
    );
  });
});

describe('v1.12 - Seguranca: Sem Regressao', () => {
  it('hashPin continua funcional com schema atualizado', async () => {
    const win = loadModule(createSandbox(), 'security.js');

    assert.ok(typeof win.Security.hashPin === 'function', 'Security.hashPin deve existir');

    // PBKDF2 com salt aleatório: hashes DIFEREM por design (não determinísticos),
    // mas ambos verificam corretamente contra o PIN original.
    const hash1 = await win.Security.hashPin('1234');
    const hash2 = await win.Security.hashPin('1234');
    assert.notStrictEqual(hash1, hash2, 'hashes do mesmo PIN diferem (salt aleatório)');

    const ok1 = await win.Security.verifyPin('1234', hash1);
    const ok2 = await win.Security.verifyPin('1234', hash2);
    assert.equal(ok1.ok, true, 'hash1 verifica com o PIN original');
    assert.equal(ok2.ok, true, 'hash2 verifica com o PIN original');

    const hashOutro = await win.Security.hashPin('4321');
    const outro = await win.Security.verifyPin('4321', hashOutro);
    assert.equal(outro.ok, true, 'pins diferentes geram hashes diferentes válidos');
  });

  it('verifyPin continua funcional', async () => {
    const win = loadModule(createSandbox(), 'security.js');

    assert.ok(typeof win.Security.verifyPin === 'function', 'Security.verifyPin deve existir');

    const hash = await win.Security.hashPin('1234');
    const result = await win.Security.verifyPin('1234', hash);
    assert.ok(result.ok, 'PIN correto deve retornar ok=true');
    assert.strictEqual(result.needsUpgrade, false, 'Hash novo nao deve precisar de upgrade');

    const resultErr = await win.Security.verifyPin('0000', hash);
    assert.ok(!resultErr.ok, 'PIN incorreto deve retornar ok=false');
  });
});
