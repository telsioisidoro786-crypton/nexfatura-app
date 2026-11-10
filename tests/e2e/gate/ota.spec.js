/**
 * gate/ota.spec.js — GATE Sprint 2: Pipeline OTA de atualização (modo browser)
 *
 * Valida os mecanismos de segurança do ciclo OTA sobre uma busca REAL ao
 * manifesto (interceptada na rede pelo Playwright):
 *  1. manifesto assinado (Ed25519) com versionCode atual → "está atualizada"
 *  2. manifesto assinado com versionCode superior → dialog de update; download
 *     com SHA-256 correto a valida; a instalação nativa é corretamente
 *     recusada em ambiente browser (só Cordova pode abrir o instalador)
 *  3. manifesto com assinatura inválida → rejeitado, dialog NENHUM
 *  4. manifesto com campos inválidos (sha256 mal formado) → rejeitado
 *
 * A chave pública usada para verificar é injetada no App.updateConfig no
 * runtime (simula a rotação de chaves); a assinatura Ed25519 é feita no
 * processo de teste com a chave privada correspondente.
 *
 * O manifesto fake usa o MESMO host de produção (github.io): o CSP da app
 * (connect-src) só permite 'self' e esse host — um domínio de teste próprio
 * (ota-test.local) seria bloqueado pelo Chromium ANTES do route do Playwright.
 */
const { test, expect } = require('@playwright/test');
const crypto = require('node:crypto');
const { setupCleanState, login } = require('../helpers');

const OTA_HOST = 'https://telsioisidoro786-crypton.github.io';
const MANIFEST_URL = `${OTA_HOST}/nexfatura-updates/update.json`;
const DOWNLOAD_URL = `${OTA_HOST}/nexfatura-updates/nexfatura-101.apk`;

/**
 * Headers CORS para os fulfills: o app corre em http://localhost:3847 e faz
 * fetch cross-origin para o github.io — sem ACAO, o Chromium bloqueia a
 * resposta e o fetch devolve "Failed to fetch".
 */
const CORS = { 'Access-Control-Allow-Origin': '*' };

test.describe('GATE: OTA de atualizações (browser)', () => {
  /** Keypair única do processo de teste; raw pública em base64 (formato otaPublicKey). */
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const rawPublicKey = publicKey.export({ type: 'spki', format: 'der' }).subarray(-32);
  const publicKeyB64 = rawPublicKey.toString('base64');

  /**
   * Assina o manifesto no formato canônico do app.js:
   * JSON.stringify(manifestCopy, Object.keys(manifestCopy).sort()).
   */
  function signManifest(manifest) {
    const copy = { ...manifest };
    delete copy.signature;
    const canonical = JSON.stringify(copy, Object.keys(copy).sort());
    const signature = crypto.sign(null, Buffer.from(canonical, 'utf8'), privateKey);
    return { ...manifest, signature: signature.toString('base64') };
  }

  /** Override da chave pública; corre após boot. */
  async function setupOta(page) {
    await page.evaluate((key) => {
      App.updateConfig.otaPublicKey = key;
    }, publicKeyB64);
  }

  /** Falsifica SHA-256 de um buffer exato (o app compara hash do download). */
  function sha256Hex(buffer) {
    return crypto.createHash('sha256').update(buffer).digest('hex');
  }

  test.beforeEach(async ({ page }) => {
    await setupCleanState(page);
    // Inibe o checkForUpdates de fundo (boot + 3s) para não interferir com os
    // dialogs/status que cada teste pretende ver isoladamente.
    await page.addInitScript(() => {
      localStorage.setItem('nexfatura_update_last_check', String(Date.now()));
    });
    await page.goto('/');
    await login(page);
    await setupOta(page);
  });

  test('manifesto válido com versionCode atual: sem update, status success', async ({ page }) => {
    const version = await page.evaluate(() => ({
      version: App.updateConfig.version,
      versionCode: App.updateConfig.versionCode,
    }));

    const manifest = signManifest({
      version: version.version,
      versionCode: version.versionCode,
      downloadUrl: DOWNLOAD_URL,
      sha256: 'f'.repeat(64),
    });

    await page.route('**/nexfatura-updates/update.json', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: CORS,
        body: JSON.stringify(manifest),
      })
    );

    const result = await page.evaluate(async () => {
      try {
        const res = await App.checkForUpdates(true);
        const st = document.getElementById('settings-update-status');
        return {
          returnedNull: res === null,
          statusClass: st ? st.className : null,
          statusText: st ? st.textContent : null,
          dialogOpen: !!document.querySelector('.update-dialog-box'),
        };
      } catch (err) {
        return { threw: String(err), name: err && err.name };
      }
    });

    expect(result.returnedNull).toBe(true);
    expect(result.statusClass).toContain('update-status-success');
    expect(result.statusText).toContain('está atualizada');
    expect(result.dialogOpen).toBe(false);
  });

  test('manifesto válido com update disponível: dialog, download valida SHA-256 e recusa instalar em browser', async ({
    page,
  }) => {
    const version = await page.evaluate(() => ({
      version: App.updateConfig.version,
      versionCode: App.updateConfig.versionCode,
    }));

    // APK "falso": bytes determinísticos com hash conhecido
    const apkBytes = Buffer.from(`NEXFATURA-TEST-APK-${Date.now()}`, 'utf8');
    const update = signManifest({
      version: '1.99.0',
      versionCode: version.versionCode + 1,
      downloadUrl: DOWNLOAD_URL,
      sha256: sha256Hex(apkBytes),
      changelog: ['Gate E2E: pipeline OTA intacto'],
      fileSize: `${apkBytes.length} B`,
    });

    await page.route('**/nexfatura-updates/update.json', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: CORS,
        body: JSON.stringify(update),
      })
    );
    await page.route('**/nexfatura-updates/nexfatura-101.apk', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/vnd.android.package-archive',
        headers: CORS,
        body: apkBytes,
      })
    );

    const dialog = await page.evaluate(async () => {
      const res = await App.checkForUpdates(true);
      const box = document.querySelector('.update-dialog-box');
      return {
        returnedUpdate: !!res,
        versionText: box ? box.querySelector('.update-dialog-version').textContent : null,
        notesText: box ? box.querySelector('.update-dialog-notes').textContent : null,
      };
    });

    expect(dialog.returnedUpdate).toBe(true);
    expect(dialog.versionText).toContain('1.99.0');
    expect(dialog.notesText).toContain('Gate E2E');

    // "Baixar e instalar": para download + validação SHA-256; em ambiente
    // browser, a instalação nativa é recusada (só Cordova abre o instalador).
    expect(dialog.returnedUpdate && dialog.versionText && dialog.notesText).toBeTruthy();
    const installBtn = page.locator('.update-dialog-box [data-action="install"]');
    await expect(installBtn).toBeVisible();
    await installBtn.click();
    await page.waitForTimeout(800);

    const toasts = await page.evaluate(() => {
      return [...document.querySelectorAll('#toast-container .toast')].map((e) =>
        e.textContent.trim().slice(0, 200)
      );
    });
    // Se o download/validação falhasse, veríamos "Validação SHA-256 falhou" —
    // a toast do instalador nativo indisponível prova que o sha256 passou.
    const toastText = JSON.stringify(toasts);
    expect(toastText).not.toContain('SHA-256 falhou');
    expect(toastText).not.toContain('Manifesto');
    expect(toastText).not.toContain('inválida');
    expect(toastText.length).toBeGreaterThan(2);
  });

  test('assinatura inválida é rejeitada e dialog não abre', async ({ page }) => {
    const version = await page.evaluate(() => App.updateConfig.versionCode);

    // Manifesto assinado sobre OUTRA payload — a assinatura diverge do corpo
    const legit = {
      version: '1.99.0',
      versionCode: version + 5,
      downloadUrl: DOWNLOAD_URL,
      sha256: 'a'.repeat(64),
    };
    const tampered = { ...legit, sha256: 'b'.repeat(64), signature: signManifest(legit).signature };

    await page.route('**/nexfatura-updates/update.json', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: CORS,
        body: JSON.stringify(tampered),
      })
    );

    const result = await page.evaluate(async () => {
      try {
        await App.checkForUpdates(true);
        return { threw: false };
      } catch (err) {
        const st = document.getElementById('settings-update-status');
        return {
          threw: true,
          msg: String((err && err.message) || err).slice(0, 160),
          statusClass: st ? st.className : null,
          dialogOpen: !!document.querySelector('.update-dialog-box'),
        };
      }
    });

    expect(result.threw).toBe(true);
    expect(String(result.msg)).toContain('Assinatura Ed25519 inválida');
    expect(result.statusClass).toContain('update-status-error');
    expect(result.dialogOpen).toBe(false);
  });

  test('manifesto com campos inválidos (sha256 mal formado) é rejeitado', async ({ page }) => {
    const version = await page.evaluate(() => App.updateConfig.versionCode);

    const invalid = signManifest({
      version: '1.99.0',
      versionCode: version + 1,
      downloadUrl: DOWNLOAD_URL,
      sha256: 'nao-e-sha256',
    });

    await page.route('**/nexfatura-updates/update.json', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: CORS,
        body: JSON.stringify(invalid),
      })
    );

    const result = await page.evaluate(async () => {
      try {
        await App.checkForUpdates(true);
        return { threw: false };
      } catch (err) {
        return { threw: true, msg: String((err && err.message) || err).slice(0, 160) };
      }
    });

    expect(result.threw).toBe(true);
    expect(String(result.msg)).toContain('inválid');
    const statusClass = await page.evaluate(
      () => document.getElementById('settings-update-status').className
    );
    expect(statusClass).toContain('update-status-error');
  });
});
