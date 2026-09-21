# Análise Completa do NexFatura v1.12.0 — Preparação para Próxima Atualização

**Data:** 2026-09-21  
**Versão Atual:** 1.12.0 (versionCode: 11200)  
**Status:** Análise técnica profunda para planejamento de v1.13+

---

## 📊 Resumo Executivo

O NexFatura é um **PDV offline-first maduro** com arquitetura sólida, testes automatizados, CI/CD funcional e recursos avançados (backup criptografado, OTA assinado, RBAC de 3 níveis, trilha de inventário). O código está **pronto para evolução** — não há bloqueios arquiteturais críticos.

**Pontos fortes:** Clean code, modularidade IIFE, transações atômicas, migrações idempotentes, documentação viva (ARCHITECTURE.md).  
**Riscos principais:** Dívida técnica em CSS/HTML inline, ausência de virtualização para catálogos >1000 itens, iOS não validado, PWA incompleto.

---

## 🏗️ Arquitetura — Avaliação por Camada

| Camada | Status | Observações Críticas |
|--------|--------|---------------------|
| **Framework** | ✅ Cordova 15.x + Android 15 (SDK 36) | Hooks auto-curativos (gradle memory, bundle) funcionando |
| **Banco (IndexedDB/Dexie)** | ✅ Schema v9, migrações v1→v9 idempotentes | `stockMovements` (v7) + `securityLockouts` (v8) + roles estruturados (v9) bem integrados |
| **Offline-First** | ✅ 100% local, backup manual/automático | **Falta:** Sync automático opcional (roadmap P4) |
| **Segurança** | ✅ PBKDF2 150k, AES-GCM backup, Ed25519 OTA, lockout 5/15min | PIN hash legado migra auto no 1º login — bem feito |
| **RBAC** | ✅ 3 papéis (admin/lojista/caixista) + branchId | `Auth.canAccess()` + `Login.canAccess()` duplicados — unificar |
| **Transações Financeiras** | ✅ Dexie `'rw'` atômicas, validação stock em tx, rollback garantido | Padrão ouro implementado consistentemente |
| **Internacionalização** | ✅ 4 línguas, `data-i18n`, `App.t/tf` | Falta: pluralização, RTL, formatação de moeda por locale |
| **Build** | ✅ Rollup + Terser (desabilitado p/ OOM), source maps | Terser desabilitado — investigar `--max-old-space-size` |
| **Testes** | 🟡 Unit (Mocha/c8) + E2E (Playwright) | Cobertura ~60% — gaps em `pdv.js`, `deliveries.js`, `printer.js` |
| **CI/CD** | ✅ GitHub Actions (test, lint, build android) | Build iOS ausente — necessário macOS runner |

---

## 🔴 Críticos (Bloqueiam Release ou Causam Bugs em Produção)

### 1. **Terser Desabilitado no Build de Produção** (`rollup.config.mjs:52`)
```javascript
// Minificação produção - DESABILITADA para evitar OOM
// !isDev && terser({...}),
```
**Impacto:** Bundle ~400KB não minificado → tempo de boot maior, memória WebView pressionada.  
**Solução:** Aumentar heap Node no CI (`NODE_OPTIONS="--max-old-space-size=4096"`) ou usar `esbuild` (mais rápido/leve).

### 2. **Duplicação de Lógica RBAC** 
- `auth.js:53-66` → `ACCESS_BY_ROLE`
- `login.js:610-623` → `ACCESS_BY_ROLE` (cópia idêntica)
- `app.js:799-808` → usa `Login.canAccess()` mas `Auth.canAccess()` existe

**Risco:** Inconsistência futura. **Ação:** Single source of truth em `auth.js`, exportar `window.ACCESS_BY_ROLE`.

### 3. **CSS/HTML Inline Massivo no `index.html`**
- 845+ linhas, estilos inline (`style="..."`), scripts inline no `<head>`
- CSP restritivo (`script-src 'self'`) mas HTML tem `onclick` implícitos via event listeners

**Impacto:** Manutenção difícil, CSP ineffective, bundle não otimizável.  
**Ação:** Extrair para `app.css` + `app.bundle.js` (já existe rollup).

### 4. **Ausência de Virtualização em Listas Grandes**
- `products.js:229` — `renderList()` renderiza TODOS filtrados (pager só no DOM, não na memória)
- `reports.js:218` — `filteredSales()` cria array completo
- `customers.js:150` — mesmo padrão

**Limite prático:** ~500 itens OK, >1000 → jank visível em Android low-end.  
**Solução:** `IntersectionObserver` + renderização sob demanda (já existe `App.createListPager` mas só para "Mostrar mais" botão).

### 5. **iOS Não Validado** (Roadmap P2)
- `config.xml:66` → `deployment-target: 13.0`
- Plugins: `bluetooth-serial` (SPP) **não funciona no iOS** → precisa `cordova-plugin-bluetoothle` ou impressão via AirPrint
- `cordova-plugin-file` paths diferentes (`cdvfile://` vs `file://`)
- WKWebView behaviors diferentes (CSP, localStorage, IndexedDB limits)

---

## 🟡 Importantes (Qualidade, Manutenibilidade, UX)

### 6. **Módulos com Responsabilidades Misturadas**
| Arquivo | Linhas | Problema |
|---------|--------|----------|
| `pdv.js` | 1175+ | Scanner + Cart + Checkout + Receipt + Delivery modal |
| `settings.js` | 1057 | Company + Printers + Backup + Updates + Diagnostics + Theme + i18n + PIN Recovery + Kiosk |
| `deliveries.js` | 1173+ | CRUD + GPS + Map + Signature + WhatsApp + COD logic |

**Princípio violado:** Single Responsibility. **Refatorar:** `pdv-scanner.js`, `pdv-checkout.js`, `settings-backup.js`, `deliveries-cod.js`.

### 7. **Tratamento de Erros Inconsistente**
- Alguns `catch` apenas `console.error` + `App.toast('erro genérico')`
- `pdv.js:1133` vs `register.js:606` — mensagens diferentes para mesmo tipo de falha
- **Falta:** Error boundary global, retry automático com backoff em ops de I/O (Bluetooth, File, GPS)

### 8. **Acessibilidade (WCAG AA) — Roadmap P5**
- `aria-label` presentes mas inconsistentes
- Contraste de cores não validado (tema escuro/claro/sistema)
- Navegação por teclado/Tab order não testada
- Screen reader: `role="listbox"` em login mas sem `aria-activedescendant`

### 9. **PWA / Service Worker Incompleto** (`sw.js` existe mas básico)
- Cache static assets ✅
- **Falta:** Offline fallback para tiles OSM, background sync para backup, push notifications (v5+), install prompt

### 10. **Logs de Debug em Produção**
- `console.log('[PDV]...')`, `console.warn('[Products]...')` espalhados
- **Ação:** Wrapper `App.log(level, module, msg)` → `localStorage` em produção, `console` em dev

---

## 🟢 Melhorias (Nice-to-have, Valor Agregado)

### 11. **Performance Catálogo >1000 Produtos** (Roadmap P1)
- Virtualização (item 4)
- IndexedDB cursor pagination (`db.products.offset(n).limit(50)`) — Dexie suporta
- Debounce search já existe (150ms) — OK
- Image lazy loading para logos de produtos (futuro)

### 12. **Backup/Restore UX**
- `settings.js:701` — modal escolha normal/criptografado ✅
- **Falta:** Agendamento automático com notificação local (cordova-plugin-local-notification)
- Restore: validação prévia de schema version compatível

### 13. **Relatórios Avançados**
- PDF generator próprio (`pdf.js`) — impressionante, zero deps
- **Falta:** Exportação XLSX (SheetJS), gráficos comparativos (YoY, MoM), agendamento automático por e-mail

### 14. **Multi-loja / Filiais** (v1.12 adicionou `branchId` mas UI incompleta)
- `settings.js:273` — selector hardcoded (loja1, loja2, central)
- **Falta:** CRUD de filiais, relatórios consolidados, transferência de stock entre filiais

### 15. **Testes E2E Cobertura Crítica**
| Fluxo | Status | Arquivo |
|-------|--------|---------|
| Login admin → criar usuário → login caixista → venda → fecho caixa | ❌ | - |
| Venda fiado → recebimento parcial → extrato cliente | ❌ | - |
| Compra a prazo → pagar fornecedor → movimento caixa | ❌ | - |
| Entrega COD → cobrança na porta → reconciliação caixa | ❌ | - |
| Backup criptografado → reset app → importar → dados íntegros | ❌ | - |

---

## 📦 Dependências — Auditoria de Segurança e Atualização

### Desatualizadas (package.json)
| Pacote | Atual | Latest | Risco |
|--------|-------|--------|-------|
| `cordova-android` | 15.1.0 | 16.x | Breaking changes prováveis |
| `cordova-plugin-camera` | 7.0.0 | 8.x | Permissões Android 14+ |
| `dexie` | 3.2.7 | 4.x | **Major rewrite** — aguardar estabilidade |
| `@playwright/test` | 1.62.1 | 1.48+ | OK |
| `rollup` | 4.63.0 | 4.24+ | OK |
| `eslint` | 9.39.5 | 9.14+ | OK |

**Ação:** `npm outdated` mensal, testar `cordova-android@16` em branch isolada.

### Vulnerabilidades Conhecidas
- `cordova-plugin-file-opener2` — não atualizado desde 2020, usar `cordova-plugin-file-opener2@4.0.0` (já está)
- `phonegap-plugin-push` — FCM deprecated, migrar para `cordova-plugin-firebase-messaging` se push necessário

---

## 🧪 Testes — Gaps Prioritários

### Unitários (Mocha + c8)
```bash
npm run test:coverage:summary
```
**Metas v1.13:**
- `pdv-core.js` — 100% (já testável, pura)
- `security.js` — 100% (lockout, hash, upgrade)
- `db.js` — `DbUpgrades.*` 100% (fake-indexeddb)
- `printer.js` — `describeError`, `buildReceiptBytes` (mock `window.Printer`)

### E2E (Playwright)
```bash
npm run test:e2e
```
**Cenários obrigatórios v1.13:**
1. **Fluxo completo caixa:** Abrir → 5 vendas (dinheiro, TPA, Express, fiado, misto) → Sangria → Suprimento → Fecho cego → Z-report
2. **Gestão usuários:** Admin cria lojista/caixista → login cada → validar tabs visíveis + ações permitidas
3. **Offline resilience:** Modo avião → 10 vendas → online → backup → restore em device limpo
4. **Update OTA:** Manifest v1.13.0 → download → SHA verify → install prompt

---

## 📋 Checklist de Release v1.13.0

### Pré-requisitos (Hard Gates)
- [ ] Terser habilitado no build produção
- [ ] RBAC centralizado em `auth.js` (remover duplicatas)
- [ ] CSS extraído do `index.html` → `app.css` (Rollup `rollup-plugin-css-only`)
- [ ] Virtualização básica em `products.js` + `reports.js` + `customers.js`
- [ ] iOS build validation (GitHub Actions macOS runner ou local)
- [ ] Testes E2E dos 4 fluxos críticos passando

### Qualidade (Soft Gates)
- [ ] ESLint `max-warnings: 0` (atualmente 500)
- [ ] Prettier format check passing
- [ ] Cobertura unitária ≥ 80% nos módulos core
- [ ] `console.log` removidos/substituídos por `App.log`
- [ ] Documentação `ARCHITECTURE.md` atualizada com mudanças

### Features (Opcional v1.13)
- [ ] PWA: `manifest.json` + `sw.js` offline fallback + install prompt
- [ ] Backup agendado com notificação local
- [ ] Multi-loja CRUD + relatórios consolidados
- [ ] Acessibilidade: contraste, navegação teclado, ARIA labels consistentes

---

## 🎯 Recomendação de Priorização (Próximas 4 Sprints)

| Sprint | Foco | Entregáveis |
|--------|------|-------------|
| **1** | **Build & Arquitetura** | Terser on, RBAC unificado, CSS extraído, ESLint 0 warnings |
| **2** | **Performance & iOS** | Virtualização listas, iOS build + fixes Bluetooth/File, WKWebView quirks |
| **3** | **Qualidade & Testes** | Cobertura ≥80%, 4 fluxos E2E, error boundary global, logs estruturados |
| **4** | **PWA & UX** | SW offline tiles, install prompt, notificações backup, acessibilidade AA |

---

## 📝 Decisões Técnicas Registradas (para `decisions.md`)

| Data | Decisão | Alternativas Consideradas | Racional |
|------|---------|---------------------------|----------|
| 2026-09-21 | Manter Cordova (não migrar Capacitor/Ionic) | Capacitor v6, Ionic 8 | Código base maduro, plugins Cordova funcionando, migração = risco alto sem ganho imediato |
| 2026-09-21 | Dexie 3.x (não upgrade v4 yet) | Dexie 4.0 | v4 reescreve API — aguardar LTS + community feedback |
| 2026-09-21 | Rollup + Terser (não Vite/esbuild) | Vite 5, esbuild | Rollup já configurado, IIFE output necessário para Cordova `file://`, migração = esforço médio |
| 2026-09-21 | RBAC centralizado em `auth.js` | Manter duplicado, CASL library | Simplicidade: `ACCESS_BY_ROLE` object literal atende 100% casos atuais, CASL = overkill |
| 2026-09-21 | Virtualização via IntersectionObserver | `react-window` style, `lit-html` | Zero deps, nativo, funciona no WebView Android 7+ |

---

## 🔗 Arquivos Relacionados no Vault

- `ARCHITECTURE.md` — Documentação arquitetural viva
- `config.xml` — Configuração Cordova, plugins, hooks
- `package.json` — Dependências, scripts, versões
- `rollup.config.mjs` — Build config
- `.github/workflows/ci.yml` — CI pipeline
- `hooks/fix-gradle-memory.js` — Auto-cura build Android
- `hooks/bundle-before-build.js` — Bundle pré-build

---

**Próximo passo:** Criar issues GitHub para cada item [Crítico] e [Importante], atribuir sprints, iniciar Sprint 1.