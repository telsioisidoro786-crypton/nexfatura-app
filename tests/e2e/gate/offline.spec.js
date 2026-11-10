/**
 * gate/offline.spec.js — GATE Sprint 2: Resiliência offline
 *
 * A app NexFatura é 100% offline: Dexie (IndexedDB) local, assets locais.
 * Este teste prova que com a rede cortada (context offline):
 *  1. o checkout de venda continua a gravar (venda + stock + trilha de caixa),
 *  2. a navegação entre vistas continua a funcionar,
 *  3. a verificação de atualização falha GRACIOSAMENTE (sem quebrar a app),
 *  4. ao voltar online, tudo continua operacional.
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

const PRICE = 400;
const STOCK = 20;

test.describe('GATE: Resiliência offline', () => {
  test.beforeEach(async ({ page }) => {
    await setupCleanState(page);
    await page.goto('/');
    await login(page);

    // Preparar produto + caixa ENQUANTO online
    await createTestProduct(page, 'Venda Offline Test', PRICE, STOCK);
    await openRegister(page, 5000);
  });

  test('checkout de venda completa com a rede cortada', async ({ page }) => {
    // Corta a rede (simula dispositivo sem Internet)
    await page.context().setOffline(true);

    // App ainda funcional: navegação PDV
    await navigateTo(page, 'pdv');
    const card = page
      .locator('#pdv-product-grid .product-card:has-text("Venda Offline Test")')
      .first();
    await expect(card).toBeVisible({ timeout: DB_TIMEOUT });
    await card.click();
    await card.click();
    await page.waitForTimeout(400);

    // Carrinho reflete e total correto
    await expect(page.locator('#pdv-cart-count')).toContainText('2');
    await expect(page.locator('#pdv-cart-total')).toContainText('800,00');

    // Finaliza a dinheiro SEM rede
    await page.locator('#pdv-cart-view-btn').click();
    await page.locator('#pdv-cart-sheet').waitFor({ state: 'visible', timeout: DB_TIMEOUT });
    await page.locator('#pdv-cash-received').fill('1000');
    await expect(page.locator('#pdv-change-display')).toContainText('200');
    await page.locator('#pdv-finalize-btn').click();

    // Recibo abriu — venda gravada apesar de offline
    await expect(page.locator('#pdv-receipt-modal')).toBeVisible({ timeout: DB_TIMEOUT });
    await page.locator('#pdv-receipt-close-btn').click();
    await page.waitForTimeout(300);

    // Fonte da verdade: sale + stock + trilha de stock gravados localmente
    // (schema v7: stockMovements não indexa refId; vendas não gravam
    // registerMovements — o fecho do caixa é que consolida o dinheiro)
    const state = await page.evaluate(async (productName) => {
      const sale = await db.sales.orderBy('id').last();
      const product = await db.products.where('name').equals(productName).first();
      const trail = product
        ? (await db.stockMovements.filter((t) => t.productId === product.id).toArray()).filter(
            (t) => t.type === 'sale'
          )
        : [];
      return {
        saleCount: await db.sales.count(),
        sale,
        stock: product ? product.stockQuantity : null,
        trail,
      };
    }, 'Venda Offline Test');

    expect(state.saleCount).toBe(1);
    expect(state.sale.status).toBe('completed');
    expect(state.sale.total).toBe(800);
    expect(state.stock).toBe(STOCK - 2);
    expect(state.trail.length).toBeGreaterThan(0);
    expect(state.trail[0].delta).toBe(-2);

    // Navegação sob offline segue a funcionar
    await navigateTo(page, 'customers');
    await expect(page.locator('#view-customers')).toBeVisible();
  });

  test('checkForUpdates falha graciosamente e a app não quebra', async ({ page }) => {
    await page.context().setOffline(true);

    // O fetch do manifesto rejeita; a app captura e atualiza o status sem crash
    const result = await page.evaluate(async () => {
      let statusBefore = null;
      try {
        const st = document.getElementById('settings-update-status');
        statusBefore = st ? st.className : null;
        await App.checkForUpdates(false); // showFeedback=false: sem toast, só status
        return { threw: false };
      } catch (err) {
        const st = document.getElementById('settings-update-status');
        return {
          threw: true,
          msg: String((err && err.message) || err).slice(0, 120),
          statusClass: st ? st.className : null,
          appAlive: !!window.App && typeof App.navigate === 'function',
        };
      }
    });

    expect(result.threw).toBe(true);
    expect(result.statusClass).toContain('update-status-error');
    expect(result.appAlive).toBe(true);

    // A app ainda navega e renderiza depois da falha de rede
    await page.evaluate(() => App.navigate('pdv'));
    await expect(page.locator('#view-pdv:not(.hidden)')).toBeVisible();
  });

  test('ao voltar online a app retoma o funcionamento normal', async ({ page }) => {
    await page.context().setOffline(true);
    await navigateTo(page, 'pdv');
    await page.waitForTimeout(300);

    // Volta online
    await page.context().setOffline(false);
    await page.waitForTimeout(300);

    // Nova venda na sessão de caixa aberta antes do offline
    const card = page
      .locator('#pdv-product-grid .product-card:has-text("Venda Offline Test")')
      .first();
    await expect(card).toBeVisible({ timeout: DB_TIMEOUT });
    await card.click();
    await page.waitForTimeout(300);

    await page.locator('#pdv-cart-view-btn').click();
    await page.locator('#pdv-cart-sheet').waitFor({ state: 'visible', timeout: DB_TIMEOUT });
    // Multicaixa (TPA): sem cash received exigido
    await page.locator('#pdv-payment-method').selectOption('Multicaixa (TPA)');
    await page.locator('#pdv-finalize-btn').click();
    await expect(page.locator('#pdv-receipt-modal')).toBeVisible({ timeout: DB_TIMEOUT });

    const saleCount = await page.evaluate(async () => db.sales.count());
    expect(saleCount).toBe(1);
  });
});
