/**
 * payables.test.mjs — Purchases payables (www/js/purchases.js, v1.9 Sprint 6/F1)
 * A dívida «a prazo» deixa de ser cosmética: estado da conta, restante
 * exato e movimento de saída honesto (nunca sem caixa aberto).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, loadModule } from './helpers/env.mjs';

const sandbox = createSandbox();
loadModule(sandbox, 'app.js');
loadModule(sandbox, 'purchases.js');
const Purchases = sandbox.window.Purchases;

describe('payableStatusAfter — ciclo de vida da dívida', () => {
  const f = Purchases.payableStatusAfter;

  it('nada pago → open', () => {
    assert.equal(f(5000, 0), 'open');
  });

  it('parte paga → partial (pagamento parcial é real)', () => {
    assert.equal(f(5000, 2000), 'partial');
  });

  it('tudo pago → paid', () => {
    assert.equal(f(5000, 5000), 'paid');
  });

  it('pago a mais → paid (nunca «overpaid» nem negativo no resto)', () => {
    assert.equal(f(5000, 6000), 'paid');
  });

  it('total zero/inválido nunca é «paid» por engano', () => {
    assert.equal(f(0, 0), 'open');
    assert.equal(f(undefined, undefined), 'open');
  });
});

describe('remainingOf — restante exato da conta', () => {
  it('total − pago, sem nunca ficar negativo', () => {
    assert.equal(Purchases.remainingOf({ total: 5000, paidAmount: 2000 }), 3000);
    assert.equal(Purchases.remainingOf({ total: 5000, paidAmount: 7000 }), 0);
  });

  it('paidAmount ausente (registo novo) → o total todo', () => {
    assert.equal(Purchases.remainingOf({ total: 3500 }), 3500);
  });

  it('null → 0 (defensivo)', () => {
    assert.equal(Purchases.remainingOf(null), 0);
  });
});

describe('buildPayablePaymentMovement — saída de dinheiro com rasto', () => {
  const payable = { purchaseId: 12, supplierName: 'Distribuidora Kwanza' };

  it('com sessão aberta → movimento type «pagamento_fornecedor» ligado à sessão', () => {
    const m = Purchases.buildPayablePaymentMovement(
      payable,
      4500,
      { id: 9 },
      'Ana',
      '2026-08-24T15:00:00Z'
    );
    assert.equal(m.sessionId, 9);
    assert.equal(m.type, 'pagamento_fornecedor');
    assert.equal(m.amount, 4500);
    assert.match(m.reason, /Distribuidora Kwanza/);
    assert.match(m.reason, /#12/);
    assert.equal(m.userName, 'Ana');
  });

  it('SEM caixa aberto → null (o dinheiro nunca sai sem registo)', () => {
    assert.equal(Purchases.buildPayablePaymentMovement(payable, 4500, null, 'Ana', 'x'), null);
  });

  it('amount zero → null (não há movimento fantasma)', () => {
    assert.equal(Purchases.buildPayablePaymentMovement(payable, 0, { id: 9 }, 'Ana', 'x'), null);
  });

  it('fornecedor sem nome → reason ainda identificável pela compra', () => {
    const m = Purchases.buildPayablePaymentMovement({ purchaseId: 7 }, 1000, { id: 1 }, 'B', 'x');
    assert.match(m.reason, /compra #7/);
  });
});

// ── settleSplit — lógica de pagamento parcial (v1.10) ────────────────

describe('settleSplit — divisão do pagamento', () => {
  const f = Purchases.settleSplit;

  it('pagamento total (requested >= remaining) → isFull true, pay = remaining', () => {
    const r = f(5000, 0, 5000);
    assert.equal(r.pay, 5000);
    assert.equal(r.isFull, true);
  });

  it('pagamento parcial → isFull false, pay = requested', () => {
    const r = f(5000, 0, 2000);
    assert.equal(r.pay, 2000);
    assert.equal(r.isFull, false);
  });

  it('requested maior que remaining → pay clamped, isFull true', () => {
    const r = f(5000, 3000, 5000);
    assert.equal(r.pay, 2000);
    assert.equal(r.isFull, true);
  });

  it('já totalmente pago → null', () => {
    assert.equal(f(5000, 5000, 1000), null);
  });

  it('requested zero → null', () => {
    assert.equal(f(5000, 0, 0), null);
  });

  it('requested negativo → null', () => {
    assert.equal(f(5000, 0, -500), null);
  });

  it('total zero/inválido → null', () => {
    assert.equal(f(0, 0, 100), null);
    assert.equal(f(undefined, undefined, 100), null);
  });

  it('pagamento parcial seguido de parcial: paidAmount simula ciclo', () => {
    let paid = 0;
    let r = f(5000, paid, 2000);
    assert.equal(r.pay, 2000);
    assert.equal(r.isFull, false);
    paid += r.pay;
    r = f(5000, paid, 1000);
    assert.equal(r.pay, 1000);
    assert.equal(r.isFull, false);
    paid += r.pay;
    r = f(5000, paid, 3000);
    assert.equal(r.pay, 2000);
    assert.equal(r.isFull, true);
  });
});
