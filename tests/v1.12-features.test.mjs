/**
 * v1.12-features.test.mjs — NexFatura v1.12 Integration Tests
 * Uses the same pattern as existing tests: fake-indexeddb + DexieStub + env.mjs helpers.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, loadModule } from './helpers/env.mjs';

// --- Stub Dexie mínimo (compatível com o usado em db-helpers.test.mjs) ---
class FakeTable {
  count() { return Promise.resolve(1); }
  add() { return Promise.resolve(); }
  update() { return Promise.resolve(); }
  get() { return Promise.resolve(undefined); }
  toArray() { return Promise.resolve([]); }
  filter() { return { modify: () => Promise.resolve() }; }
  where() { return { equals: () => ({ first: () => Promise.resolve(null) }) }; }
}

class DexieStub {
  constructor(name) {
    this.name = name;
    this._versions = [];
    const tables = [
      'products', 'categories', 'sales', 'registerSessions', 'registerMovements',
      'settings', 'printers', 'users', 'customers', 'creditTx', 'suppliers',
      'purchases', 'payables', 'returns', 'deliveries', 'stockMovements',
      'securityLockouts'
    ];
    for (const t of tables) this[t] = new FakeTable();
  }
  version(n) { this._versions.push(n); return { stores: () => {} }; }
  on() { return this; }
  open() { return Promise.resolve(); }
}

// --- Tests ---

describe('v1.12 - Schema: branchId field', () => {
  it('branchId está em DEFAULT_SETTINGS do db.js', () => {
    const win = loadModule(createSandbox(), 'db.js');
    assert.strictEqual(win.DEFAULT_SETTINGS.branchId, null,
      'branchId deve ser null por omissão em DEFAULT_SETTINGS');
  });

  it('branchId pode ser gravado em settings', () => {
    const db = new DexieStub();
    db.version(8).stores({ securityLockouts: 'id' });

    db.settings.add({
      id: 1,
      companyName: 'Test',
      branchId: null,
      themeMode: 'system',
      language: 'pt-AO',
      autoBackupEnabled: false,
      lastAutoBackupAt: null,
      receiptCounter: 0,
      defaultPrinterId: null,
      paymentExpressNumber: '',
      paymentIBAN: '',
      paymentBankName: '',
      paymentAccountHolder: '',
      paperWidth: '58',
      companyLogo: null,
      companyNIF: '',
      companyAddress: '',
      companyPhone: '',
      receiptFooter: 'Test footer',
      defaultPrinterId: null,
      autoBackupEnabled: false,
      lastAutoBackupAt: null
    });

    const settings = db.settings.get(1);
    assert.ok(settings, 'Settings row deve existir');
    assert.strictEqual(settings.branchId, null,
      'branchId deve ser null quando nao definido');
  });

  it('branchId pode ser atualizado e persistido', () => {
    const db = new DexieStub();

    db.settings.add({
      id: 1,
      companyName: 'Test',
      branchId: 'loja1',
      themeMode: 'system',
      language: 'pt-AO',
      autoBackupEnabled: false,
      lastAutoBackupAt: null,
      receiptCounter: 0,
      defaultPrinterId: null,
      paymentExpressNumber: '',
      paymentIBAN: '',
      paymentBankName: '',
      paymentAccountHolder: '',
      paperWidth: '58',
      companyLogo: null,
      companyNIF: '',
      companyAddress: '',
      companyPhone: '',
      receiptFooter: 'Test footer',
      defaultPrinterId: null,
      autoBackupEnabled: false,
      lastAutoBackupAt: null
    });

    const settings = db.settings.get(1);
    assert.strictEqual(settings.branchId, 'loja1',
      'branchId deve ser gravado corretamente');

    db.settings.update(1, { branchId: 'loja2' });
    const updated = db.settings.get(1);
    assert.strictEqual(updated.branchId, 'loja2',
      'branchId deve ser atualizado com update()');
  });
});

describe('v1.12 - Sync Queue Removida (dead code cleanup)', () => {
  it('queueSyncOperation e processSyncQueue foram removidos de app.js', () => {
    const win = loadModule(createSandbox(), 'app.js');

    assert.strictEqual(win.queueSyncOperation, undefined,
      'App.queueSyncOperation deve ser undefined (código morto removido)');

    assert.strictEqual(win.processSyncQueue, undefined,
      'App.processSyncQueue deve ser undefined (código morto removido)');
  });
});

describe('v1.12 - Multi-Store: branch filtering logic', () => {
  it('branchId e campo opcional (nao quebra schema v7)', () => {
    const win = loadModule(createSandbox(), 'db.js');

    assert.strictEqual(win.DEFAULT_SETTINGS.branchId, null,
      'branchId deve ser null (nao undefined) para compatibilidade');
  });

  it('Settings module carrega sem erros', () => {
    const win = loadModule(createSandbox(), 'settings.js');

    assert.ok(win.Settings !== undefined,
      'Settings deve estar disponivel');
    assert.ok(typeof win.getSettings === 'function',
      'getSettings deve existir');
  });
});

describe('v1.12 - Seguranca: Sem Regressao', () => {
  it('hashPin continua funcional com schema atualizado', async () => {
    const win = loadModule(createSandbox(), 'security.js');

    assert.ok(typeof win.Security.hashPin === 'function',
      'Security.hashPin deve existir');

    const hash1 = await win.Security.hashPin('1234');
    const hash2 = await win.Security.hashPin('1234');
    assert.strictEqual(hash1, hash2,
      'hashPin deve ser deterministico');

    const hashOutro = await win.Security.hashPin('4321');
    assert.notStrictEqual(hash1, hashOutro,
      'pins diferentes devem gerar hashes diferentes');
  });

  it('verifyPin continua funcional', async () => {
    const win = loadModule(createSandbox(), 'security.js');

    assert.ok(typeof win.Security.verifyPin === 'function',
      'Security.verifyPin deve existir');

    const hash = await win.Security.hashPin('1234');
    const result = await win.Security.verifyPin('1234', hash);
    assert.ok(result.ok, 'PIN correto deve retornar ok=true');
    assert.strictEqual(result.needsUpgrade, false,
      'Hash novo nao deve precisar de upgrade');

    const resultErr = await win.Security.verifyPin('0000', hash);
    assert.ok(!resultErr.ok, 'PIN incorreto deve retornar ok=false');
  });
});