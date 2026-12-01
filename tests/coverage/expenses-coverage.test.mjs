/** Testes de expenses.js (v1.22). */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let Expenses;
let linhas;

function load() {
  linhas = [];
  globalThis.window = globalThis;
  globalThis.App = { state: { currentUser: { id: 1, username: 'admin' } } };
  globalThis.db = {
    expenses: {
      add: async (r) => { const id = linhas.length + 1; linhas.push({ id, ...r }); return id; },
      delete: async (id) => { linhas = linhas.filter((l) => l.id !== Number(id)); },
      orderBy: () => ({ reverse: () => ({ toArray: async () => linhas }) }),
      where: () => ({ between: () => ({ toArray: async () => linhas }) }),
    },
  };
  delete require.cache[require.resolve('../../www/js/expenses.js')];
  require('../../www/js/expenses.js');
  Expenses = globalThis.Expenses;
}

describe('Expenses.coverage', () => {
  beforeEach(load);

  it('adiciona despesa com categoria e valor', async () => {
    await Expenses.add({ category: 'Renda', amount: 50000, description: 'Renda Novembro' });
    assert.equal(linhas.length, 1);
    assert.equal(linhas[0].category, 'Renda');
    assert.equal(linhas[0].amount, 50000);
    assert.equal(linhas[0].userName, 'admin');
  });

  it('rejeita valor inválido', async () => {
    await assert.rejects(() => Expenses.add({ category: 'Água', amount: -1 }), /inválido/);
    await assert.rejects(() => Expenses.add({ category: 'Água', amount: 0 }), /inválido/);
  });

  it('total soma as despesas', async () => {
    await Expenses.add({ category: 'Luz', amount: 12000 });
    await Expenses.add({ category: 'Água', amount: 8000 });
    assert.equal(await Expenses.total(), 20000);
  });

  it('porCategoria agrupa e ordena', async () => {
    await Expenses.add({ category: 'Luz', amount: 12000 });
    await Expenses.add({ category: 'Luz', amount: 3000 });
    await Expenses.add({ category: 'Renda', amount: 50000 });
    const r = await Expenses.porCategoria();
    assert.equal(r[0].category, 'Renda');
    assert.equal(r[0].total, 50000);
    assert.equal(r[1].total, 15000);
  });

  it('remove despesa', async () => {
    await Expenses.add({ category: 'Internet', amount: 5000 });
    await Expenses.remove(1);
    assert.equal(linhas.length, 0);
  });
});
