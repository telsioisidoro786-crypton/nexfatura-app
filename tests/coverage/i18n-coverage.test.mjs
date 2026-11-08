/**
 * i18n-coverage.test.mjs — Cobertura do módulo i18n.js
 * (init, t, tf, setLanguage, getLanguage, availableLanguages, load, translatePage)
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadModule, resetModuleGlobals } from '../helpers/coverage-loader.mjs';

let i18n;

function loadI18n() {
  resetModuleGlobals();
  loadModule('app.js');
  loadModule('i18n.js');
  i18n = globalThis.i18n;
}

describe('i18n.coverage — object shape', () => {
  beforeEach(loadI18n);

  it('has t function', () => assert.equal(typeof i18n.t, 'function'));
  it('has tf function', () => assert.equal(typeof i18n.tf, 'function'));
  it('has setLanguage', () => assert.equal(typeof i18n.setLanguage, 'function'));
  it('has getLanguage', () => assert.equal(typeof i18n.getLanguage, 'function'));
  it('has load', () => assert.equal(typeof i18n.load, 'function'));
  it('has init', () => assert.equal(typeof i18n.init, 'function'));
  it('has availableLanguages', () => assert.equal(typeof i18n.availableLanguages, 'function'));
  it('has translatePage', () => assert.equal(typeof i18n.translatePage, 'function'));
});

describe('i18n.coverage — getLanguage', () => {
  beforeEach(loadI18n);

  it('default is pt-AO', () => assert.equal(i18n.getLanguage(), 'pt-AO'));
});

describe('i18n.coverage — setLanguage', () => {
  beforeEach(loadI18n);

  it('changes language', async () => {
    // Mock fetch to return translations
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (url) =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ hello: 'World' }),
      });
    await i18n.setLanguage('en');
    assert.equal(i18n.getLanguage(), 'en');
    globalThis.fetch = originalFetch;
  });
});

describe('i18n.coverage — t', () => {
  beforeEach(loadI18n);

  it('returns key when not loaded', () => {
    assert.equal(i18n.t('nonexistent'), 'nonexistent');
  });

  it('returns translation when loaded', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (url) =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ greeting: 'Olá' }),
      });
    await i18n.setLanguage('pt-AO');
    assert.equal(i18n.t('greeting'), 'Olá');
    globalThis.fetch = originalFetch;
  });

  it('missing key returns key itself', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (url) =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({}),
      });
    await i18n.setLanguage('pt-AO');
    assert.equal(i18n.t('missing_key'), 'missing_key');
    globalThis.fetch = originalFetch;
  });
});

describe('i18n.coverage — tf', () => {
  beforeEach(loadI18n);

  it('replaces placeholder {0}', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (url) =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ msg: 'Hello {0}!' }),
      });
    await i18n.setLanguage('en');
    assert.equal(i18n.tf('msg', 'World'), 'Hello World!');
    globalThis.fetch = originalFetch;
  });

  it('replaces multiple placeholders', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (url) =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ msg: '{0} + {1} = {2}' }),
      });
    await i18n.setLanguage('en');
    assert.equal(i18n.tf('msg', '1', '2', '3'), '1 + 2 = 3');
    globalThis.fetch = originalFetch;
  });

  it('null arg treated as empty', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (url) =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ msg: 'Hello {0}' }),
      });
    await i18n.setLanguage('en');
    assert.equal(i18n.tf('msg', null), 'Hello ');
    globalThis.fetch = originalFetch;
  });
});

describe('i18n.coverage — availableLanguages', () => {
  beforeEach(loadI18n);

  it('returns 4 languages', () => {
    const langs = i18n.availableLanguages();
    assert.equal(langs.length, 4);
  });

  it('includes pt-AO', () => {
    const langs = i18n.availableLanguages();
    assert.ok(langs.some((l) => l.code === 'pt-AO'));
  });

  it('includes en', () => {
    const langs = i18n.availableLanguages();
    assert.ok(langs.some((l) => l.code === 'en'));
  });

  it('includes fr', () => {
    const langs = i18n.availableLanguages();
    assert.ok(langs.some((l) => l.code === 'fr'));
  });

  it('includes es', () => {
    const langs = i18n.availableLanguages();
    assert.ok(langs.some((l) => l.code === 'es'));
  });

  it('returns a copy (not the original)', () => {
    const langs1 = i18n.availableLanguages();
    const langs2 = i18n.availableLanguages();
    assert.notEqual(langs1, langs2);
  });
});

describe('i18n.coverage — load', () => {
  beforeEach(loadI18n);

  it('load with cache hit', async () => {
    const originalFetch = globalThis.fetch;
    let fetchCount = 0;
    globalThis.fetch = (url) => {
      fetchCount++;
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ key: 'val' }),
      });
    };
    await i18n.load('pt-AO');
    await i18n.load('pt-AO'); // cache hit
    assert.equal(fetchCount, 1);
    globalThis.fetch = originalFetch;
  });

  it('load failure returns empty', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = () => Promise.reject(new Error('network'));
    const result = await i18n.load('invalid-lang');
    assert.deepEqual(result, {});
    globalThis.fetch = originalFetch;
  });

  it('load non-ok response returns empty', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = () => Promise.resolve({ ok: false });
    const result = await i18n.load('bad');
    assert.deepEqual(result, {});
    globalThis.fetch = originalFetch;
  });
});

describe('i18n.coverage — translatePage', () => {
  beforeEach(() => {
    resetModuleGlobals();

    // Mock document with querySelectorAll support
    const elements = [];
    globalThis.document = {
      readyState: 'loading',
      addEventListener() {},
      removeEventListener() {},
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: (sel) => {
        if (sel === '[data-i18n]') {
          return elements.map((el) => ({
            getAttribute: (a) => el[a],
            set textContent(v) {
              el.text = v;
            },
            get textContent() {
              return el.text;
            },
          }));
        }
        return [];
      },
      createElement: () => ({
        style: {},
        setAttribute() {},
        getAttribute() {
          return null;
        },
        appendChild() {},
        removeChild() {},
        addEventListener() {},
        removeEventListener() {},
        classList: {
          add() {},
          remove() {},
          contains() {
            return false;
          },
        },
        getContext: () => null,
      }),
      body: { appendChild() {}, removeChild() {} },
      documentElement: { style: {} },
    };
    globalThis.document._elements = elements;

    loadModule('app.js');
    loadModule('i18n.js');
    i18n = globalThis.i18n;
  });

  it('translatePage does not throw', () => {
    i18n.translatePage();
    assert.ok(true);
  });
});
