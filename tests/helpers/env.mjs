/**
 * env.mjs — Sandbox mínimo para carregar os módulos IIFE de www/js/ em Node
 * (vm.runInNewContext), sem browser nem dependências externas.
 *
 * O boot() do app.js é evitado com document.readyState = 'loading', por isso
 * apenas as definições síncronas ficam expostas — exatamente o que os testes
 * unitários precisam.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);

export const JS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'www', 'js');

function makeLocalStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
    key: (i) => [...store.keys()][i] ?? null,
    get length() { return store.size; }
  };
}

export function createSandbox(extra = {}) {
  const sandbox = {
    console,
    localStorage: makeLocalStorage(),
    sessionStorage: makeLocalStorage(),
    navigator: { userAgent: 'nexfatura-test' },
    location: { href: 'file:///app/index.html' },
    // v1.7 — window.addEventListener existe no browser (log de erros global
    // do app.js regista handlers na raiz); noop aqui, os eventos nunca disparam.
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() { return true; },
    document: {
      readyState: 'loading',
      addEventListener() {},
      removeEventListener() {},
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => []
    },
    alert() {},
    confirm: () => true,
    prompt: () => null,
    setTimeout: () => 0,
    clearTimeout() {},
    setInterval: () => 0,
    clearInterval() {},
    // v1.5 — WebCrypto para o módulo security.js (Node ≥ 19 expõe globalmente)
    crypto: globalThis.crypto,
    TextEncoder: globalThis.TextEncoder,
    TextDecoder: globalThis.TextDecoder,
    btoa: globalThis.btoa,
    atob: globalThis.atob,
    ...extra
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  return vm.createContext(sandbox);
}

/** Carrega um ficheiro de www/js/ no sandbox e devolve o objeto `window` dele. */
export function loadModule(sandbox, filename) {
  const file = path.join(JS_DIR, filename);
  const code = readFileSync(file, 'utf8');
  vm.runInContext(code, sandbox, { filename });
  return sandbox.window;
}

export { require };
