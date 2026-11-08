/**
 * helpers.js — Utilitários compartilhados para testes E2E
 *
 * Funções reutilizáveis: login, navegação, waits, limpeza de estado.
 *
 * DECISÃO: Usamos page.addInitScript() para setar localStorage ANTES
 * do boot do app, evitando que o onboarding overlay apareça e bloqueie
 * os testes. Isto é mais fiável do que tentar fechar o overlay depois.
 */
const { expect } = require('@playwright/test');

/** Timeout para operações assíncronas (IndexedDB, toasts). */
const DB_TIMEOUT = 10_000;

/**
 * Configura o estado inicial do app antes do boot.
 * Deve ser CHAMADO ANTES de page.goto('/').
 *
 * Define:
 * - nexfatura_onboarding_seen → impede overlay de onboarding
 * - nexfatura_pin_lock → limpa lockouts anteriores
 */
async function setupCleanState(page) {
  await page.addInitScript(() => {
    localStorage.setItem('nexfatura_onboarding_seen', 'true');
    localStorage.removeItem('nexfatura_pin_lock');
  });
}

/**
 * Espera o app inicializar completamente:
 * - IndexedDB pronto
 * - Tela de login visível
 * - Splash screen desaparecida
 * - Onboarding dispensado
 */
async function waitForApp(page) {
  // Espera o splash screen desaparecer
  await page
    .waitForFunction(
      () => {
        const splash = document.getElementById('app-splash-screen');
        return !splash || splash.classList.contains('fade-out') || !splash.parentNode;
      },
      { timeout: DB_TIMEOUT }
    )
    .catch(() => {}); // splash pode já ter desaparecido

  // Espera o overlay de login aparecer
  await page
    .waitForSelector('#auth-lock', { state: 'visible', timeout: DB_TIMEOUT })
    .catch(async () => {
      // Se o lock não apareceu, pode ser que o app já tenha inicializado
      // sem lock (IndexedDB com sessão válida). Tenta garantir que o onboarding não bloqueia.
      await dismissOverlays(page);
    });

  // Espera o select de usuários estar populado (se o lock estiver visível)
  const lockVisible = await page
    .locator('#auth-lock')
    .isVisible()
    .catch(() => false);
  if (lockVisible) {
    await page.waitForFunction(
      () => {
        const sel = document.getElementById('lock-user-select');
        return sel && sel.options.length > 0;
      },
      { timeout: DB_TIMEOUT }
    );
  }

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
 * Faz login com o PIN especificado.
 * Trata: PIN forçado (primeiro login), lockout, e overlays.
 *
 * @param {Page} page
 * @param {string} pin - PIN a usar (default '1234')
 * @param {string} newPin - Novo PIN se forçado (default '5678')
 */
async function login(page, pin = '1234', newPin = '5678') {
  await waitForApp(page);

  // Seleciona o primeiro usuário ativo
  const select = page.locator('#lock-user-select');
  await select.waitFor({ state: 'visible', timeout: DB_TIMEOUT });

  const options = await select.locator('option').allTextContents();
  const adminOption = options.find((o) => /administrador|admin/i.test(o));
  if (adminOption) {
    await select.selectOption({ label: adminOption });
  } else if (options.length > 0) {
    await select.selectOption({ index: 0 });
  }

  // Digita o PIN e submete
  const pinInput = page.locator('#lock-pin-input');
  await pinInput.fill(pin);
  await pinInput.press('Enter');

  // Aguarda o resultado
  await page.waitForTimeout(800);

  // ---- Trata modal de PIN forçado (primeiro login com 1234) ----
  const forceModal = page.locator('#force-pin-modal');
  const isForceVisible = await forceModal.isVisible().catch(() => false);

  if (isForceVisible) {
    // Preenche todos os inputs de password do modal
    const passInputs = forceModal.locator('input[type="password"], input[type="tel"]');
    const count = await passInputs.count();
    for (let i = 0; i < count; i++) {
      await passInputs.nth(i).fill(newPin);
    }

    // Submete o modal
    const confirmBtn = forceModal
      .locator(
        'button[type="submit"], button.btn-primary, button:has-text("Confirmar"), button:has-text("Guardar")'
      )
      .first();
    if (await confirmBtn.isVisible().catch(() => false)) {
      await confirmBtn.click();
    } else {
      // Fallback: pressiona Enter no último input
      await passInputs.last().press('Enter');
    }
    await page.waitForTimeout(1000);
  }

  // ---- Espera o lock screen desaparecer ----
  await page.waitForFunction(
    () => {
      const lock = document.getElementById('auth-lock');
      return (
        !lock || lock.classList.contains('hidden') || getComputedStyle(lock).display === 'none'
      );
    },
    { timeout: DB_TIMEOUT }
  );

  // ---- Fecha onboarding se ainda visível ----
  await page.evaluate(() => {
    const ob = document.getElementById('app-onboarding');
    if (ob && !ob.classList.contains('hidden')) {
      ob.classList.add('hidden');
      localStorage.setItem('nexfatura_onboarding_seen', 'true');
    }
  });

  // Aguarda o app estar pronto
  await page.waitForTimeout(300);
}

/**
 * Navega para uma view específica.
 * Trata overlays e submenu "Mais".
 */
async function navigateTo(page, viewName) {
  // Garante que nenhum overlay está no caminho
  await dismissOverlays(page);

  // Verifica se a tab está visível diretamente
  const tabBtn = page.locator(`.tab-btn[data-view="${viewName}"]`);

  if (await tabBtn.isVisible().catch(() => false)) {
    await tabBtn.click({ timeout: 5000 });
  } else {
    // Pode estar no submenu "Mais"
    const moreBtn = page.locator('#tab-more-btn');
    if (await moreBtn.isVisible().catch(() => false)) {
      await moreBtn.click({ timeout: 5000 });
      await page.waitForTimeout(300);
    }
    const submenuBtn = page.locator(`.submenu-item[data-view="${viewName}"]`);
    await submenuBtn.click({ timeout: 5000 });
  }

  // Espera a view ficar visível
  await page.waitForSelector(`#view-${viewName}:not(.hidden)`, { timeout: DB_TIMEOUT });
  await page.waitForTimeout(300);
}

/**
 * Fecha qualquer overlay que esteja bloqueando a interação.
 */
async function dismissOverlays(page) {
  await page.evaluate(() => {
    // Fecha onboarding
    const ob = document.getElementById('app-onboarding');
    if (ob && !ob.classList.contains('hidden')) {
      ob.classList.add('hidden');
      localStorage.setItem('nexfatura_onboarding_seen', 'true');
    }
    // Fecha splash se ainda existe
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

  // Verifica se já está aberta
  const isOpen = await page
    .locator('#register-open-view')
    .isVisible()
    .catch(() => false);
  if (isOpen) return;

  const closedView = page.locator('#register-closed-view');
  await closedView.waitFor({ state: 'visible', timeout: DB_TIMEOUT });

  const floatInput = page.locator('#register-opening-float-input');
  await floatInput.fill(String(floatValue));

  const openBtn = page.locator('#register-open-btn');
  await openBtn.click();

  // Espera a caixa abrir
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

  // Preenche formulário
  await page.locator('#product-field-name').fill(name);

  const barcodeValue = await page.locator('#product-field-barcode').inputValue();
  if (!barcodeValue) {
    await page.locator('#product-field-barcode').fill(`E2E${Date.now()}`);
  }

  // Categoria
  const newCatInput = page.locator('#product-field-new-category');
  if (await newCatInput.isVisible().catch(() => false)) {
    await newCatInput.fill('Categoria E2E');
  }

  await page.locator('#product-field-price').fill(String(price));
  await page.locator('#product-field-stock').fill(String(stock));
  await page.locator('#product-field-minstock').fill('5');

  // Submete
  await page.locator('#product-form').evaluate((form) => form.requestSubmit());

  // Espera o modal fechar
  await page.locator('#product-modal').waitFor({ state: 'hidden', timeout: DB_TIMEOUT });
  await page.waitForTimeout(300);
}

/**
 * Fecha a caixa (register) com o valor informado.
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

  const actualInput = page.locator('#register-close-actual-input');
  await actualInput.fill(String(countedValue));

  const confirmBtn = page.locator('#register-close-confirm-btn');
  await confirmBtn.click();

  // Pode aparecer um confirm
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
  setupCleanState,
  waitForApp,
  login,
  navigateTo,
  dismissOverlays,
  waitForToast,
  openRegister,
  createTestProduct,
  closeRegister,
};
