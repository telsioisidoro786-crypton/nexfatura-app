/**
 * auth.spec.js — Testes E2E: Login (UI nova: perfil → usuário → PIN)
 *
 * Cenários testados:
 * 1. Ecrã de login em 3 etapas renderiza no boot
 * 2. Cartões de perfil sem usuários ficam desativados
 * 3. Login com PIN de fábrica força troca de PIN
 * 4. Login com PIN inválido mostra erro e mantém o ecrã
 * 5. Trocar de usuário (logout) volta ao ecrã de login
 */
const { test, expect } = require('@playwright/test');
const {
  setupCleanState,
  waitForApp,
  waitForToast,
  loginAs,
  logout,
  seedUser,
  DB_TIMEOUT,
} = require('./helpers');

test.describe('Autenticação (Auth)', () => {
  test.beforeEach(async ({ page }) => {
    await setupCleanState(page);
    await page.goto('/');
    await waitForApp(page);
  });

  test('1. Ecrã de login em 3 etapas renderiza no boot', async ({ page }) => {
    // Etapa 1: cartões de perfil
    await expect(page.locator('#login-role-cards .role-card').first()).toBeVisible();
    const cards = page.locator('#login-role-cards .role-card');
    await expect(cards).toHaveCount(3);

    // admin tem usuário de fábrica; os outros começam vazios
    await expect(page.locator('.role-card[data-role="admin"]')).toContainText('1 usuário(s)');
    await expect(page.locator('.role-card[data-role="lojista"]')).toContainText('0 usuário(s)');

    // Etapa 2: cartão admin → lista de usuários
    await page.locator('.role-card[data-role="admin"]').click();
    await expect(page.locator('#login-user-list .user-list-item')).toHaveCount(1);

    // Etapa 3: PIN
    await page.locator('#login-user-list .user-list-item').first().click();
    await expect(page.locator('#login-pin-input')).toBeVisible();
    await expect(page.locator('#login-pin-submit')).toBeVisible();
  });

  test('2. Cartão de perfil sem usuários não entra na lista', async ({ page }) => {
    const card = page.locator('.role-card[data-role="caixista"]');
    await expect(card).toContainText('0 usuário(s)');
    await card.click();
    // Permanece na seleção de perfis (toast de aviso, sem lista)
    await expect(page.locator('#login-user-list .user-list-item').first()).toBeHidden();
    await expect(page.locator('#login-role-cards .role-card').first()).toBeVisible();
  });

  test('3. Login com PIN de fábrica força troca de PIN', async ({ page }) => {
    await loginAs(page, { role: 'admin', pin: '1234', newPin: '9876' });

    // PIN mudou: o login subsequente com 1234 falha e mostra erro no ecrã
    await logout(page);
    await page.locator('.role-card[data-role="admin"]').click();
    await page.locator('#login-user-list .user-list-item').first().click();
    await page.locator('#login-pin-input').waitFor({ state: 'visible', timeout: DB_TIMEOUT });
    await page.locator('#login-pin-input').fill('1234');
    await page.locator('#login-pin-input').press('Enter');
    await page.waitForTimeout(2000);

    await expect(page.locator('#login-screen')).toBeVisible();
    await expect(page.locator('#login-pin-error')).toBeVisible();
    await expect(page.locator('#login-pin-error')).toContainText(/PIN incorreto/);
  });

  test('4. Login com PIN inválido mostra erro e mantém o ecrã', async ({ page }) => {
    // Troca o PIN para 4321 (sem isso 1234 abriria o modal de troca em vez de dar erro)
    await loginAs(page, { role: 'admin', pin: '1234', newPin: '4321' });

    // Logout e tenta PIN errado
    await logout(page);
    await page.locator('.role-card[data-role="admin"]').click();
    await page.locator('#login-user-list .user-list-item').first().click();
    await page.locator('#login-pin-input').waitFor({ state: 'visible', timeout: DB_TIMEOUT });
    await page.locator('#login-pin-input').fill('9999');
    await page.locator('#login-pin-input').press('Enter');
    await page.waitForTimeout(2000);

    await expect(page.locator('#login-screen')).toBeVisible();
    await expect(page.locator('#login-pin-error')).toBeVisible();
    await expect(page.locator('#login-screen')).toContainText(/PIN incorreto/);
  });

  test('5. Múltiplos usuários aparecem por papel e logout volta ao login', async ({ page }) => {
    // Login como admin para seed de 2 usuários
    await loginAs(page, { role: 'admin', pin: '1234', newPin: '5678' });
    await seedUser(page, { name: 'Caixa A', role: 'caixista', pin: '1111' });
    await seedUser(page, { name: 'Caixa B', role: 'caixista', pin: '2222' });

    await logout(page);

    // O papel caixista agora mostra os 2 usuários
    await page.locator('.role-card[data-role="caixista"]').click();
    await page.locator('#login-user-list .user-list-item').first().waitFor({
      state: 'visible',
      timeout: DB_TIMEOUT,
    });
    await expect(page.locator('#login-user-list .user-list-item')).toHaveCount(2);
    await expect(
      page.locator('#login-user-list .user-list-item:has-text("Caixa A")')
    ).toBeVisible();
    await expect(
      page.locator('#login-user-list .user-list-item:has-text("Caixa B")')
    ).toBeVisible();

    // Login como Caixa B (manual: já estamos na lista de usuários)
    await page.locator('#login-user-list .user-list-item:has-text("Caixa B")').click();
    const pinInput = page.locator('#login-pin-input');
    await pinInput.waitFor({ state: 'visible', timeout: DB_TIMEOUT });
    await pinInput.fill('2222');
    await pinInput.press('Enter');
    await page.waitForFunction(
      () => {
        const s = document.getElementById('login-screen');
        return s.classList.contains('hidden') || getComputedStyle(s).display === 'none';
      },
      null,
      { timeout: DB_TIMEOUT }
    );
    await page.waitForFunction(
      () => {
        const v = document.getElementById('view-pdv');
        return v && !v.classList.contains('hidden');
      },
      null,
      { timeout: DB_TIMEOUT }
    );
  });
});
