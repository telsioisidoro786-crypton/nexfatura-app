/**
 * navigation.spec.js — Testes E2E: Navegação entre Views
 */
const { test, expect } = require('@playwright/test');
const { setupCleanState, login, navigateTo, DB_TIMEOUT } = require('./helpers');

test.describe('Navegação', () => {
  test.beforeEach(async ({ page }) => {
    await setupCleanState(page);
    await page.goto('/');
    await login(page);
  });

  test('1. Dashboard do papel é Settings após login admin', async ({ page }) => {
    // login.js ROLE_META: admin cai direto em Settings; PDV fica acessível
    await expect(page.locator('#view-settings')).toBeVisible();
    await expect(page.locator('#view-products')).not.toBeVisible();

    await navigateTo(page, 'pdv');
    await expect(page.locator('#view-pdv')).toBeVisible();
  });

  test('2. Navegar para Produtos', async ({ page }) => {
    await navigateTo(page, 'products');
    await expect(page.locator('#view-products')).toBeVisible();
    await expect(page.locator('#view-pdv')).not.toBeVisible();
  });

  test('3. Navegar para Clientes', async ({ page }) => {
    await navigateTo(page, 'customers');
    await expect(page.locator('#view-customers')).toBeVisible();
    await expect(page.locator('#view-pdv')).not.toBeVisible();
  });

  test('4. Navegar para Entregas', async ({ page }) => {
    await navigateTo(page, 'deliveries');
    await expect(page.locator('#view-deliveries')).toBeVisible();
    await expect(page.locator('#view-pdv')).not.toBeVisible();
  });

  test('5. Navegar para Caixa (Register)', async ({ page }) => {
    await navigateTo(page, 'register');
    await expect(page.locator('#view-register')).toBeVisible();
    await expect(page.locator('#view-pdv')).not.toBeVisible();
  });

  test('6. Navegar para Relatórios', async ({ page }) => {
    await navigateTo(page, 'reports');
    await expect(page.locator('#view-reports')).toBeVisible();
    await expect(page.locator('#view-pdv')).not.toBeVisible();
  });

  test('7. Navegar para Compras', async ({ page }) => {
    await navigateTo(page, 'purchases');
    await expect(page.locator('#view-purchases')).toBeVisible();
    await expect(page.locator('#view-pdv')).not.toBeVisible();
  });

  test('8. Navegar para Settings', async ({ page }) => {
    await navigateTo(page, 'settings');
    await expect(page.locator('#view-settings')).toBeVisible();
    await expect(page.locator('#view-pdv')).not.toBeVisible();
  });

  test('9. Tab bar tem todas as tabs principais', async ({ page }) => {
    await expect(page.locator('.tab-btn[data-view="pdv"]')).toBeVisible();
    await expect(page.locator('.tab-btn[data-view="products"]')).toBeVisible();
    await expect(page.locator('.tab-btn[data-view="customers"]')).toBeVisible();
    await expect(page.locator('.tab-btn[data-view="deliveries"]')).toBeVisible();
  });

  test('10. Botão "Mais" abre submenu', async ({ page }) => {
    const moreBtn = page.locator('#tab-more-btn');
    await expect(moreBtn).toBeVisible();
    await moreBtn.click();
    await page.waitForTimeout(300);

    const submenu = page.locator('#tab-submenu');
    await expect(submenu).toBeVisible();

    await expect(page.locator('.submenu-item[data-view="register"]')).toBeVisible();
    await expect(page.locator('.submenu-item[data-view="settings"]')).toBeVisible();
  });

  test('11. Navegação rápida entre views não quebra o estado', async ({ page }) => {
    await navigateTo(page, 'products');
    await navigateTo(page, 'pdv');
    await navigateTo(page, 'customers');
    await navigateTo(page, 'pdv');
    await navigateTo(page, 'settings');
    await navigateTo(page, 'pdv');

    await expect(page.locator('#view-pdv')).toBeVisible();
    await expect(page.locator('#pdv-product-grid')).toBeVisible();
  });

  test('12. Header mostra status do usuário', async ({ page }) => {
    const userChip = page.locator('#header-user-chip');
    await expect(userChip).toBeVisible();
    const chipText = await userChip.textContent();
    expect(chipText.length).toBeGreaterThan(0);
  });

  test('13. Badge de registro está visível', async ({ page }) => {
    const badge = page.locator('#register-status-badge');
    await expect(badge).toBeVisible();
    const badgeText = await badge.textContent();
    const isValid = /abert|fechad|open|closed/i.test(badgeText);
    expect(isValid).toBeTruthy();
  });
});
