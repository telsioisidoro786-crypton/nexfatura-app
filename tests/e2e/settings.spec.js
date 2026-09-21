/**
 * settings.spec.js — Testes E2E: Configurações, Tema, Idioma
 */
const { test, expect } = require('@playwright/test');
const { setupCleanState, login, navigateTo, DB_TIMEOUT } = require('./helpers');

test.describe('Configurações (Settings)', () => {
  test.beforeEach(async ({ page }) => {
    await setupCleanState(page);
    await page.goto('/');
    await login(page);
    await navigateTo(page, 'settings');
    await page.waitForTimeout(500);
  });

  test('1. Settings carrega corretamente', async ({ page }) => {
    await expect(page.locator('#settings-company-form')).toBeVisible();
    const companyName = page.locator('#settings-company-name');
    await expect(companyName).toBeVisible();
  });

  test('2. Salvar dados da empresa', async ({ page }) => {
    const testCompanyName = `Teste E2E ${Date.now()}`;
    await page.locator('#settings-company-name').fill(testCompanyName);
    await page.locator('#settings-save-btn').click();
    await page.waitForTimeout(1000);

    // Navega para outra view e volta (testa persistência sem reload)
    await navigateTo(page, 'pdv');
    await page.waitForTimeout(500);
    await navigateTo(page, 'settings');
    await page.waitForTimeout(500);

    const savedName = await page.locator('#settings-company-name').inputValue();
    expect(savedName).toBe(testCompanyName);
  });

  test('3. Toggle de tema funciona', async ({ page }) => {
    const themeRadios = page.locator('input[name="settings-theme-mode"]');
    const count = await themeRadios.count();
    expect(count).toBeGreaterThanOrEqual(2);

    const darkRadio = page.locator('input[name="settings-theme-mode"][value="dark"]');
    if (await darkRadio.isVisible().catch(() => false)) {
      await darkRadio.click();
      await page.waitForTimeout(500);
      const theme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
      expect(theme).toBe('dark');
    }

    const lightRadio = page.locator('input[name="settings-theme-mode"][value="light"]');
    if (await lightRadio.isVisible().catch(() => false)) {
      await lightRadio.click();
      await page.waitForTimeout(500);
      const theme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
      expect(theme).toBe('light');
    }
  });

  test('4. Toggle de idioma existe (4 idiomas)', async ({ page }) => {
    const langRadios = page.locator('input[name="settings-language"]');
    const count = await langRadios.count();
    expect(count).toBe(4);

    const values = await langRadios.evaluateAll((radios) => radios.map((r) => r.value));
    expect(values).toContain('pt-AO');
    expect(values).toContain('en');
    expect(values).toContain('fr');
    expect(values).toContain('es');
  });

  test('5. Seção de backup existe', async ({ page }) => {
    await expect(page.locator('#settings-export-backup-btn')).toBeVisible();
    await expect(page.locator('#settings-import-backup-btn')).toBeVisible();
  });

  test('6. Seção de impressoras existe', async ({ page }) => {
    const addPrinterBtn = page.locator('#settings-add-printer-btn');
    const isVisible = await addPrinterBtn.isVisible().catch(() => false);
    expect(isVisible).toBeTruthy();
  });

  test('7. Seção de versão/update existe', async ({ page }) => {
    const checkUpdateBtn = page.locator('#settings-check-updates-btn');
    const isVisible = await checkUpdateBtn.isVisible().catch(() => false);
    expect(isVisible).toBeTruthy();
  });

  test('8. Toggle de auto-update funciona', async ({ page }) => {
    const autoUpdateToggle = page.locator('#settings-auto-update-toggle');
    if (await autoUpdateToggle.isVisible().catch(() => false)) {
      const initialState = await autoUpdateToggle.isChecked();
      await autoUpdateToggle.click();
      await page.waitForTimeout(300);
      const newState = await autoUpdateToggle.isChecked();
      expect(newState).toBe(!initialState);
      // Volta ao original
      await autoUpdateToggle.click();
    }
  });

  test('9. Salvar e verificar persistência de NIF', async ({ page }) => {
    const testNIF = '5417' + Date.now().toString().slice(-6);
    await page.locator('#settings-company-nif').fill(testNIF);
    await page.locator('#settings-save-btn').click();
    await page.waitForTimeout(1000);

    // Navega para outra view e volta (testa persistência sem reload)
    await navigateTo(page, 'pdv');
    await page.waitForTimeout(500);
    await navigateTo(page, 'settings');
    await page.waitForTimeout(500);

    const savedNIF = await page.locator('#settings-company-nif').inputValue();
    expect(savedNIF).toBe(testNIF);
  });

  test('10. Seção de diagnósticos existe', async ({ page }) => {
    const exportLogBtn = page.locator('#settings-export-errorlog-btn');
    const isVisible = await exportLogBtn.isVisible().catch(() => false);
    expect(isVisible).toBeTruthy();
  });
});
