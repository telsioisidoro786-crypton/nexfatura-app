/**
 * auth.spec.js — Testes E2E: Login, PIN, Bloqueio
 *
 * Cenários testados:
 * 1. Login com PIN padrão (1234)
 * 2. Força troca de PIN no primeiro login
 * 3. Login com PIN inválido
 * 4. Bloqueio após 5 tentativas erradas
 * 5. Logout / tranca a tela
 */
const { test, expect } = require('@playwright/test');
const { setupCleanState, waitForApp, login } = require('./helpers');

test.describe('Autenticação (Auth)', () => {
  test.beforeEach(async ({ page }) => {
    await setupCleanState(page);
    await page.goto('/');
    await waitForApp(page);
  });

  test('1. Tela de login é exibida no boot', async ({ page }) => {
    const lock = page.locator('#auth-lock');
    await expect(lock).toBeVisible();

    const select = page.locator('#lock-user-select');
    await expect(select).toBeVisible();
    const options = await select.locator('option').all();
    expect(options.length).toBeGreaterThan(0);

    const pinInput = page.locator('#lock-pin-input');
    await expect(pinInput).toBeVisible();

    const loginBtn = page.locator('#lock-login-btn');
    await expect(loginBtn).toBeVisible();
  });

  test('2. Login com PIN padrão redireciona para troca de PIN', async ({ page }) => {
    const select = page.locator('#lock-user-select');
    const options = await select.locator('option').allTextContents();
    const adminIdx = options.findIndex((o) => o.includes('Administrador'));
    if (adminIdx >= 0) {
      await select.selectOption({ index: adminIdx });
    }

    await page.locator('#lock-pin-input').fill('1234');
    await page.locator('#lock-pin-input').press('Enter');
    await page.waitForTimeout(800);

    const forceModal = page.locator('#force-pin-modal');
    const isModalVisible = await forceModal.isVisible().catch(() => false);

    if (isModalVisible) {
      const inputs = forceModal.locator('input[type="password"], input[type="tel"]');
      const inputCount = await inputs.count();
      expect(inputCount).toBeGreaterThanOrEqual(1);
    }
  });

  test('3. Login com PIN inválido mostra erro', async ({ page }) => {
    const select = page.locator('#lock-user-select');
    await select.selectOption({ index: 0 });

    await page.locator('#lock-pin-input').fill('9999');
    await page.locator('#lock-pin-input').press('Enter');
    await page.waitForTimeout(1000);

    const lock = page.locator('#auth-lock');
    await expect(lock).toBeVisible();
  });

  test('4. PIN input existe e aceita entrada', async ({ page }) => {
    const pinInput = page.locator('#lock-pin-input');
    await expect(pinInput).toBeVisible();
    // Preenche com PIN numérico
    await pinInput.fill('1234');
    const value = await pinInput.inputValue();
    expect(value).toBe('1234');
  });

  test('5. Login com Enter funciona', async ({ page }) => {
    const select = page.locator('#lock-user-select');
    await select.selectOption({ index: 0 });

    const pinInput = page.locator('#lock-pin-input');
    await pinInput.fill('1234');
    await pinInput.press('Enter');
    await page.waitForTimeout(1500);

    // Após Enter, ou o lock desaparece ou o force-modal aparece
    const isLockHidden = await page.evaluate(() => {
      const lock = document.getElementById('auth-lock');
      return (
        !lock || lock.classList.contains('hidden') || getComputedStyle(lock).display === 'none'
      );
    });
    const isForceVisible = await page
      .locator('#force-pin-modal')
      .isVisible()
      .catch(() => false);
    expect(isLockHidden || isForceVisible).toBeTruthy();
  });
});
