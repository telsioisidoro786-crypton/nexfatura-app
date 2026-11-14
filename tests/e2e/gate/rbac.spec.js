/**
 * gate/rbac.spec.js — GATE Sprint 2: RBAC cross-role
 *
 * Valida a matriz de acesso Auth.ACCESS_BY_ROLE na UI real:
 * - admin:       todas as 9 views (incl. fiscal)
 * - lojista:     tudo exceto 'settings'
 * - caixista:    apenas 'pdv', 'customers', 'deliveries'
 * Também valida os controlos admin-only do Register (sangria/suprimento/fecho)
 * e o fallback de navegação bloqueada.
 */
const { test, expect } = require('@playwright/test');
const { setupCleanState, loginAs, logout, seedUser, openRegister, DB_TIMEOUT } = require('../helpers');

const ALL_VIEWS = [
  'pdv',
  'products',
  'register',
  'reports',
  'customers',
  'deliveries',
  'purchases',
  'fiscal',
  'proforma',
  'settings',
];

const ACCESS = {
  admin: ALL_VIEWS,
  lojista: ALL_VIEWS.filter((v) => v !== 'settings'),
  caixista: ['pdv', 'customers', 'deliveries'],
};

test.describe('GATE: RBAC cross-role', () => {
  let adminLoggedIn = false;

  test.beforeEach(async ({ page }) => {
    await setupCleanState(page);
    await page.goto('/');

    // 1º login (admin) força troca de PIN de fábrica → 5678
    await loginAs(page, { role: 'admin', pin: '1234', newPin: '5678' });
    adminLoggedIn = true;

    // Seed de um lojista e um caixista (com hash real de PBKDF2)
    await seedUser(page, { name: 'Gerente Loja', role: 'lojista', pin: '2222' });
    await seedUser(page, { name: 'Caixa Junior', role: 'caixista', pin: '3333' });
  });

  async function checkMatrixSpecs(page, role) {
    const allowed = ACCESS[role];
    return page.evaluate(
      ({ allViews, allowed }) => {
        const out = {};
        for (const view of allViews) {
          out[view] = window.Auth.canAccess(view);
        }
        return out;
      },
      { allViews: ALL_VIEWS, allowed }
    );
  }

  test('admin acessa todas as views', async ({ page }) => {
    const matrix = await checkMatrixSpecs(page, 'admin');
    for (const view of ALL_VIEWS) {
      expect(matrix[view], `admin → ${view}`).toBe(true);
    }

    // UI: todos os itens do submenu "Mais" visíveis incluem settings
    const visible = await page.evaluate(() =>
      [...document.querySelectorAll('.tab-btn[data-view], .submenu-item[data-view]')]
        .filter((el) => !el.classList.contains('hidden'))
        .map((el) => el.getAttribute('data-view'))
    );
    expect(visible).toEqual(expect.arrayContaining(['settings', 'reports', 'purchases']));

    // Gestão de usuários visível para admin
    await page.evaluate(() => App.navigate('settings'));
    await expect(page.locator('#settings-users-card')).toBeVisible();
  });

  test('lojista acessa loja mas não settings', async ({ page }) => {
    await logout(page);
    await loginAs(page, { role: 'lojista', pin: '2222' });

    const matrix = await checkMatrixSpecs(page, 'lojista');
    // permitidos
    for (const view of ACCESS.lojista) {
      expect(matrix[view], `lojista → ${view}`).toBe(true);
    }
    // bloqueado
    expect(matrix.settings).toBe(false);

    // UI: tab de settings escondida
    const settingsTabVisible = await page
      .locator('.tab-btn[data-view="settings"], .submenu-item[data-view="settings"]')
      .first()
      .isVisible()
      .catch(() => false);
    expect(settingsTabVisible).toBe(false);

    // Fallback: navegação a settings redireciona para a dashboard do papel
    const finalView = await page.evaluate(() => {
      App.navigate('settings');
      return App.state.currentView;
    });
    expect(finalView).toBe('products');

    // Relatórios e Compras acessíveis (com vistas funcionais)
    await page.evaluate(() => App.navigate('reports'));
    await expect(page.locator('#view-reports:not(.hidden)')).toBeVisible();
    await page.evaluate(() => App.navigate('purchases'));
    await expect(page.locator('#view-purchases:not(.hidden)')).toBeVisible();
  });

  test('caixista apenas PDV/Clientes/Entregas — products/reports/settings bloqueados', async ({
    page,
  }) => {
    await logout(page);
    await loginAs(page, { role: 'caixista', pin: '3333' });

    const matrix = await checkMatrixSpecs(page, 'caixista');
    expect(matrix.pdv).toBe(true);
    expect(matrix.customers).toBe(true);
    expect(matrix.deliveries).toBe(true);
    expect(matrix.products).toBe(false);
    expect(matrix.register).toBe(false);
    expect(matrix.reports).toBe(false);
    expect(matrix.purchases).toBe(false);
    expect(matrix.fiscal).toBe(false);
    expect(matrix.proforma).toBe(false);
    expect(matrix.settings).toBe(false);

    // UI: teclas de acesso restritas no barra de tabs
    await page.evaluate(() => {
      // força a re-aplicar permissões na UI (idêntico ao boot do login)
      if (Auth.applyRoleUI) Auth.applyRoleUI();
    });
    const pdvTab = await page.locator('.tab-btn[data-view="pdv"]').isVisible();
    const productsTab = await page
      .locator('.tab-btn[data-view="products"]')
      .isVisible()
      .catch(() => false);
    const reportsTab = await page
      .locator('.tab-btn[data-view="reports"], .submenu-item[data-view="reports"]')
      .first()
      .isVisible()
      .catch(() => false);
    expect(pdvTab).toBe(true);
    expect(productsTab).toBe(false);
    expect(reportsTab).toBe(false);

    // Fallback: paginação a products devolve ao PDV (dashboard do caixista)
    const finalView = await page.evaluate(() => {
      App.navigate('products');
      return App.state.currentView;
    });
    expect(finalView).toBe('pdv');
  });

  test('register: sangria/suprimento/fecho escondidos ao não-admin', async ({ page }) => {
    // admin abre a caixa e vê os controlos
    await openRegister(page, 5000);
    await expect(page.locator('#register-close-btn')).toBeVisible();

    // caixista nem chega ao register (sem acesso), mas a UI protege por si
    await logout(page);
    await loginAs(page, { role: 'lojista', pin: '2222' });

    // lojista acede ao register
    const ok = await page.evaluate(() => {
      App.navigate('register');
      return App.state.currentView === 'register';
    });
    expect(ok).toBe(true);

    // Auth.applyRoleUI esconde os controlos admin-only
    await page.evaluate(() => {
      if (Auth.applyRoleUI) Auth.applyRoleUI();
    });
    expect(await page.locator('#register-close-btn').isVisible().catch(() => false)).toBe(false);
    expect(
      await page.locator('#register-sangria-btn').isVisible().catch(() => false)
    ).toBe(false);
    expect(
      await page.locator('#register-suprimento-btn').isVisible().catch(() => false)
    ).toBe(false);
  });
});
