/**
 * app-coverage.test.mjs — Cobertura das funções puras de app.js
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadModule, resetModuleGlobals } from '../helpers/coverage-loader.mjs';

let App;

function loadApp() {
  resetModuleGlobals();
  loadModule('app.js');
  App = globalThis.App;
}

describe('App.coverage — formatKz', () => {
  beforeEach(loadApp);

  it('zero', () => assert.equal(App.formatKz(0), '0,00 Kz'));
  it('negative formatted (not clamped)', () => assert.equal(App.formatKz(-100), '-100,00 Kz'));
  it('integer', () => assert.equal(App.formatKz(100), '100,00 Kz'));
  it('decimal', () => assert.equal(App.formatKz(1250.5), '1.250,50 Kz'));
  it('large', () => assert.equal(App.formatKz(4500), '4.500,00 Kz'));
  it('string input', () => assert.equal(App.formatKz('1250'), '1.250,00 Kz'));
  it('NaN treated as 0', () => assert.equal(App.formatKz(NaN), '0,00 Kz'));
  it('null treated as 0', () => assert.equal(App.formatKz(null), '0,00 Kz'));
  it('undefined treated as 0', () => assert.equal(App.formatKz(undefined), '0,00 Kz'));
});

describe('App.coverage — parseCurrencyInput', () => {
  beforeEach(loadApp);

  it('number passthrough', () => assert.equal(App.parseCurrencyInput(10.5), 10.5));
  it('NaN → 0', () => assert.equal(App.parseCurrencyInput(NaN), 0));
  it('Infinity → 0', () => assert.equal(App.parseCurrencyInput(Infinity), 0));
  it('empty string → 0', () => assert.equal(App.parseCurrencyInput(''), 0));
  it('null → 0', () => assert.equal(App.parseCurrencyInput(null), 0));
  it('whitespace → 0', () => assert.equal(App.parseCurrencyInput('   '), 0));
  it('decimal dot', () => assert.equal(App.parseCurrencyInput('10.50'), 10.5));
  it('comma decimal', () => assert.equal(App.parseCurrencyInput('10,55'), 10.55));
  it('thousands dot', () => assert.equal(App.parseCurrencyInput('1.250'), 1250));
  it('mixed pt-AO', () => assert.equal(App.parseCurrencyInput('1.250,50'), 1250.5));
  it('with currency symbol', () => assert.equal(App.parseCurrencyInput('Kz 1.250,50'), 1250.5));
  it('negative clamped to 0', () => assert.equal(App.parseCurrencyInput('-500'), 0));
  it('0.500 → 0.5', () => assert.equal(App.parseCurrencyInput('0.500'), 0.5));
  it('junk text → 0', () => assert.equal(App.parseCurrencyInput('abc'), 0));
  it('large thousands', () => assert.equal(App.parseCurrencyInput('1.250.000,99'), 1250000.99));
});

describe('App.coverage — escapeHtml', () => {
  beforeEach(loadApp);

  it('escapes double quotes', () => assert.ok(!App.escapeHtml('"').includes('"')));
  it('escapes < > &', () => {
    const r = App.escapeHtml('<b>&</b>');
    assert.ok(r.includes('&lt;'));
    assert.ok(r.includes('&gt;'));
    assert.ok(r.includes('&amp;'));
  });
  it('escapes single quotes', () => assert.ok(!App.escapeHtml("'").includes("'")));
  it('escapes backtick', () => assert.ok(!App.escapeHtml('`').includes('`')));
  it('null → empty', () => assert.equal(App.escapeHtml(null), ''));
  it('undefined → empty', () => assert.equal(App.escapeHtml(undefined), ''));
  it('number → digits', () => assert.equal(App.escapeHtml(123), '123'));
  it('normal text untouched', () => assert.equal(App.escapeHtml('hello'), 'hello'));
});

describe('App.coverage — csvCell', () => {
  beforeEach(loadApp);

  it('null → empty', () => assert.equal(App.csvCell(null), ''));
  it('undefined → empty', () => assert.equal(App.csvCell(undefined), ''));
  it('empty string → empty', () => assert.equal(App.csvCell(''), ''));
  it('number → pt format', () => assert.equal(App.csvCell(1500), '1500,00'));
  it('decimal', () => assert.equal(App.csvCell(1500.5), '1500,50'));
  it('zero is real', () => assert.equal(App.csvCell(0), '0,00'));
  it('NaN → empty', () => assert.equal(App.csvCell(NaN), ''));
  it('Infinity → empty', () => assert.equal(App.csvCell(Infinity), ''));
  it('string passthrough', () => assert.equal(App.csvCell('hello'), 'hello'));
  it('string with semicolon quoted', () => {
    const r = App.csvCell('a;b');
    assert.ok(r.startsWith('"') && r.endsWith('"'));
  });
});

describe('App.coverage — buildStockMovement', () => {
  beforeEach(loadApp);

  it('valid sale movement', () => {
    const m = App.buildStockMovement('p1', 'sale', -2, 8);
    assert.equal(m.productId, 'p1');
    assert.equal(m.type, 'sale');
    assert.equal(m.delta, -2);
    assert.equal(m.resultingStock, 8);
    assert.ok(m.createdAt);
  });
  it('null productId → null', () =>
    assert.equal(App.buildStockMovement(null, 'sale', -1, 5), null));
  it('delta zero → null', () => assert.equal(App.buildStockMovement('p1', 'sale', 0, 5), null));
  it('invalid type → null', () =>
    assert.equal(App.buildStockMovement('p1', 'invalid', -1, 5), null));
  it('valid purchase movement', () => {
    const m = App.buildStockMovement('p1', 'purchase', 10, 10);
    assert.equal(m.delta, 10);
  });
  it('opts preserved', () => {
    const m = App.buildStockMovement('p1', 'sale', -1, 5, { note: 'test' });
    assert.equal(m.note, 'test');
  });
  it('opts omitted → defaults', () => {
    const m = App.buildStockMovement('p1', 'sale', -1, 5);
    assert.equal(m.note, null);
  });
});

describe('App.coverage — createListPager', () => {
  beforeEach(loadApp);

  it('creates pager with defaults', () => {
    const p = App.createListPager({});
    assert.ok(p.reset);
    assert.ok(p.paginate);
  });

  it('reset and paginate with renderSlice + container', () => {
    const p = App.createListPager({ pageSize: 3 });
    const rendered = [];
    const container = {
      querySelector: () => null,
      appendChild: () => {},
    };
    p.paginate(
      [1, 2, 3, 4, 5],
      (slice) => {
        rendered.push(...slice);
      },
      container
    );
    assert.deepEqual(rendered, [1, 2, 3]);
  });

  it('reset clears page', () => {
    const p = App.createListPager({ pageSize: 3 });
    const container = { querySelector: () => null, appendChild: () => {} };
    p.paginate([1, 2, 3, 4, 5], () => {}, container);
    p.reset();
    const rendered = [];
    p.paginate(
      [1, 2, 3, 4, 5],
      (slice) => {
        rendered.push(...slice);
      },
      container
    );
    assert.deepEqual(rendered, [1, 2, 3]); // back to page 1
  });

  it('paginate with remaining shows button', () => {
    const p = App.createListPager({ pageSize: 2 });
    let appended = false;
    const container = {
      querySelector: () => null,
      appendChild: () => {
        appended = true;
      },
    };
    p.paginate([1, 2, 3, 4, 5], () => {}, container);
    assert.ok(appended); // "show more" button added
  });

  it('paginate with no remaining', () => {
    const p = App.createListPager({ pageSize: 10 });
    let appended = false;
    const container = {
      querySelector: () => null,
      appendChild: () => {
        appended = true;
      },
    };
    p.paginate([1, 2, 3], () => {}, container);
    assert.ok(!appended); // no "show more" button
  });

  it('removes old load-more button', () => {
    const p = App.createListPager({ pageSize: 2 });
    let removed = false;
    const fakeBtn = {
      remove: () => {
        removed = true;
      },
    };
    const container = {
      querySelector: (sel) => (sel === '.list-load-more' ? fakeBtn : null),
      appendChild: () => {},
    };
    p.paginate([1, 2, 3, 4, 5], () => {}, container);
    assert.ok(removed);
  });
});

describe('App.coverage — getAutoUpdateCheck / setAutoUpdateCheck', () => {
  beforeEach(loadApp);

  it('default is true', () => assert.equal(App.getAutoUpdateCheck(), true));
  it('set false', () => {
    App.setAutoUpdateCheck(false);
    assert.equal(App.getAutoUpdateCheck(), false);
  });
  it('set true', () => {
    App.setAutoUpdateCheck(true);
    assert.equal(App.getAutoUpdateCheck(), true);
  });
});

describe('App.coverage — getErrorLog / pushErrorLog / clearErrorLog', () => {
  beforeEach(loadApp);

  it('empty by default', () => assert.deepEqual(App.getErrorLog(), []));
  it('push + get', () => {
    App.pushErrorLog({ message: 'test', level: 'error' });
    const log = App.getErrorLog();
    assert.equal(log.length, 1);
  });
  it('dedupe within 60s', () => {
    App.clearErrorLog();
    App.pushErrorLog({ message: 'same', level: 'error' });
    App.pushErrorLog({ message: 'same', level: 'error' });
    const log = App.getErrorLog();
    assert.equal(log.length, 1);
    assert.equal(log[0].count, 2);
  });
  it('clearErrorLog empties', () => {
    App.pushErrorLog({ message: 'x', level: 'error' });
    App.clearErrorLog();
    assert.deepEqual(App.getErrorLog(), []);
  });
  it('max 50 entries', () => {
    App.clearErrorLog();
    for (let i = 0; i < 55; i++) {
      App.pushErrorLog({ message: `err${i}`, level: 'error' });
    }
    assert.ok(App.getErrorLog().length <= 50);
  });
});

describe('App.coverage — App.state', () => {
  beforeEach(loadApp);

  it('has default state', () => {
    assert.equal(App.state.currentView, 'pdv');
    assert.equal(App.state.currentUser, null);
    assert.deepEqual(App.state.cart, []);
  });
  it('has views array', () => assert.ok(Array.isArray(App.views)));
  it('has updateConfig', () => {
    assert.ok(App.updateConfig.manifestUrl);
    assert.equal(App.updateConfig.version, '1.19.0');
    assert.equal(App.updateConfig.versionCode, 11900);
    assert.equal(typeof App.updateConfig.versionCode, 'number');
  });
});
