/**
 * v1.6 «Fluxos fechados» — testes da lógica pura extraída para pdv-core.js
 * (matemática do checkout, construção da entrega ligada à venda e lembrete
 * de cobrança fiado via WhatsApp).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, loadModule } from './helpers/env.mjs';

const win = loadModule(createSandbox(), 'pdv-core.js');
const { PdvCore } = win;

describe('PdvCore.itemsToText', () => {
  it('junta as linhas do carrinho como «qty x nome»', () => {
    assert.equal(
      PdvCore.itemsToText([
        { qty: 2, name: 'Arroz 5kg' },
        { qty: 1, name: 'Óleo 1L' },
      ]),
      '2x Arroz 5kg, 1x Óleo 1L'
    );
  });

  it('devolve string vazia para carrinho vazio ou ausente', () => {
    assert.equal(PdvCore.itemsToText([]), '');
    assert.equal(PdvCore.itemsToText(null), '');
  });
});

describe('PdvCore.computeTotals — desconto em Kz', () => {
  it('subtotal menos desconto simples', () => {
    const t = PdvCore.computeTotals(1000, 0, 100, 'amount');
    assert.equal(t.discount, 100);
    assert.equal(t.total, 900);
  });

  it('desconto negativo é rejeitado (fica a zero)', () => {
    const t = PdvCore.computeTotals(1000, 0, -50, 'amount');
    assert.equal(t.discount, 0);
    assert.equal(t.total, 1000);
  });

  it('desconto nunca excede o subtotal (total ≥ 0)', () => {
    const t = PdvCore.computeTotals(500, 0, 800, 'amount');
    assert.equal(t.discount, 500);
    assert.equal(t.total, 0);
  });
});

describe('PdvCore.computeTotals — desconto em %', () => {
  it('10% de 1250 = 125', () => {
    const t = PdvCore.computeTotals(1250, 0, 10, 'percent');
    assert.equal(t.saleDiscount, 125);
    assert.equal(t.total, 1125);
  });

  it('percentagem acima de 100 é reduzida e sinalizada (clamp)', () => {
    const t = PdvCore.computeTotals(300, 0, 150, 'percent');
    assert.equal(t.clampedPercent, 150);
    assert.equal(t.saleDiscount, 300);
    assert.equal(t.total, 0);
  });

  it('percentagem dentro do limite não marca clamp', () => {
    const t = PdvCore.computeTotals(300, 0, 50, 'percent');
    assert.equal(t.clampedPercent, null);
    assert.equal(t.total, 150);
  });

  it('descontos de linha somam ao desconto da venda antes do teto', () => {
    // linhas -100, venda 10% de 1000 = -100 → total 800
    const t = PdvCore.computeTotals(1000, 100, 10, 'percent');
    assert.equal(t.discount, 200);
    assert.equal(t.total, 800);
  });

  it('teto global: linhas + venda nunca passam do subtotal', () => {
    const t = PdvCore.computeTotals(400, 300, 50, 'percent'); // 300 + 200 > 400
    assert.equal(t.discount, 400);
    assert.equal(t.total, 0);
  });

  it('arredondamento a centavos no desconto percentual', () => {
    const t = PdvCore.computeTotals(99.99, 0, 15, 'percent');
    assert.equal(t.saleDiscount, 15); // 14.9985 → 15.00
    assert.equal(t.total, 84.99);
  });
});

describe('PdvCore.buildDeliveryFromSale', () => {
  const sale = {
    id: 42,
    customerId: 7,
    items: [
      { qty: 2, name: 'Arroz 5kg' },
      { qty: 1, name: 'Açúcar' },
    ],
  };

  it('liga a entrega à venda e herda o cliente', () => {
    const d = PdvCore.buildDeliveryFromSale(
      sale,
      { name: 'Joana', phone: '923000000', address: 'Bairro Alfa, casa 12' },
      'Maria',
      '2026-08-23T10:00:00Z'
    );
    assert.equal(d.saleId, 42);
    assert.equal(d.customerId, 7);
    assert.equal(d.customerName, 'Joana');
    assert.equal(d.status, 'pending');
    assert.equal(d.createdBy, 'Maria');
    assert.equal(d.itemsText, '2x Arroz 5kg, 1x Açúcar');
    assert.equal(d.createdAt, '2026-08-23T10:00:00Z');
  });

  it('venda sem cliente fiado gera entrega avulsa', () => {
    const d = PdvCore.buildDeliveryFromSale(
      { id: 9, customerId: null, items: [{ qty: 1, name: 'X' }] },
      { name: 'Avulso', phone: '912345678', address: 'Rua Y' },
      null,
      '2026-08-23T10:00:00Z'
    );
    assert.equal(d.customerId, null);
    assert.equal(d.createdBy, null);
    assert.equal(d.fee, 0);
    assert.equal(d.lat, null);
    assert.equal(d.lng, null);
  });

  it('taxa de entrega inválida vira zero', () => {
    const d = PdvCore.buildDeliveryFromSale(
      { id: 1, items: [] },
      { name: 'A', phone: '9', address: 'C', fee: 'abc' },
      null,
      ''
    );
    assert.equal(d.fee, 0);
  });
});

describe('PdvCore.buildReminderMessage', () => {
  it('inclui o valor devido em Kz com 2 casas', () => {
    const msg = PdvCore.buildReminderMessage('Joana', 15500, 'Loja X');
    assert.match(msg, /Olá Joana!/);
    assert.match(msg, /15500\.00 Kz/);
  });

  it('saldo inválido não rebenta (trata como zero)', () => {
    const msg = PdvCore.buildReminderMessage('Cliente', undefined, '');
    assert.match(msg, /0\.00 Kz/);
  });

  it('não menciona crédito a favor quando saldo é negativo', () => {
    const msg = PdvCore.buildReminderMessage('Cliente', -200, '');
    assert.ok(!msg.includes('-200'));
    assert.match(msg, /0\.00 Kz/);
  });
});

describe('PdvCore.phoneForWhatsApp', () => {
  it('número local angolano ganha código de país', () => {
    assert.equal(PdvCore.phoneForWhatsApp('923000000'), '244923000000');
  });

  it('zero inicial é descartado (0923…)', () => {
    assert.equal(PdvCore.phoneForWhatsApp('0923 000 000'), '244923000000');
  });

  it('já internacional mantém-se (+244…)', () => {
    assert.equal(PdvCore.phoneForWhatsApp('+244923000000'), '244923000000');
  });

  it('sem telefone devolve vazio', () => {
    assert.equal(PdvCore.phoneForWhatsApp(''), '');
    assert.equal(PdvCore.phoneForWhatsApp(null), '');
  });

  it('formato estrangeiro passa como estiver', () => {
    assert.equal(PdvCore.phoneForWhatsApp('551199999999'), '551199999999');
  });
});
