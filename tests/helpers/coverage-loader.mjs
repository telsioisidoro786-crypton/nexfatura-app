/**
 * coverage-loader.mjs — Carrega módulos www/js/ via require() (CJS pipeline)
 * para que o c8/V8 consiga medir cobertura de código.
 *
 * Usa createRequire() do Node.js para carregar ficheiros .js como CJS,
 * que são instrumentados pelo V8 code coverage profiler.
 *
 * Mocka globals do browser antes de carregar cada módulo.
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import os from 'node:os';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import FDB from 'fake-indexeddb';
import { stripEsmExports } from './esm-shim.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const JS_DIR = path.resolve(__dirname, '..', '..', 'www', 'js');
const _require = createRequire(import.meta.url);

// Instância global fake-indexeddb
globalThis.indexedDB = FDB.indexedDB;

// -----------------------------------------------------------------------
// Mock de globals browser
// -----------------------------------------------------------------------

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
      if (sel.startsWith('#')) return domElements.get(sel.slice(1)) || null;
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
          _list: [],
          add(c) {
            if (!this._list.includes(c)) this._list.push(c);
          },
          remove(c) {
            const i = this._list.indexOf(c);
            if (i >= 0) this._list.splice(i, 1);
          },
          toggle(c, force) {
            const i = this._list.indexOf(c);
            if (i >= 0) {
              if (force !== true) this._list.splice(i, 1);
            } else if (force !== false) this._list.push(c);
          },
          contains(c) {
            return this._list.includes(c);
          },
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
      return new Proxy(el, {
        get(target, prop) {
          if (prop === 'classList') return target.classList;
          return target[prop];
        },
      });
    },
    body: {
      appendChild(el) {
        this.children = this.children || [];
        this.children.push(el);
        return el;
      },
      removeChild() {},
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
    registerElement(id, element) {
      domElements.set(id, element);
      return element;
    },
  };
}

let _mocksInitialized = false;

export function setupBrowserMocks() {
  if (_mocksInitialized) return;
  _mocksInitialized = true;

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

  function safeDefine(obj, key, value) {
    try {
      obj[key] = value;
    } catch {
      Object.defineProperty(obj, key, { value, writable: true, configurable: true });
    }
  }

  const mockDoc = createMockDocument();
  safeDefine(globalThis, 'window', globalThis);
  safeDefine(globalThis, 'self', globalThis);
  safeDefine(globalThis, 'document', mockDoc);
  globalThis.localStorage = makeLocalStorage();
  globalThis.sessionStorage = makeLocalStorage();
  safeDefine(globalThis, 'navigator', { userAgent: 'nexfatura-coverage' });
  safeDefine(globalThis, 'location', { href: 'http://localhost/' });
  globalThis.alert = () => {};
  globalThis.confirm = () => true;
  globalThis.prompt = () => null;
  globalThis.addEventListener = () => {};
  globalThis.removeEventListener = () => {};
  globalThis.dispatchEvent = () => true;
  globalThis.fetch = () => Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
  globalThis.scrollTo = () => {};
  globalThis.scroll = () => {};

  // IndexedDB real via fake-indexeddb
  globalThis.indexedDB = globalThis.indexedDB || FDB.indexedDB;

  globalThis.setTimeout = (fn) => {
    if (typeof fn === 'function') fn();
    return 0;
  };
  globalThis.clearTimeout = () => {};
  globalThis.setInterval = () => 0;
  globalThis.clearInterval = () => {};
}

/**
 * Carrega um módulo IIFE de www/js/ via require() (CJS pipeline).
 * V8 code coverage instrumenta automaticamente módulos CJS.
 * Invalida cache do require() antes de cada load para re-executar o IIFE.
 */
const UMD_GLOBAL_MAP = {
  'vendor/dexie.min.js': 'Dexie',
};

// Pasta temporária para módulos ESM convertidos a CJS (app.js usa `export`).
const esmTmpBase = path.join(os.tmpdir(), 'nexfatura-test-harness');
let _esmTmpDir = null;

function esmTmpDir() {
  // process.pid no caminho: os workers do node --test correm em paralelo e
  // escrever no mesmo ficheiro causaria SyntaxError (leitura durante escrita).
  if (!_esmTmpDir) {
    _esmTmpDir = path.join(esmTmpBase, `nexfatura-esm-shim-cache-${process.pid}`);
    mkdirSync(_esmTmpDir, { recursive: true });
  }
  return _esmTmpDir;
}

export function loadModule(filename) {
  setupBrowserMocks();
  const file = path.join(JS_DIR, filename);
  let requireTarget = file;
  // O app.js foi migrado para ESM (`export ...`), que o require() CJS rejeita.
  // Aplicamos o shim (export → window assignments) e gravamos como CJS num
  // ficheiro temporário para continuar a ser instrumentado pelo V8 coverage.
  const code = readFileSync(file, 'utf8');
  if (/(^|\n)\s*export\s/.test(code)) {
    requireTarget = path.join(esmTmpDir(), `${filename.replace(/[\\/]+/g, '__')}.cjs`);
    writeFileSync(requireTarget, stripEsmExports(code), 'utf8');
  }
  // Invalida cache para forçar re-execução do IIFE
  try {
    delete _require.cache[requireTarget];
  } catch {}
  // Normalize path for Windows case-insensitive caches
  try {
    const resolved = _require.resolve(requireTarget);
    if (resolved !== requireTarget) delete _require.cache[resolved];
  } catch {}
  const result = _require(requireTarget);
  // UMD: quando module.exports tem um valor, atribui ao globalName esperado
  if (result && UMD_GLOBAL_MAP[filename]) {
    globalThis[UMD_GLOBAL_MAP[filename]] = result;
  }
  return globalThis;
}

/** Reseta globals entre testes */
export function resetModuleGlobals() {
  // Limpa elementos DOM mockados
  domElements.clear();

  for (const key of [
    'App',
    'Auth',
    'Security',
    'PDV',
    'PdvCore',
    'Products',
    'Register',
    'Customers',
    'Purchases',
    'Deliveries',
    'Reports',
    'Settings',
    'Printer',
    'PrintQueue',
    'Pdf',
    'OfflineMap',
    'DbUpgrades',
    'CrashReporter',
    'i18n',
    'Dexie',
    'Login',
  ]) {
    try {
      delete globalThis[key];
    } catch {}
  }

  // Reset document
  const doc = createMockDocument();
  globalThis.document = doc;
  globalThis.window = globalThis;
  globalThis.self = globalThis;
  globalThis.localStorage = makeLocalStorage();
  globalThis.sessionStorage = makeLocalStorage();
  globalThis.addEventListener = () => {};
  globalThis.removeEventListener = () => {};
  globalThis.dispatchEvent = () => true;
  globalThis.scrollTo = () => {};
  globalThis.scroll = () => {};
}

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

function safeDefine(obj, key, value) {
  try {
    obj[key] = value;
  } catch {
    Object.defineProperty(obj, key, { value, writable: true, configurable: true });
  }
}

/**
 * Registra elemento mock no DOM para testes
 */
export function registerMockElement(id, element = null) {
  const doc = globalThis.document;
  if (!element) {
    element = doc.createElement('div');
    element.id = id;
  } else {
    element.id = id;
  }
  domElements.set(id, element);
  return element;
}

export { JS_DIR };
