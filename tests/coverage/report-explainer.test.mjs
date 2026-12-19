/** v1.28.1 — explicador local de relatório (só leitura). */
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadModule, resetModuleGlobals } from '../helpers/coverage-loader.mjs';

let Explain;

function diasAtras(n) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - n);
  return d.toISOString();
}

function tabela(linhas) {
  return {
    toArray: async () => linhas,
    // Se o módulo tentar escrever, o teste falha.
    add: () => { throw new Error('explicador não deve escrever'); },
    put: () => { throw new Error('explicador não deve escrever'); },
    update: () => { throw new Error('explicador não deve escrever'); },
    delete: () => { throw new Error('explicador não deve escrever'); },
  };
}

function carregar(vendas, despesas, compras) {
  resetModuleGlobals();
  globalThis.window = globalThis;
  globalThis.App = { formatKz: (v) => `Kz ${Number(v).toFixed(2)}` };
  globalThis.db = {
    sales: tabela(vendas), expenses: tabela(despesas), purchases: tabela(compras),
  };
  loadModule('report-explainer.js');
  Explain = globalThis.ReportExplainer;
}

describe('ReportExplainer', () => {
  afterEach(() => { delete globalThis.db; delete globalThis.App; });

  it('compara os últimos 30 dias com os anteriores', async () => {
    carregar(
      [
        { createdAt: diasAtras(2), status: 'completed', total: 1000, items: [{ name: 'Arroz', price: 10, qty: 100 }] },
        { createdAt: diasAtras(40), status: 'completed', total: 500, items: [{ name: 'Arroz', price: 10, qty: 50 }] },
      ],
      [
        { createdAt: diasAtras(3), amount: 200, category: 'Renda' },
        { createdAt: diasAtras(41), amount: 100, category: 'Renda' },
      ],
      [
        { createdAt: diasAtras(4), total: 100 },
        { createdAt: diasAtras(42), total: 100 },
      ]
    );
    const r = await Explain.analisar();
    assert.equal(r.ok, true);
    assert.equal(r.lucro.atual, 700);
    assert.equal(r.lucro.anterior, 300);
    assert.equal(r.lucro.delta, 400);
    assert.equal(r.receita.atual, 1000);
    assert.equal(r.despesas.atual, 200);
    assert.ok(r.fatores.some((f) => f.tipo === 'receita'));
    assert.match(r.resumo, /subiu/);
    assert.match(r.aviso, /Não altera dados/);
  });

  it('sem dados não inventa resultados', async () => {
    carregar([], [], []);
    const r = await Explain.analisar();
    assert.equal(r.ok, true);
    assert.equal(r.lucro.atual, 0);
    assert.equal(r.fatores.length, 0);
    assert.match(r.resumo, /Ainda não há vendas/);
  });

  it('ignora vendas canceladas', async () => {
    carregar(
      [{ createdAt: diasAtras(1), status: 'cancelled', total: 9999, items: [] }],
      [], []
    );
    const r = await Explain.analisar();
    assert.equal(r.receita.atual, 0);
    assert.equal(r.lucro.atual, 0);
  });
});
