/* eslint-env browser, es2022 */
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import prettierPlugin from 'eslint-plugin-prettier/recommended';

// Globals browser/Cordova compartilhados — usados no bloco script (IIFE)
// e no bloco module (app.js, migrado para o bundler Rollup)
const browserGlobals = {
  // Browser globals
  window: 'readonly',
  document: 'readonly',
  navigator: 'readonly',
  console: 'readonly',
  setTimeout: 'readonly',
  setInterval: 'readonly',
  clearTimeout: 'readonly',
  clearInterval: 'readonly',
  fetch: 'readonly',
  URL: 'readonly',
  Blob: 'readonly',
  FileReader: 'readonly',
  File: 'readonly',
  Image: 'readonly',
  Audio: 'readonly',
  FormData: 'readonly',
  XMLHttpRequest: 'readonly',
  alert: 'readonly',
  confirm: 'readonly',
  prompt: 'readonly',
  location: 'readonly',
  history: 'readonly',
  sessionStorage: 'readonly',
  localStorage: 'readonly',
  indexedDB: 'readonly',
  crypto: 'readonly',
  TextEncoder: 'readonly',
  TextDecoder: 'readonly',
  atob: 'readonly',
  btoa: 'readonly',
  requestAnimationFrame: 'readonly',
  cancelAnimationFrame: 'readonly',
  requestIdleCallback: 'readonly',
  cancelIdleCallback: 'readonly',
  URLSearchParams: 'readonly',
  AbortController: 'readonly',
  CustomEvent: 'readonly',
  Event: 'readonly',
  Map: 'readonly',
  Set: 'readonly',
  Promise: 'readonly',
  Symbol: 'readonly',
  Proxy: 'readonly',
  Reflect: 'readonly',
  WeakMap: 'readonly',
  WeakSet: 'readonly',
  BigInt: 'readonly',
  Date: 'readonly',
  Math: 'readonly',
  JSON: 'readonly',
  RegExp: 'readonly',
  Error: 'readonly',
  TypeError: 'readonly',
  RangeError: 'readonly',
  SyntaxError: 'readonly',
  parseInt: 'readonly',
  parseFloat: 'readonly',
  isNaN: 'readonly',
  isFinite: 'readonly',
  NaN: 'readonly',
  Infinity: 'readonly',
  undefined: 'readonly',
  // Cordova globals
  cordova: 'readonly',
  device: 'readonly',
  // Outros globals do browser usados pontualmente nos módulos
  screen: 'readonly',
  History: 'readonly',
  getComputedStyle: 'readonly',
  // App-specific globals (IIFEs exposing window.*)
  App: 'readonly',
  Auth: 'readonly',
  Security: 'readonly',
  PDV: 'readonly',
  PdvCore: 'readonly',
  Products: 'readonly',
  Register: 'readonly',
  Customers: 'readonly',
  Purchases: 'readonly',
  Deliveries: 'readonly',
  Reports: 'readonly',
  Settings: 'readonly',
  Printer: 'readonly',
  PrintQueue: 'readonly',
  Pdf: 'readonly',
  OfflineMap: 'readonly',
  DbUpgrades: 'readonly',
  CrashReporter: 'readonly',
  Dexie: 'readonly',
  JsBarcode: 'readonly',
  ZXing: 'readonly',
  L: 'readonly',
  leaflet: 'readonly',
};

// Regras partilhadas www/js/ (script IIFE e module)
const wwwJsRules = {
  // --- Qualidade Geral ---
  'no-unused-vars': [
    'warn',
    {
      argsIgnorePattern: '^_',
      varsIgnorePattern: '^_',
    },
  ],
  'no-console': 'off',
  'no-debugger': 'warn',
  'no-alert': 'off',
  'no-eval': 'error',
  'no-implied-eval': 'error',
  'no-new-func': 'error',

  // --- Boas Praticas ---
  // 'smart' permite apenas o idiomático ==/!= null (null OU undefined);
  // as outras comparações frouxas continuam a ser erro.
  'eqeqeq': ['error', 'smart'],
  // no-var OFF: ~1.100 `var` em IIFEs legados (riscado de converter em massa).
  // .mjs (tests/scripts) mantem 'error' — codigo novo nao deve usar var.
  'no-var': 'off',
  'prefer-const': 'warn',
  'prefer-template': 'warn',
  'no-throw-literal': 'error',
  'no-return-assign': 'error',
  'no-self-compare': 'error',
  'no-unused-expressions': 'warn',
  'no-useless-concat': 'warn',
  'no-useless-return': 'warn',
  // catch (e) {} intencional é estilo comum nestes módulos legados
  'no-empty': ['error', { allowEmptyCatch: true }],

  // --- Seguranca ---
  'no-script-url': 'error',

  // --- Estilo (complementar ao Prettier) ---
  'no-multiple-empty-lines': ['warn', { max: 2 }],
  'no-trailing-spaces': 'warn',
  'eol-last': 'warn',
};

// Regras .mjs (testes e scripts Node)
const nodeMjsRules = {
  'no-unused-vars': [
    'warn',
    {
      argsIgnorePattern: '^_',
      varsIgnorePattern: '^_',
    },
  ],
  'no-console': 'off',
  'no-debugger': 'warn',
  'no-alert': 'off',
  'no-eval': 'error',
  'eqeqeq': ['error', 'smart'],
  'no-var': 'error',
  'prefer-const': 'warn',
  'prefer-template': 'warn',
  'no-empty': ['error', { allowEmptyCatch: true }],
};

export default [
  // Ignorar ficheiros minificados e build artifacts (deve ser o primeiro item)
  {
    ignores: [
      '**/*.min.js',
      'www/js/vendor/**',
      'www/lib/**',
      'node_modules/**',
      'platforms/**',
      'plugins/**',
      'build/**',
      'NexFatura/**',
      'backup-pre-v5/**',
      'ota-publish/**',
      '*.apk',
    ],
  },

  // Regras base do ESLint
  js.configs.recommended,

  // Desabilitar regras que conflitam com Prettier
  prettier,

  // Integracao Prettier como regra do ESLint
  prettierPlugin,

  // Configuracao para ficheiros .js (scripts IIFE, browser)
  {
    files: ['www/js/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: browserGlobals,
    },
    rules: wwwJsRules,
  },

  // www/js/app.js e ES Module (migrado para o bundler Rollup)
  {
    files: ['www/js/app.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: browserGlobals,
    },
    rules: wwwJsRules,
  },

  // Entry points .mjs de www/js (Rollup) — ESM com globals de browser
  {
    files: ['www/js/**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: browserGlobals,
    },
    rules: wwwJsRules,
  },

  // Playwright E2E (.js CJS + .mjs) — Node + browser
  {
    files: ['tests/e2e/**/*.{js,mjs}'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: {
        // Node
        console: 'readonly',
        require: 'writable',
        module: 'writable',
        exports: 'writable',
        process: 'readonly',
        __dirname: 'readonly',
        __filename: 'readonly',
        Buffer: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        URL: 'readonly',
        // Browser (páginas sob teste / helpers)
        window: 'readonly',
        document: 'readonly',
        navigator: 'readonly',
        localStorage: 'readonly',
        sessionStorage: 'readonly',
        getComputedStyle: 'readonly',
        requestAnimationFrame: 'readonly',
        customElements: 'readonly',
        HTMLElement: 'readonly',
        Event: 'readonly',
        CustomEvent: 'readonly',
        Blob: 'readonly',
        URLSearchParams: 'readonly',
        location: 'readonly',
        history: 'readonly',
        console: 'readonly',
        alert: 'readonly',
        confirm: 'readonly',
        prompt: 'readonly',
        fetch: 'readonly',
        crypto: 'readonly',
        TextEncoder: 'readonly',
        TextDecoder: 'readonly',
        atob: 'readonly',
        btoa: 'readonly',
        indexedDB: 'readonly',
        Date: 'readonly',
        JSON: 'readonly',
        RegExp: 'readonly',
        Error: 'readonly',
        TypeError: 'readonly',
      },
    },
    rules: {
      ...nodeMjsRules,
      'no-var': 'error',
    },
  },

  // .mjs de scripts/tests (Node)
  {
    files: ['tests/**/*.mjs', 'scripts/**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        console: 'readonly',
        setTimeout: 'readonly',
        setInterval: 'readonly',
        clearTimeout: 'readonly',
        clearInterval: 'readonly',
        URL: 'readonly',
        Blob: 'readonly',
        File: 'readonly',
        FormData: 'readonly',
        fetch: 'readonly',
        crypto: 'readonly',
        TextEncoder: 'readonly',
        TextDecoder: 'readonly',
        Buffer: 'readonly',
        process: 'readonly',
        __dirname: 'readonly',
        __filename: 'readonly',
        Map: 'readonly',
        Set: 'readonly',
        Promise: 'readonly',
        Date: 'readonly',
        Math: 'readonly',
        JSON: 'readonly',
        RegExp: 'readonly',
        Error: 'readonly',
        TypeError: 'readonly',
        parseInt: 'readonly',
        parseFloat: 'readonly',
        isNaN: 'readonly',
        isFinite: 'readonly',
        undefined: 'readonly',
        // Globals IIFEs dos modulos www/js/
        App: 'readonly',
        Auth: 'readonly',
        Security: 'readonly',
        PDV: 'readonly',
        PdvCore: 'readonly',
        Products: 'readonly',
        Register: 'readonly',
        Customers: 'readonly',
        Purchases: 'readonly',
        Deliveries: 'readonly',
        Reports: 'readonly',
        Settings: 'readonly',
        Printer: 'readonly',
        PrintQueue: 'readonly',
        Pdf: 'readonly',
        OfflineMap: 'readonly',
        DbUpgrades: 'readonly',
        Dexie: 'readonly',
        JsBarcode: 'readonly',
        ZXing: 'readonly',
        L: 'readonly',
        leaflet: 'readonly',
        window: 'readonly',
        document: 'readonly',
        navigator: 'readonly',
        self: 'readonly',
        globalThis: 'readonly',
        localStorage: 'readonly',
        sessionStorage: 'readonly',
        indexedDB: 'readonly',
        atob: 'readonly',
        btoa: 'readonly',
        alert: 'readonly',
        confirm: 'readonly',
        prompt: 'readonly',
        cordova: 'readonly',
        device: 'readonly',
        requestAnimationFrame: 'readonly',
        cancelAnimationFrame: 'readonly',
        require: 'writable',
      },
    },
    rules: nodeMjsRules,
  },
];
