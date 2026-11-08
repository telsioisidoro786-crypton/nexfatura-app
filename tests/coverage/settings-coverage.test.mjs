/**
 * settings-coverage.test.mjs — Cobertura de settings.js (applyTheme)
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadModule, resetModuleGlobals } from '../helpers/coverage-loader.mjs';

let Settings;

function loadSettings() {
  resetModuleGlobals();

  // Enhanced mock document with setAttribute/removeAttribute on documentElement
  const attrs = {};
  globalThis.document = {
    readyState: 'loading',
    addEventListener() {},
    removeEventListener() {},
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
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
    documentElement: {
      style: {},
      setAttribute(k, v) {
        attrs[k] = v;
      },
      getAttribute(k) {
        return attrs[k] || null;
      },
      removeAttribute(k) {
        delete attrs[k];
      },
    },
  };
  globalThis.document._attrs = attrs;

  loadModule('app.js');
  loadModule('settings.js');
  Settings = globalThis.Settings;
}

describe('Settings.coverage — object', () => {
  beforeEach(loadSettings);

  it('Settings object exists', () => {
    assert.ok(Settings);
    assert.equal(typeof Settings.init, 'function');
  });

  it('applyTheme is a function', () => {
    assert.equal(typeof Settings.applyTheme, 'function');
  });
});

describe('Settings.coverage — applyTheme', () => {
  beforeEach(loadSettings);

  it('light mode sets attribute', () => {
    Settings.applyTheme('light');
    assert.equal(document.documentElement.getAttribute('data-theme'), 'light');
  });

  it('dark mode sets attribute', () => {
    Settings.applyTheme('dark');
    assert.equal(document.documentElement.getAttribute('data-theme'), 'dark');
  });

  it('system mode removes attribute', () => {
    Settings.applyTheme('light'); // set first
    Settings.applyTheme('system');
    assert.ok(!document.documentElement.getAttribute('data-theme')); // null or undefined = falsy
  });
});
