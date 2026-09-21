# Sprint 1 — Build & Arquitetura (v1.13.0)

**Objetivo:** Resolver todos os *Hard Gates* do relatório de análise para liberar base sólida para features.

**Duração:** 5 dias úteis (22/09 a 26/09/2026)  
**Branch base:** `main` → `sprint1/build-arch`  
**Definition of Done:** Todos os 6 hard gates passando + CI verde.

---

## 🎯 Hard Gates (Critérios de Aceitação)

| # | Gate | Critério de Sucesso | Validação |
|---|------|---------------------|-----------|
| 1 | **Terser habilitado** | `npm run bundle` gera `app.bundle.js` minificado (<150KB gz) sem OOM | `npm run bundle && ls -lh www/dist/app.bundle.js` |
| 2 | **RBAC centralizado** | `ACCESS_BY_ROLE` só existe em `auth.js`; `login.js` e `app.js` importam | `grep -r "ACCESS_BY_ROLE" www/js/` → só `auth.js` |
| 3 | **CSS extraído** | `index.html` sem `<style>` inline nem `style="..."`; `app.css` gerado no bundle | `grep -c 'style=' www/index.html` = 0 |
| 4 | **Virtualização listas** | `products.js`, `reports.js`, `customers.js` usam `App.createVirtualList` | Scroll 1000+ itens sem jank (manual + E2E) |
| 5 | **iOS validation CI** | Job `build-ios` no `.github/workflows/ci.yml` roda em `macos-latest` | GitHub Actions log verde |
| 6 | **4 Fluxos E2E** | Specs passando: Caixa Completo, RBAC, Offline, OTA | `npm run test:e2e` verde |

---

## 📅 Cronograma Detalhado

### Dia 1 (22/09) — Setup + Terser + RBAC
- [ ] Criar branch `sprint1/build-arch`
- [ ] **Tarefa 1.1:** Corrigir Terser OOM (heap increase + config)
- [ ] **Tarefa 1.2:** Centralizar RBAC em `auth.js`
- [ ] **Tarefa 1.3:** Atualizar `login.js` e `app.js` para usar `Auth.canAccess()`
- [ ] Commit + PR draft

### Dia 2 (23/09) — CSS Extraction + Rollup Config
- [ ] **Tarefa 2.1:** Adicionar `rollup-plugin-css-only`
- [ ] **Tarefa 2.2:** Mover estilos inline do `index.html` → `www/css/app.css`
- [ ] **Tarefa 2.3:** Configurar Rollup para emitir `app.css` + injetar no HTML
- [ ] **Tarefa 2.4:** Remover `style="..."` e `<style>` do `index.html`
- [ ] Commit + PR update

### Dia 3 (24/09) — Virtualização Listas
- [ ] **Tarefa 3.1:** Implementar `App.createVirtualList` em `app.js`
- [ ] **Tarefa 3.2:** Migrar `products.js` → virtualização
- [ ] **Tarefa 3.3:** Migrar `reports.js` → virtualização
- [ ] **Tarefa 3.4:** Migrar `customers.js` → virtualização
- [ ] Testes manuais com 1000+ itens
- [ ] Commit + PR update

### Dia 4 (25/09) — iOS CI + Build Validation
- [ ] **Tarefa 4.1:** Adicionar job `build-ios` no `.github/workflows/ci.yml`
- [ ] **Tarefa 4.2:** Corrigir plugins iOS (Bluetooth LE, File paths, WKWebView)
- [ ] **Tarefa 4.3:** Testar build iOS local (macOS) ou via CI
- [ ] Commit + PR update

### Dia 5 (26/09) — E2E Tests + Polish
- [ ] **Tarefa 5.1:** Escrever spec `caixa-completo.spec.js`
- [ ] **Tarefa 5.2:** Escrever spec `rbac-cross-role.spec.js`
- [ ] **Tarefa 5.3:** Escrever spec `offline-resilience.spec.js`
- [ ] **Tarefa 5.4:** Escrever spec `ota-update.spec.js`
- [ ] **Tarefa 5.5:** Rodar suite completa + CI verde
- [ ] Merge para `main` + tag `v1.13.0-rc1`

---

## 🔧 Detalhamento Técnico por Tarefa

---

### Tarefa 1.1 — Terser Habilitado (Fix OOM)

**Problema:** `rollup.config.mjs:52` tem Terser comentado por OOM em CI (Ubuntu 7GB RAM).

**Solução:**
```javascript
// rollup.config.mjs
// ANTES (comentado):
// !isDev && terser({...}),

// DEPOIS:
!isDev && terser({
  ecma: 2020,
  compress: {
    passes: 2,
    drop_console: true,
    drop_debugger: true,
    pure_funcs: ['console.log', 'console.debug', 'console.warn'],
    module: true,
    toplevel: true,
    unsafe: true,
    unsafe_comps: true,
    unsafe_math: true,
    unsafe_methods: true,
    unsafe_proto: true,
    unsafe_regexp: true,
    unsafe_undefined: true,
  },
  mangle: {
    toplevel: true,
    properties: {
      regex: /^_/
    }
  },
  format: {
    comments: false,
    preamble: banner
  },
  module: true,
  toplevel: true,
}),
```

**CI Fix (`.github/workflows/ci.yml`):**
```yaml
- name: Build production bundle
  run: |
    NODE_OPTIONS="--max-old-space-size=4096" npm run bundle
  env:
    NODE_ENV: production
```

**Validação:**
```bash
npm run bundle
# Deve completar sem "JavaScript heap out of memory"
ls -lh www/dist/app.bundle.js
# Esperado: ~120-150KB (gzipped ~35-45KB)
```

---

### Tarefa 1.2 — RBAC Centralizado em `auth.js`

**Arquivos a alterar:**
1. `www/js/auth.js` — Exportar `ACCESS_BY_ROLE` e `canAccess()` como fonte única
2. `www/js/login.js` — Remover `ACCESS_BY_ROLE` duplicado + `canAccess()` → delegar para `Auth`
3. `www/js/app.js:799` — Usar `Auth.canAccess()` diretamente

**`auth.js` — Adicionar export:**
```javascript
// auth.js:53-66 (existente) + NOVO no final:
window.ACCESS_BY_ROLE = ACCESS_BY_ROLE; // Exportar para compatibilidade
window.Auth.canAccess = Auth.canAccess; // Garantir exposto
```

**`login.js` — Remover duplicata (linhas 610-623) e substituir:**
```javascript
// ANTES: var ACCESS_BY_ROLE = { ... }; Login.canAccess = function(...) { ... }
// DEPOIS:
Login.canAccess = function(viewName) {
  return window.Auth && window.Auth.canAccess ? window.Auth.canAccess(viewName) : false;
};
```

**`app.js:799-808` — Simplificar:**
```javascript
// ANTES: if (window.Login && typeof window.Login.canAccess === 'function') { ... }
// DEPOIS:
if (window.Auth && typeof window.Auth.canAccess === 'function') {
  if (!window.Auth.canAccess(viewName)) { ... }
}
```

---

### Tarefa 2.1-2.4 — CSS Extraction

**Passo 1: Instalar plugin**
```bash
npm install --save-dev rollup-plugin-css-only
```

**Passo 2: `rollup.config.mjs`**
```javascript
import css from 'rollup-plugin-css-only';

export default {
  // ... config existente
  plugins: [
    // ... plugins existentes
    css({
      output: 'www/dist/app.bundle.css',
      styleTag: false, // Não injetar via style tag
    }),
  ],
  // ...
};
```

**Passo 3: Criar `www/css/app.css`**
- Mover TODO CSS do `index.html` (linhas 22-37, 370+, etc.) para este arquivo
- Incluir variáveis CSS (`:root { --color-primary: ... }`)
- Incluir animações, media queries, print styles

**Passo 4: `index.html` — Remover inline**
```html
<!-- ANTES: -->
<style>@keyframes spin { to { transform: rotate(360deg); } }</style>
<div style="position:fixed; top:0; left:0; width:100%; height:100%; background:#0f172a; display:flex; ...">

<!-- DEPOIS: -->
<link rel="stylesheet" href="dist/app.bundle.css">
<div id="app-loading" class="app-loading"> <!-- classes no CSS -->
```

**Passo 5: Injetar CSS no HTML via hook ou script**
- Opção A: Rollup gera `app.bundle.css` + `index.html` referencia `<link rel="stylesheet" href="dist/app.bundle.css">`
- Opção B: `bundle-before-build.js` copia CSS para `www/css/app.css` e HTML usa caminho fixo

---

### Tarefa 3.1-3.4 — Virtualização (`App.createVirtualList`)

**Implementação em `app.js` (após `createListPager`):**
```javascript
App.createVirtualList = function(container, items, renderItem, options) {
  options = options || {};
  var itemHeight = options.itemHeight || 72; // px por row
  var buffer = options.buffer || 5; // itens extras acima/abaixo
  var startIdx = 0;
  var visibleCount = 0;
  var containerHeight = 0;
  var scrollTop = 0;
  var rafId = null;
  var isRendering = false;

  function measure() {
    containerHeight = container.clientHeight;
    visibleCount = Math.ceil(containerHeight / itemHeight) + buffer * 2;
  }

  function renderWindow() {
    if (isRendering) return;
    isRendering = true;
    
    var endIdx = Math.min(startIdx + visibleCount, items.length);
    var windowItems = items.slice(startIdx, endIdx);
    
    // Render com position:absolute para performance
    var html = windowItems.map(function(item, i) {
      var idx = startIdx + i;
      return '<div class="virtual-item" style="position:absolute;top:' + 
        (idx * itemHeight) + 'px;height:' + itemHeight + 'px;width:100%;">' + 
        renderItem(item) + '</div>';
    }).join('');
    
    container.innerHTML = 
      '<div class="virtual-spacer" style="height:' + (startIdx * itemHeight) + 'px;"></div>' +
      html +
      '<div class="virtual-spacer" style="height:' + ((items.length - endIdx) * itemHeight) + 'px;"></div>';
    
    isRendering = false;
  }

  function onScroll() {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(function() {
      scrollTop = container.scrollTop;
      var newStart = Math.max(0, Math.floor(scrollTop / itemHeight) - buffer);
      if (newStart !== startIdx) {
        startIdx = newStart;
        renderWindow();
      }
    });
  }

  function init() {
    measure();
    container.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', function() {
      measure();
      renderWindow();
    });
    renderWindow();
  }

  function update(newItems) {
    items = newItems;
    startIdx = 0;
    container.scrollTop = 0;
    renderWindow();
  }

  function destroy() {
    container.removeEventListener('scroll', onScroll);
    if (rafId) cancelAnimationFrame(rafId);
  }

  init();
  return { update: update, destroy: destroy };
};
```

**Migração em `products.js`:**
```javascript
// ANTES: productsPager = App.createListPager({ pageSize: 50, onMore: renderList })
// DEPOIS:
var virtualList = null;

function renderList() {
  var filtered = allProducts.filter(...);
  if (!virtualList) {
    virtualList = window.App.createVirtualList(els.list, filtered, renderProductRow, { itemHeight: 72 });
  } else {
    virtualList.update(filtered);
  }
}

function renderProductRow(product) {
  // HTML do row (extraído do renderList original)
  var isLow = product.stockQuantity <= (product.minStockThreshold || 0);
  return '<div class="product-row" data-id="' + product.id + '">' +
    '<div class="product-row-main">' +
    '<div class="product-row-name">' + escapeHtml(product.name) + (isLow ? ' <span class="tag-low">Stock baixo</span>' : '') + '</div>' +
    '<div class="product-row-meta">' + escapeHtml(product.barcode || '—') + ' · ' + escapeHtml(product.category || 'Sem categoria') + '</div>' +
    '<div class="product-row-meta">' + App.formatKz(product.price) + '</div>' +
    '</div>' +
    '<div class="product-row-stock-controls">' +
    '<button type="button" class="qty-btn qty-btn-disc" data-action="history" aria-label="Histórico de stock">...</button>' +
    '<button type="button" class="qty-btn qty-btn-disc" data-action="label" aria-label="Imprimir etiquetas">...</button>' +
    '<button type="button" class="qty-btn" data-action="dec">−</button>' +
    '<span class="qty-value">' + product.stockQuantity + '</span>' +
    '<button type="button" class="qty-btn" data-action="inc">+</button>' +
    '</div></div>';
}

// Delegação de eventos (já que rows são recriados)
els.list.addEventListener('click', function(e) {
  var row = e.target.closest('.product-row');
  if (!row) return;
  var productId = Number(row.dataset.id);
  var product = allProducts.find(p => p.id === productId);
  if (!product) return;
  
  if (e.target.matches('[data-action="edit"], .product-row-main')) openModal(product);
  else if (e.target.matches('[data-action="history"]')) showProductHistory(product);
  else if (e.target.matches('[data-action="label"]')) openLabelQtyModal(product);
  else if (e.target.matches('[data-action="dec"]')) adjustStock(productId, -1);
  else if (e.target.matches('[data-action="inc"]')) adjustStock(productId, 1);
});
```

**CSS necessário (`app.css`):**
```css
.virtual-list-container {
  position: relative;
  overflow-y: auto;
  height: 100%; /* ou altura fixa */
}
.virtual-item {
  position: absolute;
  width: 100%;
  box-sizing: border-box;
}
.virtual-spacer {
  pointer-events: none;
}
```

---

### Tarefa 4.1 — iOS CI Job

**`.github/workflows/ci.yml` — Adicionar job:**
```yaml
  build-ios:
    name: Build iOS
    runs-on: macos-latest
    timeout-minutes: 30
    steps:
      - name: Checkout
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: 'npm'

      - name: Install dependencies
        run: npm ci --legacy-peer-deps

      - name: Install CocoaPods
        run: |
          sudo gem install cocoapods
          pod --version

      - name: Build iOS
        run: |
          npm run bundle
          npx cordova prepare ios
          npx cordova build ios --device --release
        env:
          NODE_ENV: production

      - name: Upload iOS artifact
        uses: actions/upload-artifact@v4
        with:
          name: nexfatura-ios
          path: platforms/ios/build/device/*.ipa
          retention-days: 7
```

**Plugins iOS Fixes Necessários:**
| Plugin | Problema iOS | Fix |
|--------|--------------|-----|
| `bluetooth-serial` | SPP não suportado | Adicionar `cordova-plugin-bluetoothle` condicional ou usar AirPrint |
| `file` | `cdvfile://` paths | `App.saveOrShareFile` branch iOS usa `cordova.file.documentsDirectory` |
| `geolocation` | Permissions | `NSLocationWhenInUseUsageDescription` já no config.xml ✅ |
| WKWebView | CSP stricto | Testar `script-src 'self'` + inline event listeners |

---

### Tarefa 5.1-5.4 — 4 Fluxos E2E

**Estrutura base (`tests/e2e/helpers.js` já existe):**
```javascript
// tests/e2e/caixa-completo.spec.js
import { test, expect } from '@playwright/test';
import { login, openRegister, makeSale, closeRegister } from './helpers.js';

test('Caixa Completo: Abrir → 5 vendas → Sangria → Suprimento → Fecho Cego → Z-Report', async ({ page }) => {
  await login(page, 'Administrador', '1234', 'admin');
  
  // 1. Abrir caixa
  await openRegister(page, 5000); // 5.000 Kz float
  
  // 2. 5 vendas (métodos diferentes)
  await makeSale(page, [{name: 'Arroz 5kg', qty: 2}], 'Dinheiro', 15000);
  await makeSale(page, [{name: 'Óleo 1L', qty: 1}], 'Multicaixa (TPA)');
  await makeSale(page, [{name: 'Açúcar 1kg', qty: 3}], 'Express / Transferência');
  await makeSale(page, [{name: 'Pão', qty: 5}], 'Fiado (Cliente)', null, 'Cliente Teste');
  await makeSale(page, [{name: 'Coca-Cola 500ml', qty: 2}, {name: 'Água 1.5L', qty: 1}], 'Dinheiro', 5000);
  
  // 3. Sangria
  await page.click('#register-sangria-btn');
  await page.fill('#register-movement-amount', '2000');
  await page.fill('#register-movement-reason', 'Troco para loja 2');
  await page.click('#register-movement-form button[type="submit"]');
  
  // 4. Suprimento
  await page.click('#register-suprimento-btn');
  await page.fill('#register-movement-amount', '1000');
  await page.fill('#register-movement-reason', 'Reforço moedas');
  await page.click('#register-movement-form button[type="submit"]');
  
  // 5. Fecho Cego
  await page.click('#register-close-btn');
  await page.fill('#register-close-actual-input', '18500'); // Valor contado
  await page.click('#register-close-confirm-btn');
  
  // 6. Validar Z-Report
  await expect(page.locator('#z-report-content')).toContainText('Fecho de Caixa');
  await expect(page.locator('#z-report-content')).toContainText('5 vendas');
  await expect(page.locator('#z-report-content')).toContainText('Sobra/Quebra');
});
```

---

## 📋 Checklist Diário (Standup)

| Dia | Início | Fim | Blockers | Próximo |
|-----|--------|-----|----------|---------|
| 1 | Branch + Terser + RBAC | | | CSS Extract |
| 2 | CSS Extract + Rollup | | | Virtualização |
| 3 | Virtualização 3 módulos | | | iOS CI |
| 4 | iOS CI + Build Test | | | E2E Specs |
| 5 | 4 E2E Specs + Merge | | | Tag v1.13.0-rc1 |

---

## 🚨 Riscos e Mitigação

| Risco | Probabilidade | Impacto | Mitigação |
|-------|---------------|---------|-----------|
| Terser ainda OOM com heap 4GB | Média | Alto | Fallback: `esbuild` minify-only (`npx esbuild www/dist/app.bundle.js --minify --outfile=www/dist/app.bundle.min.js`) |
| CSS extraction quebra layout | Baixa | Médio | Testar em device real + browser devtools; manter backup do `index.html` original |
| Virtualização quebra delegação eventos | Média | Alto | Usar event delegation no container (já planejado) |
| iOS build falha por plugins | Alta | Alto | Preparar `cordova-plugin-bluetoothle` branch; documentar known issues |
| E2E flaky no CI | Média | Médio | `test.retry(2)` + `await page.waitForLoadState('networkidle')` |

---

## 📦 Entregáveis Finais (Merge para `main`)

1. **`www/dist/app.bundle.js`** minificado (~120KB)
2. **`www/dist/app.bundle.css`** extraído
3. **`www/index.html`** limpo (sem inline styles/scripts)
4. **`www/js/auth.js`** → RBAC centralizado
5. **`www/js/app.js`** → `App.createVirtualList` + `Auth.canAccess()`
6. **`www/js/products|reports|customers.js`** → virtualização
7. **`.github/workflows/ci.yml`** → job `build-ios`
8. **`tests/e2e/*.spec.js`** → 4 fluxos críticos
9. **Tag `v1.13.0-rc1`** + changelog

---

*Criado em 2026-09-22 — Sprint 1 Planning*
*Responsável: Engenheiro Sênior (você)*