/**
 * env.mjs — Sandbox para carregar módulos IIFE de www/js/ em Node (vm)
 * Inclui DOM simulado, fake-indexeddb, WebCrypto, timers mockados.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import * as FDBNS from 'fake-indexeddb';
// v6 do fake-indexeddb: o default export NÃO é o namespace CJS — resolve
// por whichever tiver .indexedDB (default object ou namespace)
const FDB = FDBNS.default && FDBNS.default.indexedDB ? FDBNS.default : FDBNS;
import { stripEsmExports } from './esm-shim.mjs';

const require = createRequire(import.meta.url);

// Instância global fake-indexeddb para compartilhar entre sandboxes
globalThis.indexedDB = FDB.indexedDB;
globalThis.IDBKeyRange = FDB.IDBKeyRange; // Dexie resolve p/ queries (where().equals)

export const JS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'www',
  'js'
);

function makeLocalStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
    key: (i) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  };
}

// Elementos DOM mockados que podem ser populados pelos testes
const domElements = new Map();

function createMockDocument() {
  return {
    readyState: 'loading',
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return true;
    },
    getElementById: (id) => domElements.get(id) || null,
    querySelector: (sel) => {
      // Busca simples por ID
      if (sel.startsWith('#')) {
        return domElements.get(sel.slice(1)) || null;
      }
      return null;
    },
    querySelectorAll: (sel) => {
      if (sel.startsWith('#')) {
        const el = domElements.get(sel.slice(1));
        return el ? [el] : [];
      }
      return [];
    },
    createElement: (tag) => {
      const el = {
        tagName: tag.toUpperCase(),
        className: '',
        innerHTML: '',
        textContent: '',
        value: '',
        style: {},
        classList: {
          add: function (c) {
            if (!this.contains(c)) this.push(c);
          },
          remove: function (c) {
            const i = this.indexOf(c);
            if (i >= 0) this.splice(i, 1);
          },
          toggle: function (c, force) {
            const i = this.indexOf(c);
            if (i >= 0) {
              if (force !== true) this.splice(i, 1);
            } else if (force !== false) this.push(c);
          },
          contains: function (c) {
            return this.indexOf(c) >= 0;
          },
          _list: [],
        },
        dataset: {},
        attributes: {},
        setAttribute(name, value) {
          this.attributes[name] = value;
        },
        getAttribute(name) {
          return this.attributes[name] || null;
        },
        removeAttribute(name) {
          delete this.attributes[name];
        },
        appendChild(child) {
          this.children = this.children || [];
          this.children.push(child);
          return child;
        },
        remove() {},
        focus() {},
        click() {},
        addEventListener() {},
        removeEventListener() {},
        dispatchEvent() {
          return true;
        },
        closest: () => null,
        querySelector: () => null,
        querySelectorAll: () => [],
        getBoundingClientRect: () => ({ top: 0, left: 0, width: 100, height: 100 }),
      };
      // Proxy para classList
      const handler = {
        get(target, prop) {
          if (prop === 'classList') return target.classList;
          return target[prop];
        },
      };
      return new Proxy(el, handler);
    },
    body: {
      appendChild(el) {
        this.children = this.children || [];
        this.children.push(el);
        return el;
      },
      removeChild(el) {},
      querySelector: () => null,
      querySelectorAll: () => [],
      classList: {
        add() {},
        remove() {},
        toggle() {},
        contains() {
          return false;
        },
      },
      style: {},
    },
    head: {
      appendChild(el) {
        return el;
      },
      querySelector: () => null,
    },
    // Registrar elemento por ID
    registerElement(id, element) {
      domElements.set(id, element);
      return element;
    },
  };
}

export function createSandbox(extra = {}) {
  const mockDoc = createMockDocument();

  const sandbox = {
    console,
    localStorage: makeLocalStorage(),
    sessionStorage: makeLocalStorage(),
    navigator: { userAgent: 'nexfatura-test' },
    location: { href: 'file:///app/index.html' },
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return true;
    },
    document: mockDoc,
    alert() {},
    confirm: () => true,
    prompt: () => null,
    // Timers mockados para não bloquear o processo
    setTimeout: (fn) => {
      if (typeof fn === 'function') fn();
      return 0;
    },
    clearTimeout() {},
    setInterval: () => 0,
    clearInterval() {},
    // WebCrypto (Node >= 19)
    crypto: globalThis.crypto,
    TextEncoder: globalThis.TextEncoder,
    TextDecoder: globalThis.TextDecoder,
    btoa: globalThis.btoa,
    atob: globalThis.atob,
    // IndexedDB global (fake-indexeddb)
    indexedDB: globalThis.indexedDB,
    IDBDatabase: FDB.IDBDatabase,
    IDBObjectStore: FDB.IDBObjectStore,
    IDBIndex: FDB.IDBIndex,
    IDBKeyRange: FDB.IDBKeyRange,
    IDBCursor: FDB.IDBCursor,
    IDBTransaction: FDB.IDBTransaction,
    IDBRequest: FDB.IDBRequest,
    DOMException: globalThis.DOMException,
    // scrollTo para App.navigate
    scrollTo() {},
    scroll() {},
    // Performance para timestamps
    performance: { now: () => Date.now() },
    // MutationObserver noop
    MutationObserver: class {
      observe() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    },
    // App global para módulos que precisam de escapeHtml, formatKz, etc.
    App: {
      escapeHtml: (str) =>
        String(str === null || str === undefined ? '' : str)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;')
          .replace(/`/g, '&#96;'),
      parseCurrencyInput: (str) => {
        if (typeof str === 'number') return isFinite(str) ? str : 0;
        if (!str) return 0;
        const s = String(str)
          .trim()
          .replace(/[^\d,.-]/g, '');
        if (!s) return 0;
        const hasComma = s.indexOf(',') !== -1;
        const hasDot = s.indexOf('.') !== -1;
        let cleaned;
        if (hasComma && hasDot) {
          cleaned = s.replace(/\./g, '').replace(/,/g, '.');
        } else if (hasComma) {
          const cParts = s.split(',');
          const cLast = cParts.pop();
          cleaned = `${cParts.join('')}.${cLast}`;
        } else if (hasDot) {
          const dParts = s.split('.');
          if (dParts.length > 2) {
            cleaned = dParts.join('');
          } else {
            const intPart = dParts[0];
            const fracPart = dParts[1] || '';
            const leadingZero = intPart.charAt(0) === '0';
            const looksThousands =
              /^\d{1,3}$/.test(intPart) && fracPart.length === 3 && !leadingZero;
            cleaned = looksThousands ? intPart + fracPart : s;
          }
        } else {
          cleaned = s;
        }
        const n = parseFloat(cleaned);
        return isNaN(n) ? 0 : Math.max(0, n);
      },
      tf: (key, ...args) => {
        // Simple template function for tests
        return args.reduce((str, arg) => str.replace('{0}', arg), key);
      },
      t: (key) => key,
      getErrorLog: () => [],
      pushErrorLog: () => {},
      refreshRegisterBadge: () => Promise.resolve(),
      refreshStockAlert: () => Promise.resolve([]),
      saveOrShareFile: () => Promise.resolve(),
      confirm: (msg, opts) => Promise.resolve(true),
      toast: () => {},
      navigate: () => {},
      getAutoUpdateCheck: () => false,
      setAutoUpdateCheck: () => {},
      checkForUpdates: () => Promise.resolve(),
      showUpdateDialog: () => {},
      downloadAndInstallUpdate: () => Promise.resolve(),
      state: { currentView: 'pdv', activeRegisterSession: null, currentUser: null, cart: [] },
    },
    ...extra,
  };

  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  return vm.createContext(sandbox);
}

/**
 * Carrega um ficheiro de www/js/ no sandbox.
 * Retorna o objeto `window` do sandbox após execução.
 */
export function loadModule(sandbox, filename) {
  const file = path.join(JS_DIR, filename);
  const code = readFileSync(file, 'utf8');
  vm.runInContext(stripEsmExports(code), sandbox, { filename });
  // db.js expõe um `dbReady` que rejeita quando o stub Dexie intencionalmente
  // falha o open() ou não tem todas as tabelas. Sem catch, o unhandled
  // rejection falha o suite/processo inteiro do node --test.
  const ready = sandbox.window.dbReady;
  if (ready && typeof ready.catch === 'function') ready.catch(() => {});
  return sandbox.window;
}

/**
 * Registra um elemento mock no DOM do sandbox para testes.
 * Útil para simular elementos que o módulo espera encontrar.
 */
export function registerMockElement(sandbox, id, element = null) {
  const doc = sandbox.window.document;
  if (!element) {
    element = doc.createElement('div');
    element.id = id;
  } else {
    element.id = id;
  }
  doc.registerElement(id, element);
  return element;
}

/**
 * Cria sandbox com Dexie real + fake-indexeddb para testes de integração DB.
 * Carrega db.js e retorna { db, window, Dexie }.
 */
export async function createDbSandbox() {
  const sandbox = createSandbox();

  // Carrega Dexie real via npm (precisa estar em devDependencies)
  const Dexie = require('dexie');
  sandbox.window.Dexie = Dexie;
  sandbox.window.indexedDB = globalThis.indexedDB;

  // Carrega db.js
  const win = loadModule(sandbox, 'db.js');

  // Aguarda dbReady
  await win.dbReady;

  return { db: win.db, window: win, Dexie };
}

export { require };
