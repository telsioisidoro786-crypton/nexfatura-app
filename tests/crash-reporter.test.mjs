/**
 * crash-reporter.test.mjs
 * Testes do sistema de crash reporting offline-first
 * Testa o modulo de forma isolada (sem app.js completo)
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

import 'fake-indexeddb/auto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT = join(__dirname, '..', 'www', 'js');

function createSandbox() {
  const ctx = {
    window: {},
    self: {},
    globalThis: {},
    console,
    navigator: {
      userAgent: 'nexfatura-test',
      language: 'pt-AO',
      onLine: true,
      connection: null,
    },
    document: {
      readyState: 'loading',
      querySelectorAll: () => [],
      getElementById: () => null,
      addEventListener: () => {},
      createElement: () => ({
        className: '',
        style: {},
        appendChild: () => {},
        addEventListener: () => {},
        setAttribute: () => {},
      }),
    },
    localStorage: (() => {
      const m = new Map();
      return {
        getItem: (k) => m.get(k) ?? null,
        setItem: (k, v) => m.set(k, String(v)),
        removeItem: (k) => m.delete(k),
        clear: () => m.clear(),
      };
    })(),
    sessionStorage: (() => {
      const m = new Map();
      return {
        getItem: (k) => m.get(k) ?? null,
        setItem: (k, v) => m.set(k, String(v)),
        removeItem: (k) => m.delete(k),
        clear: () => m.clear(),
      };
    })(),
    indexedDB: globalThis.indexedDB,
    crypto: globalThis.crypto,
    TextEncoder: TextEncoder,
    TextDecoder: TextDecoder,
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    setTimeout: () => 0,
    setInterval: () => 0,
    clearTimeout: () => {},
    clearInterval: () => {},
    fetch: async () => ({ ok: true, json: async () => ({}) }),
    alert: () => {},
    confirm: () => true,
    prompt: () => '',
    location: { href: 'about:blank', protocol: 'about:' },
    history: { pushState: () => {} },
    screen: { width: 1080, height: 1920, pixelRatio: 3 },
    Intl: Intl,
    Date: Date,
    Map,
    Set,
    Promise,
    Symbol,
    Proxy,
    Reflect,
    WeakMap,
    WeakSet,
    Math,
    JSON,
    RegExp,
    Error,
    TypeError,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    NaN,
    Infinity,
    undefined,
  };
  ctx.window = ctx;
  ctx.self = ctx;
  ctx.globalThis = ctx;
  return ctx;
}

function loadModule(sandbox, filename) {
  const code = readFileSync(join(ROOT, filename), 'utf-8');
  const script = new vm.Script(code, { filename });
  const context = vm.createContext(sandbox);
  script.runInContext(context);
  return sandbox;
}

describe('CrashReporter', () => {
  let sb;
  let reporter;

  beforeEach(() => {
    sb = createSandbox();
    // Minimo: so App.state + App.updateConfig (sem boot)
    sb.window.App = {
      state: { currentView: 'pdv', currentUser: null },
      updateConfig: { version: '1.11.0' },
    };
    loadModule(sb, 'crash-reporter.js');
    reporter = sb.window.CrashReporter;
  });

  it('expoe API publica correta', () => {
    assert.equal(typeof reporter.init, 'function');
    assert.equal(typeof reporter.capture, 'function');
    assert.equal(typeof reporter.captureError, 'function');
    assert.equal(typeof reporter.flush, 'function');
    assert.equal(typeof reporter.getPending, 'function');
    assert.equal(typeof reporter.getAll, 'function');
    assert.equal(typeof reporter.clearPending, 'function');
    assert.equal(typeof reporter.setEnabled, 'function');
    assert.equal(typeof reporter.setEndpoint, 'function');
    assert.ok(reporter.config, 'config deve ser acessivel');
  });

  it('init configura corretamente', async () => {
    const s = createSandbox();
    s.window.App = {
      state: { currentView: 'pdv', currentUser: null },
      updateConfig: { version: '1.11.0' },
    };
    loadModule(s, 'crash-reporter.js');
    const r = s.window.CrashReporter;
    r.init({ endpoint: 'https://example.com/crashes', enabled: true, appVersion: '2.0.0' });
    assert.equal(r.config.endpoint, 'https://example.com/crashes');
    assert.equal(r.config.enabled, true);
    assert.equal(r.config.appVersion, '2.0.0');
  });

  it('init idempotente', async () => {
    const s = createSandbox();
    s.window.App = {
      state: { currentView: 'pdv', currentUser: null },
      updateConfig: { version: '1.11.0' },
    };
    loadModule(s, 'crash-reporter.js');
    const r = s.window.CrashReporter;
    r.init({ appVersion: '1.0.0' });
    r.init({ appVersion: '2.0.0' });
    assert.equal(r.config.appVersion, '1.0.0');
  });

  it('capture guarda erro no IndexedDB', async () => {
    await reporter.capture('Erro de teste', { module: 'pdv' });
    const pending = await reporter.getPending();
    assert.ok(pending.length >= 1, 'Deve haver pelo menos 1 erro pendente');
    const entry = pending[pending.length - 1];
    assert.equal(entry.message, 'Erro de teste');
    assert.equal(entry.kind, 'manual');
    assert.equal(entry.sent, false);
    assert.ok(entry.createdAt, 'createdAt deve existir');
    assert.ok(entry.device, 'device context deve existir');
    assert.equal(entry.extra.module, 'pdv');
  });

  it('captureError guarda com kind correto', async () => {
    await reporter.captureError('error', 'TypeError: x is undefined', 'stack');
    const pending = await reporter.getPending();
    const entry = pending.find((e) => e.kind === 'error');
    assert.ok(entry, 'Deve haver erro com kind "error"');
    assert.equal(entry.message, 'TypeError: x is undefined');
    assert.equal(entry.detail, 'stack');
  });

  it('device context inclui info do dispositivo', async () => {
    await reporter.capture('Teste device');
    const pending = await reporter.getPending();
    const entry = pending[pending.length - 1];
    assert.ok(entry.device.language, 'language deve existir');
    assert.ok(entry.device.screen, 'screen deve existir');
    assert.ok(entry.device.userAgent, 'userAgent deve existir');
    assert.ok(entry.device.timezone, 'timezone deve existir');
  });

  it('context inclui view e user', async () => {
    sb.window.App.state.currentView = 'products';
    sb.window.App.state.currentUser = { username: 'admin' };
    await reporter.capture('Teste contexto');
    const pending = await reporter.getPending();
    const entry = pending[pending.length - 1];
    assert.equal(entry.view, 'products');
    assert.equal(entry.user, 'admin');
  });

  it('message truncado a 500 chars', async () => {
    await reporter.capture('A'.repeat(1000));
    const pending = await reporter.getPending();
    const entry = pending[pending.length - 1];
    assert.equal(entry.message.length, 500);
  });

  it('detail truncado a 2000 chars', async () => {
    await reporter.captureError('error', 'test', 'B'.repeat(5000));
    const all = await reporter.getAll();
    const entry = all.find((e) => e.kind === 'error' && e.message === 'test');
    assert.ok(entry, 'erro deve existir');
    assert.equal(entry.detail.length, 2000);
  });

  it('setEnabled desabilita captura', async () => {
    await reporter.clearPending();
    reporter.setEnabled(false);
    await reporter.capture('Nao guardar');
    const pending = await reporter.getPending();
    assert.equal(pending.length, 0);
    reporter.setEnabled(true);
  });

  it('clearPending limpa tudo', async () => {
    await reporter.capture('Erro 1');
    await reporter.capture('Erro 2');
    let pending = await reporter.getPending();
    assert.ok(pending.length >= 2);
    await reporter.clearPending();
    pending = await reporter.getPending();
    assert.equal(pending.length, 0);
  });

  it('flush nao envia quando offline', async () => {
    sb.window.navigator.onLine = false;
    reporter.setEndpoint('https://example.com/crashes');
    await reporter.capture('Offline');
    await reporter.flush();
    const pending = await reporter.getPending();
    assert.ok(pending.length >= 1);
  });

  it('flush nao envia sem endpoint', async () => {
    reporter.setEndpoint(null);
    await reporter.capture('Sem endpoint');
    await reporter.flush();
    const pending = await reporter.getPending();
    assert.ok(pending.length >= 1);
  });

  it('setEndpoint atualiza', () => {
    reporter.setEndpoint('https://new.com/crashes');
    assert.equal(reporter.config.endpoint, 'https://new.com/crashes');
    reporter.setEndpoint(null);
    assert.equal(reporter.config.endpoint, null);
  });

  it('appVersion lida do App.updateConfig', async () => {
    const s = createSandbox();
    s.window.App = {
      state: { currentView: 'pdv', currentUser: null },
      updateConfig: { version: '3.5.0' },
    };
    loadModule(s, 'crash-reporter.js');
    const r = s.window.CrashReporter;
    r.init({});
    assert.equal(r.config.appVersion, '3.5.0');
  });
});
