/**
 * auth-security.test.mjs — v1.5 «Blindagem»: módulo security.js
 * PBKDF2 (formato auto-descritivo), verificação unificada com migração do
 * formato legado, e lockout de tentativas.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, loadModule } from './helpers/env.mjs';

// Stub Dexie mínimo (db.js exige um global Dexie para carregar)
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
    for (const t of ['settings', 'users', 'products']) this[t] = new FakeTable();
  }
  version() {
    return { stores: () => {} };
  }
  on() {
    return this;
  }
  open() {
    return Promise.resolve();
  }
}

function loadSecurityWithDb() {
  const sandbox = createSandbox({ Dexie: DexieStub });
  loadModule(sandbox, 'db.js'); // fornece window.hashPin legado + DEFAULT_ADMIN_PIN
  loadModule(sandbox, 'security.js'); // módulo novo
  return sandbox.window;
}

describe('Security.hashPin — formato pbkdf2 auto-descritivo', () => {
  const w = loadSecurityWithDb();

  it('devolve «pbkdf2$<iters>$<salt>$<hash>»', async () => {
    const h = await w.Security.hashPin('1234');
    assert.match(h, /^pbkdf2\$\d+\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
  });

  it('dois hashes do mesmo PIN diferem (sal aleatório)', async () => {
    const [a, b] = await Promise.all([w.Security.hashPin('9999'), w.Security.hashPin('9999')]);
    assert.notEqual(a, b);
  });
});

describe('Security.verifyPin — verificação unificada', () => {
  const w = loadSecurityWithDb();

  it('aceita PIN correto em formato pbkdf2 (needsUpgrade=false)', async () => {
    const h = await w.Security.hashPin('4321');
    const r = await w.Security.verifyPin('4321', h);
    assert.equal(r.ok, true);
    assert.equal(r.needsUpgrade, false);
  });

  it('rejeita PIN errado em formato pbkdf2', async () => {
    const h = await w.Security.hashPin('4321');
    const r = await w.Security.verifyPin('0000', h);
    assert.equal(r.ok, false);
    assert.equal(r.needsUpgrade, false);
  });

  it('hash legado válido → ok=true e precisa de upgrade', async () => {
    const legacy = w.hashPin('1234');
    assert.equal(legacy.length, 16); // formato antigo: hex de 16 chars
    const r = await w.Security.verifyPin('1234', legacy);
    assert.equal(r.ok, true);
    assert.equal(r.needsUpgrade, true);
  });

  it('hash legado com PIN errado → ok=false sem upgrade', async () => {
    const legacy = w.hashPin('1234');
    const r = await w.Security.verifyPin('5555', legacy);
    assert.equal(r.ok, false);
    assert.equal(r.needsUpgrade, false);
  });

  it('hash corrompido/estranho não rebenta — só falha', async () => {
    const r = await w.Security.verifyPin('1234', 'pbkdf2$150000$!!!$###');
    assert.equal(r.ok, false);
    const r2 = await w.Security.verifyPin('1234', '');
    assert.equal(r2.ok, false);
  });
});

describe('Security.isDefaultPinHash — deteção do «1234» inicial', () => {
  const w = loadSecurityWithDb();

  it('deteção no formato legado', async () => {
    assert.equal(await w.Security.isDefaultPinHash(w.hashPin('1234')), true);
    assert.equal(await w.Security.isDefaultPinHash(w.hashPin('9876')), false);
  });

  it('deteção no formato pbkdf2', async () => {
    const hDefault = await w.Security.hashPin('1234');
    const hOther = await w.Security.hashPin('2468');
    assert.equal(await w.Security.isDefaultPinHash(hDefault), true);
    assert.equal(await w.Security.isDefaultPinHash(hOther), false);
  });
});

describe('Lockout — 5 falhas bloqueiam 15 min; sucesso limpa', () => {
  const w = loadSecurityWithDb();
  const USER = 'Caixista Teste';

  it('contador progride até bloquear', () => {
    w.Security.clearFailures(USER);
    let s;
    s = w.Security.recordFailure(USER);
    assert.equal(s.locked, false);
    assert.equal(s.attemptsLeft, 4);
    s = w.Security.recordFailure(USER);
    s = w.Security.recordFailure(USER);
    s = w.Security.recordFailure(USER);
    assert.equal(s.locked, false);
    assert.equal(s.attemptsLeft, 1);
    s = w.Security.recordFailure(USER); // 5.ª falha → bloqueio
    assert.equal(s.locked, true);
    assert.ok(s.remainingMin >= 14 && s.remainingMin <= 15);
  });

  it('bloqueio impede mesmo que o PIN seguinte esteja certo', () => {
    const s = w.Security.checkLockout(USER);
    assert.equal(s.locked, true);
  });

  it('clearFailures desbloqueia (login bem-sucedido noutra via/admin)', () => {
    w.Security.clearFailures(USER);
    const s = w.Security.checkLockout(USER);
    assert.equal(s.locked, false);
    assert.equal(s.attemptsLeft, w.Security.LOCKOUT_POLICY.maxAttempts);
  });

  it('isolamento por utilizador: outro nome nunca herda o estado', () => {
    w.Security.recordFailure('Outro Utilizador');
    const other = w.Security.checkLockout('Outro Utilizador');
    assert.equal(other.locked, false);
    assert.equal(other.attemptsLeft, w.Security.LOCKOUT_POLICY.maxAttempts - 1);
    w.Security.clearFailures('Outro Utilizador');
  });
});

describe('DEFAULT_ADMIN_PIN continua exposto para dicas/migração', () => {
  const w = loadSecurityWithDb();
  it('é «1234»', () => assert.equal(w.DEFAULT_ADMIN_PIN, '1234'));
});
