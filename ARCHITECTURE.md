# NexFatura — Arquitetura do Sistema

## Visão Geral

**NexFatura** (antigo Mini-PDV Offline) é um aplicativo híbrido de Ponto de Venda (PDV) para dispositivos móveis (Android/iOS), construído com **Apache Cordova**. O sistema foi desenhado para operar **100% offline** com sincronização transparente quando a conexão for restaurada.

### Stack Tecnológica

| Camada | Tecnologia | Observações |
|--------|-----------|-------------|
| **Framework** | Apache Cordova (CLI v15.x) | Empacotamento para Android/iOS |
| **Runtime** | JavaScript (ES6+) | Execução no WebView do Cordova |
| **Banco de Dados** | IndexedDB (via [Dexie.js](https://dexie.org/)) | Schema versionado v1→v8 |
| **UI** | HTML5 + CSS3 | Aplicação SPA (Single Page Application) |
| **Build** | Rollup + Terser | Bundle otimizado para produção |
| **Testing** | Mocha + Playwright | Testes unitários e e2e |
| **Internationalização** | JSON + `data-i18n` attributes | 4 línguas suportadas (pt-AO, en, fr, es) |
| **Gráficos** | SVG puro | Nenhuma dependência externa (reports.js) |

### Padrões de Arquitetura

#### 1. **Offline-First (Offline-Only com Backup Local)**
- Todos os dados residem em IndexedDB local (Dexie.js v3.2.7, schema v8)
- **Não há sincronização remota implementada** — o app opera 100% offline
- Backup automático diário + exportação manual (JSON + SHA-256 checksum) para armazenamento externo
- `window.dbReady` pattern garante DB pronto antes de init (migrações idempotentes v1→v8)
- `App.saveOrShareFile` / `App.saveFileSilent` para persistência de backup

#### 2. **Modularidade Separada de Preocupações**
- Cada módulo é um IIFE (Immediately Invoked Function Expression)
- Módulos: `app.js`, `auth.js`, `db.js`, `pdv.js`, `products.js`, `register.js`, `deliveries.js`, `reports.js`, `settings.js`, `i18n.js`
- Comunicação via `window.*` global objects (App, Auth, Products, Register, Deliveries, Reports, Settings)
- Injeção de dependências via `window.db` (IndexedDB) e `window.App` (state/config)

#### 3. **Schema Versionado (Dexie Migrations)**
- 8 versões de schema (v1→v8) com migrações automáticas
- `DbUpgrades.ensureSettingsRow`, `ensureAdminUser`, `backfillMinStock`, `patchMissingSettings`
- Ideempotente: pode rodar N vezes sem duplicar dados
- `window.dbReady` chain: open → ensureSettings → ensureAdminUser → backfillMinStock → patchMissingSettings

#### 4. **Controle de Acesso por Perfil**
- Dois papéis: `admin` / `cashier` (caixista)
- `Auth.ACCESS_BY_ROLE` define vistas permitidas por perfil
- `Auth.applyRoleUI()` esconde/show UI elements baseado no papel
- Navegação `App.navigate()` valida permissões antes de mudar view

#### 5. **Sistema de Transações Financeiras**
- Todas as operações financeiras usam transações DB `'rw'` (readwrite)
- Validação atômica de stock dentro de transação (lost update prevention)
- Rollback automático em caso de falha (Dexie guarantees)
- Auditoria completa: quem operou, quando, qual foi o resultado

#### 6. **Paginação Inteligente**
- `App.createListPager()` (app.js lines 830-863) — botão "Mostrar mais"
- Evita renderização de milhares de nós DOM de uma vez
- Usado em: products, reports, sales lists
- `pageSize: 50` default, incremental loading

#### 7. **Internationalização (i18n)**
- Chaves `data-i18n` no HTML traduzidas via JSON
- `window.i18n.init(lang)` no boot (app.js lines 1096-1101)
- 4 línguas suportadas, português de Angola (pt-AO) como padrão
- `App.t(key)` e `App.tf(key, ...)` helpers no JavaScript

#### 8. **Atualizações Privadas (APK OTA)**
- Manifest JSON hospedado em GitHub Pages
- Validação SHA-256 de downloads
- `App.checkForUpdates()` / `App.downloadAndInstallUpdate()`
- `updateConfig` com `versionCode: 11100` para comparação

---

## Fluxo de Arranque (Boot Sequence)

1. `document.addEventListener('DOMContentLoaded')` → `boot()` (app.js:1150)
2. Crash Reporter initialization (lines 1067-1074)
3. Tab bar event binding (lines 1076-1083)
4. `window.dbReady` promise chain (lines 1085-1147):
   - `DbUpgrades.ensureSettingsRow(db)` — garante linha settings id=1
   - `DbUpgrades.ensureAdminUser(db)` — cria admin se nenhum usuário
   - `DbUpgrades.backfillMinStock(db)` — preenche limiares de stock antigos
   - `DbUpgrades.patchMissingSettings(db)` — preenche campos em falta
5. Aplicar tema salvo `window.Settings.applySavedTheme()` (line 1088)
6. Sincronizar lockout de segurança `window.Security.syncLockoutState()` (line 1092)
7. Inicializar i18n com lingua guardada (lines 1096-1101)
8. `App.refreshRegisterBadge()` — atualizar badge de caixa (line 1103)
9. Módulos init: PDV, Products, Register, Customers, Purchases, Deliveries, Reports, Settings (lines 1106-1115)
10. `initOnboarding()` — tela de boas-vindas se nunca tenha sido vista (line 1118)
11. `window.Auth.init()` — ecrã de bloqueio login (lines 1121-1124)
12. `App.navigate('pdv')` — navegar para view PDV (line 1126)
13. Verificar atualizações se auto-check enabled (lines 1127-1133)
14. Backup automático diario `Settings.runAutoBackupIfNeeded()` após 5s (lines 1135-1140)
15. `hideSplashScreen()` — esconder tela de carregamento (line 1146)

---

## Mapa de Módulos

```
app.js          ← Core: routing, state, utils, offline sync, updates, crash reporting
auth.js         ← Auth: login PIN, role management, permissions, user management
db.js           ← Database: schema v1→v8, migrations, backup/restore, helpers
pdv.js          ← POS: cart, scanner, checkout, payments, receipts, printing
products.js     ← Products: CRUD, stock adjustment, labels, scanner, history
register.js     ← Cashier: open/close register, movements, Z-report, reconciliation
deliveries.js   ← Deliveries: GPS tracking, state transitions, COD, proofs
reports.js      ← Reports: summaries, ABC curve, delivery performance, exports
settings.js     ← Settings: company data, printers, themes, language, backup
i18n.js         ← i18n: translation JSON, DOM translation, language switching
```

---

## Padrões de Design Aplicados

| Padrão | Onde Aplicado | Benefício |
|--------|---------------|-----------|
| **Singleton** | `window.db`, `window.App`, `window.Auth` | Acesso global consistente |
| **Factory** | `window.DbUpgrades`, `window.PdvCore` | Lógica encapsulada, testável |
| **Pub/Sub** | Eventos `online`/`offline` para detecção de conectividade | Comunicação desacoplada |
| **Repository Pattern** | `window.db.{table}.query()` | Abstracted data access |
| **Strategy Pattern** | Múltiplos scanners (nativo → HTML5 → foto) | Fallback graceful |
| **Template Method** | Flow de venda (add→cart→checkout→finalize) | Estrutura fixa, passos variáveis |
| **Observer Pattern** | `window.addEventListener('online')` para sync | Reage a mudanças de estado |

---

## Segurança e Integridade de Dados

1. **Assinatura Ed25519** para atualizações OTA — manifesto assinado com chave privada, verificado no app com chave pública hardcoded (app.js `verifyOTASignature`)
2. **Validação SHA-256** para atualizações OTA — verificação de integridade do APK baixado (app.js lines 423-432)
3. **Hash determinístico de PIN** (FNV-1a / djb2) — não criptografia forte, mas proteção de conveniência (db.js lines 128-137)
4. **Lockout por tentativas falhadas** por username (auth.js lines 207-213)
5. **Transações DB completas** — ou tudo grava, ou nada (IndexedDB atomicity)
6. **Dedup de erros** no log — mesmo erro repetido <60s incrementa count em vez de crescer lista (app.js lines 572-583)
7. **Verificação de integridade de backup** — checksum SHA-256 antes de importar (db.js lines 318-328)
8. **Backup criptografado AES-GCM** — exportação opcional com chave derivada do PIN admin via PBKDF2 100k iterações (db.js `exportEncryptedBackup`, `importBackupData`)

---

## Roadmap de Melhorias Futuras

| Priority | Área | Descrição | Status |
|----------|------|-----------|--------|
| P0 | Testes e2e | Expandir cobertura de testes de extremidade a extremidade | 🔄 Em andamento |
| P1 | Performance catálogo | Virtualização para >1000 produtos | ⏳ Pendente |
| P1 | Assinatura OTA (Ed25519) | Verificação criptográfica de manifesto de atualização | ✅ **Concluído v1.12** |
| P1 | Backup criptografado | AES-GCM + PBKDF2 (PIN admin) para exportação segura | ✅ **Concluído v1.12** |
| P2 | iOS compatibility | Validar features Bluetooth/iOS-specific | ⏳ Pendente |
| P3 | PWA features | Service Worker avançado, push notifications | ⏳ Pendente |
| P4 | API externa | Integração com serviços externos opcionais | ⏳ Pendente |
| P5 | UI/UX refinements | Animações, acessibilidade WCAG AA | ⏳ Pendente |