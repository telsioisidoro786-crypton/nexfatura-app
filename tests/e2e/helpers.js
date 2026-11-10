/**
 * helpers.js — Utilitários compartilhados para testes E2E
 *
 * Fluxo de login (UI atual, login.js):
 *   1. Cartões de perfil  → .role-card[data-role="admin|lojista|caixista"]
 *   2. Lista de usuários  → .user-list-item[data-user-id]
 *   3. PIN                → #login-pin-input + Enter (ou #login-pin-submit)
 *   4. PIN padrão (1234)  → modal forçado #pin-change-new/#pin-change-confirm
 *
 * Funções reutilizáveis: login, seedUser, navegação, waits, limpeza de estado.
 * addInitScript() seta localStorage ANTES do boot do app, evitando o
 * overlay de onboarding bloquear os testes.
 */
const { expect } = require('@playwright/test');

/** Timeout para operações assíncronas (IndexedDB, toasts). 20s: sob carga da
 * suite serial os PBKDF2 (150k iterações) e boots chegam perto dos 10s. */
const DB_TIMEOUT = 20_000;

/** Dashboard inicial de cada papel (login.js ROLE_META). */
const ROLE_DASHBOARD = { admin: 'settings', lojista: 'products', caixista: 'pdv' };

/**
 * Configura o estado inicial do app antes do boot.
 * Deve ser CHAMADO ANTES de page.goto('/').
 */
async function setupCleanState(page) {
  await page.addInitScript(() => {
    localStorage.setItem('nexfatura_onboarding_seen', 'true');
    localStorage.removeItem('nexfatura_pin_lock');
  });
}

/**
 * Espera o app inicializar completamente:
 * splash desaparecida, #login-screen visível, cartões de perfil renderizados.
 */
async function waitForApp(page) {
  // Espera o splash screen desaparecer
  await page
    .waitForFunction(
      () => {
        const splash = document.getElementById('app-splash-screen');
        return !splash || splash.parentElement === null || splash.classList.contains('hidden');
      },
      { timeout: DB_TIMEOUT }
    )
    .catch(() => {}); // splash pode já ter desaparecido

  // Ecrã de login visível
  await page.waitForSelector('#login-screen', { state: 'visible', timeout: DB_TIMEOUT });

  // Cartões de perfil renderizados (loadUsersByRole corre assincronamente)
  await page.waitForFunction(
    () => document.querySelectorAll('#login-role-cards .role-card').length > 0,
    { timeout: DB_TIMEOUT }
  );

  // Garante que o onboarding está escondido (defesa extra)
  await page.evaluate(() => {
    const ob = document.getElementById('app-onboarding');
    if (ob) {
      ob.classList.add('hidden');
      localStorage.setItem('nexfatura_onboarding_seen', 'true');
    }
  });
}

/**
 * Login completo no fluxo atual da app.
 *
 * @param {Page} page
 * @param {object} opts
 * @param {string} opts.role    - 'admin' | 'lojista' | 'caixista'
 * @param {string} opts.pin     - PIN atual do usuário ('1234' na fábrica)
 * @param {string} opts.newPin  - PIN a definir se o modal de troca forçada abrir
 * @param {string} [opts.username] - usuário específico dentro do papel (default: 1º)
 */
async function loginAs(
  page,
  { role = 'admin', pin = '1234', newPin = '5678', username = null } = {}
) {
  await waitForApp(page);

  // 1. Cartão do papel
  const card = page.locator(`.role-card[data-role="${role}"]`);
  await card.waitFor({ state: 'visible', timeout: DB_TIMEOUT });
  const disabled = (await card.getAttribute('class'))?.includes('role-card-disabled');
  if (disabled) {
    throw new Error(
      `Papel "${role}" sem usuários ativos — crie um usuário deste papel antes (helpers.seedUser).`
    );
  }
  await card.click();

  // 2. Usuário
  const userItem = username
    ? page.locator(`.user-list-item:has-text("${username}")`).first()
    : page.locator('.user-list-item').first();
  await userItem.waitFor({ state: 'visible', timeout: DB_TIMEOUT });
  await userItem.click();

  // 3. PIN + Enter
  const pinInput = page.locator('#login-pin-input');
  await pinInput.waitFor({ state: 'visible', timeout: DB_TIMEOUT });
  await pinInput.fill(pin);
  await pinInput.press('Enter');

  // 4. Espera determinística por UM de dois estados:
  //    - modal de troca de PIN forçada abrir (PIN de fábrica), ou
  //    - ecrã de login esconder (login concluído sem troca)
  //    (isVisible() logo após o Enter perde a corrida: o modal abre async)
  const outcome = await page.waitForFunction(
    () => {
      const modal = document.getElementById('pin-change-new');
      const screen = document.getElementById('login-screen');
      if (modal && !modal.classList.contains('hidden')) return 'modal';
      if (
        screen &&
        (screen.classList.contains('hidden') || getComputedStyle(screen).display === 'none')
      ) {
        return 'logged';
      }
      return null;
    },
    null,
    { timeout: DB_TIMEOUT }
  );
  // waitForFunction devolve um JSHandle, não o valor bruto — extrair antes de
  // comparar (comparar o handle com 'modal' era sempre false e o ramo do
  // modal nunca corria).
  const outcomeString =
    typeof outcome === 'object' && outcome !== null
      ? String(await outcome.jsonValue().catch(() => ''))
      : String(outcome);

  if (outcomeString === 'modal') {
    // O wrapper do modal não tem id — âncora no overlay que contém o input
    // (#pin-change-new); '.modal-overlay .modal-form button[type=submit]'
    // genérico colide com os modais estáticos do index.html (product-form,
    // register-movement-form, …)
    const pinModal = page
      .locator('.modal-overlay')
      .filter({ has: page.locator('#pin-change-new') });
    // Submissão resiliente: o submit do PIN corre hashPin (PBKDF2) async e,
    // em corrida, o input pode ser limpo/aberto por uma invocação dupla do
    // handler — por isso confirma a persistência e repete até 3 tentativas.
    const persistCheck = (np) =>
      page
        .waitForFunction(
          async (p) => {
            if (!window.Security || !window.db) return false;
            const admin = await db.users.where('role').equals('admin').first();
            if (!admin) return false;
            try {
              return !!(await window.Security.verifyPin(p, admin.pinHash)).ok;
            } catch (e) {
              return false;
            }
          },
          np,
          { timeout: 10000 }
        )
        .then(() => true)
        .catch(() => false);

    let persisted = false;
    for (let attempt = 0; attempt < 3 && !persisted; attempt++) {
      const newInput = pinModal.locator('#pin-change-new');
      if (!(await newInput.isVisible().catch(() => false))) break; // modal já fechou
      await newInput.fill(newPin);
      await pinModal.locator('#pin-change-confirm').fill(newPin);
      await pinModal.locator('button[type="submit"]').click();
      persisted = await persistCheck(newPin);
    }
    if (!persisted) {
      throw new Error('loginAs: modal de troca de PIN não persistiu o novo PIN após 3 tentativas');
    }
  }

  // 5. Ecrã de login desaparece + dashboard do papel fica visível
  const dash = ROLE_DASHBOARD[role] || 'pdv';
  await page.waitForFunction(
    (dashView) => {
      const screen = document.getElementById('login-screen');
      const view = document.getElementById(`view-${dashView}`);
      return (
        (!screen ||
          screen.classList.contains('hidden') ||
          getComputedStyle(screen).display === 'none') &&
        view &&
        !view.classList.contains('hidden')
      );
    },
    dash,
    { timeout: DB_TIMEOUT }
  );
  await page.waitForTimeout(300);
}

/**
 * Wrapper de compatibilidade com os specs antigos: login admin.
 * @param {Page} page
 * @param {string} pin
 * @param {string} newPin
 */
async function login(page, pin = '1234', newPin = '5678') {
  return loginAs(page, { role: 'admin', pin, newPin });
}

/**
 * Cria um usuário via IndexedDB + Security.hashPin (bypass fiável da UI).
 * A app expõe window.db e window.Security no boot — sem hooks de teste.
 *
 * @param {Page} page
 * @param {object} opts
 * @param {string} opts.name  - nome de usuário (username visible no login)
 * @param {string} opts.role  - 'lojista' | 'caixista' | 'admin'
 * @param {string} [opts.pin]
 * @returns {Promise<number>} id do usuário criado
 */
async function seedUser(page, { name, role, pin = '1111' }) {
  return page.evaluate(
    async ({ name, role, pin }) => {
      if (!window.Security || typeof Security.hashPin !== 'function') {
        throw new Error('Security.hashPin indisponível (app não bootou)');
      }
      const hash = await Security.hashPin(pin);
      return window.db.users.add({
        username: name,
        pinHash: hash,
        role,
        active: 1,
        createdAt: new Date().toISOString(),
      });
    },
    { name, role, pin }
  );
}

/**
 * Faz logout (menu do chip do header) e espera o ecrã de login voltar.
 * O header usa Auth.logout() delegado ao login.js.
 */
async function logout(page) {
  await page.evaluate(() => {
    window.App.state.currentUser = null;
    if (window.Auth && window.Auth.logout) window.Auth.logout();
  });
  await page.waitForSelector('#login-screen', { state: 'visible', timeout: DB_TIMEOUT });
}

/**
 * Navega para uma view específica via tab direta ou submenu "Mais".
 */
async function navigateTo(page, viewName) {
  await dismissOverlays(page);

  const tabBtn = page.locator(`.tab-btn[data-view="${viewName}"]`);
  if (await tabBtn.isVisible().catch(() => false)) {
    await tabBtn.click({ timeout: 5000 });
  } else {
    const moreBtn = page.locator('#tab-more-btn');
    if (await moreBtn.isVisible().catch(() => false)) {
      await moreBtn.click({ timeout: 5000 });
      await page.waitForTimeout(300);
    }
    const submenuBtn = page.locator(`.submenu-item[data-view="${viewName}"]`);
    await expect(submenuBtn).toBeVisible();
    await submenuBtn.click({ timeout: 5000 });
  }

  await page.waitForSelector(`#view-${viewName}:not(.hidden)`, { timeout: DB_TIMEOUT });
  await page.waitForTimeout(300);
}

/**
 * Fecha qualquer overlay que esteja bloqueando a interação.
 */
async function dismissOverlays(page) {
  await page.evaluate(() => {
    const ob = document.getElementById('app-onboarding');
    if (ob && !ob.classList.contains('hidden')) {
      ob.classList.add('hidden');
      localStorage.setItem('nexfatura_onboarding_seen', 'true');
    }
    const splash = document.getElementById('app-splash-screen');
    if (splash && splash.parentNode) {
      splash.parentNode.removeChild(splash);
    }
  });
}

/**
 * Espera por um toast com texto parcial.
 */
async function waitForToast(page, text, timeout = DB_TIMEOUT) {
  const toast = page.locator('#toast-container .toast-message, #toast-container .toast');
  await expect(toast.first()).toContainText(text, { timeout });
}

/**
 * Abre a caixa (register) com o valor inicial especificado.
 */
async function openRegister(page, floatValue = 10000) {
  await navigateTo(page, 'register');

  const isOpen = await page
    .locator('#register-open-view')
    .isVisible()
    .catch(() => false);
  if (isOpen) return;

  await page.locator('#register-closed-view').waitFor({ state: 'visible', timeout: DB_TIMEOUT });

  await page.locator('#register-opening-float-input').fill(String(floatValue));
  await page.locator('#register-open-btn').click();

  await page.waitForSelector('#register-open-view:not(.hidden)', { timeout: DB_TIMEOUT });
  await page.waitForTimeout(500);
}

/**
 * Cria um produto de teste rápido.
 */
async function createTestProduct(page, name = 'Produto Teste E2E', price = 500, stock = 100) {
  await navigateTo(page, 'products');
  await page.waitForTimeout(300);

  await page.locator('#products-add-btn').click();
  await page.locator('#product-modal').waitFor({ state: 'visible', timeout: DB_TIMEOUT });

  await page.locator('#product-field-name').fill(name);

  const barcodeValue = await page.locator('#product-field-barcode').inputValue();
  if (!barcodeValue) {
    await page.locator('#product-field-barcode').fill(`E2E${Date.now()}`);
  }

  const newCatInput = page.locator('#product-field-new-category');
  if (await newCatInput.isVisible().catch(() => false)) {
    await newCatInput.fill('Categoria E2E');
  }

  await page.locator('#product-field-price').fill(String(price));
  await page.locator('#product-field-stock').fill(String(stock));
  await page.locator('#product-field-minstock').fill('5');

  await page.locator('#product-form').evaluate((form) => form.requestSubmit());

  await page.locator('#product-modal').waitFor({ state: 'hidden', timeout: DB_TIMEOUT });
  await page.waitForTimeout(300);
}

/**
 * Fecha a caixa (register) com o valor contado informado.
 */
async function closeRegister(page, countedValue = 10000) {
  await navigateTo(page, 'register');
  await page.waitForTimeout(300);

  const closeBtn = page.locator('#register-close-btn');
  if (!(await closeBtn.isVisible().catch(() => false))) return;

  await closeBtn.click();
  await page.waitForTimeout(500);

  const modal = page.locator('#register-close-modal');
  await modal.waitFor({ state: 'visible', timeout: DB_TIMEOUT });

  await page.locator('#register-close-actual-input').fill(String(countedValue));
  await page.locator('#register-close-confirm-btn').click();

  await page.waitForTimeout(500);
  const confirmDialog = page.locator('.swal2-confirm, .confirm-btn, button:has-text("Sim")');
  if (await confirmDialog.isVisible().catch(() => false)) {
    await confirmDialog.click();
  }

  await page.waitForTimeout(1000);
  const zClose = page.locator('#z-report-close-btn');
  if (await zClose.isVisible().catch(() => false)) {
    await zClose.click();
  }
}

module.exports = {
  DB_TIMEOUT,
  ROLE_DASHBOARD,
  setupCleanState,
  waitForApp,
  login,
  loginAs,
  logout,
  seedUser,
  navigateTo,
  dismissOverlays,
  waitForToast,
  openRegister,
  createTestProduct,
  closeRegister,
};
