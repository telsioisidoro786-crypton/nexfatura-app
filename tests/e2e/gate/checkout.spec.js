/**
 * gate/checkout.spec.js — GATE Sprint 2: Fluxo completo de venda (caixa)
 *
 * Valida a integridade do ciclo crítico do negócio:
 * produto → carrinho → desconto → pagamento (dinheiro + troco) →
 * venda gravada → stock decrementado → trilha de stock → movimento de caixa →
 * recibo aberto → caixa (register) apresenta o esperado.
 */
const { test, expect } = require('@playwright/test');
const {
  setupCleanState,
  login,
  navigateTo,
  openRegister,
  createTestProduct,
  DB_TIMEOUT,
} = require('../helpers');

// Total do produto de teste: 750 × 2 − desconto 100 = 1.400 Kz
const PRICE = 750;
const STOCK = 10;

test.describe('GATE: Fluxo completo de venda', () => {
  test.beforeEach(async ({ page }) => {
    await setupCleanState(page);
    await page.goto('/');
    await login(page);

    // Produto de teste e caixa aberta com fundo de 10.000
    await createTestProduct(page, 'Venda Gate Test', PRICE, STOCK);
    await openRegister(page, 10000);
    await navigateTo(page, 'pdv');
    await page.waitForTimeout(500);
  });

  test('venda a dinheiro com troco completa fim-a-fim', async ({ page }) => {
    // 1. Adiciona 2× o produto ao carrinho
    const card = page
      .locator('#pdv-product-grid .product-card:has-text("Venda Gate Test")')
      .first();
    await expect(card).toBeVisible();
    await card.click();
    await card.click();
    await page.waitForTimeout(400);

    // carrinho bar reflete itens e total
    await expect(page.locator('#pdv-cart-count')).toContainText('2');
    await expect(page.locator('#pdv-cart-total')).toContainText('1.500,00');

    // 2. Abre o bottom sheet do carrinho
    await page.locator('#pdv-cart-view-btn').click();
    const sheet = page.locator('#pdv-cart-sheet');
    await expect(sheet).toBeVisible({ timeout: DB_TIMEOUT });
    await expect(page.locator('#pdv-subtotal-display')).toContainText('1.500,00');

    // 3. Desconto de 100 Kz no item (aplicação live no input)
    await page.locator('#pdv-discount-input').fill('100');
    await page.locator('#pdv-discount-type').selectOption('amount');
    await page.waitForTimeout(400);
    await expect(page.locator('#pdv-grandtotal-display')).toContainText('1.400,00');

    // 4. Pagamento em dinheiro: recebe 2.000 de 1.400 → troco 600
    await page.locator('#pdv-payment-method').selectOption('Dinheiro');
    await page.locator('#pdv-cash-received').fill('2000');
    await page.waitForTimeout(300);
    await expect(page.locator('#pdv-change-display')).toContainText('600');

    // 5. Finaliza
    await expect(page.locator('#pdv-finalize-btn')).toBeEnabled();
    await page.locator('#pdv-finalize-btn').click();

    // 6. Recibo abre automaticamente
    const receipt = page.locator('#pdv-receipt-modal');
    await expect(receipt).toBeVisible({ timeout: DB_TIMEOUT });
    const receiptCode = await page.locator('#pdv-receipt-content').textContent();
    expect(receiptCode).toContain('Recibo:');

    // Fecha recibo
    await page.locator('#pdv-receipt-close-btn').click();
    await page.waitForTimeout(300);

    // 7. Verificação profunda no IndexedDB (fonte da verdade)
    // NOTA (schema v7): stockMovements usa delta/resultingStock e NÃO indexa
    // refId (o refId da venda vai no campo note como nº de recibo). Vendas não
    // gravam registerMovements — o dinheiro vivo soma-se apenas no fecho
    // (#register-session-expected é o cálculo on-the-fly: float + vendas).
    const state = await page.evaluate(async (productName) => {
      const sale = await db.sales.orderBy('id').last();
      const product = await db.products.where('name').equals(productName).first();
      const trail = product
        ? (await db.stockMovements.filter((t) => t.productId === product.id).toArray()).filter(
            (t) => t.type === 'sale'
          )
        : [];
      return { sale, stock: product ? product.stockQuantity : null, trail };
    }, 'Venda Gate Test');

    expect(state.sale).not.toBeFalsy();
    expect(state.sale.status).toBe('completed');
    expect(state.sale.paymentMethod).toBe('Dinheiro');
    expect(state.sale.total).toBe(1400);
    expect(state.sale.discount).toBe(100);
    expect(state.sale.cashReceived).toBe(2000);
    expect(state.sale.change).toBe(600);

    // stock 10 − 2 = 8
    expect(state.stock).toBe(STOCK - 2);
    // trilha de stock: saída de −2 com resultingStock coerente
    expect(state.trail.length).toBeGreaterThan(0);
    expect(state.trail[0].delta).toBe(-2);
    expect(state.trail[0].resultingStock).toBe(STOCK - 2);

    // 8. Carrinho limpo após a venda
    await expect(page.locator('#pdv-cart-count')).toContainText('0');

    // 9. Caixa mostra o esperado (float 10.000 + 1.400 entradas)
    await navigateTo(page, 'register');
    await page.waitForTimeout(500);
    await expect(page.locator('#register-session-expected')).toContainText('11.400');
  });

  test('venda a dinheiro bloqueia quando o valor recebido é insuficiente', async ({ page }) => {
    const card = page
      .locator('#pdv-product-grid .product-card:has-text("Venda Gate Test")')
      .first();
    await card.click();
    await page.waitForTimeout(300);

    await page.locator('#pdv-cart-view-btn').click();
    await page.locator('#pdv-cart-sheet').waitFor({ state: 'visible', timeout: DB_TIMEOUT });
    await page.locator('#pdv-cash-received').fill('1');
    await page.locator('#pdv-finalize-btn').click();
    await page.waitForTimeout(600);

    // Nada foi gravado; modal de recibo NÃO abriu
    await expect(page.locator('#pdv-receipt-modal')).toBeHidden();
    const count = await page.evaluate(async () => db.sales.count());
    expect(count).toBe(0);
  });
});
