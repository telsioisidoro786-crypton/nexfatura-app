/**
 * Testes de migração/arranque da base (v1.6) — carregam o db.js REAL num
 * sandbox com um stub Dexie mínimo, e exercitam as regras extraídas para
 * window.DbUpgrades / window.mergeWithDefaults contra tabelas falsas em
 * memória. Sem fake-indexeddb: o objetivo são as REGRAS (idempotência,
 * preservação de dados do utilizador), não o IndexedDB em si.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, loadModule } from './helpers/env.mjs';

/** Stub do Dexie suficiente para o db.js carregar sem tocar em IndexedDB. */
class FakeDexie {
  constructor() {}
  version() {
    return {
      stores() {
        return this;
      },
    };
  }
  on() {
    return this;
  }
  open() {
    return Promise.reject(new Error('sem IndexedDB nos testes'));
  }
}

const sandbox = createSandbox({ Dexie: FakeDexie });
loadModule(sandbox, 'db.js');
const { DbUpgrades, mergeWithDefaults } = sandbox.window;

/** Tabela Dexie-like suportada por um array (só o que DbUpgrades usa). */
function makeTable(rows = []) {
  let nextId = rows.reduce((m, r) => Math.max(m, r.id || 0), 0) + 1;
  return {
    _rows: rows,
    count() {
      return Promise.resolve(this._rows.length);
    },
    get(id) {
      return Promise.resolve(this._rows.find((r) => r.id === id));
    },
    add(obj) {
      const id = obj.id !== undefined ? obj.id : nextId++;
      obj.id = id;
      this._rows.push(obj);
      return Promise.resolve(id);
    },
    update(id, patch) {
      const row = this._rows.find((r) => r.id === id);
      if (!row) return Promise.resolve(0);
      Object.assign(row, patch);
      return Promise.resolve(1);
    },
    filter(fn) {
      const matches = this._rows.filter(fn);
      return {
        modify(patch) {
          matches.forEach((row) => Object.assign(row, patch));
          return Promise.resolve(matches.length);
        },
      };
    },
    toArray() {
      return Promise.resolve([...this._rows]);
    },
  };
}

function makeFakeDb({ settings = [], users = [], products = [] } = {}) {
  return {
    settings: makeTable(settings),
    users: makeTable(users),
    products: makeTable(products),
  };
}

// Defaults reais lidos do próprio módulo via mergeWithDefaults com linha vazia:
const DEFAULTS = mergeWithDefaults(undefined);

describe('DbUpgrades.ensureSettingsRow', () => {
  it('base nova cria a linha de definições id=1', async () => {
    const db = makeFakeDb();
    await DbUpgrades.ensureSettingsRow(db);
    assert.equal(await db.settings.count(), 1);
    const s = await db.settings.get(1);
    assert.equal(s.companyName, DEFAULTS.companyName);
  });

  it('instalação existente NÃO é tocada (idempotente)', async () => {
    const mine = { id: 1, companyName: 'Loja do Zé' };
    const db = makeFakeDb({ settings: [mine] });
    await DbUpgrades.ensureSettingsRow(db);
    assert.equal(await db.settings.count(), 1);
    assert.equal((await db.settings.get(1)).companyName, 'Loja do Zé');
  });
});

describe('DbUpgrades.ensureAdminUser', () => {
  it('upgrade v2→v3 cria o admin com hashPin do PIN inicial', async () => {
    const { hashPin, DEFAULT_ADMIN_PIN } = sandbox.window;
    const db = makeFakeDb();
    await DbUpgrades.ensureAdminUser(db);
    const admin = (await db.users.toArray())[0];
    assert.equal(admin.username, 'Administrador');
    assert.equal(admin.role, 'admin');
    assert.equal(admin.pinHash, hashPin(DEFAULT_ADMIN_PIN));
  });

  it('não duplica quando já existe utilizadores', async () => {
    const db = makeFakeDb({ users: [{ id: 1, username: 'Maria', role: 'admin', active: 1 }] });
    await DbUpgrades.ensureAdminUser(db);
    assert.equal(await db.users.count(), 1);
  });
});

describe('DbUpgrades.backfillMinStock', () => {
  it('produtos antigos sem limiar recebem 0; os outros ficam intactos', async () => {
    const db = makeFakeDb({
      products: [
        { id: 1, name: 'Antigo', stockQuantity: 5 },
        { id: 2, name: 'Moderno', stockQuantity: 9, minStockThreshold: 3 },
      ],
    });
    await DbUpgrades.backfillMinStock(db);
    const rows = await db.products.toArray();
    assert.equal(rows[0].minStockThreshold, 0);
    assert.equal(rows[1].minStockThreshold, 3);
  });
});

describe('DbUpgrades.patchMissingSettings — preservação de dados do utilizador', () => {
  it('preenche campos novos sem tocar nos configurados', async () => {
    const db = makeFakeDb({
      // instalação v2: só conhecia estes campos
      settings: [{ id: 1, companyName: 'Mercado Kimbo', companyLogo: 'data:x' }],
    });
    await DbUpgrades.patchMissingSettings(db);
    const s = await db.settings.get(1);
    assert.equal(s.companyName, 'Mercado Kimbo'); // preservado
    assert.equal(s.companyLogo, 'data:x'); // preservado
    assert.equal(s.companyNIF, DEFAULTS.companyNIF); // preenchido
    assert.equal(s.receiptCounter, 0); // preenchido
    assert.equal(s.autoBackupEnabled, false); // preenchido
  });

  it('segunda execução não altera nada (idempotente)', async () => {
    const db = makeFakeDb({ settings: [{ id: 1 }] });
    await DbUpgrades.patchMissingSettings(db);
    const afterFirst = JSON.stringify(await db.settings.get(1));
    await DbUpgrades.patchMissingSettings(db);
    const afterSecond = JSON.stringify(await db.settings.get(1));
    assert.equal(afterSecond, afterFirst);
  });

  it('sem linha de definições não rebenta', async () => {
    const db = makeFakeDb();
    await DbUpgrades.patchMissingSettings(db); // só não deve lançar
  });
});

describe('mergeWithDefaults (getSettings)', () => {
  it('linha inexistente devolve os defaults puros (com id=1, como antes)', () => {
    const m = mergeWithDefaults(undefined);
    assert.equal(m.companyName, 'Mini-PDV');
    assert.equal(m.paperWidth, '58');
    assert.equal(m.id, 1);
  });

  it('valores definidos ganham aos defaults; id é preservado', () => {
    const m = mergeWithDefaults({ id: 1, companyName: 'X', paperWidth: '80' });
    assert.equal(m.companyName, 'X');
    assert.equal(m.paperWidth, '80');
    assert.equal(m.id, 1);
    assert.equal(m.receiptFooter, DEFAULTS.receiptFooter);
  });
});
