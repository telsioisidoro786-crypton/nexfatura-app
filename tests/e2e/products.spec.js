/**
 * products.spec.js — Testes E2E: CRUD de Produtos
 */
const { test, expect } = require('@playwright/test');
const { setupCleanState, login, navigateTo, createTestProduct, DB_TIMEOUT } = require('./helpers');

test.describe('Produtos (Products)', () => {
  test.beforeEach(async ({ page }) => {
    await setupCleanState(page);
    await page.goto('/');
    await login(page);
  });

  test('1. Modal de novo produto abre corretamente', async ({ page }) => {
    await navigateTo(page, 'products');

    await page.locator('#products-add-btn').click();
    const modal = page.locator('#product-modal');
    await expect(modal).toBeVisible({ timeout: DB_TIMEOUT });

    const title = page.locator('#product-modal-title');
    await expect(title).toContainText('Novo');

    await expect(page.locator('#product-field-name')).toBeVisible();
    await expect(page.locator('#product-field-barcode')).toBeVisible();
    await expect(page.locator('#product-field-price')).toBeVisible();

    const barcodeValue = await page.locator('#product-field-barcode').inputValue();
    expect(barcodeValue.length).toBeGreaterThan(0);
  });

  test('2. Criação de produto com sucesso', async ({ page }) => {
    await navigateTo(page, 'products');

    const productName = `Teste E2E ${Date.now()}`;
    await page.locator('#products-add-btn').click();
    await page.locator('#product-modal').waitFor({ state: 'visible', timeout: DB_TIMEOUT });

    await page.locator('#product-field-name').fill(productName);

    const newCatInput = page.locator('#product-field-new-category');
    if (await newCatInput.isVisible().catch(() => false)) {
      await newCatInput.fill('E2E Category');
    }

    await page.locator('#product-field-price').fill('1250');
    await page.locator('#product-field-stock').fill('50');
    await page.locator('#product-field-minstock').fill('5');

    await page.locator('#product-form').evaluate((form) => form.requestSubmit());
    await page.locator('#product-modal').waitFor({ state: 'hidden', timeout: DB_TIMEOUT });

    // Verifica que o produto foi criado
    await page.waitForTimeout(500);
    const body = await page.textContent('body');
    expect(body).toContain(productName);
  });

  test('3. Validação: nome obrigatório', async ({ page }) => {
    await navigateTo(page, 'products');

    await page.locator('#products-add-btn').click();
    await page.locator('#product-modal').waitFor({ state: 'visible', timeout: DB_TIMEOUT });

    await page.locator('#product-field-price').fill('100');
    await page.locator('#product-form').evaluate((form) => form.requestSubmit());
    await page.waitForTimeout(500);

    await expect(page.locator('#product-modal')).toBeVisible();
  });

  test('4. Validação: preço obrigatório', async ({ page }) => {
    await navigateTo(page, 'products');

    await page.locator('#products-add-btn').click();
    await page.locator('#product-modal').waitFor({ state: 'visible', timeout: DB_TIMEOUT });

    await page.locator('#product-field-name').fill('Sem Preco');
    await page.locator('#product-form').evaluate((form) => form.requestSubmit());
    await page.waitForTimeout(500);

    await expect(page.locator('#product-modal')).toBeVisible();
  });

  test('5. Fechar modal com botão X', async ({ page }) => {
    await navigateTo(page, 'products');

    await page.locator('#products-add-btn').click();
    await page.locator('#product-modal').waitFor({ state: 'visible', timeout: DB_TIMEOUT });

    await page.locator('#product-modal-close-btn').click();
    await page.locator('#product-modal').waitFor({ state: 'hidden', timeout: DB_TIMEOUT });
  });

  test('6. Busca de produto não quebra a view', async ({ page }) => {
    await navigateTo(page, 'products');
    await page.waitForTimeout(500);

    const searchInput = page.locator('#products-search-input');
    await expect(searchInput).toBeVisible();

    await searchInput.fill('InexistenteXYZ');
    await page.waitForTimeout(500);

    // A view de produtos continua visível (não quebra)
    await expect(page.locator('#view-products')).toBeVisible();
  });

  test('7. Contadores de totais e alertas existem', async ({ page }) => {
    await navigateTo(page, 'products');

    const totalCount = page.locator('#products-total-count');
    await expect(totalCount).toBeVisible();

    const alertCount = page.locator('#products-alert-count');
    await expect(alertCount).toBeVisible();
  });
});
