# Aprendizados e Soluções Reutilizáveis — NexFatura

> Registro de bugs resolvidos, padrões descobertos, dicas práticas para evitar re-trabalho.
> Formato: `[YYYY-MM-DD] [Módulo/Área] Título — Descrição + Solução + Código reutilizável`

---

## 2026-09-21 [Build/Android] Gradle Daemon Morto por -Xmx2048m em Máquina 4GB

**Problema:** `cordova-android` regenera `platforms/android/gradle.properties` com `org.gradle.jvmargs=-Xmx2048m` a cada `prepare`/`build`. Em máquina com 3.8GB RAM, o Windows mata o daemon Gradle → "Gradle build daemon disappeared" → build falha aleatoriamente.

**Solução:** Hook `after_prepare` que repõe `-Xmx1024m` após regeneração.

```javascript
// hooks/fix-gradle-memory.js
module.exports = function (ctx) {
  var path = require('path');
  var fs = require('fs');
  var gp = path.join(ctx.opts.projectRoot, 'platforms', 'android', 'gradle.properties');
  if (!fs.existsSync(gp)) return;
  var content = fs.readFileSync(gp, 'utf8');
  if (/org\.gradle\.jvmargs=.*-Xmx(2048|[3-9]\d{3})m/.test(content)) {
    var comment = '# Máquina de build: 4 GB RAM — Xmx maior faz o Windows matar o daemon\n';
    if (content.indexOf(comment.trim()) === -1) {
      content = content.replace(/org\.gradle\.jvmargs=.*/g, comment + 'org.gradle.jvmargs=-Xmx1024m');
    } else {
      content = content.replace(/org\.gradle\.jvmargs=.*/g, 'org.gradle.jvmargs=-Xmx1024m');
    }
    fs.writeFileSync(gp, content, 'utf8');
    console.log('fix-gradle-memory: org.gradle.jvmargs reposto para -Xmx1024m');
  }
};
```

**Configuração no `config.xml`:**
```xml
<platform name="android">
  <hook type="after_prepare" src="hooks/fix-gradle-memory.js" />
</platform>
```

**Lição:** Hooks Cordova são poderosos para auto-cura de problemas de ambiente. Documentar no `ARCHITECTURE.md` para futuras migrações.

---

## 2026-09-21 [Database/IndexedDB] Migrações Idempotentes — Padrão `DbUpgrades`

**Problema:** App reinstala/atualiza em dispositivos com dados existentes. Migrações não-idempotentes duplicam dados ou falham com `ConstraintError`.

**Solução:** Padrão `DbUpgrades` — funções puras, testáveis, que verificam estado antes de agir.

```javascript
// db.js — padrão usado em todas migrações v1→v9
var DbUpgrades = {
  // v1→v2: garante linha settings id=1
  async ensureSettingsRow(db) {
    var count = await db.settings.count();
    if (count === 0) return db.settings.add(DEFAULT_SETTINGS);
  },
  
  // v2→v3: cria admin se nenhum usuário
  async ensureAdminUser(db) {
    var count = await db.users.count();
    if (count === 0) return db.users.add(DEFAULT_ADMIN_USER);
  },
  
  // v4: backfill minStockThreshold em produtos antigos
  async backfillMinStock(db) {
    return db.products.filter(p => p.minStockThreshold === undefined).modify({ minStockThreshold: 0 });
  },
  
  // Preenche APENAS campos faltando — nunca sobrescreve config do usuário
  async patchMissingSettings(db, defaults) {
    var s = await db.settings.get(1);
    if (!s) return;
    var patch = {};
    Object.keys(defaults).forEach(key => {
      if (key === 'id') return;
      if (s[key] === undefined) patch[key] = defaults[key];
    });
    if (Object.keys(patch).length > 0) return db.settings.update(1, patch);
  }
};
```

**Chain de boot (`db.js:495-508`):**
```javascript
window.dbReady = db.open().then(() => 
  DbUpgrades.ensureSettingsRow(db)
    .then(() => DbUpgrades.ensureAdminUser(db))
    .then(() => DbUpgrades.backfillMinStock(db))
    .then(() => DbUpgrades.patchMissingSettings(db))
    .then(() => DbUpgrades.ensureCategories(db))
    .then(() => DbUpgrades.ensureProducts(db))
    .then(() => DbUpgrades.migrateRolesStructured(db)) // v1.12
);
```

**Lição:** Cada migração = função pura `async (db) => {}` que pode rodar N vezes sem efeito colateral. Testável com `fake-indexeddb` em Node (`tests/db-migrations.test.mjs`).

---

## 2026-09-21 [Security/PIN] Upgrade Transparente Legacy → PBKDF2

**Problema:** PINs hasheados com algoritmo legado (djb2+FNV sincrono em `db.js:130`) precisam migrar para PBKDF2 150k iterações sem quebrar login existente.

**Solução:** `Security.verifyPin()` detecta formato, valida, retorna `needsUpgrade: true` → caller regrava hash no próximo save.

```javascript
// security.js:225-254
Security.verifyPin = function (pin, stored) {
  var p = String(pin);
  var s = String(stored || '');
  
  // Formato novo: pbkdf2$iters$saltB64$hashB64
  if (s.indexOf('pbkdf2$') === 0) {
    var parts = s.split('$');
    var iterations = parseInt(parts[1], 10);
    var salt = b64ToBytes(parts[2]);
    var expected = b64ToBytes(parts[3]);
    return deriveBits(enc.encode(p), salt, iterations).then(bits => {
      var got = new Uint8Array(bits);
      var diff = got.length ^ expected.length;
      for (var i = 0; i < got.length && i < expected.length; i++) diff |= got[i] ^ expected[i];
      return { ok: diff === 0, needsUpgrade: false };
    });
  }
  
  // Formato legado: hashPin(p) === stored
  var legacyOk = typeof window.hashPin === 'function' && window.hashPin(p) === s;
  return Promise.resolve({ ok: legacyOk, needsUpgrade: legacyOk });
};
```

**Uso no login (`auth.js:308-326`, `login.js:410-434`):**
```javascript
window.Security.verifyPin(pin, user.pinHash).then(result => {
  if (!result.ok) { /* falha */ return; }
  window.Security.clearFailures(username);
  
  // Migração silenciosa se legacy
  var proceed = () => finishLogin(user);
  if (result.needsUpgrade) {
    window.Security.hashPin(pin).then(hash => 
      window.db.users.update(user.id, { pinHash: hash })
    ).then(proceed).catch(proceed); // Best-effort
    return;
  }
  proceed();
});
```

**Lição:** Formato auto-descritivo (`pbkdf2$iters$...`) permite evoluir iterações sem migration de schema. Hash legacy detectado por exclusão (não começa com `pbkdf2$`).

---

## 2026-09-21 [Transactions/Dexie] Validação de Stock Atômica Dentro da Transação

**Problema:** Venda lê stock em memória → usuário confirma → outra venda/ajuste reduz stock → primeira venda grava stock negativo (lost update).

**Solução:** Toda mutação de stock dentro de `db.transaction('rw', ...)` com re-leitura do stock fresco.

```javascript
// pdv.js:1006-1088 — startSale() transação completa
window.db.transaction('rw', 
  window.db.sales, window.db.products, window.db.creditTx, 
  window.db.settings, window.db.registerSessions, window.db.stockMovements, 
  function () {
    return window.db.registerSessions.get(sessionId).then(session => {
      if (!session || session.status !== 'open') throw new Error('Caixa fechou');
      return window.db.settings.get(1).then(s => {
        // ... reserva receiptNumber ...
        return window.db.sales.add(sale).then(saleId => {
          // Revalida stock ATUAL dentro da tx
          var stockUpdates = saleItems.map(i => 
            window.db.products.get(i.productId).then(product => {
              if (!product) throw new Error('Produto removido');
              if (product.stockQuantity < i.qty) throw new Error('Stock insuficiente');
              var newStock = product.stockQuantity - i.qty;
              // Trilha v1.10
              var trail = App.buildStockMovement(i.productId, 'sale', -i.qty, newStock, {...});
              if (trail) window.db.stockMovements.add(trail);
              return window.db.products.update(i.productId, { stockQuantity: newStock, updatedAt: nowIso });
            })
          );
          return Promise.all(stockUpdates).then(() => saveCounter).then(() => sale);
        });
      });
    });
  }
);
```

**Lição:** **Nunca** confie em `product.stockQuantity` lido fora da transação. Sempre `db.products.get(id)` dentro da tx → valida → atualiza. Dexie garante serialização → cada tx vê estado consistente.

---

## 2026-09-21 [Bluetooth/Printing] Watchdogs de Transporte — Evitar Promises Pendentes

**Problema:** Impressora Bluetooth cai no meio da impressão → `bluetoothSerial.write()` Promise nunca resolve → botão trava, recibo perdido silenciosamente.

**Solução:** Wrapper `withTimeout(promise, ms, label)` + retry único em falhas transitórias.

```javascript
// printer.js:52-65
function withTimeout(promise, ms, label) {
  return new Promise((resolve, reject) => {
    var done = false;
    var timer = setTimeout(() => {
      if (done) return;
      done = true;
      reject(new Error('BT_TIMEOUT:' + label));
    }, ms);
    promise.then(
      v => { if (done) return; done = true; clearTimeout(timer); resolve(v); },
      e => { if (done) return; done = true; clearTimeout(timer); reject(e); }
    );
  });
}

// Uso no connect/write
return withTimeout(new Promise((resolve, reject) => {
  window.bluetoothSerial.connect(addr, resolve, err => reject(new Error('BT: ' + err)));
}), CONNECT_TIMEOUT_MS, 'BT_CONNECT');
```

**Retry em `Printer.print()` (`printer.js:420-441`):**
```javascript
return enqueue(async () => {
  try { return await printOnce(printer, text, opts); }
  catch (err) {
    var msg = String(err.message || err);
    // Falhas que exigem ação do usuário — NÃO retry
    if (msg.includes('BT_PERM_DENIED') || msg.startsWith('NO_') || msg.includes('não encontrado')) throw err;
    // Falhas transitórias — 1 retry com nova conexão
    await delay(600);
    return printOnce(printer, text, opts);
  }
});
```

**Códigos de erro traduzidos (`printer.js:447-460`):**
```javascript
function describeError(err) {
  var msg = err.message || String(err);
  if (msg.includes('BT_TIMEOUT:BT_CONNECT')) return 'Impressora não respondeu à ligação (10s). Verifique se está ligada e ao alcance.';
  if (msg.includes('BT_TIMEOUT:BT_WRITE')) return 'Impressora parou a meio da impressão. Verifique papel/bateria e tente de novo.';
  if (msg.includes('BT_TIMEOUT:')) return 'Impressora demorou demais. Tente novamente.';
  if (msg.includes('Falha ao enviar') || msg.includes('Não foi possível ligar')) 
    return 'Ligação falhou após recuperação. Aproxime aparelhos e tente.';
  return msg;
}
```

**Lição:** Todo I/O externo (Bluetooth, USB, File, GPS, Network) precisa: timeout + retry policy + erro acionável. `PrintQueue` (`print-queue.js`) serializa jobs para não entrelaçar bytes.

---

## 2026-09-21 [Offline/Map] Cache de Tiles OSM em IndexedDB com Eviction LRU

**Problema:** Mapa entregas usa tiles OpenStreetMap. Sem cache → offline = mapa vazio. Cache ilimitado → IndexedDB cresce sem fim → Android evicta `MiniPDVDB` (dados de venda!) sob pressão de espaço.

**Solução:** `NexFaturaTilesDB` separado, max 600 tiles (~6-24MB), eviction LRU por índice `at`.

```javascript
// offline-map.js:36, 113-139
var MAX_TILES = 600;

function evictIfNeeded(db) {
  var tx = db.transaction(STORE, 'readwrite');
  var store = tx.objectStore(STORE);
  var countReq = store.count();
  countReq.onsuccess = () => {
    var total = countReq.result;
    if (total <= MAX_TILES) return;
    var excess = total - MAX_TILES;
    var idx = store.index('at'); // índice por timestamp
    var cursorReq = idx.openCursor();
    var deleted = 0;
    cursorReq.onsuccess = e => {
      var cursor = e.target.result;
      if (cursor && deleted < excess) {
        cursor.delete();
        deleted++;
        cursor.continue();
      }
    };
  };
}
```

**TileLayer customizado (`offline-map.js:206-250`):**
```javascript
L.TileLayer.Offline = L.TileLayer.extend({
  createTile: function(coords, done) {
    var tile = document.createElement('img');
    var key = this._tileCoordsToKey(coords);
    tileGet(key).then(blob => {
      if (blob) { setTileImage(tile, blob, done); return; }
      fetch(this.getTileUrl(coords))
        .then(r => r.blob())
        .then(b => { tilePut(key, b); setTileImage(tile, b, done); })
        .catch(() => { tile.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'; done(new Error('offline'), tile); });
    });
    return tile;
  }
});
```

**ObjectURL Revocation (`offline-map.js:189-203`):**
```javascript
function setTileImage(img, blob, done) {
  var url = URL.createObjectURL(blob);
  img.onload = () => { URL.revokeObjectURL(url); done(null, img); };
  img.onerror = () => { URL.revokeObjectURL(url); done(new Error('invalid'), img); };
  img.src = url;
}
```

**Lição:** 
1. **DB separado** para cache — não competir com dados de negócio por quota
2. **Hard limit + LRU** — eviction assíncrono, não bloqueia render
3. **`URL.revokeObjectURL()` obrigatório** — senão leak de memória WebView (acumula em dias de uso)
4. **Persistent storage request** (`navigator.storage.persist()`) — best effort para evitar eviction pelo browser

---

## 2026-09-21 [Deliveries/COD] Dinheiro na Porta — Ciclo Completo com Reconciliação

**Problema:** COD (Cash on Delivery) — entregador cobra na porta. Dinheiro entra no caixa físico, mas caixa pode estar fechado → dinheiro "invisível" no fecho cego.

**Solução:** Estados `codStatus`: `pending` → `collected` (caixa aberto) ou `unreconciled` (caixa fechado) → banner no Caixa para reconciliar.

```javascript
// deliveries.js:1168-1200 — decisão pura/testável
Deliveries.codDecision = function(d) {
  var amount = Number(d && d.codAmount) > 0;
  var status = (d && d.codStatus) || 'none';
  var standalone = !d || !d.saleId; // só encomendas sem venda associada
  if (!standalone || !amount) return { collectible: false, needsCollection: false };
  
  if (status === 'collected') return { collectible: false, needsCollection: false };
  if (status === 'unreconciled') return { collectible: false, needsCollection: true, unreconciled: true };
  return { collectible: true, needsCollection: false }; // pending/none
};
```

**Confirmação entrega com COD (`deliveries.js:959-996`):**
```javascript
function finalize(gps) {
  var deliveryPatch = { status: 'delivered', deliveredAt: iso, deliveredBy: userName, lat: gps?.lat, lng: gps?.lng, signature: pad.isEmpty() ? null : compressSignature(canvasEl) };
  
  var wantsCod = Deliveries.codDecision(d).collectible && d.codStatus !== 'collected';
  if (!wantsCod) {
    return window.db.deliveries.update(d.id, deliveryPatch).then(done);
  }
  
  App.confirm('Cliente pagou COD ' + App.formatKz(d.codAmount) + '?', { confirmText: 'Sim, recebeu' })
    .then(paid => {
      if (!paid) { // Entrega confirmada, dinheiro não recebido → fica pendente
        return window.db.deliveries.update(d.id, Object.assign({ updatedAt: iso }, deliveryPatch))
          .then(() => done('COD não cobrado — regularize depois', 'info'));
      }
      registerCodCollection(d, deliveryPatch).then(codStatus => {
        if (codStatus === 'collected') done('COD ' + App.formatKz(d.codAmount) + ' somado ao caixa');
        else done('Caixa fechado — COD ' + App.formatKz(d.codAmount) + ' por reconciliar', 'warning');
      });
    });
}
```

**Registro COD com sessão viva (`deliveries.js:1202-1280`):**
```javascript
function registerCodCollection(d, deliveryPatch) {
  return App.getOpenSession().then(session => {
    if (!session) { // Caixa fechado → unreconciled
      return window.db.deliveries.update(d.id, Object.assign({ codStatus: 'unreconciled', codCollectedAt: iso, codCollectedBy: userName }, deliveryPatch))
        .then(() => 'unreconciled');
    }
    // Caixa aberto → movimento no caixa + collected
    return window.db.transaction('rw', window.db.deliveries, window.db.registerMovements, window.db.registerSessions, function() {
      return window.db.registerSessions.get(session.id).then(s => {
        if (!s || s.status !== 'open') throw new Error('Caixa fechou entretanto');
        return window.db.registerMovements.add({
          sessionId: s.id, type: 'cod', amount: d.codAmount,
          reason: 'COD entrega #' + d.id + ' — ' + d.customerName,
          userName: userName, createdAt: iso
        }).then(() => window.db.deliveries.update(d.id, Object.assign({ codStatus: 'collected', codCollectedAt: iso, codCollectedBy: userName }, deliveryPatch)))
          .then(() => 'collected');
      });
    });
  });
}
```

**Banner no Caixa (`register.js:176-194`):**
```javascript
function renderCodBanner(deliveries) {
  var total = deliveries.reduce((s, d) => s + (Number(d.codAmount) || 0), 0);
  var box = document.createElement('div');
  box.id = 'register-cod-banner';
  box.innerHTML = '<strong>⚠ COD por reconciliar: ' + App.formatKz(total) + '</strong>' +
    '<div>' + deliveries.length + ' entrega(s) com dinheiro recolhido fora do caixa.</div>';
  var btn = document.createElement('button');
  btn.textContent = 'Reconciliar tudo (' + deliveries.length + ')';
  btn.onclick = () => onReconcileAll(deliveries, btn);
  box.appendChild(btn);
  els.movementsList.parentNode.insertBefore(box, els.movementsList);
}
```

**Lição:** Dinheiro físico **nunca** some — ou entra no caixa (movimento `cod`) ou fica visível como `unreconciled` até alguém reconciliar. Zero silent data loss.

---

## 2026-09-21 [Testing/Node] Testes Puros Fora do Browser — `fake-indexeddb` + Dexie

**Problema:** Lógica de negócio (cálculos, validações, migrações) acoplada ao DOM/Dexie real → testes lentos, flaky, precisam browser.

**Solução:** Extrair lógica pura para módulos testáveis (`pdv-core.js`, `DbUpgrades`, `Security`) + `fake-indexeddb` em Node.

**Exemplo: `tests/pdv-core.test.mjs`**
```javascript
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PdvCore } from '../www/js/pdv-core.js'; // Lógica pura, sem DOM

describe('PdvCore.computeTotals', () => {
  it('clampa percentagem a 100%', () => {
    const r = PdvCore.computeTotals(1000, 0, 150, 'percent');
    assert.equal(r.clampedPercent, 150);
    assert.equal(r.saleDiscount, 1000); // 100% de 1000
    assert.equal(r.total, 0);
  });
  
  it('desconto total nunca excede subtotal', () => {
    const r = PdvCore.computeTotals(500, 100, 500, 'amount'); // linha 100 + venda 500
    assert.equal(r.discount, 500); // clamp to subtotal
    assert.equal(r.total, 0);
  });
});
```

**Exemplo: `tests/db-migrations.test.mjs` com `fake-indexeddb`**
```javascript
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { FakeIndexedDB } from 'fake-indexeddb';
import { DbUpgrades } from '../www/js/db.js'; // Funções puras

describe('DbUpgrades.ensureAdminUser', () => {
  let db;
  beforeEach(() => {
    const fakedb = new FakeIndexedDB();
    global.indexedDB = fakedb;
    global.IDBKeyRange = fakedb.IDBKeyRange;
    // Re-inicializa Dexie com fake DB
    db = new Dexie('TestDB');
    db.version(1).stores({ users: '++id, &username, role, active' });
    return db.open();
  });
  
  it('cria admin se tabela vazia', async () => {
    await DbUpgrades.ensureAdminUser(db);
    const users = await db.users.toArray();
    assert.equal(users.length, 1);
    assert.equal(users[0].username, 'Administrador');
    assert.equal(users[0].role, 'admin');
  });
  
  it('não duplica se admin já existe', async () => {
    await db.users.add({ username: 'Outro', role: 'admin', active: 1 });
    await DbUpgrades.ensureAdminUser(db);
    const users = await db.users.toArray();
    assert.equal(users.length, 1); // Não adicionou segundo
  });
});
```

**Lição:** 
- Lógica pura = testável em Node (rápido, determinístico, CI-friendly)
- `fake-indexeddb` simula IndexedDB API o suficiente para Dexie operações básicas
- Módulos `pdv-core.js`, `DbUpgrades`, `Security` = 0 deps DOM → 100% cobertura viável
- `tests/helpers/mock-factory.mjs` centraliza mocks Cordova/plugins para testes E2E

---

## 2026-09-21 [UI/Performance] `App.createListPager` — Paginação Incremental Simples

**Problema:** Renderizar 1000+ rows de uma vez trava WebView. Botão "Mostrar mais" resolve UX mas não memória (array completo em JS).

**Solução:** `App.createListPager({ pageSize: 50, onMore })` — renderiza fatia, injeta botão "Mostrar mais (X restantes)".

```javascript
// app.js:714-739
App.createListPager = function(opts) {
  opts = opts || {};
  var pageSize = opts.pageSize || 50;
  var shown = pageSize;
  
  return {
    reset: function() { shown = pageSize; },
    paginate: function(filtered, renderSlice, container) {
      var slice = filtered.slice(0, shown);
      renderSlice(slice);
      var old = container.querySelector('.list-load-more');
      if (old) old.remove();
      var remaining = filtered.length - slice.length;
      if (remaining <= 0) return;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-outline btn-block list-load-more';
      btn.textContent = 'Mostrar mais (' + remaining + ' restantes)';
      btn.addEventListener('click', function() {
        shown += pageSize;
        if (typeof opts.onMore === 'function') opts.onMore();
      });
      container.appendChild(btn);
    }
  };
};
```

**Uso em `products.js:19-21, 229-276`:**
```javascript
var productsPager = (window.App && window.App.createListPager)
  ? window.App.createListPager({ pageSize: 50, onMore: function() { renderList(); } })
  : null;

// renderList()
if (productsPager) productsPager.reset(); // Filtro mudou → volta página 1
var filtered = allProducts.filter(...);
// ...
if (productsPager) {
  productsPager.paginate(filtered, renderRows, els.list);
} else {
  renderRows(filtered);
}
```

**Evolução para Virtualização (próximo passo):**
```javascript
// Substituir createListPager por createVirtualList
App.createVirtualList = function(container, items, renderItem, itemHeight) {
  var visibleCount = Math.ceil(container.clientHeight / itemHeight) + 2; // buffer
  var startIdx = 0;
  
  function renderWindow() {
    var endIdx = Math.min(startIdx + visibleCount, items.length);
    var windowItems = items.slice(startIdx, endIdx);
    // Render com position:absolute; top: startIdx * itemHeight
    container.innerHTML = windowItems.map((item, i) => 
      '<div style="position:absolute;top:' + ((startIdx+i)*itemHeight) + 'px;height:' + itemHeight + 'px;width:100%">' + 
      renderItem(item) + '</div>'
    ).join('');
  }
  
  container.addEventListener('scroll', debounce(() => {
    var newStart = Math.floor(container.scrollTop / itemHeight);
    if (newStart !== startIdx) { startIdx = newStart; renderWindow(); }
  }, 50));
  
  renderWindow();
  return { updateItems: newItems => { items = newItems; renderWindow(); } };
};
```

**Lição:** `createListPager` resolve 80% casos com 50 linhas. Virtualização necessária só >1000 itens. Implementar como evolução do mesmo padrão.

---

## 2026-09-21 [Architecture/Modules] Padrão IIFE + `window.Module` — Comunicação Desacoplada

**Problema:** Módulos precisam se comunicar sem imports ES6 (Cordova `file://` não suporta modules nativos em Android < 10).

**Solução:** Cada módulo = IIFE que expõe API em `window.ModuleName`. Boot sequencial em `app.js` garante ordem.

```javascript
// products.js — padrão usado por todos 10 módulos
(function(window) {
  'use strict';
  var Products = {};
  var els = {};
  var allProducts = [];
  // ... estado privado ...
  
  Products.init = function() { /* cacheEls, bindEvents, return refresh() */ };
  Products.onShow = function() { /* refresh() */ };
  
  // ... funções privadas ...
  
  window.Products = Products; // Expor global
})(window);
```

**Boot sequencial (`app.js:1014-1044`):**
```javascript
var modules = [
  { name: 'PDV', fn: window.PDV },
  { name: 'Products', fn: window.Products },
  { name: 'Register', fn: window.Register },
  // ... Customers, Purchases, Deliveries, Reports, Settings, Login, Auth
];

return modules.reduce(function(promiseChain, mod) {
  return promiseChain.then(function() {
    if (!mod.fn || typeof mod.fn.init !== 'function') {
      console.warn('[App] Módulo ' + mod.name + ' não tem init()');
      return;
    }
    console.log('[App] Inicializando:', mod.name);
    var result = mod.fn.init();
    return result && typeof result.then === 'function' ? result : Promise.resolve();
  }).catch(function(err) {
    console.error('[App] Erro em ' + mod.name + ':', err);
    return Promise.resolve(); // Não travar boot — degradação graciosa
  });
}, Promise.resolve());
```

**Comunicação via `window.App` (state) + `window.db` (data):**
```javascript
// pdv.js usa window.App.state.cart, window.App.state.currentUser
// register.js usa window.App.getOpenSession() → window.db.registerSessions
// settings.js usa window.getSettings() → window.db.settings
```

**Lição:** 
- IIFE = escopo privado, sem poluir global, compatível `file://`
- `window.Module` = service locator simples, sem DI framework
- Boot sequencial com `Promise.reduce` = ordem garantida, erros isolados
- `App` = estado global (currentView, currentUser, cart, activeRegisterSession)
- `db` = data layer global (Dexie instance)

---

## 2026-09-21 [Backup/Crypto] Backup Criptografado AES-GCM + PBKDF2 — Formato v2 Auto-detectável

**Problema:** Backup JSON plano expõe dados sensíveis (vendas, clientes, PINs hasheados) se arquivo vazado.

**Solução:** `exportEncryptedBackup(pin)` → AES-GCM 256 + PBKDF2 100k iterações. Import detecta v1/v2 automaticamente.

```javascript
// db.js:359-412 — Export criptografado
async function exportEncryptedBackup(pin) {
  if (!pin || !pin.trim()) throw new Error('PIN obrigatório');
  var backup = await exportBackupData();
  var plaintextChecksum = await computeBackupChecksum(backup); // SHA-256 do plaintext
  var json = JSON.stringify(backup);
  var plaintext = new TextEncoder().encode(json);
  
  var salt = crypto.getRandomValues(new Uint8Array(16));
  var iv = crypto.getRandomValues(new Uint8Array(12)); // GCM 96-bit
  var key = await deriveBackupKey(pin, salt); // PBKDF2 100k
  var ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
  
  return {
    app: 'Mini-PDV Offline',
    backupFormatVersion: 2,
    exportedAt: new Date().toISOString(),
    encrypted: true,
    salt: toB64(salt),
    iv: toB64(iv),
    ciphertext: toB64(ciphertext),
    plaintextChecksum: plaintextChecksum // Verifica integridade APÓS decrypt
  };
}
```

**Import auto-detect (`db.js:414-457`):**
```javascript
async function importBackupData(backup, pin) {
  if (backup.encrypted === true && backup.backupFormatVersion >= 2) {
    // v2 criptografado
    if (!pin) throw new Error('Backup criptografado — PIN do admin necessário');
    var key = await deriveBackupKey(pin, fromB64(backup.salt));
    var plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(backup.iv) }, key, fromB64(backup.ciphertext));
    var parsed = JSON.parse(new TextDecoder().decode(plaintext));
    // Verifica checksum do plaintext
    if (backup.plaintextChecksum) {
      var computed = await computeBackupChecksum(parsed);
      if (computed !== backup.plaintextChecksum) throw new Error('Checksum falhou pós-decrypt');
    }
    return importPlainBackup(parsed);
  }
  // v1 plano (compatibilidade)
  return importPlainBackup(backup);
}
```

**Lição:**
- **Checksum do plaintext ANTES de criptografar** → detecta corrupção pós-decrypt
- **Salt + IV aleatórios por backup** → mesmo PIN = ciphertext diferente (semantic security)
- **PBKDF2 iterações separadas do login** (100k vs 150k) — backup menos frequente, pode ser mais lento
- **Formato v1 mantido** — import detecta `encrypted: true` e pede PIN; v1 plano importa direto

---

## 2026-09-21 [OTA/Updates] Assinatura Ed25519 + SHA-256 — Dupla Validação

**Problema:** Atualização OTA via GitHub Pages — como garantir que APK não foi alterado no CDN ou no trânsito?

**Solução:** Manifesto assinado com Ed25519 (chave privada no build, pública no app) + SHA-256 do APK validado no download.

```javascript
// app.js:358-383 — Verificação Ed25519
async function verifyOTASignature(manifest) {
  if (!manifest.signature) throw new Error('Manifesto sem assinatura');
  var manifestCopy = Object.assign({}, manifest);
  delete manifestCopy.signature;
  var canonical = JSON.stringify(manifestCopy, Object.keys(manifestCopy).sort());
  var data = new TextEncoder().encode(canonical);
  var sigBytes = Uint8Array.from(atob(manifest.signature), c => c.charCodeAt(0));
  var publicKeyRaw = Uint8Array.from(atob(App.updateConfig.otaPublicKey), c => c.charCodeAt(0));
  // SPKI header para Ed25519 raw key
  var spkiHeader = new Uint8Array([0x30,0x2a,0x30,0x05,0x06,0x03,0x2b,0x65,0x70,0x03,0x21,0x00]);
  var spki = new Uint8Array(spkiHeader.length + publicKeyRaw.length);
  spki.set(spkiHeader); spki.set(publicKeyRaw, spkiHeader.length);
  
  var publicKey = await crypto.subtle.importKey('spki', spki.buffer, { name: 'Ed25519' }, false, ['verify']);
  var valid = await crypto.subtle.verify({ name: 'Ed25519' }, publicKey, sigBytes, data);
  if (!valid) throw new Error('Assinatura Ed25519 inválida');
  return true;
}
```

**Download + SHA-256 (`app.js:442-481`):**
```javascript
App.downloadAndInstallUpdate = function(update, overlay) {
  // ...
  fetch(update.downloadUrl).then(r => r.arrayBuffer())
    .then(buffer => sha256Hex(buffer).then(actualHash => {
      if (actualHash.toLowerCase() !== update.sha256.toLowerCase()) 
        throw new Error('Validação SHA-256 falhou — APK corrompido ou alterado');
      return buffer;
    }))
    .then(buffer => writeFileToCordova(...)) // Salva APK
    .then(fileEntry => cordova.plugins.fileOpener2.open(fileEntry.nativeURL, 'application/vnd.android.package-archive'));
};
```

**Manifesto `update.json` (GitHub Pages):**
```json
{
  "versionCode": 11300,
  "version": "1.13.0",
  "downloadUrl": "https://github.com/.../nexfatura-1.13.0.apk",
  "sha256": "a1b2c3d4e5f6...",
  "signature": "base64_ed25519_signature_do_manifesto_sem_campo_signature",
  "changelog": ["Fix X", "Feature Y"],
  "fileSize": "12.3 MB"
}
```

**Geração de assinatura (build script, não no app):**
```bash
# Chave privada Ed25519 (guardada no CI secrets)
# Manifesto SEM campo signature
cat manifest.json | jq 'del(.signature)' | openssl dgst -sha256 -sign private_key.pem | base64
```

**Lição:**
- **Dupla camada**: Ed25519 protege integridade do manifesto (versão, URL, changelog); SHA-256 protege integridade do binário APK
- **Chave pública hardcoded no app** → não pode ser alterada via OTA (bootstrapping trust)
- **Canonical JSON** (chaves ordenadas) → assinatura determinística
- **SPKI header manual** → WebCrypto `importKey('spki')` exige formato X.509 SubjectPublicKeyInfo

---

## 2026-09-21 [i18n] Tradução via `data-i18n` + JSON — Zero Runtime Dependencies

**Problema:** 4 idiomas (pt-AO, en, fr, es) — como traduzir HTML + JS sem library pesada (i18next, etc.)?

**Solução:** Atributos `data-i18n*` no HTML + JSON por idioma + `i18n.translatePage()`.

**HTML (`index.html`):**
```html
<h1 data-i18n="onboarding.slide1.title">Bem-vindo ao NexFatura</h1>
<input data-i18n-placeholder="pdv.search.placeholder" placeholder="Pesquisar...">
<button data-i18n="pdv.view_cart">VER CARRINHO</button>
<select data-i18n="reports.period.today"><option value="today">Hoje</option></select>
```

**JSON (`www/i18n/pt-AO.json`):**
```json
{
  "onboarding.slide1.title": "Bem-vindo ao NexFatura",
  "pdv.search.placeholder": "Pesquisar por nome ou código de barras…",
  "pdv.view_cart": "VER CARRINHO",
  "reports.period.today": "Hoje"
}
```

**Engine (`i18n.js:107-146`):**
```javascript
i18n.translatePage = function(root) {
  var container = root || document;
  var dict = _translations[_currentLang] || {};
  
  // textContent
  container.querySelectorAll('[data-i18n]').forEach(el => {
    var key = el.getAttribute('data-i18n');
    if (key && dict[key]) el.textContent = dict[key];
  });
  
  // innerHTML (para <strong>, etc.)
  container.querySelectorAll('[data-i18n-html]').forEach(el => {
    var key = el.getAttribute('data-i18n-html');
    if (key && dict[key]) el.innerHTML = dict[key];
  });
  
  // placeholder, title, aria-label, value
  ['placeholder','title','aria','value'].forEach(attr => {
    container.querySelectorAll('[data-i18n-' + attr + ']').forEach(el => {
      var key = el.getAttribute('data-i18n-' + attr);
      if (key && dict[key]) el[attr === 'aria' ? 'setAttribute' : attr] = attr === 'aria' ? 'aria-label' : dict[key];
    });
  });
};
```

**Helpers JS (`i18n.js:62-75`):**
```javascript
i18n.t = key => (_translations[_currentLang] || {})[key] || key;
i18n.tf = (key, ...args) => {
  var text = i18n.t(key);
  args.forEach((val, i) => text = text.replace(new RegExp('\\{' + i + '\\}', 'g'), val != null ? String(val) : ''));
  return text;
};
```

**Uso no JS:**
```javascript
App.toast(App.t('products.created'), 'success'); // "Produto criado"
App.toast(App.tf('stock.low_alert', 5), 'warning'); // "Stock baixo: 5 produtos"
```

**Lição:** Zero deps, ~150 linhas, cobre 100% necessidades. `data-i18n-html` permite HTML seguro nas traduções. `tf` suporta interpolação `{0}`, `{1}`.

---

## 2026-09-21 [PDF] Gerador PDF Próprio — WinAnsi (cp1252) para Acentos PT

**Problema:** Gerar relatórios PDF offline, sem library (jsPDF, pdfmake = +200KB). Suportar acentos portugueses.

**Solução:** `pdf.js` — 382 linhas, codificação WinAnsi (cp1252) mapeia acentos PT em 1 byte.

```javascript
// pdf.js:34-57 — Tabela cp1252 high bytes
var CP1252_HIGH = {
  0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85,
  0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A,
  0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92,
  0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97,
  0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C,
  0x017E: 0x9E, 0x0178: 0x9F
  // + Latin-1 direto (160-255) + ASCII (32-126)
};

function encodeWinAnsi(str) {
  var out = new Uint8Array(str.length * 2);
  var n = 0;
  for (var i = 0; i < str.length; i++) {
    var c = str.charCodeAt(i);
    if (c === 10 || c === 13) { out[n++] = c; continue; }
    if (c >= 32 && c <= 126) { out[n++] = c; continue; }
    if (c === 0xA0) { out[n++] = 0x20; continue; }
    if (c >= 160 && c <= 255) { out[n++] = c; continue; }
    if (CP1252_HIGH[c] !== undefined) { out[n++] = CP1252_HIGH[c]; continue; }
    out[n++] = 0x3F; // '?'
  }
  return out.subarray(0, n);
}
```

**API Fluente (`pdf.js:139-377`):**
```javascript
var doc = Pdf.create({
  company: 'NexFatura',
  meta: 'Rua X, Luanda\nNIF: 123456789',
  title: 'Relatório de Vendas',
  subtitle: 'Período: Últimos 7 dias',
  generatedLine: 'Gerado em 21/09/2026 14:30',
  footer: 'NexFatura — Mini-PDV Offline'
});

doc.heading('Resumo');
doc.keyValueGrid([['Vendas', '150'], ['Total', '45.000,00 Kz'], ['Ticket', '300,00 Kz']]);
doc.table({
  cols: [{label:'Produto',w:3},{label:'Qtd',w:1,align:'right'},{label:'Total',w:2,align:'right'}],
  rows: [['Arroz 5kg','50','12.500,00 Kz'],['Óleo 1L','30','8.000,00 Kz']]
});
doc.note('Valores em Kz (AOA)');

var blob = doc.build(); // Promise<Blob> application/pdf
```

**Lição:** 
- WinAnsi (cp1252) = Helvetica nativa do PDF suporta acentos PT sem embed de fonte
- Tabela `W_TABLE` (Helvetica widths/1000) → medição/truncamento preciso para layout
- `escapePdfString()` escapa `()\` para string literal PDF
- xref manual + streams binários → PDF 1.4 válido, abre em qualquer viewer

---

## 2026-09-21 [Currency] `App.parseCurrencyInput` — Robusto para Entrada Livre PT-BR/AO

**Problema:** Usuário digita "1.500,00" ou "1500,00" ou "1500" ou "1,500.00" — parser deve aceitar todos.

**Solução:** `App.parseCurrencyInput()` em `app.js:94-124` — heurística para separadores mil/decimal.

```javascript
App.parseCurrencyInput = function(str) {
  if (typeof str === 'number') return isFinite(str) ? str : 0;
  if (!str) return 0;
  var s = String(str).trim().replace(/[^\d,.-]/g, '');
  if (!s) return 0;
  var hasComma = s.indexOf(',') !== -1;
  var hasDot = s.indexOf('.') !== -1;
  var cleaned;
  
  if (hasComma && hasDot) {
    // Ambos presentes → último é decimal, outro é milhares
    cleaned = s.replace(/\./g, '').replace(/,/g, '.');
  } else if (hasComma) {
    // Só vírgula → pode ser decimal (pt) ou milhares (us)
    var cParts = s.split(',');
    var cLast = cParts.pop();
    // Se última parte tem 3 dígitos e partes anteriores ≤3 → milhares
    // Ex: "1,500" → milhares; "1,50" → decimal
    cleaned = cParts.join('') + '.' + cLast;
  } else if (hasDot) {
    var dParts = s.split('.');
    if (dParts.length > 2) {
      cleaned = dParts.join(''); // Múltiplos pontos = milhares
    } else {
      var intPart = dParts[0];
      var fracPart = dParts[1] || '';
      var leadingZero = intPart.charAt(0) === '0';
      var looksThousands = /^\d{1,3}$/.test(intPart) && fracPart.length === 3 && !leadingZero;
      cleaned = looksThousands ? intPart + fracPart : s; // "1.500" → 1500; "1.50" → 1.50
    }
  } else {
    cleaned = s; // Só dígitos
  }
  var n = parseFloat(cleaned);
  return isNaN(n) ? 0 : Math.max(0, n);
};
```

**Formatação saída (`app.js:86-92`):**
```javascript
App.formatKz = function(value) {
  var n = Number(value) || 0;
  var fixed = n.toFixed(2).replace('.', ','); // Decimal = vírgula
  var parts = fixed.split(',');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.'); // Milhares = ponto
  return parts.join(',') + ' Kz';
};
// 1500.5 → "1.500,50 Kz"
// 1234567.89 → "1.234.567,89 Kz"
```

**Lição:** Heurística cobre 99% casos reais Angola/Brasil. `looksThousands` detecta "1.500" (milhares) vs "1.50" (decimal) pela combinação: parte inteira ≤3 dígitos + parte fracionária 3 dígitos + não começa com 0.

---

## 2026-09-21 [Git/CI] Hooks de Build — Auto-cura + Bundle Obrigatório

**Problema:** 
1. Gradle memory → build falha aleatório (item 1)
2. Esquecer `npm run bundle` antes de `cordova build` → app desatualizado no device

**Solução:** Dois hooks no `config.xml`:

```xml
<platform name="android">
  <!-- Auto-cura gradle memory -->
  <hook type="after_prepare" src="hooks/fix-gradle-memory.js" />
  
  <!-- Bundle obrigatório antes de QUALQUER build -->
  <hook type="before_build" src="hooks/bundle-before-build.js" />
</platform>
```

**`hooks/bundle-before-build.js`:**
```javascript
const { spawnSync } = require('child_process');
const path = require('path');

console.log('[Hook] Iniciando bundle antes do build...');
const rootDir = path.join(__dirname, '..');
const result = spawnSync('npm', ['run', 'bundle'], {
  cwd: rootDir,
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, NODE_ENV: 'production' },
});

if (result.status !== 0) {
  console.error('[Hook] Bundle falhou com código:', result.status);
  process.exit(result.status || 1);
}
console.log('[Hook] Bundle concluído com sucesso!');
```

**Lição:** Hooks Cordova = ponto de extensão poderoso para:
- Validações pré-build (lint, test, bundle)
- Correções pós-prepare (gradle, manifest, resources)
- Automações que desenvolvedor esquece
- `stdio: 'inherit'` → logs visíveis no terminal do build

---

## 2026-09-21 [Error Handling] Log de Erros Persistente — Anel localStorage + Backup IndexedDB

**Problema:** Erros em produção (device do cliente) perdidos — `console.log` some ao fechar app.

**Solução:** `app.js:486-532` — anel 50 entradas em localStorage + sync IndexedDB v1.11.

```javascript
var ERROR_LOG_KEY = 'nexfatura_errorlog';
var ERROR_LOG_MAX = 50;

function pushErrorLog(kind, message, detail) {
  try {
    var entry = {
      at: new Date().toISOString(),
      version: App.updateConfig.version,
      view: App.state.currentView,
      user: App.state.currentUser?.username || null,
      kind: kind,
      message: String(message || '').slice(0, 500),
      detail: detail ? String(detail.stack || detail).slice(0, 1500) : ''
    };
    var log = readErrorLog();
    var last = log[log.length - 1];
    
    // Dedup: mesmo erro < 60s → incrementa count
    if (last && last.kind === entry.kind && last.message === entry.message && 
        new Date(entry.at) - new Date(last.at) < 60000) {
      last.count = (last.count || 1) + 1;
      last.at = entry.at;
    } else {
      log.push(entry);
    }
    while (log.length > ERROR_LOG_MAX) log.shift();
    localStorage.setItem(ERROR_LOG_KEY, JSON.stringify(log));
  } catch (e) { /* logging nunca falha a app */ }
}

// Captura global
window.addEventListener('error', e => pushErrorLog('error', e.message, e.error || e.filename + ':' + e.lineno + ':' + e.colno));
window.addEventListener('unhandledrejection', e => pushErrorLog('promise', e.reason?.message || String(e.reason), e.reason?.stack));

// Export para Settings → Diagnóstico
App.getErrorLog = () => readErrorLog();
App.pushErrorLog = (msg, detail) => pushErrorLog('manual', msg, detail);
App.clearErrorLog = () => { try { localStorage.removeItem(ERROR_LOG_KEY); } catch(e) {} };
```

**Backup IndexedDB (`security.js:66-74`):**
```javascript
function syncToIDB(state) {
  try {
    if (!window.db || !window.db.securityLockouts) return;
    window.db.securityLockouts.put({ id: 'error_log', state: state, updatedAt: Date.now() });
  } catch (_) { }
}
```

**Lição:**
- **Dedup por janela 60s** → evita log flooding (ex: loop de erro em render)
- **Metadados ricos** (version, view, user) → debugging contextualizado
- **Backup IndexedDB** → sobrevive a `localStorage.clear()` do usuário
- **Exportável** via Settings → Diagnóstico → "Exportar registo de erros" (texto legível)

---

## 2026-09-21 [Architecture] Documentação Viva — `ARCHITECTURE.md` como Fonte da Verdade

**Problema:** Conhecimento arquitetural só na cabeça do dev principal — onboarding lento, bus factor 1.

**Solução:** `ARCHITECTURE.md` mantido sincronizado com código — versão, schema, padrões, boot sequence, roadmap.

**Estrutura obrigatória:**
1. **Visão Geral** — Stack, versão, princípios
2. **Padrões de Arquitetura** — 8 padrões numerados com referências de código (linhas)
3. **Fluxo de Arranque** — 15 passos numerados com `app.js` line refs
4. **Mapa de Módulos** — ASCII art + responsabilidades
5. **Padrões de Design Aplicados** — Tabela padrão ↔ onde ↔ benefício
6. **Segurança e Integridade** — 8 itens com referências
7. **Roadmap** — Prioridade, área, descrição, status (✅/🔄/⏳)

**Regra de ouro:** Toda PR que muda arquitetura **deve** atualizar `ARCHITECTURE.md`. CI pode validar (ex: schema version no doc = `package.json` version).

**Lição:** Documentação técnica **perto do código** (mesmo repo) > Wiki/Confluence separada. `ARCHITECTURE.md` virou fonte da verdade para onboarding, code review, planejamento.

---

*Este documento deve crescer a cada sprint. Adicionar entradas seguindo o formato. Referenciar em code reviews: "Ver learnings.md item X".*
---

## 2026-11-08 [Segurança/OTA] Chave privada Ed25519 versionada no git — rotação + purge de histórico

**Problema:** O manifesto OTA é assinado com Ed25519, mas a chave privada (`private-key.pkcs8.b64`)
estava versionada no repo — e o remoto é GitHub. Qualquer pessoa com acesso de leitura poderia
derivar a pública, confirmar o match com `App.updateConfig.otaPublicKey` (app.js:21) e forjar
manifestos de atualização assinados = instalação de APK malicioso via OTA.

**Solução (incident response executado):**
1. **Rodar** — novo par Ed25519 gerado com `scripts/rotate-ota-keys.mjs <pasta-fora-do-repo>`
   (a privada agora vive em `../keys-local/`, nunca no repo).
2. **Publica nova fixada** — atualizar `App.updateConfig.otaPublicKey` em `www/js/app.js`.
3. **Untrack + gitignore** — `git rm --cached` + `.gitignore`: `private-key*.b64`,
   `public-key*.b64`, `keys-local/`, `auth_backup.js`, `*.bak`.
4. **Purge de histórico** — mirror clone + `git filter-repo --force --invert-paths --path <ficheiros>`
   e força-push das duas branches. Depois no repo vivo: fetch remotes, `git reflog expire
   --expire=now --all`, `git gc --prune=now` (necessário repetir após atualizar `origin/*`,
   senão os objetos antigos ficam acessíveis via refs remotas).
5. **Ferramentas novas** — `scripts/ota-sign.mjs assinar|verificar <update.json> [chave]`
   assina/verifica o manifesto com a canonicalização EXATA do app
   (`JSON.stringify(copy, Object.keys(copy).sort())` — o array de chaves ordena a saída).

**Code reutilizável:** importa notar que a verificação do app usa WebCrypto `importKey('spki')`
sobre `SPKI header (12 bytes) + raw 32 bytes`; o `ota-verify-e2e.mjs` replica a lógica para testar
o par em CI sem browser.

**Prevenção:** nunca ficheiro `.b64` de chave com nome de segredo versionável; segredos vão para
GitHub Secrets (`OTA_PRIVATE_KEY`) e para fora da árvore do repo. A chave ANTIGA deixou de ser
válida no momento da rotação — o purge é higiene, não depende para segurança.


---

## 2026-11-08 [Testes/Harness] Shim ESM partilhado; suite 414 pass / 0 fail

**Problema:** app.js foi migrado a ESM (`export function boot()` / `export { App }`)
enquanto os restantes módulos são IIFE. Ambos os loaders de teste rebentavam com
`SyntaxError: Unexpected token 'export'`:
- `tests/helpers/env.mjs` (sandbox vm)
- `tests/helpers/coverage-loader.mjs` (pipeline CJS/require, para V8 coverage)

**Solução:** `tests/helpers/esm-shim.mjs` exporta `stripEsmExports(code)`:
1. Remove `export function/const/class` → declarações normais.
2. `export { A, B as C }` → elimina a linha.
3. Anexa `try { window['X'] = X; } catch (_) {}` para cada export.
- No sandbox vm (env.mjs): corre o código transformado diretamente.
- No coverage-loader (CJS): gravar o código transformado num ficheiro `.cjs`
  em `os.tmpdir()/nexfatura-test-harness/` **com `process.pid` no caminho**.
  Os workers do `node --test` correm em paralelo; escrever o MESMO ficheiro
  a partir de 2 processos causa `SyntaxError: Unexpected end of input`
  (leitura durante escrita) — flaky, difícil de diagnosticar.

**Outras armadilhas apanhadas nesta passagem:**
- `db.js` expõe `window.dbReady` que REJEITA quando um stub Dexie intencionalmente
  falha o `open()` — unhandled rejection mata o suite inteiro no node --test;
  o env.mjs agora anexa `.catch(() => {})` ao `dbReady` após carregar db.js.
- Testes desatualizados vs API real: `OfflineMap.create()` é async (o header do
  módulo documenta `await OfflineMap.create(el)`); a matriz RBAC vive em
  `Auth.ACCESS_BY_ROLE`, não em `Login`; PBKDF2 com salt aleatório NÃO é
  determinístico por design — teste correto: duas `hashPin` do mesmo PIN diferem
  mas ambas verificam com `Security.verifyPin`.
- `escapeHtml` com replace auto-referente (`replace(/&/g,'&')`) apanho. Corrigido
  em app.js/login.js/printer.js — ver o commit 9e5826c.

## 2026-11-08 [Lint] `eslint --fix` corrompeu 9 ficheiros; lint verde a 0 erros

**Problema:** rodar `npm run lint:fix` (global) introduziu parse errors NOVOS em
9 ficheiros `www/js/*.js` (auth, customers, deliveries, pdf, pdv, products,
purchases, register, reports) que o baseline de 5.838 erros NÃO tinha:
- `console.warn('...', missing` sem fechar o parêntese (auth.js) — bloco truncado.
- Template literals partidos ao converter concatenação (rep. do `setInfo` do
  gráfico em reports.js) — backticks/interpolação desequilibrados.

Suspeita: escrita concorrente/incompleta no Windows durante o fix de ~4.6k
erros; não reproduzível de forma determinística — tratar como risco de processo.

**Regras de ouro adoptadas:**
1. NUNCA rodar `lint:fix` global. Aplicar prettier/eslint `--fix` FICHEIRO a
   FICHEIRO, com `node --check` imediatamente a seguir a cada um.
2. Depois de qualquer fix em lote: `node --check` em todo `www/js` + suite de
   testes antes do commit. Um parse error num módulo IIFE mata o boot inteiro
   da app, não só o ficheiro.
3. Prettier CLI (npx prettier --write) para formatação; ESLint para semântica.

**Restauração:** `git checkout HEAD --` para os 8 (HEAD já continha todas as
mudanças funcionais de commits anteriores) + prettier individual + node
--check. reports.js por graft manual (ver entrada [Archaeology]). Suite verde
(414/0) e bundle Rollup confirmaram a integridade final.

**Bónus:** o lint com no-undef como erro expôs bugs latentes reais já
presentes no c61e8f6. Config final: `eqeqeq: 'smart'` (só x == null),
`no-empty` com allowEmptyCatch, `no-var: 'off'` em www/js (1.134 var legados
em IIFEs — não auto-fixáveis; .mjs mantém 'error'); globals novos: screen,
History, getComputedStyle, requestIdleCallback/cancelIdleCallback, File.

## 2026-11-08 [Archaeology] Refactor virtual-list apagou ~700 linhas de reports.js

**Problema:** o commit `023ea45` ("Sprint 2: Virtual List") reescreveu
`renderList` e APAGOU a cauda do ficheiro (openSaleModal, closeSaleModal,
onCancelSale, onReturnSale, renderPaymentBreakdown, renderAbc,
renderDeliveryPerformance, exportações CSV/PDF, gráfico v5) — deixando um
bloco de comentários "...rest of the file remains the same..." no lugar do
código. As chamadas continuavam lá; qualquer acção nos relatórios estourava.
Além disso, 2 typos `document.getElement_byId` rebentavam `cacheEls`.

**Diagnóstico por git archaeology:**
- `git log -S "nomeDaFuncao" -- ficheiro` → últimos commits que tocaram na string.
- Script: `git grep -l "function renderDeliveryPerformance" <hash> --
  www/js/reports.js` sobre TODOS os hashes do log → defs presentes até
  `c61e8f6`, apagadas em `023ea45` (zero defs, só chamadas).

**Recuperação:** graft das linhas 248-1277 de
`git show c61e8f6:www/js/reports.js` antes de `window.Reports = Reports;` +
correção dos typos. Ficheiro final: 1315 linhas, sintaxe OK. (Commit 9da1a7f.)

**Bugs latentes que o lint expôs (já existiam no c61e8f6):**
1. `onCancelSale` usava `userName` (não declarado no âmbito) no
   `buildStockMovement` do storno — a função declara `cancelledBy`. Em strict
   mode → `ReferenceError` ao cancelar venda → reposição de stock
   interrompida a meio da transação. Corrigido para `cancelledBy`.
2. `doExportPdf` usava `sales` sem declarar → `ReferenceError` ao exportar
   PDF → `var sales = filteredSales()`.
3. `settings.js` kiosk: `if (e) e.preventDefault()` dentro do override de
   `History.prototype.pushState` (assinatura `(a, b, c)`) — `e` não existe,
   estourava sempre que bloqueava navegação — removido (só `return`).


## 2026-11-09 — Gate Sprint 2 E2E + bugs de produto apanhados

**Contexto:** gate Sprint 2 = 4 specs E2E (checkout, RBAC, offline, OTA).
A suite completa estava 51/56; os 5 falhados eram 4 auth + navigation 12.

**Bugs de produto reais corrigidos (apanhados pelos E2E):**
1. `products.js:77` typo `get_elementById` → `getElementById` (o modal de
   produto morreria na app real ao guardar/mostrar).
2. `login.js onShow` não restaurava os cartões de papel pós-logout →
   agora chama `showRoleSelection()`.
3. Chip do header (`#header-user-chip`) nunca re-renderizava após login →
   `Auth.renderHeaderChip` exportado e chamado em `completeLogin`.
4. 1.º login com PIN de fábrica nunca forçava troca (o caminho
   legado→PBKDF2 fazia a migração e saltava `isDefaultPinHash`) →
   verificação movida para depois do `ensureHash` (login.js ~l.470-505).
5. **Mojibake cp850 em `www/js/app.js` desde o commit `c61e8f6`**: 123
   runs não-ASCII corrompidos por redirects do PowerShell. Reparados com
   `tools/fix-mojibake.js` (round-trip cp850→UTF-8 validado por U+FFFD;
   acentos legítimos ficam intactos pois falham a validação). O BOM
   `EF BB BF` do início foi restaurado à mão (a conversão de runs virou o
   primeiro byte em `?`). Após reparar: `node --check` + rebundle.
6. **Modal "Alterar PIN Padrão" inatingível**: `.login-screen` tem
   `z-index: 5000` e o `.modal-overlay` genérico 60 → o modal, anexado a
   `document.body`, nascia DEBAIXO do ecrã de login
   (`elementFromPoint` no centro do botão "Continuar" devolvia
   `#login-pin-input` / `.pin-form`). Diag chave: rect+elementFromPoint no
   ponto do alvo. Fix: classe própria `pin-change-overlay`
   (z-index 5100, app.css) + idempotência (`querySelector` reuso) +
   `autocomplete="new-password"` nos inputs do modal.

**Bug de infraestrutura de TESTE (custou horas — anota a assinatura):**
- `page.waitForFunction()` devolve **JSHandle**, não o valor. Comparar o
  handle com string (`outcome === 'modal'`) é SEMPRE false: o ramo do
  modal do `loginAs` nunca corria. Os debugs standalone "verdes"
  passavam porque repetiam os passos na mão sem o gate do outcome.
  Fix: `const outcome = typeof h==='object' ? await h.jsonValue() : h`
  (helpers.js). Sintoma enganador: o TimeoutError aponta para o
  waitForFunction SEGUINTE (dashboard), nunca para a causa real; e o
  página-espião via fill NONE + hash inalterado + teste demorado ~20s.
- `role-card` disabled: `getAttribute('class')` inclui
  `role-card-disabled` → `loginAs` falha cedo com mensagem explícita.

**Schema/schema v7 que os specs têm de respeitar (não o contrário):**
- `stockMovements`: `delta`/`resultingStock`; `refId` NÃO é indexado
  (fica NULL em vendas — o nº de recibo vai em `note`). Para relacionar,
  localizar produto por `where('name').equals(...)` e filtrar
  `stockMovements` por `productId === product.id` + `type === 'sale'`.
- Vendas NÃO gravam `registerMovements` (consolidam só no fecho; código
  `registerSessions.expectedCash` fica null enquanto a sessão está
  aberta).

**Playwright — armadilhas:**
- NUNCA `.modal-overlay .modal-form button[type=submit]` genérico: colide
  com os modais estáticos do index.html (product-form,
  register-movement-form, pdv-scanner/receipt…) → strict violation
  (3 matches). Âncora no overlay que contém o input alvo:
  `page.locator('.modal-overlay').filter({ has: locator('#id-alvo') })`.
- `isVisible()` logo após submissão perde a corrida; esperar estado final
  determinístico (modal aberto OU ecrã escondido) via `waitForFunction`.
- Persistência async (hashPin PBKDF2 150k + `db.users.update`) exige
  confirmar estado real (verifyPin contra o hash gravado) antes de
  continuarem os passos dependentes (logout + login seguinte).
- Durante debug: MutationObserver no body + listeners capture de
  'input'/'submit' num addInitScript dão a verdade da página; o log do
  runner (console.log no código do teste) tem de aparecer no output — se
  não aparecer, é sinal de que o ramo nem correu.
- PowerShell masca UTF-8 em redirect (`>`): SEMPRE `cmd /c "... >
  ficheiro"` para lint/tests/bundle. A corrupção cp850 que o app.js
  apanhou veio daí.

## 2026-11-10 — Redesenho do lock screen; 3 armadilhas CSS/JS latentes

**Contexto:** cadeado no header abria "Sessão Bloqueada" mal desenhada:
overlay transparente (sem fundo/blur), box descentrada/cortada, `img
icon.png` gigante sobre tudo, usuário num `<select>` com label
duplicado, sem saída de emergência.

**Armadilha 1 — var CSS referenciada mas inexistente (silenciosa):**
`--color-surface-elevated` era usada em 2 gradientes (`.lock-box` e o
cartão do `login-screen`, l.1781/2107) mas NUNCA foi definida. Gradiente
com var indefinida → `background-image` INVÁLIDO → fundo fica
transparente, com texto escuro sobre fundo escuro (nem erro, nem
warning no console; o `getComputedStyle().backgroundColor` reporta
`rgba(0,0,0,0)` e o `backgroundImage` nada). Diagnóstico: screenshots
+ ler a lista `:root`. Fix: definir a var nos 3 blocos de tema
(`:root`, `[data-theme]`, `prefers-color-scheme`). Regra geral: GREPAR
toda a def `--var:` antes de confiar numa var do design system.

**Armadilha 2 — `@keyframes` duplicados sombream o global:**
`@keyframes fadeIn` definido 2× (l.169 global e l.1945 no bloco de
lock) — o último vence para TODO o documento, silenciosamente. O
segundo (animava `background`) matava a animação das `.view`. Manter
nomes de keyframes únicos.

**Armadilha 3 — binding de eventos para DOM criado dinamicamente:**
o markup do lock nasce em `ensureLockScreenElements()` no PRIMEIRO
`showLock`; `bindEvents()` corria no `Auth.init`, quando os botões
ainda não existiam → "Desbloquear"/"Terminar sessão" nunca tinham
listener (clique morria sem erro, sem log). Fix: `bindLockEvents()`
idempotente (`lockEventsBound` guard), chamado após
ensure+cacheEls no `showLock`. Sintoma: handler morto SEM exception —
suspeitar primeiro de binding, deps nunca irão aparecer no catch.

**Design do lock final:** `.auth-lock` é o próprio overlay
(fixed/inset-0, flex centrado, rgba(15,23,42,.96) + blur, fade via
`.modal-visible`); badge SVG Lucide inline (tile gradiente); chip de
identidade com avatar de iniciais por papel (violeta/azul/ciano);
botão ghost "Terminar sessão" (hideLock+logout) como saída de
emergência; `lockUser` = snapshot da sessão no bloqueio (nada de
`<select>`). Verificado visualmente (claro+escuro, 412×915) e
funcionalmente (unlock PIN, logout do lock, re-login).

## 2026-11-10 — Reforma flat shadcn; 2 bugs de contraste latentes

**Contexto:** remoção dos gradientes decorativos (9 locais: lock,
login, avatares, CTAs) e dos glows violeta em box-shadow — visual
profissional shadcn/ui (superfícies sólidas, borda zinc, shadow-sm).

**Bug 1 — var de tema para dois propósitos:** `--color-primary` muda
de violet-600 (claro) para violet-400 (escuro) por ser cor de
TEXTO/borda legível. Qualquer FUNDO de botão/tile com `color:#fff`
por cima fica ilegível no escuro. Regra: tokens semânticos de acento
NÃO podem ser dual-purpose. Fix: hexes fixos (violet-600) para
`.btn-primary`/`.btn-danger`/tiles de logo+avatar em `[data-theme]`.
Se surgir terceiro caso, token novo (`--color-primary-solid`).

**Bug 2 — toast usa `--color-header` como fundo + `color:#fff`:** no
tema claro o header é BRANCO → toast branco com texto branco
(invisível). E `.toast-success/error/warning` sobrescreviam o mesmo
fundo. Fix: fundo `--color-secondary` (zinc-900/zinc-700), cor só na
borda esquerda de accent.

**Sobreviveram (funcionais, não decorativos):** grelha 1px do
`.mini-map` (textura offline de tiles em falta) e shimmer do
`.skeleton` (padrão shadcn). Zero gradiente decorativo no CSS.

## 2026-11-11 — Rebranding esmeralda; pesquisas de design aplicadas

**Por que sair do violeta:** pesquisa fintech UX (2025-26) — cores de
confiança = azul/navy; cor de dinheiro/venda = verde/esmeralda. O
violet-600 é o "accio default" das apps indie (vibecoding). Base
neutra zinc mantida; um só acento com significado funcional.

**Token dual-purpose outra vez:** `--color-primary` serve acentos
(texto/bordas, claro no escuro: emerald-400 #34d399) E fundo de CTA
(que precisa contraste com #fff): CTA usa hex fixo + escuro e claro;
tokens de acento continuam mudando por tema.

**Role colors despacho:** com primary em emerald, a cor de
`lojista` (#059669) coincide — ok (consistência de marca), admin
passou a indigo-600 (#4f46e5) e caixista cyan (#0891b2). O fallback
inline em JS (login.js ROLE_META) TAMBÉM precisa da troca: var
CSS + fallback hardcoded vivem em 2 ficheiros (não esquecer o
fallback ao rebranding!).

**Poppins → stack nativo:** 9 refs de font-family + 4 refs a
`--font-heading` (var usada mas NUNCA definida — 2.ª var fantasma
da codebase; a 1.ª foi --color-surface-elevated). Remover
declaração inteira = herda o stack do sistema. Poppins denota
"app de sistema", não usar fontes redondas em CTA/labels.

## 2026-11-11 — Login redesign; a cascata CSS escondeu o fix

**Lição do dia:** ao redesenhar os tiles do login (ícone na cor do
papel sobre tile neutro), os ícones pareciam INVISÍVEIS. O app.css
tinha uma regra TARDIA (`.role-card-icon svg { width:26;
color:#fff }`, l.~3767, de um "polish v1.13") que sobrescrevia a
edição feita no bloco do login (l.~3100-3300). CSS de dois blocos
com o mesmo seletor: a última vence — GREPAR o seletor INTEIRO
ANTES de assumir que a edição no bloco certo basta.

**Probe que revelou:** `getComputedStyle(svg)` → `stroke:
rgb(255,255,255)`, `width: 26px` + inline style correto no
elemento pai = instantâneo diagnóstico "outra regra vence".
Procar `elementFromPoint`/screenshots só DEPOIS disso.

**Outro "tell" de Vibecoding que saiu:** setas de CARACTERE
(String `›`) em vez de SVG — dependem da fonte, não herdam cor do
tema e quebram de escala de ícone. Chevrons Lucide inline 16×16 no
lugar, com o mesmo tratamento de hover (translateX 3px).

## 2026-11-11 — PDV checkout: hierarquia de cor com significado

**Regra de ouro aplicada:** em app de dinheiro, a cor de acento tem
de significar UMA coisa. Esmeralda agora = ação de dinheiro
(vender/finalizar/pagar). Deleção de verde de: chips de categoria
ativas (→ zinc-900 neutro), preço do produto (→ texto), cart-bar
fundo (→ surface + CTA primário). Restam verde apenas nos CTAs,
badge de qty e badges de estado (Aberto).

**2.º caso de cascade override:** `.cart-bar .btn-primary
{ background:#fff; color:primary-dark }` existia quando a barra era
verde (botão "recortado" branco). Ao pintar a barra de branco, a
regra venceu a base `.btn-primary` e o botão virou texto invisível
em branco sobre branco. Lição reforçada: regra composta local
(`.contexto .componente`) é a que sobrevive a mudanças de design —
ou removê-la junto, ou deixá-la explicitamente documentada.

**Hairlines:** 19× `1.5px solid` normalizados a 1px. Bordas "meia-
marcha" (alguns 1px, outros 1.5/2px) são inconsistência silenciosa
que grita amateur; decidir UMA espessura de borda e uma de foco.

**accent-color:** checkbox/radio nativos com `accent-color: var()`
- no dark o checkbox nativo é branco cru (jarring). Cordova WebView
(Chromium >= 93) suporta; transpile não necessário.

## 2026-11-11 — Lista virtual: itens absolutos pedem spacer de altura TOTAL

**Bug:** Products/Customers/Reports/Purchases não mostravam linha
alguma — container com ~10px e `overflow:auto` a clipar tudo. No
dark parecia "parte preta a tapar os produtos".

**Modelo mental errado:** `createVirtualList` usava DOIS spacers
in-flow (top = `startIdx*h`, bottom = `(len-endIdx)*h`) para dar
altura ao container, mas os itens são `position:absolute` (não
contam para a altura). A soma dava `(len - visibleCount)*h` — com
janela cheia, 0. Só funciona se o conteúdo in-flow somar exatamente
`len*h`: UM spacer de altura total, itens absolutos por cima.

**Sinal de debug:** `listRect.h ≈ 10px` com 14 filhos +
`elementFromPoint` a devolver o que está mesmo por baixo. Probe de
geometria (getBoundingClientRect + computed overflow/position) >
adivinhação de CSS.

**Blindagem:** `ensureContainerStyles` agora força `position:relative`
no container — itens absolutos sem ancestral posicionado ancoram
onde não deve (bug silencioso que só aparece noutros layouts).

**itemHeight tem de caber o row:** ao redesenhar os cards de
produto (tile + preço em linha própria + ferramentas sob o stepper),
a linha passou de 72 a 85px e o `itemHeight: 72` da lista virtual
ia SOBREPOR linhas (absolute items são colocados a `i*itemHeight`
fixo). Regra: mudou a anatomia do item → medir `rowHeight` no probe
e sincronizar o itemHeight. Gap CSS entre itens é IRRELEVANTE para
listas virtuais (itens absolutos fora do flow — o espaçamento real
é itemHeight − rowHeight).


## 2026-11-11 — Motor fiscal AGT/SAF-T (AO)

**fake-indexeddb v6 em ESM:** `import FDB from 'fake-indexeddb'` devolve
undefined (não há default útil) — resolver via namespace-or-default
(`FDBNS.default && FDBNS.default.indexedDB ? FDBNS.default : FDBNS`).
Dexie em Node precisa de AMBOS: `globalThis.indexedDB` E
`globalThis.IDBKeyRange` ANTES do primeiro require de Dexie.

**Realms (vm/iframe) quebram instanceof e deepEqual:** `x instanceof
Uint8Array` falha entre realms (duck-typing com
`Object.prototype.toString` resolve); objetos criados no sandbox falham
`assert.deepEqual` contra literais do realm externo — espalhar antes
(`assert.deepEqual({...r}, {...})`).

**Vetores de teste: nunca os escrever de memória.** O «mistério» do
SHA-256 de 56 bytes era isto: metade do digest de memória, metade
alucinada — o primeiro terço coincidia e parecia «bug parcial».
Gerar SEMPRE com `crypto.createHash` e colar.

**Dexie v4 + hooks 'updating':** a diff de mods pode incluir chaves
NÃO alteradas (o objeto é clonado antes de gravar → comparação por
referência marca `lines` como mudança). Guards de imutabilidade
têm de ser whitelist por chave + comparação de CONTEÚDO, não
`keys.length === n`.

**Token de exceção para hooks assíncronas:** `try { db.update() }
finally { token=false }` NÃO funciona — a hook corre na transação,
depois do finally. O token tem de viver até à promessa resolver
(`.finally()` no encadeamento).

**WebCrypto CryptoKey no IndexedDB:** alguns IDB (fake-indexeddb,
WebViews antigas) corrompem a CryptoKey na clonagem — o erro só
rebulta NO SIGN, depois do add ter «passado». Validar o par com
test-sign+verify antes de o confiar; falhou ⇒ fallback JWK.

**Assinatura fora da tx Dexie:** WebCrypto é promise fora do
IndexedDB — dentro de `db.transaction()` aborta a tx. Padrão:
grava `pending-sign` na tx, assina fora com exceção estreita na
hook, completa no boot (`signPendingDocs`).

**Fail-closed nos testes também:** regex de mensagens em português
(`/inválido/`, não `/invalid/`) e índices únicos (`&docKey`) exigem
re-seed com chaves novas entre testes do mesmo db.


## 2026-11-12 — Blindagem da camada de dados (anti-«SQL Injection»)

**Dexie/IndexedDB não tem SQL Injection:** queries são parametrizadas
(chaves comparadas como valores). Os vetores REAIS numa app offline são:
poluição de protótipo via JSON.parse + merge, import de backup hostil
(bulkAdd sem validação) e escrita malformada de qualquer fluxo.

**JSON.parse sozinho não polui — mas cria propriedade própria
__proto__** que sequestra a herança do alvo no primeiro
Object.assign/spread. Defesa: reviver que descarta
__proto__/constructor/prototype (return undefined) mata o vetor na
origem — qualquer merge a jusante fica inofensivo.

**Nos testes, literal JS \`{__proto__: x}\` define o protótipo (não
cria propriedade própria)** — para modelar o vetor use JSON.parse ou
defineProperty. E Object.assign com proto-chave própria troca o
protótipo DO ALVO, não mete propriedade em Object.prototype.

**A BD como última linha de defesa:** hooks creating/updating Dexie
que rejeitam (throw → transação aborta) proto-chaves, NaN/Infinity e
strings acima do teto. Tabela com campo grande legítimo (logo base64)
precisa de teto próprio (settings/printers 3 MB; default 64 KB) —
senão o guard quebra funcionalidade real.

**Import de backup valida ANTES da transação e fail-closed:** uma
linha hostil aborta o import INTEIRO — nunca «importar o que der»
(dados meio-importados são pior que nenhum).


## 2026-11-12 — Release 1.13.0: reparação do pipeline de build Android

**cordova-android 15 gera AAB por defeito em --release** — o fluxo OTA
distribui APKs para sideload (fileOpener2). Fixar sempre
`-- --packageType=apk` (já fixado no script build:android:release).

**Cordova valida config.xml com parser XML estrito (elementtree/sax)**:
sintaxe Gradle com `<<` dentro de <config-file target="build.gradle">
tem de ser `&lt;&lt;`. O erro vem disfarçado ("Parsing config.xml
failed") — reproduzir o parse com a mesma lib do cordova-common para ver
a linha/coluna real.

**Dívida de plugins**: phonegap-plugin-push puxava google-services
(incompatível com Gradle 8 estrito) e bluetoothle duplicava
BLUETOOTH_SCAN no manifest. Antes de remover um plugin, provar que não
há referências no www/ (bluetoothle não era usado; es6-promise-plugin
TINHA de ficar — o socialsharing depende dele).

**Diagnóstico de build Cordova**: o tail do log mostra warnings
(GoogleServicesTask annotations) que NÃO são o erro; procurar
"What went wrong:" e o ficheiro de manifest merger. Ler sempre o
disfarce do erro até à causa real.

**Prova da chave OTA**: derivar SPKI da privada (header 12 bytes +
raw 32) e comparar com a pública fixada no app.js; prova funcional =
assinar blob de teste e verificar com a pública do app. Node:
`crypto.createPublicKey(priv)` (priv.toPublicKey não existe).
---

## 2026-11-13 [Design/i18n] Remoção da «cara de IA» — marca vetorial, roxo extinto, acentos pt-AO

**Contexto:** A app tinha logo gerado por IA (glifo roxo, não-quadrado 332×238), acento índigo (#4f46e5) no papel admin, ring violeta no tema escuro e ~80 strings do `www/i18n/pt-AO.json` SEM acentos (`Definicoes`, `Grafico`, `nao`, `Historico`...). O `data-i18n` substitui o texto do HTML em runtime — por isso o JSON é que manda (o HTML já estava correto).

**Solução (passo a passo):**
1. **Marca em SVG** (`www/img/logo.svg`): quadrado esmeralda #059669 rx=115 + monograma N como path PREENCHIDO (`M140 392 V120 H196 L316 281 V120 H372 V392 H316 L196 231 V392 Z`). Cuidado: desenhar o N com `<path>` de stroke e `linecap=square` cria reentradas feias — usar path fill.
2. **Rasterização**: Playwright (channel msedge) → screenshot 512×512 de HTML com o SVG inline → grava `www/img/icon.png`, `www/img/logo.png`, `res/icon.png`. Sem API de imagem (OPENAI_API_KEY não definido), SVG→screenshot é o pipeline offline.
3. **Roxo extinto**: `--color-admin` índigo→zinc-700 (#3f3f46; dark zinc-400 #a1a1aa), `--ring` dark violeta→emerald rgba(52,211,153,.4), `.lock-user-avatar.role-admin` hardcoded #4f46e5→var(), fallback do `login.js` ROLE_META→#3f3f46.
4. **Header**: `.app-header-logo img` 28×28 + `.app-header-wordmark` «NexFatura» (editar AMBOS os blocos CSS, light ~L155 e dark ~L2657 — o segundo sobrescreve o primeiro).
5. **i18n**: dicionário de word-boundaries (80 substituições, 79 strings) em script Node + 2 fixes diretas (Aparência/Diagnóstico). Falsos positivos a ignorar: Categoria, Mercadoria, Sangria, Galeria (legítimos sem acento).
6. **SW**: bump `CACHE_VERSION` → senão i18n/imagens antigas ficam em cache eterna. Para screenshots de dev, usar `newContext({ serviceWorkers: 'block' })` — o SW antigo serve assets velhos e mascara as edições.
7. **Pills dos relatórios**: `.settings-printers-header` (flex space-between) espremia a linha de pills em 390px — fix: `flex-wrap: wrap` no header + `.tab-pill-row { margin-bottom:0; flex-shrink:0 }` (remover o style inline do HTML).

**Regra do bundle**: `index.html` carrega `dist/app.bundle.js` — edições em `www/js/*.js` só aparecem depois de `npm run bundle` (~40s). CSS/HTML/JSON não precisam.

**Verificação visual**: `http-server www -p 3849` + Playwright msedge com args anti-throttle do playwright.config.js (sem eles o PBKDF2 atrasa e o login não completa). Fluxo replicado do helper E2E: role-card → user-list-item → PIN 1234 + Enter → modal (fill 987654 ×2, submit UMA vez — re-fill durante o PBKDF2 causa corrida) → waitForFunction login-screen hidden.

**Suite**: unit 512/512 ✓ · E2E smoke auth+settings+products ✓ (workers=1).
