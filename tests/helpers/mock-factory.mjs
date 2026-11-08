/**
 * mock-factory.mjs — Cria mocks realistas para DOM, App, db, Security
 * para testes de cobertura que chamam init() dos módulos IIFE.
 *
 * Cada chamada createMocks() devolve um objecto com todos os mocks e um
 * teardown() para limpar entre testes.
 */

// -----------------------------------------------------------------------
// DOM Mock
// -----------------------------------------------------------------------

/** Cria um elemento mock que suporta classList, style, querySelector, etc. */
export function createEl(tag = 'div', id) {
  const children = [];
  const attrs = {};
  const listeners = {};
  // Clone the tag name for case-insensitive matching
  const tagLower = tag.toLowerCase();
  // Inner HTML parsing support
  const parsedChildren = false;

  const el = {
    _tag: tagLower,
    _id: id || null,
    style: {},
    className: '',
    innerHTML: '',
    textContent: '',
    value: '',
    checked: false,
    disabled: false,
    type: '',
    files: [],
    classList: {
      _classes: new Set(),
      add(c) {
        this._classes.add(c);
      },
      remove(c) {
        this._classes.delete(c);
      },
      contains(c) {
        return this._classes.has(c);
      },
      toggle(c, force) {
        if (force === undefined) {
          this._classes.has(c) ? this._classes.delete(c) : this._classes.add(c);
        } else {
          force ? this._classes.add(c) : this._classes.delete(c);
        }
      },
    },
    setAttribute(k, v) {
      attrs[k] = v;
    },
    getAttribute(k) {
      return attrs[k] ?? null;
    },
    removeAttribute(k) {
      delete attrs[k];
    },
    addEventListener(ev, fn) {
      if (!listeners[ev]) listeners[ev] = [];
      listeners[ev].push(fn);
    },
    removeEventListener(ev, fn) {
      if (listeners[ev]) listeners[ev] = listeners[ev].filter((f) => f !== fn);
    },
    _emit(ev, ...args) {
      (listeners[ev] || []).forEach((fn) => fn(...args));
    },
    _listeners: listeners,
    appendChild(child) {
      children.push(child);
    },
    removeChild(child) {
      const i = children.indexOf(child);
      if (i !== -1) children.splice(i, 1);
    },
    remove() {
      /* noop — simulates DOM removal */
    },
    querySelector(sel) {
      return el.querySelectorAll(sel)[0] || null;
    },
    querySelectorAll(sel) {
      // Simple selector matching for common patterns
      if (sel.startsWith('#')) {
        const id = sel.slice(1);
        return children.filter((c) => c._id === id);
      }
      if (sel.startsWith('.')) {
        const cls = sel.slice(1);
        return children.filter((c) => c.classList.contains(cls));
      }
      // Handle common HTML tag selectors - return the element itself
      // This allows overlay.querySelector('form') etc. to work
      const lowerSel = sel.toLowerCase().trim();
      if (
        lowerSel === 'form' ||
        lowerSel === 'div' ||
        lowerSel === 'button' ||
        lowerSel === 'input' ||
        lowerSel === 'select' ||
        lowerSel === 'option' ||
        lowerSel === 'br' ||
        lowerSel === 'hr' ||
        lowerSel === 'span' ||
        lowerSel === 'label' ||
        lowerSel === 'p' ||
        lowerSel === 'i' ||
        lowerSel === 'strong' ||
        lowerSel === 'small'
      ) {
        return [el];
      }
      return [];
    },
    focus() {},
    blur() {},
    click() {
      (listeners['click'] || []).forEach((fn) => fn({ target: el, preventDefault() {} }));
    },
    getContext() {
      return null;
    },
    toDataURL() {
      return '';
    },
    getBoundingClientRect() {
      return { top: 0, left: 0, width: 100, height: 50 };
    },
    scrollTo() {},
    children,
    firstChild: children[0] || null,
    lastChild: children[children.length - 1] || null,
    parentNode: null,
    dataset: {},
    // For select elements
    options: [],
    selectedIndex: -1,
  };
  if (id) el.dataset.view = id; // some elements use data-view
  return el;
}

/** Cria um mock de document com getElementById devolvendo elementos reais. */
export function createDocument(idMap = {}) {
  const allEls = { ...idMap };
  const tagListeners = {};
  const doc = {
    readyState: 'loading',
    addEventListener(ev, fn) {
      if (!tagListeners[ev]) tagListeners[ev] = [];
      tagListeners[ev].push(fn);
    },
    removeEventListener() {},
    getElementById(id) {
      if (!allEls[id]) {
        allEls[id] = createEl('div', id);
      }
      return allEls[id];
    },
    querySelector(sel) {
      if (sel.startsWith('#')) return allEls[sel.slice(1)] || null;
      if (sel === '.tab-more-wrap') return allEls['__tab-more-wrap'] || null;
      return null;
    },
    querySelectorAll(sel) {
      if (sel === '.tab-btn')
        return Object.values(allEls).filter((e) => e.dataset && e.dataset.view);
      if (sel === '.submenu-item')
        return Object.values(allEls).filter((e) => e._tag === 'submenu-item');
      if (sel === '.tab-more-wrap')
        return allEls['__tab-more-wrap'] ? [allEls['__tab-more-wrap']] : [];
      return [];
    },
    createElement(tag) {
      return createEl(tag);
    },
    body: { appendChild() {}, removeChild() {} },
    documentElement: {
      style: {},
      setAttribute(k, v) {
        allEls.__docAttrs = allEls.__docAttrs || {};
        allEls.__docAttrs[k] = v;
      },
      getAttribute(k) {
        return (allEls.__docAttrs || {})[k] || null;
      },
      removeAttribute(k) {
        if (allEls.__docAttrs) delete allEls.__docAttrs[k];
      },
    },
    _allEls: allEls,
  };
  return doc;
}

// -----------------------------------------------------------------------
// Dexie DB Mock
// -----------------------------------------------------------------------

/** Cria uma tabela Dexie mock com.where().equals().toArray(), .add(), etc. */
function createTable(name, initialData = []) {
  let data = [...initialData];
  let nextId = data.reduce((max, r) => Math.max(max, r.id || 0), 0) + 1;

  const table = {
    _name: name,
    _data: data,
    _nextId: () => nextId++,
    where(field) {
      return {
        equals(val) {
          return {
            toArray: () => Promise.resolve(data.filter((r) => r[field] === val)),
            count: () => Promise.resolve(data.filter((r) => r[field] === val).length),
            first: () => Promise.resolve(data.find((r) => r[field] === val) || null),
            delete: () => {
              data = data.filter((r) => r[field] !== val);
              return Promise.resolve();
            },
          };
        },
        above(val) {
          return {
            toArray: () => Promise.resolve(data.filter((r) => r[field] > val)),
          };
        },
        below(val) {
          return {
            toArray: () => Promise.resolve(data.filter((r) => r[field] < val)),
          };
        },
        between(a, b) {
          return {
            toArray: () => Promise.resolve(data.filter((r) => r[field] >= a && r[field] <= b)),
          };
        },
      };
    },
    orderBy(field) {
      const sorted = [...data].sort((a, b) => (a[field] || '').localeCompare(b[field] || ''));
      return {
        reverse() {
          return {
            toArray: () => Promise.resolve([...sorted].reverse()),
          };
        },
        toArray: () => Promise.resolve(sorted),
      };
    },
    filter(fn) {
      return {
        toArray: () => Promise.resolve(data.filter(fn)),
        count: () => Promise.resolve(data.filter(fn).length),
      };
    },
    get(id) {
      return Promise.resolve(data.find((r) => r.id === id) || null);
    },
    add(record) {
      const r = { ...record, id: record.id || nextId++ };
      data.push(r);
      return Promise.resolve(r.id);
    },
    put(record) {
      const idx = data.findIndex((r) => r.id === record.id);
      if (idx >= 0) data[idx] = record;
      else {
        record.id = record.id || nextId++;
        data.push(record);
      }
      return Promise.resolve(record.id);
    },
    update(id, changes) {
      const idx = data.findIndex((r) => r.id === id);
      if (idx >= 0) Object.assign(data[idx], changes);
      return Promise.resolve(idx >= 0 ? 1 : 0);
    },
    delete(id) {
      data = data.filter((r) => r.id !== id);
      return Promise.resolve();
    },
    count() {
      return Promise.resolve(data.length);
    },
    clear() {
      data = [];
      return Promise.resolve();
    },
    bulkAdd(records) {
      records.forEach((r) => {
        r.id = r.id || nextId++;
        data.push(r);
      });
      return Promise.resolve();
    },
    toArray() {
      return Promise.resolve([...data]);
    },
    each(fn) {
      return Promise.resolve(data.forEach((r, i) => fn(r, i)));
    },
    toCollection() {
      return {
        primaryKeys() {
          return Promise.resolve(data.map((r) => r.id));
        },
        toArray() {
          return Promise.resolve([...data]);
        },
      };
    },
    // helpers for tests
    _seed(records) {
      data = [...records];
      nextId = data.reduce((max, r) => Math.max(max, r.id || 0), 0) + 1;
    },
    _reset() {
      data = [];
      nextId = 1;
    },
  };

  // Chainable where filter for .where('field').equals(val).and(fn)
  const origWhere = table.where.bind(table);
  table.where = function (field) {
    const chain = origWhere(field);
    const origEquals = chain.equals.bind(chain);
    chain.equals = function (val) {
      const eq = origEquals(val);
      const origToArray = eq.toArray;
      eq.and = function (fn) {
        return {
          toArray: () => origToArray().then((arr) => Promise.resolve(arr.filter(fn))),
          count: () => origToArray().then((arr) => Promise.resolve(arr.filter(fn).length)),
        };
      };
      return eq;
    };
    return chain;
  };

  return table;
}

/** Cria mock completo de db Dexie com todas as tabelas do app. */
export function createDb(tables = {}) {
  const tableNames = [
    'users',
    'products',
    'categories',
    'sales',
    'saleItems',
    'registerSessions',
    'registerMovements',
    'stockMovements',
    'deliveries',
    'creditTx',
    'payables',
    'settings',
    'printers',
    'returns',
    'suppliers',
    'purchases',
    'purchaseItems',
  ];

  const db = {
    _tables: {},
    open: () => Promise.resolve(db),
    close: () => Promise.resolve(),
    delete: () => Promise.resolve(),
    version: () => db,
    stores: () => db,
    transaction: function (mode, tablesArg, fn) {
      // Execute fn directly — simulates transaction
      return Promise.resolve(fn());
    },
    on: { blocked: () => {}, unblocked: () => {} },
  };

  for (const name of tableNames) {
    const table = createTable(name, tables[name] || []);
    db[name] = table;
    db._tables[name] = table;
  }

  return db;
}

// -----------------------------------------------------------------------
// App Mock
// -----------------------------------------------------------------------

export function createApp(t = (k) => k) {
  const toasts = [];
  const confirms = [];

  const app = {
    toast: (msg, type) => toasts.push({ msg, type }),
    confirm: (msg, opts) => {
      if (confirms.length) return Promise.resolve(confirms.shift());
      return Promise.resolve(true);
    },
    t,
    tf: (key, ...args) => {
      let s = t(key);
      args.forEach((a, i) => {
        s = s.replace(`{${i}}`, a);
      });
      return s;
    },
    navigate: () => {},
    formatKz: (v) => `${(Number(v) || 0).toFixed(2)} Kz`,
    formatDateTime: (iso) => (iso ? new Date(iso).toLocaleString('pt-AO') : ''),
    parseCurrencyInput: (v) => {
      if (typeof v === 'number') return isFinite(v) ? v : 0;
      if (!v) return 0;
      return (
        Number(
          String(v)
            .replace(/[^\d.,-]/g, '')
            .replace(/\./g, '')
            .replace(',', '.')
        ) || 0
      );
    },
    escapeHtml: (s) =>
      String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;'),
    csvCell: (v) => {
      if (v == null || v === '') return '';
      if (typeof v === 'number') {
        return isFinite(v) ? v.toFixed(2).replace('.', ',') : '';
      }
      const s = String(v);
      return s.includes(';') || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s;
    },
    localDateStamp: () => new Date().toISOString().slice(0, 10),
    saveOrShareFile: () => Promise.resolve(),
    saveFileSilent: () => Promise.resolve(),
    clearErrorLog: () => Promise.resolve(),
    getErrorLog: () => Promise.resolve([]),
    getAutoUpdateCheck: () => true,
    setAutoUpdateCheck: () => {},
    checkForUpdates: () => Promise.resolve(),
    requestManagerPin: () => Promise.resolve(true),
    refreshRegisterBadge: () => {},
    refreshStockAlert: () => {},
    buildStockMovement: (productId, type, qty, newStock, meta) => {
      if (!productId || qty === 0) return null;
      return { productId, type, qty, newStock, ...meta, createdAt: new Date().toISOString() };
    },
    createListPager: ({ pageSize, onMore }) => {
      let page = 0;
      return {
        reset: () => {
          page = 0;
        },
        paginate: (totalItems) => {
          const remaining = totalItems - (page + 1) * pageSize;
          page++;
          return remaining > 0;
        },
      };
    },
    state: {
      currentUser: null,
      currentView: 'pdv',
      cart: [],
      activeRegisterSession: null,
      updateConfig: { version: '1.11.0' },
    },
    // Expose toasts for assertions
    _toasts: toasts,
    _confirms: confirms,
    _pushConfirm: (val) => confirms.push(val),
  };

  return app;
}

// -----------------------------------------------------------------------
// Security Mock
// -----------------------------------------------------------------------

export function createSecurity() {
  const failures = {};
  const lockouts = {};

  return {
    hashPin: (pin) => Promise.resolve(`pbkdf2$10000$abc123$${pin}`),
    verifyPin: (pin, hash) => {
      if (hash && hash.includes(pin)) return Promise.resolve({ ok: true, needsUpgrade: false });
      if (hash && hash.startsWith('legacy_'))
        return Promise.resolve({ ok: true, needsUpgrade: true });
      return Promise.resolve({ ok: false });
    },
    isDefaultPinHash: (hash) =>
      Promise.resolve(hash === '1234' || hash === 'pbkdf2$10000$abc123$1234'),
    checkLockout: (username) => {
      if (lockouts[username]) return { locked: true, remainingMin: 15, attemptsLeft: 0 };
      return { locked: false, remainingMin: 0, attemptsLeft: 5 - (failures[username] || 0) };
    },
    recordFailure: (username) => {
      failures[username] = (failures[username] || 0) + 1;
      if (failures[username] >= 5) {
        lockouts[username] = true;
        return { locked: true, remainingMin: 15, attemptsLeft: 0 };
      }
      return { locked: false, remainingMin: 0, attemptsLeft: 5 - failures[username] };
    },
    clearFailures: (username) => {
      delete failures[username];
      delete lockouts[username];
    },
    DEFAULT_ADMIN_PIN: '1234',
    _reset: () => {
      for (const k of Object.keys(failures)) delete failures[k];
      for (const k of Object.keys(lockouts)) delete lockouts[k];
    },
  };
}

// -----------------------------------------------------------------------
// Full Setup — installs all mocks on globalThis
// -----------------------------------------------------------------------

export function setupFullMocks(dbTables = {}) {
  const app = createApp();
  const security = createSecurity();
  const db = createDb(dbTables);
  const doc = createDocument();

  // Set up coverage-loader mocks first (to initialize _mocksInitialized flag)
  // then override with our realistic mocks
  globalThis.window = globalThis;
  globalThis.self = globalThis;
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {}, clear() {} };
  globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {}, clear() {} };
  globalThis.navigator = { userAgent: 'nexfatura-test' };
  globalThis.location = { href: 'http://localhost/' };
  globalThis.alert = () => {};
  globalThis.confirm = () => true;
  globalThis.prompt = () => null;
  globalThis.setTimeout = (fn) => {
    if (typeof fn === 'function') fn();
    return 0;
  };
  globalThis.clearTimeout = () => {};
  globalThis.setInterval = () => 0;
  globalThis.clearInterval = () => {};
  globalThis.scrollTo = () => {};
  globalThis.requestAnimationFrame = (fn) => {
    fn(Date.now());
    return 0;
  };
  globalThis.addEventListener = () => {};
  globalThis.removeEventListener = () => {};
  globalThis.dispatchEvent = () => true;
  globalThis.fetch = () => Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
  globalThis.indexedDB = {
    open: () => ({
      onupgradeneeded: null,
      onsuccess: null,
      onerror: null,
      result: { objectStoreNames: { contains: () => false }, transaction: () => null, close() {} },
    }),
    deleteDatabase: () => {},
  };

  // NOW install our realistic mocks (overrides coverage-loader's lightweight mocks)
  globalThis.App = app;
  globalThis.Security = security;
  globalThis.db = db;
  globalThis.document = doc;
  globalThis.documentElement = doc.documentElement;
  globalThis.DEFAULT_ADMIN_PIN = '1234';

  return {
    app,
    security,
    db,
    doc,
    teardown: () => {
      security._reset();
      for (const t of Object.values(db._tables)) t._reset();
    },
  };
}
