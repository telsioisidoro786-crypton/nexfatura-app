/** Testes de recurring.js e stock-alerts.js (v1.24). */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let Recurring, StockAlerts;
let contratos, produtos;

function load() {
  contratos = [];
  produtos = [
    { id: 1, name: 'Arroz', stockQuantity: 2, lowStockThreshold: 5, active: true },
    { id: 2, name: 'Açúcar', stockQuantity: 20, active: true },
  ];
  globalThis.window = globalThis;
  globalThis.getSettings = async () => ({ lowStockDefault: 5 });
  globalThis.db = {
    recurring: {
      add: async (r) => { contratos.push({ id: contratos.length + 1, ...r }); return contratos.length; },
      toArray: async () => contratos,
      orderBy: () => ({ toArray: async () => contratos }),
      update: async (id, patch) => { const c = contratos.find(x => x.id === Number(id)); if (c) Object.assign(c, patch); },
    },
    products: { toArray: async () => produtos },
  };
  globalThis.Notifications = { notify() {} };
  delete require.cache[require.resolve('../../www/js/recurring.js')];
  delete require.cache[require.resolve('../../www/js/stock-alerts.js')];
  require('../../www/js/recurring.js');
  require('../../www/js/stock-alerts.js');
  Recurring = globalThis.Recurring;
  StockAlerts = globalThis.StockAlerts;
}

describe('Recurring.coverage', () => {
  beforeEach(load);

  it('cria contrato com items', async () => {
    await Recurring.criar({ customerId: 1, customerName: 'Empresa X', items: [{ productId: 1, name: 'Arroz', qty: 2 }] });
    assert.equal(contratos.length, 1);
    assert.equal(contratos[0].customerId, 1);
    assert.equal(contratos[0].active, true);
  });

  it('rejeita sem cliente ou sem items', async () => {
    await assert.rejects(() => Recurring.criar({ items: [{ productId: 1 }] }), /Cliente/);
    await assert.rejects(() => Recurring.criar({ customerId: 1, items: [] }), /item/);
  });

  it('deteta contratos pendentes', async () => {
    await Recurring.criar({ customerId: 1, items: [{ productId: 1, qty: 1 }], nextIssueAt: '2020-01-01' });
    const p = await Recurring.pendentes();
    assert.equal(p.length, 1);
  });

  it('concluir avança para o próximo mês', async () => {
    await Recurring.criar({ customerId: 1, items: [{ productId: 1, qty: 1 }], nextIssueAt: '2020-01-01' });
    await Recurring.concluir(1);
    assert.notEqual(contratos[0].nextIssueAt, '2020-01-01');
  });
});

describe('StockAlerts.coverage', () => {
  beforeEach(load);

  it('deteta produto abaixo do limiar', async () => {
    const baixos = await StockAlerts.baixos();
    assert.equal(baixos.length, 1);
    assert.equal(baixos[0].name, 'Arroz');
  });

  it('verificar devolve total e mensagem', async () => {
    const r = await StockAlerts.verificar();
    assert.equal(r.total, 1);
    assert.match(r.mensagem, /Arroz/);
  });

  it('lista de compras calcula falta', () => {
    const t = StockAlerts.listaCompras([{ name: 'Arroz', stockQuantity: 2, lowStockThreshold: 5 }]);
    assert.match(t, /Arroz/);
    assert.match(t, /3 un/);
  });
});
