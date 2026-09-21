# Contexto do Projeto NexFatura — Atualizado 2026-09-21

> Visão geral técnica para onboarding rápido e decisões de arquitetura.
> Atualizar a cada mudança significativa (schema, módulos, dependências, CI).

---

## 📦 Identificação

| Campo | Valor |
|-------|-------|
| **Nome** | NexFatura (antigo Mini-PDV Offline) |
| **Package ID** | `com.minipdv.app` |
| **Versão** | 1.12.0 |
| **Version Code** | 11200 |
| **Framework** | Apache Cordova 15.x |
| **Plataforma Alvo** | Android (SDK 36, minSdk 23) / iOS 13+ (não validado) |
| **Licença** | Apache-2.0 |

---

## 🏗️ Stack Tecnológica

| Camada | Tecnologia | Versão | Observações |
|--------|------------|--------|-------------|
| **Framework** | Apache Cordova | 15.1.0 | Hooks auto-cura (gradle, bundle) |
| **Runtime** | JavaScript ES6+ | — | IIFE modules, `file://` protocol |
| **Banco** | IndexedDB (Dexie.js) | 3.2.7 | Schema v9, migrações v1→v9 idempotentes |
| **Build** | Rollup + Terser | 4.63.0 | Terser desabilitado (OOM) — corrigir v1.13 |
| **Testes** | Mocha + c8 + Playwright | 1.62.1 | Unit + E2E, fake-indexeddb |
| **CI/CD** | GitHub Actions | — | Ubuntu (test/lint/build), macOS pendente |
| **i18n** | JSON + `data-i18n` | — | 4 línguas: pt-AO, en, fr, es |
| **Gráficos** | SVG puro | — | Zero deps (reports.js, pdf.js) |
| **Mapa** | Leaflet local + IndexedDB cache | 1.9.4 | Offline tiles, LRU eviction |

---

## 🗄️ Schema do Banco (Dexie v9)

```javascript
// Tabelas por versão
v1: products, categories, sales, registerSessions, registerMovements
v2: settings, printers
v3: users, customers, creditTx
v4: suppliers, purchases, returns
v5: deliveries
v6: payables
v7: stockMovements
v8: securityLockouts
v9: users (índices role, branchId)
```

**Migrações:** `DbUpgrades.*` em `db.js:223-302` — idempotentes, testáveis em Node.

---

## 🧩 Módulos (11 IIFEs)

| Módulo | Arquivo | Linhas | Responsabilidade Principal |
|--------|---------|--------|---------------------------|
| **App** | `app.js` | 1106 | Core: routing, state, utils, OTA, crash reporting |
| **Auth** | `auth.js` | 708 | RBAC, lock screen, user mgmt (admin) |
| **DB** | `db.js` | 528 | Schema, migrações, backup/restore, crypto |
| **PDV** | `pdv.js` | 1175+ | Frente de caixa: cart, scanner, checkout, receipt |
| **PDV Core** | `pdv-core.js` | 137 | Lógica pura testável (totals, delivery, reminders) |
| **Products** | `products.js` | 1057 | CRUD produtos, stock adj, labels, history |
| **Register** | `register.js` | 734 | Caixa: open/close, sangria, suprimento, Z-report |
| **Customers** | `customers.js` | 591 | Clientes, fiado, extrato, recebimento |
| **Deliveries** | `deliveries.js` | 1173+ | Entregas: GPS, map, signature, COD, WhatsApp |
| **Purchases** | `purchases.js` | 848 | Compras, fornecedores, payables (a prazo) |
| **Reports** | `reports.js` | 1279 | Relatórios, ABC, chart, delivery performance, CSV/PDF |
| **Settings** | `settings.js` | 1057 | Company, printers, backup, updates, theme, i18n, PIN recovery |
| **Security** | `security.js` | 270 | PBKDF2 PIN, lockout, Ed25519 OTA verify |
| **Printer** | `printer.js` | 503 | ESC/POS, Bluetooth/USB, PrintQueue, watchdogs |
| **OfflineMap** | `offline-map.js` | 349 | Leaflet + IndexedDB tile cache |
| **i18n** | `i18n.js` | 174 | Tradução DOM + JS helpers |

---

## 🔐 Segurança Implementada

| Recurso | Implementação | Localização |
|---------|---------------|-------------|
| **PIN Hash** | PBKDF2-SHA256 150k iterações, salt 16B | `security.js:208-217` |
| **Legacy Upgrade** | Auto-migração djb2+FNV → PBKDF2 no 1º login | `security.js:225-254` |
| **Lockout** | 5 tentativas → 15 min bloqueio (por user) | `security.js:139-164` |
| **Backup Crypto** | AES-GCM 256 + PBKDF2 100k (PIN admin) | `db.js:359-412` |
| **OTA Signature** | Ed25519 (manifesto) + SHA-256 (APK) | `app.js:358-383, 442-481` |
| **Error Log** | Anel 50 entradas localStorage + backup IDB | `app.js:486-532` |
| **CSP** | `script-src 'self'`, `connect-src` OTA + OSM tiles | `index.html:8` |

---

## 🎭 RBAC — 3 Papéis + Branch

| Papel | Acesso | Dashboard Padrão |
|-------|--------|------------------|
| **admin** | Todos (pdv, products, register, reports, customers, deliveries, purchases, settings) | settings |
| **lojista** | pdv, products, register, reports, customers, deliveries, purchases | products |
| **caixista** | pdv, customers, deliveries | pdv |

**Matriz:** `ACCESS_BY_ROLE` em `auth.js:53-66` (centralizar v1.13).

---

## 🔄 Fluxo de Boot (15 Passos)

```javascript
// app.js:919-1098 — boot()
1. CrashReporter.init()
2. Tab bar event binding
3. window.dbReady chain:
   3.1 DbUpgrades.ensureSettingsRow()
   3.2 DbUpgrades.ensureAdminUser()
   3.3 DbUpgrades.backfillMinStock()
   3.4 DbUpgrades.patchMissingSettings()
   3.5 DbUpgrades.ensureCategories()
   3.6 DbUpgrades.ensureProducts()
   3.7 DbUpgrades.migrateRolesStructured() // v1.12
4. Settings.applySavedTheme()
5. Security.syncLockoutState()
6. i18n.init(lang)
7. App.refreshRegisterBadge()
8. Módulos init() sequencial (PDV, Products, Register, Customers, Purchases, Deliveries, Reports, Settings, Login, Auth)
9. initOnboarding()
10. Login.showLoginScreen()
11. App.navigate('pdv')
12. Auto-update check (background, 3s)
13. Auto-backup (background, 5s)
14. hideSplashScreen()
15. Safety timeout 15s (fallback login screen)
```

---

## 📱 Plugins Cordova (config.xml + package.json)

| Plugin | Spec | Uso Crítico |
|--------|------|-------------|
| `cordova-plugin-android-permissions` | 1.1.5 | Runtime permissions Android 12+ |
| `cordova-plugin-camera` | 7.0.0 | Scanner nativo (fallback) |
| `cordova-plugin-inappbrowser` | 5.0.0 | WhatsApp deep links, mapas externos |
| `cordova-plugin-bluetooth-serial` | 0.4.7 | Impressoras SPP (Android) — **iOS não suporta** |
| `cordova-plugin-file` | 8.1.3 | Backup/restore armazenamento externo |
| `cordova-plugin-splashscreen` | 6.0.1 | Splash screen configurável |
| `cordova-plugin-x-socialsharing` | 6.0.4 | Share recibos/backups via WhatsApp/e-mail |
| `phonegap-plugin-barcodescanner` | 8.1.0 | Scanner nativo preferencial |
| `cordova-plugin-file-opener2` | 4.0.0 | Abrir APK update, PDFs |
| `cordova-plugin-geolocation` | 5.0.0 | GPS entregas |
| `phonegap-plugin-push` | 2.0.0 | Push notifications (não usado ativamente) |

---

## 🔧 Hooks de Build

| Hook | Tipo | Arquivo | Função |
|------|------|---------|--------|
| `fix-gradle-memory.js` | `after_prepare` | `hooks/` | Repoe `-Xmx1024m` no gradle.properties (máquina 4GB) |
| `bundle-before-build.js` | `before_build` | `hooks/` | Executa `npm run bundle` obrigatório antes de build |

---

## 🧪 Testes

| Tipo | Comando | Cobertura Atual | Meta v1.13 |
|------|---------|-----------------|------------|
| Unit | `npm test` | ~60% | ≥80% core modules |
| Unit + Coverage | `npm run test:coverage` | HTML + JSON relatórios | — |
| E2E | `npm run test:e2e` | 5 specs básicos | 4 fluxos críticos |
| Lint | `npm run lint` | 500 warnings | 0 warnings |
| Format | `npm run format:check` | Prettier | Passing |

**Fluxos Críticos E2E (v1.13 gate):**
1. Caixa completo (abrir → 5 vendas → sangria → fecho cego → Z-report)
2. RBAC cross-role (admin cria → login cada → valida tabs/ações)
3. Offline resilience (modo avião → 10 vendas → backup → restore)
4. OTA update (manifest v1.13 → download → SHA → signature → install)

---

## 📋 Roadmap Priorizado (Próximas 4 Sprints)

| Sprint | Foco | Entregáveis Hard Gates |
|--------|------|------------------------|
| **1** | Build & Arquitetura | Terser on, RBAC unificado, CSS extraído, ESLint 0 |
| **2** | Performance & iOS | Virtualização listas, iOS build + fixes, WKWebView quirks |
| **3** | Qualidade & Testes | Cobertura ≥80%, 4 fluxos E2E, error boundary, logs estruturados |
| **4** | PWA & UX | SW offline tiles, install prompt, notificações backup, a11y AA |

---

## ⚠️ Riscos Conhecidos (Não Resolvidos)

| Risco | Impacto | Mitigação Planejada |
|-------|---------|---------------------|
| **Terser desabilitado** | Bundle 400KB não minificado | Sprint 1: `NODE_OPTIONS="--max-old-space-size=4096"` |
| **iOS não validado** | Bluetooth SPP não funciona, paths diferentes | Sprint 2: macOS runner CI, plugin BLE/AirPrint |
| **Virtualização ausente** | Jank >500 itens | Sprint 1: `IntersectionObserver` nativo |
| **CSS inline no HTML** | CSP inefetivo, manutenção difícil | Sprint 1: `rollup-plugin-css-only` |
| **Duplicação RBAC** | Inconsistência futura | Sprint 1: Centralizar em `auth.js` |
| **Cobertura testes baixa** | Regressões silenciosas | Sprint 3: 4 fluxos E2E + unit ≥80% |

---

## 📁 Arquivos-Chave do Repo

```
app-cordova/
├── config.xml                 # Cordova config, plugins, hooks, permissions
├── package.json               # Deps, scripts, cordova config
├── rollup.config.mjs          # Build config (IIFE, Terser disabled)
├── build.json                 # Keystore release config
├── ARCHITECTURE.md            # Doc arquitetural viva (fonte da verdade)
├── ANALYSIS_REPORT.md         # Análise completa v1.12 → v1.13
├── decisions.md               # Registro decisões técnicas
├── learnings.md               # Bugs resolvidos, padrões reutilizáveis
├── context.md                 # Este arquivo
├── hooks/
│   ├── fix-gradle-memory.js
│   └── bundle-before-build.js
├── www/
│   ├── index.html             # SPA shell (845+ linhas, CSS inline)
│   ├── manifest.json          # PWA manifest
│   ├── sw.js                  # Service Worker básico
│   ├── css/app.css            # Estilos (parcial - muito inline no HTML)
│   ├── js/
│   │   ├── main.mjs           # Entry point Rollup
│   │   ├── app.js             # Core module
│   │   ├── auth.js, login.js  # Auth + Login (RBAC duplicado)
│   │   ├── db.js              # Dexie + migrações + crypto
│   │   ├── pdv.js, pdv-core.js
│   │   ├── products.js
│   │   ├── register.js
│   │   ├── customers.js
│   │   ├── deliveries.js
│   │   ├── purchases.js
│   │   ├── reports.js
│   │   ├── settings.js
│   │   ├── security.js
│   │   ├── printer.js, print-queue.js
│   │   ├── offline-map.js
│   │   ├── i18n.js
│   │   └── pdf.js
│   ├── lib/leaflet/           # Leaflet local (CSS + JS)
│   └── i18n/*.json            # Traduções (pt-AO, en, fr, es)
├── tests/
│   ├── *.test.mjs             # Unit tests (Mocha + fake-indexeddb)
│   ├── coverage/*.test.mjs    # Coverage boosters
│   └── e2e/*.spec.js          # Playwright E2E
└── .github/workflows/
    ├── ci.yml                 # Test + lint + smoke
    └── build.yml              # Android build (release)
```

---

## 🔑 Variáveis de Ambiente / Segredos (CI)

| Secret | Uso | Onde Configurar |
|--------|-----|-----------------|
| `KEYSTORE_BASE64` | Keystore release Android | GitHub Secrets |
| `KEYSTORE_PASSWORD` | Senha keystore | GitHub Secrets |
| `KEY_ALIAS` | Alias chave | GitHub Secrets |
| `KEY_PASSWORD` | Senha chave | GitHub Secrets |
| `OTA_PRIVATE_KEY` | Ed25519 private (assinatura manifesto) | GitHub Secrets / Build local |
| `OTA_PUBLIC_KEY` | Ed25519 public (hardcoded no app) | `app.js:21` |

---

## 📝 Próximas Ações Imediatas (Esta Semana)

1. [ ] Criar issues GitHub para cada item **Crítico** do `ANALYSIS_REPORT.md`
2. [ ] Branch `fix/terser-build` — habilitar Terser com heap increase
3. [ ] Branch `fix/rbac-centralize` — mover `ACCESS_BY_ROLE` para `auth.js` apenas
4. [ ] Branch `fix/css-extract` — adicionar `rollup-plugin-css-only`, mover estilos do HTML
5. [ ] Agendar validação iOS local (macOS) — testar Bluetooth, File, WKWebView
6. [ ] Escrever 4 specs E2E críticos em `tests/e2e/`

---

*Última atualização: 2026-09-21 — Análise completa v1.12.0*
*Próxima revisão: Sprint 1 planning*