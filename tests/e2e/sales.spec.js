/**
 * sales.spec.js — Testes E2E: Fluxo Completo de Venda
 */
const { test, expect } = require('@playwright/test');
const {
  setupCleanState,
  login,
  navigateTo,
  openRegister,
  createTestProduct,
  DB_TIMEOUT,
} = require('./helpers');

test.describe('Vendas (Sales / PDV)', () => {
  test.beforeEach(async ({ page }) => {
    await setupCleanState(page);
    await page.goto('/');
    await login(page);

    // Cria produto de teste
    const productName = `Venda Test ${Date.now()}`;
    await createTestProduct(page, productName, 750, 50);

    // Abre caixa
    await openRegister(page, 25000);

    // Volta para PDV
    await navigateTo(page, 'pdv');
    await page.waitForTimeout(500);
  });

  test('1. PDV exibe grade de produtos', async ({ page }) => {
    const grid = page.locator('#pdv-product-grid');
    await expect(grid).toBeVisible();
  });

  test('2. Adicionar produto ao carrinho', async ({ page }) => {
    const firstProduct = page
      .locator(
        '#pdv-product-grid .product-card, #pdv-product-grid .product-item, #pdv-product-grid > div'
      )
      .first();
    await expect(firstProduct).toBeVisible();
    await firstProduct.click();
    await page.waitForTimeout(500);

    const cartBar = page.locator('#pdv-cart-bar');
    await expect(cartBar).toBeVisible({ timeout: DB_TIMEOUT });
  });

  test('3. Carrinho mostra total', async ({ page }) => {
    const firstProduct = page
      .locator(
        '#pdv-product-grid .product-card, #pdv-product-grid .product-item, #pdv-product-grid > div'
      )
      .first();
    await firstProduct.click();
    await page.waitForTimeout(500);

    const cartTotal = page.locator('#pdv-cart-total');
    await expect(cartTotal).toBeVisible();
  });

  test('4. Abrir bottom sheet do carrinho', async ({ page }) => {
    const firstProduct = page
      .locator(
        '#pdv-product-grid .product-card, #pdv-product-grid .product-item, #pdv-product-grid > div'
      )
      .first();
    await firstProduct.click();
    await page.waitForTimeout(500);

    await page.locator('#pdv-cart-view-btn').click();
    await page.waitForTimeout(500);

    const sheet = page.locator('#pdv-cart-sheet');
    await expect(sheet).toBeVisible({ timeout: DB_TIMEOUT });

    // Deve ter botão de finalizar
    await expect(page.locator('#pdv-finalize-btn')).toBeVisible();
  });

  test('5. Fechar bottom sheet', async ({ page }) => {
    const firstProduct = page
      .locator(
        '#pdv-product-grid .product-card, #pdv-product-grid .product-item, #pdv-product-grid > div'
      )
      .first();
    await firstProduct.click();
    await page.waitForTimeout(500);

    await page.locator('#pdv-cart-view-btn').click();
    await page.waitForTimeout(500);

    await expect(page.locator('#pdv-cart-sheet')).toBeVisible({ timeout: DB_TIMEOUT });

    await page.locator('#pdv-cart-close-btn').click();
    await page.waitForTimeout(300);
  });

  test('6. Busca de produto no PDV', async ({ page }) => {
    const searchInput = page.locator('#pdv-search-input');
    await expect(searchInput).toBeVisible();

    await searchInput.fill('XYZNaoExiste');
    await page.waitForTimeout(500);
    // App não quebra - busca simples
  });

  test('7. Badge do registro mostra status', async ({ page }) => {
    const badge = page.locator('#register-status-badge');
    await expect(badge).toBeVisible();
    const badgeText = await badge.textContent();
    expect(badgeText.toLowerCase()).toContain('abert');
  });

  test('8. Método de pagamento está visível no sheet', async ({ page }) => {
    const firstProduct = page
      .locator(
        '#pdv-product-grid .product-card, #pdv-product-grid .product-item, #pdv-product-grid > div'
      )
      .first();
    await firstProduct.click();
    await page.waitForTimeout(500);

    await page.locator('#pdv-cart-view-btn').click();
    await page.waitForTimeout(500);

    // Método de pagamento deve estar visível
    const paymentMethod = page.locator('#pdv-payment-method');
    await expect(paymentMethod).toBeVisible();
  });
});
