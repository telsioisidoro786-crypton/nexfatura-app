/**
 * cod.test.mjs — Deliveries COD (www/js/deliveries.js, v1.8 Sprint 4)
 * Regras puras do dinheiro na porta: só encomenda SEM venda se cobra,
 * movimento de caixa correto e estado pós-cobrança honesto.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, loadModule } from './helpers/env.mjs';

const sandbox = createSandbox();
loadModule(sandbox, 'app.js'); // deliveries.js lê window.App.escapeHtml no arranque
loadModule(sandbox, 'deliveries.js');
const Deliveries = sandbox.window.Deliveries;

describe('codDecision — quando o COD se aplica', () => {
  const base = {
    id: 7,
    customerName: 'João',
    saleId: null,
    status: 'delivered',
    codAmount: 5000,
    codStatus: 'pending',
  };

  it('encomenda entregue com COD pendente → cobrável', () => {
    // Nota: comparação por propriedades — objetos vindos do contexto vm têm
    // protótipo de outro reino e falham em deepStrictEqual.
    const dec = Deliveries.codDecision(base);
    assert.equal(dec.collectible, true);
    assert.equal(dec.needsCollection, true);
  });

  it('entrega ligada a venda NUNCA é cobrável (pagamento já registado no PDV)', () => {
    const d = Object.assign({}, base, { saleId: 42 });
    const dec = Deliveries.codDecision(d);
    assert.equal(dec.collectible, false);
    assert.equal(dec.needsCollection, false);
  });

  it('sem valor definido → não cobrável (mesmo standalone)', () => {
    const d = Object.assign({}, base, { codAmount: 0 });
    assert.equal(Deliveries.codDecision(d).collectible, false);
  });

  it('valor undefined → não cobrável (registos antigos sem campo)', () => {
    const d = { id: 1, saleId: null, status: 'delivered' };
    assert.equal(Deliveries.codDecision(d).collectible, false);
  });

  it('ainda não entregue → não há cobrança ainda (é na porta)', () => {
    const d = Object.assign({}, base, { status: 'enroute' });
    const dec = Deliveries.codDecision(d);
    assert.equal(dec.collectible, true);
    assert.equal(dec.needsCollection, false);
  });

  it('já cobrado → needsCollection falso (não duplica dinheiro)', () => {
    const d = Object.assign({}, base, { codStatus: 'collected' });
    assert.equal(Deliveries.codDecision(d).needsCollection, false);
  });

  it('unreconciled continua a precisar de regularização', () => {
    const d = Object.assign({}, base, { codStatus: 'unreconciled' });
    assert.equal(Deliveries.codDecision(d).needsCollection, true);
  });

  it('input null/undefined não rebenta', () => {
    const dec = Deliveries.codDecision(null);
    assert.equal(dec.collectible, false);
    assert.equal(dec.needsCollection, false);
  });
});

describe('buildCodMovement — rasto do dinheiro no caixa', () => {
  const d = { id: 7, customerName: 'Maria <b>', codAmount: '3500' };

  it('com sessão aberta → movimento type «cod» positivo e ligado à sessão', () => {
    const m = Deliveries.buildCodMovement(d, { id: 3 }, 'Ana', '2026-08-24T10:00:00Z');
    assert.equal(m.sessionId, 3);
    assert.equal(m.type, 'cod');
    assert.equal(m.amount, 3500); // string numérica convertida para número
    assert.match(m.reason, /COD entrega #7 — Maria/);
    assert.equal(m.userName, 'Ana');
    assert.equal(m.createdAt, '2026-08-24T10:00:00Z');
  });

  it('SEM sessão aberta → null (o dinheiro nunca entra «por magia»)', () => {
    assert.equal(Deliveries.buildCodMovement(d, null, 'Ana', 'x'), null);
  });

  it('entrega null → null (defensivo)', () => {
    assert.equal(Deliveries.buildCodMovement(null, { id: 3 }, 'A', 'x'), null);
  });
});

describe('codStatusAfterCollect — estado pós-cobrança honesto', () => {
  it('com caixa aberto → collected (dinheiro dentro, contabilizado)', () => {
    assert.equal(Deliveries.codStatusAfterCollect(true), 'collected');
  });

  it('com caixa fechado → unreconciled (fica visível até reconciliar)', () => {
    // Antes deste sprint o dinheiro podia desaparecer silenciosamente.
    assert.equal(Deliveries.codStatusAfterCollect(false), 'unreconciled');
  });
});

// v1.8.1 (B1) — defesa anti-dupla-cobrança: mesmo que a UI falhe
// (duplo toque, dois fluxos sobrepostos), a tx recusa via esta guarda.
describe('canCollectCod — trava anti-dupla-entrada de dinheiro', () => {
  const base = {
    id: 7,
    customerName: 'João',
    saleId: null,
    status: 'delivered',
    codAmount: 5000,
    codStatus: 'pending',
  };

  it('entregue + COD pendente → pode cobrar (caso feliz)', () => {
    assert.equal(Deliveries.canCollectCod(base), true);
  });

  it('já collected → RECUSA (segunda entrada seria dinheiro duplicado)', () => {
    const d = Object.assign({}, base, { codStatus: 'collected' });
    assert.equal(Deliveries.canCollectCod(d), false);
  });

  it('unreconciled → ainda pode (dinheiro nunca entrou em caixa nenhum)', () => {
    const d = Object.assign({}, base, { codStatus: 'unreconciled' });
    assert.equal(Deliveries.canCollectCod(d), true);
  });

  it('legacy sem campo codStatus → pode (comportamento antigo preservado)', () => {
    const d = { id: 7, customerName: 'X', saleId: null, status: 'delivered', codAmount: 5000 };
    assert.equal(Deliveries.canCollectCod(d), true);
  });

  it('ainda em rota → recusa (a cobrança é na porta, não antes)', () => {
    const d = Object.assign({}, base, { status: 'enroute' });
    assert.equal(Deliveries.canCollectCod(d), false);
  });

  it('ligada a venda → recusa (pagamento já registado no PDV)', () => {
    const d = Object.assign({}, base, { saleId: 42 });
    assert.equal(Deliveries.canCollectCod(d), false);
  });

  it('null/undefined → recusa sem rebentar', () => {
    assert.equal(Deliveries.canCollectCod(null), false);
    assert.equal(Deliveries.canCollectCod(undefined), false);
  });
});
