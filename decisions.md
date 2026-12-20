# Registro de Decisões Técnicas — NexFatura

> Formato: `[YYYY-MM-DD] Decisão: [assunto]`  
> Cada entrada deve conter: contexto, alternativas, decisão, racional, consequências.

---

## 2026-11-26 Decisão: Desativar bloqueio rígido de root/signature/integridade (hotfix v1.16.1)

**Contexto:** A v1.16.0 bloqueava o uso da aplicação em dispositivos Android normais. Causa raiz identificada no plugin nativo `cordova-plugin-root-detection`: `com.android.vending` (Google Play Store) estava listado como "pacote root" e `FLAG_DEBUGGABLE` era tratado como sinal de root — ambos geravam falsos positivos. Agravante: `app-protection.js` Bloqueava quando `dist/app.bundle.hash` não existia, mas o `rollup.config.mjs` nunca gerava esse arquivo. A assinatura do APK conferia com a keystore (SHA-256 Base64 `MDoq3rw...` = fingerprint real), portanto não era a causa.

**Alternativas consideradas:**
1. Manter bloqueios rígidos e corrigir apenas o plugin Java — insuficiente: `plugins/` está no `.gitignore`, então a correção não seria versionada e se perderia em reinstall.
2. Tornar as verificações *fail-open* no código versionado (JS) e corrigir o plugin local — escolhida.
3. Remover completamente as verificações de segurança — descartada; a detecção continua rodando e registrando auditoria.

**Decisão:** Em `main.mjs`, o bloqueio por root passa a ser opt-in via `localStorage.setItem('nexfatura_root_block','1')`. Em `app-protection.js`, ausência/erro de plugin de assinatura ou de arquivo de hash não bloqueia mais. Corrigido o `RootDetection.java` local (removido Play Store e FLAG_DEBUGGABLE). Adicionado plugin `bundle-hash` ao Rollup para gerar `app.bundle.hash` e restaurar a verificação de integridade nas próximas builds.

**Consequências:**
- ✅ App utilizável em dispositivos normais; assinatura/bundle continuam auditados quando presentes.
- ✅ Correção persiste no código versionado mesmo se `plugins/` for recriado.
- ⚠️ Bloqueio por root pode ser reativado explicitamente se necessário.
- ⚠️ `android-versionCode` precisa ser atualizado junto com a versão (o `bump-versao.ps1` não faz isso sozinho).
- ⚠️ `edit-config` do Cordova exige `file="AndroidManifest.xml"` + `target` com XPath. A forma antiga (`parent` como XPath e `target="android:debuggable"`) quebrava o build com `config file undefined`. Corrigida para um único `<edit-config file="AndroidManifest.xml" target="/manifest/application" mode="merge">`.
- ⚠️ `platforms/android/android.json` guarda um `config_munge` em cache; diretivas removidas do `config.xml` continuam lá e reaparecem no manifest. Foi necessário limpar as entradas órfãs (`undefined`, permissões duplicadas) antes do build.
- ⚠️ `BLUETOOTH`, `BLUETOOTH_ADMIN`, `CAMERA` e a `uses-feature camera` são adicionadas pelos plugins. Declará-las também no `config.xml` gerava `Manifest merger failed` (elementos duplicados). Removidas do config.xml.
- ✅ Criado `hooks/fix-manifest-duplicates.js` (before_prepare) para remover de forma persistente: `uses-feature camera required="true"` do barcodescanner (o ML Kit já declara `required="false"`) e `BLUETOOTH maxSdkVersion="30"` do printer plugin (o bluetooth-serial já declara `BLUETOOTH`). Sem esse hook, um `npm install` / reinstall traria as duplicatas de volta e quebraria o build.
- ✅ Criado `hooks/fix-strings-duplicates.js` (after_prepare): `strings.xml` do barcodescanner trazia `app_name`/`launcher_name`/`activity_name` ("scan-test-app") duplicando `cdv_strings.xml` ("NexFatura") e falhando em `mergeReleaseResources` com Duplicate resources. Removidas as 3 do `strings.xml`.
- ✅ `RootDetection.java`: removido `try/catch (JSONException)` em torno de `JSONArray.put(boolean/String)` — a API atual não lança a checked exception e o javac falhava com "exception JSONException is never thrown". Também adicionado ao hook de correção persistente.

---

## 2026-11-26 Decisão: Impressora térmica funcional + recibo fiscal (v1.17.0)

**Contexto:** A impressora não conectava/imprimia na v1.16.1. Causas: `printer.js` chamava `discoverUnpairedDevices` (método inexistente — o correto é `discoverUnpaired`), e `printer-escpos.js` chamava `printText`/`printQRCode`/`printBarcode` com assinaturas inventadas (o plugin real expõe `print(success, error, str)`, `printPOSCommand(success, error, hex)` e `connect(success, error, name)`). Além disso, os documentos fiscais AGT nunca eram impressos.

**Alternativas consideradas:**
1. Só corrigir `printer.js` — deixaria a impressora ESC/POS dedicada quebrada e sem QR fiscal.
2. Reescrever `printer-escpos.js` para a API real + integrar recibo fiscal no PDV e na UI fiscal — escolhida.
3. Trocar de plugin de impressora — descartada (plugin TruewindIT já instalado e funcional).

**Decisão:** `printer.js` usa `discoverUnpaired`. `printer-escpos.js` reescrito com a API real do `BTPrinter`, com geração de QR (GS ( k) e CODE128 (GS k) em hex via `printPOSCommand`. `Printer.print` delega impressoras `transport === 'escpos-bluetooth'` ao `EscposPrinter`. O recibo do PDV passa a incluir n.º do documento fiscal, NIF, IVA e hash AGT (aguardando a emissão assíncrona da FT); a UI «Documentos Fiscais» ganha botão «Imprimir documento». Plugin declarado no `config.xml`. `productVersion` do SAF-T sincronizado com a versão do app.

**Consequências:**
- ✅ Impressora térmica conecta e imprime; descoberta encontra impressoras novas (não apenas emparelhadas).
- ✅ Recibo impresso é também um documento fiscal identificável.
- ⚠️ A impressão é leitura — não altera `fiscalDocs` (imutável). `printedAt` não é gravado.
- ⚠️ QR fiscal gerado como comando ESC/POS; impressoras sem suporte a QR podem ignorá-lo.

---

## 2026-11-27 Decisão: Hotfix v1.17.1 — eliminar bloqueios de `AppProtection`

**Contexto:** Após publicar a v1.17.0, o usuário reportou "Acesso bloqueado — Ambiente de execução não autorizado". Causa: `verificarAmbiente()` em `app-protection.js` exigia `root.cordova` no instante do `init()`, mas o `main.mjs` chama o init logo após `boot()`, antes do `deviceready` injetar o objeto `cordova` em alguns WebViews. Bloqueava o app legítimo.

**Alternativas consideradas:**
1. Esperar `deviceready` antes do init — tectonicamente correto, mas não cobre outros falsos positivos (hash divergente do re-bundle do hook, keystore trocada).
2. Tornar TODAS as verificações fail-open (auditoria sem travar) — escolhida.

**Decisão:** `verificarAmbiente()`, `verificarIntegridade()`, `verificarAssinaturaAPK()` e o limite de violações passam a apenas registar/logar, sem chamar `bloquearApp()`. Nenhuma verificação de segurança trava mais o uso legítimo.

**Consequências:**
- ✅ App abre em qualquer dispositivo, mesmo antes do deviceready.
- ✅ Auditoria preservada via `logSeguro` e eventos.
- ⚠️ Proteção anti-tamper agora é apenas informativa (decisão consciente: disponibilidade > bloqueio falso).

---

## 2026-11-27 Decisão: NexFatura Control — licenciamento e telemetria (v1.18.0)

**Contexto:** O APK é distribuído livremente e pode ser copiado/instalado sem autorização. O usuário quer controle sobre quem usa, ver negócios ativos por versão e enviar mensagens. O projeto era deliberadamente offline-first, sem backend.

**Alternativas consideradas:**
1. Backend remoto/Serverless — descartado para arranque (custos/contas).
2. Servidor Node local na máquina do administrador — escolhido (sem custos, funciona offline, dados locais).
3. Push real FCM — descartado; polling no heartbeat é suficiente e funciona no Cordova.

**Decisão:** Criado `nexfatura-control/` (Express + sql.js/SQLite em WebAssembly, sem binários nativos): painel web com login, cards de presença, tabela de instalações, gestão de licenças (chaves `NXF-*` assinadas HMAC) e compositor de mensagens com confirmação de entrega. No app: `activation.js` (ID de instalação anónimo + token de ativação; overlay bloqueia até ativar) e `telemetry.js` (heartbeat com agregados de vendas + polling de mensagens via notificação local). CSP atualizada. Nenhum dado pessoal é enviado.

**Consequências:**
- ✅ Controle real de quem usa o APK (sem licença, app não abre).
- ✅ Visibilidade de online/offline, versões e negócios; mensagens individual/coletivo.
- ⚠️ Servidor escuta em 127.0.0.1:8787 por omissão; para aparelhos na rede, configurar IP e proteger com HTTPS.
- ⚠️ Sem licença ativa o app fica bloqueado — é necessário gerar licença no painel antes de usar.

---

## 2026-11-27 Decisão: Sincronização Celular + Desktop (v1.19.0)

**Contexto:** APK e Desktop partilham o mesmo bundle e a mesma licença, mas cada um tinha dados locais isolados (IndexedDB). O backup existente exporta 17 tabelas mas faz `clear()+bulkAdd` (replace) e omite tabelas fiscais/proforma/auditoria.

**Alternativas consideradas:**
1. Reutilizar `importBackupData` com replace — descartado (destrutivo e não faz merge).
2. Sync incremental com carimbo universal por tabela — descartado para já (`updatedAt` não é indexado/fiável em várias tabelas).
3. Snapshot cifrado + merge por chave — escolhido.

**Decisão:** Novo módulo `sync.js` no bundle:
- `licenseId` (do token de ativação) agrupa APK + Desktop como a mesma empresa.
- Snapshot = `exportBackupData()` cifrado com `CryptoNexFatura.encryptObject` (AES-GCM, chave já na RAM após login). Servidor vê só ciphertext.
- Nuvem: `/api/sync/push` e `/api/sync/pull` no `nexfatura-control` (tabelas `sync_snapshots` + `sync_events`, limite 25 MB, manter 5 snapshots por instalação).
- USB: ficheiro `.enc` em `Download/NexFatura/` via ponte Electron (`Desktop.gravarFicheiroSync`/`lerFicheiroSync`/`listarFicheirosSync`) ou transferência no APK.
- Merge: insere só o que falta por chave (`receiptNumber`, `docKey`, `barcode`, `username`...); documentos fiscais **nunca** são alterados (append-only); outras tabelas usam "última alteração ganha" por `updatedAt`/`createdAt`.

**Consequências:**
- ✅ Mesma empresa vê os mesmos dados no celular e no desktop, com ou sem internet.
- ✅ Nenhum dado em claro no servidor; PIN continua a ser a chave de descriptografia.
- ⚠️ Contadores locais (nº de recibo, sequência fiscal) não são coordenados entre dispositivos — colisões são resolvidas por ignorar o registo duplicado.
- ⚠️ Tabelas fiscais/proforma não entram no backup padrão; o snapshot de sync usa `exportBackupData()` (17 tabelas) —documentos fiscais sincronizam só se presentes nesse snapshot.

---

## 2026-11-27 Decisão: Contadores centrais coordenados (v1.20.0)

**Contexto:** Com o sync de dados, celular e desktop da mesma empresa podiam faturar ao mesmo tempo e gerar o mesmo `receiptNumber` / número fiscal (`MPD-YYYYMMDD-NNNN` e `FT AAAA/N`), porque cada dispositivo tinha o seu próprio contador local.

**Alternativas consideradas:**
1. Sincronizar contadores como mais uma tabela do snapshot — descartado (conflito de última escrita não resolve corrida).
2. Prefixo por dispositivo no número — descartado (quebra formato legal e legibilidade).
3. Servidor como autoridade de reserva de blocos — escolhido.

**Decisão:** `nexfatura-control` expõe `POST /api/counters/reserve` (autenticado por `installationId`+licença) que reserva um bloco de N números (padrão 10) por `licenseId + kind + scopeKey`, de forma atómica no event-loop (sql.js síncrono). Tabelas `license_counters` e `counter_reservations`. No app, `sequence.js` guarda o bloco em `localStorage`, consome um número por vez e pede outro quando esgota. `pdv.js` usa o número global (com fallback ao contador local se offline) e `fiscal/sequence.js` consome um número reservado por `prefetch()` (o `nextIn` corre dentro de tx Dexie, sem fetch). `marcarLocal()` evita reutilizar números usados no fallback offline.

**Consequências:**
- ✅ Dois dispositivos da mesma licença nunca recebem o mesmo número, mesmo faturando em simultâneo.
- ✅ Funciona offline (usa bloco em cache; ao voltar online pede bloco novo já avançado).
- ⚠️ O bloco reservado é por dispositivo; se um dispositivo não usar todos os números, há "gap" no servidor (aceitável — melhor gap que duplicado).
- ⚠️ `scopeKey` fiscal é ` série|ano` (ex.: `A|2026`).

---

## 2026-11-27 Decisão: Fatura fiscal em 2 vias com QR + leitor USB no Desktop (v1.21.0)

**Contexto:** A impressão fiscal já trazia nº/NIF/IVA/hash, mas faltava QR AGT, via empresa, e a impressão no desktop strippingava ESC/POS (shimconvertia bytes em texto). O leitor no desktop dependia apenas do modo teclado (foco).

**Decisão:**
- `qr.js` (novo, sem dependências): gera QR byte-mode (correção M, versões 1..10) como matriz e SVG dataURL. Payload = `NEXFATURA|docNo|hash16|NIF|total`.
- `fiscal-ui.js`: `buildFiscalDocText(doc, settings, via)` acrescenta via cliente/empresa, série/ano, taxa por linha, assinatura/keyId e payload QR. `printFiscalDoc` imprime **2 vias** (cliente + empresa). No desktop usa `Desktop.imprimir(html)` com QR em imagem; no APK usa `Printer.print` + `EscposPrinter.printQr` (QR nativo ESC/POS).
- Gate `escposEnabled` removido (a seleção da impressora ESC/POS já é autorização explícita).
- `scanner-mlkit.js`: corrigido o nome do plugin para `cordova.plugins.mlkit.barcodeScanner` (o real, conforme plugin.xml) — antes era código morto.
- Desktop: `node-hid` instalado e integrado em `electron/main.js` — enumera leitores HID, abre o primeiro, lê códigos terminados em Enter e envia `nexfatura:barcode` ao renderer via IPC. `cordova-shim.js` propaga `nexfatura:hid-barcode`; `pdv.js` escuta e adiciona ao carrinho.
- Reimpressão pós-restart recupera `fiscalDoc` da BD por `sourceRef.saleId`; WhatsApp passa o mesmo doc.

**Consequências:**
- ✅ Fatura completa impressa (cliente + empresa) com QR nos dois plataformas.
- ✅ Leitor USB HID no desktop funciona sem depender de foco/campo.
- ⚠️ QR gerado em JS puro (versões até 10) — payloads muito longos podem exceder a capacidade; o payload fiscal é curto (~70 chars).
- ⚠️ `node-hid` é dependência nativa; o instalador inclui o binário pré-compilado.

---

## 2026-11-29 Decisão: Manter sessão após update + notificações personalizadas (v1.21.4)

**Contexto:** Após o auto-update do desktop (que fecha/reabre o app) e após imports com `location.reload()`, o utilizador voltava ao ecrã de login. Além disso, as notificações do Windows apareciam como `electron.app.NexFatura`.

**Correções:**
- `crypto.js`: `saveSessionKey()` guarda a chave AES derivada em `sessionStorage` (vive só nesta sessão; nunca vai ao servidor/localStorage). Chave passou a `extractable: true` para permitir isto. `restoreFromSession()` reimporta a chave no boot sem pedir PIN.
- `auth.js`: novo `getSessionPayload()` devolve o payload JWT (sub/username/role/branchId).
- `app.js`: no `boot()`, restaura `App.state.currentUser` a partir do JWT e reidrata o Crypto antes do safety timeout — sem voltar ao login.
- `electron/main.js`: `app.setAppUserModelId('NexFatura.PDV')` e notificação com `appId`/ícone próprios. Botão "Verificar atualizações" usa `Desktop.verificarAtualizacoes()` (autoUpdater do Electron) em vez do OTA de APK; `downloadUpdate` protegido quando não há verificação prévia.
- `preload.js`: expõe `verificarAtualizacoes()` e `descarregarAtualizacao()`.

**Consequências:**
- ✅ Atualizar/importar mantém a conta ativa e a criptografia pronta.
- ✅ Notificações aparecem com identidade "NexFatura".
- ⚠️ A chave AES em `sessionStorage` é apagada ao fechar o app — novo arranque exige PIN (como antes).

---

## 2026-12-01 Decisão: Pagamento Misto + Despesas operacionais (v1.22.0)

**Contexto:** Análise comparativa com ERP Negomil identificou duas dores diárias do lojista: dividir um pagamento entre métodos e registar despesas que não são compras de stock (renda, salários, luz, água).

**Decisão:**
- **Pagamento misto**: novo valor `"Misto"` no select de pagamento com dois pares método/valor; valida soma = total antes de gravar; `sale.payments` guarda as parcelas (campo opcional, compatível com vendas antigas); débito fiado no pagamento misto é apenas a parcela fiada; recibo imprime as parcelas.
- **Despesas**: nova tabela Dexie v15 `expenses` (+ `expenses.js` + `expenses-ui.js`) com categorias fixas, valor, descrição, método e utilizador; view "Despesas" no submenu com formulário, resumo do mês, total por categoria e histórico removível.
- Não se copiou contabilidade geral PGC, módulos verticais ou dependência de servidor — mantém-se o foco PDV/offline.

**Consequências:**
- ✅ Relatório pode cruzar Vendas − Compras − Despesas = lucro real.
- ✅ Multicaixa já existia como método (`Multicaixa (TPA)`); geração de referência EMIS fica para fase seguinte.
- ⚠️ QR fiscal mantém payload próprio (`docNo+hash+NIF+total`) — não foi encontrada especificação pública AGT.

---

## 2026-12-02 Decisão: Multicaixa local, smoke-test pré-build e 405 no Control (v1.23.0)

**Contexto:** Limpeza de caches Node/Electron (~300 MB libertados), erro 405 no painel e necessidade de testar antes de gerar versões.

**Decisão:**
- **Cache:** `npm cache clean --force` e remoção do cache do Electron (binários já em `node_modules`/instaladores publicados).
- **405 no Control:** middleware `/api` com mapa de métodos aceites devolve **405 + header `Allow`** em JSON quando o método é inválido; fallback `/api/*` devolve 404 JSON (nunca HTML do SPA).
- **Smoke tests:** `scripts/prebuild-smoke.mjs` (APK) e `prebuild-smoke.mjs` (Desktop) verificam ficheiros, módulos no bundle, requires do Electron e servem o bundle em HTTP local antes da build. Ligados via `prebuild:android:release` e `predist`.
- **Multicaixa local:** `multicaixa.js` gera entidade (configurável em Definições, default `12345`) + referência determinística de 9 dígitos (FNV-1a do recibo+total) + valor. Funciona no método principal e em pagamento misto; referência impressa no recibo e estável na reimpressão. Estrutura preparada para trocar por API EMIS.

**Consequências:**
- ✅ Menos versões quebradas: o smoke falha a build antes de consumir minutos no Gradle/electron-builder.
- ✅ Erros HTTP do painel claros e com `Allow`.
- ⚠️ Referência Multicaixa é local (não validada pela EMIS) — serve para controlo interno até integração real.

---

## 2026-12-06 Hotfix v1.25.2 — Erro ao finalizar venda (corrigido)

**Sintoma:** "Erro ao finalizar venda: %1$s" (placeholder i18n não substituído) e depois "Transaction committed too early".

**Causas (em cadeia):**
1. `i18n.tf` só substituía `{0}/{1}`, mas os JSON usam `%1$s` → mensagem opaca.
2. Hooks Dexie `async` (criptografia) devolviam Promises gravadas como valores → `#<Promise> could not be cloned`.
3. Hook `reading` com `obj=null` → `Cannot read properties of null (reading 'companyName')`.
4. `stockMovements.add(trail)` não aguardado dentro da transação.
5. **Causa final:** `Sequence.next('receipt','')` (fetch ao servidor, v1.20) corria **dentro** da transação Dexie → "Transaction committed too early".

**Correções:**
- `i18n.tf` suporta `%1$s`; hooks Dexie síncronos (`sync-crypto.js`) com defesas null; `trilhaPromise` aguardada; reserva do número global movida para **antes** da transação (`globalSeqPromise.then(...)`).

**Validação:** 10 vendas consecutivas sem erro e todas gravadas; 591 testes passando.

---

## 2026-12-06 Correções de UI: carrinho, stock +/- e temas

**Contexto:** Utilador reportou 3 problemas após as correções de venda.

**Causas e correções:**
1. **Botões do carrinho inatingíveis:** `.sheet-panel` tinha `max-height:88vh` sem `overflow-y`. Com o formulário completo (desconto, pagamento, misto, cliente, entrega, troco, totais, 2 botões) os botões ficavam fora da área. Corrigido: `overflow-y:auto` no painel + `position:sticky` nos botões no fundo.
2. **+/− do stock não funcionava:** dupla causa — (a) `stockMovements.add(trail)` não aguardado na transação (mesmo bug das vendas), corrigido com `trailPromise.then(...)`; (b) a lista é **virtual** (`createVirtualList` usa `innerHTML`) e os listeners ligados em `renderProductRow` eram descartados ao serializar `outerHTML`. Corrigido com **event delegation** no container (`data-product-id` + `data-action`), cobrindo também histórico e etiquetas.
3. **Temas estáticos:** investigação mostrou que `applyTheme` funciona corretamente (`Claro → rgb(244,244,245)`, `Escuro → rgb(9,9,11)`, `Sistema → media query`). O problema era perceção durante transições rápidas; nenhuma alteração de código necessária.

**Validação no browser:** carrinho com scroll e botão sticky visível; stock 4→5 com trilha `delta:1`; temas claro/escuro confirmados por `getComputedStyle`.

---

## 2026-12-06 Tela "Como Funciona" (tour guiado, v1.26)

**Pedido:** Tela de apresentação com animações, áreas, sessões e funcionalidades, dentro do app (APK + Desktop), estilo tour guiado por secções.

**Implementação:**
- `www/js/tour.js` — 7 slides (Offline, PDV, Fiscal AGT, Impressão, Sync, Licença/Painel, Gestão), navegação por botões/pontos, botão final "Começar a usar" → PDV.
- View `#view-tour` no `index.html`; registada em `App.views` e `App.MORE_TAB_VIEWS`; `onShow` chama `Tour.onShow()`.
- `Auth.ACCESS_BY_ROLE`: `tour` adicionado a **todos os papéis** (view informativa).
- CSS em `app.css`: cartão com borda colorida por slide, animações `tour-in`/`tour-pop`/`tour-fade`, `prefers-reduced-motion`, tags legíveis em tema claro/escuro, controlos compactos (`min-height:240px`) para não ficarem atrás da `.tab-bar` fixa.

**Ajustes de layout:** `.app-main` já tem `padding-bottom:96px` para a tab-bar; o `.tour-wrap` foi compactado e a dica escondida no 1.º slide.

**Testes:** 591/591 passando (3 assertions de contagem de views atualizadas). Validação no browser: view `tour`, botão a 488px acima da tab-bar (512px), 7 dots, navegação funcional.

### Refinação visual (pedido do utilizador)
- **Problema reportado:** "cara de IA", marca lateral, emojis — precisava de aspeto profissional/moderno.
- **Decisão:** Só **Motion + ícones SVG (Lucide/ShadCN)**, sem GSAP/Three.js, visual profissional e contido.
- **Motion integrado offline-first:** descarregado de `cdn.jsdelivr.net/npm/motion@12.23.12` (+ `motion-dom`, `motion-utils`) para `www/js/vendor/`, imports relativos resolvidos, incluído no bundle via Rollup → **sem dependência de rede em runtime**. Bundle 514KB.
- `tour.js` reescrito: 7 ícones SVG Lucide (zap, shoppingCart, receipt, printer, refresh, shield, chart), `animate()` + `stagger()` do Motion, fallback CSS. Zero emojis.
- CSS reescrito: cartão ShadCN (superfície zinc, borda, raio, linha de acento esmeralda no topo), ícone em badge quadrado 52px, badges de pontos com check SVG, progresso em segmentos, botões com seta SVG, `prefers-reduced-motion` respeitado.
- **Validação no browser:** `temEmoji:false`, 4 SVGs por slide, botão "Seguinte" visível (480px < tab-bar 512px), navegação 1→2→3 funcional, 591 testes passando.

---

## 2026-12-06 Correção: "Esqueci o PIN" não funcionava

**Sintoma:** botão não abria nada (ou mostrava apenas "contacte o administrador").

**Causa:** `handleForgotPin()` exigia `App.state.currentUser` com `role === 'admin'` — impossível no ecrã de login (ainda não há sessão). O modal do `settings.js` também exigia `currentUser`.

**Decisão (utilizador):** recuperação por **chave NXF**, **apenas administrador**.

**Implementação:**
- `www/js/pin-recovery.js` (novo): gera chave `NXF-XXXX-XXXX-XXXX` no primeiro arranque, guarda em `settings.recoveryKey` (base64) + `localStorage`; `ensure()`, `get()`, `renovar()`, `redefinirPin(chave, novoPin)` com validação e auditoria.
- `db.js`: `DEFAULT_SETTINGS.recoveryKey = null`.
- `login.js`: `handleForgotPin` reescrito — modal com chave NXF + novo PIN + confirmação, sem sessão; perfis não-admin veem mensagem de contacto.
- `settings.js` + `index.html`: botão "Chave de recuperação" em Definições (mostrar, copiar, gerar nova — invalida a anterior).
- `app.js`: `PinRecovery.ensure()` no boot.
- CSS: `.recovery-key-box` mono esmeralda.

**Validação no browser:** chave gerada; modal abriu e redefiniu PIN (4321 válido, 9999 inválido); chave errada rejeitada; login com novo PIN OK; botão Definições mostra a chave; 591 testes passando.

---

## 2026-12-08 Correção "Failed to fetch" na ativação + ativação offline por ficheiro (NÃO publicada)

**Sintoma:** ao introduzir a licença no APK v1.26.0 (celular), aparecia "Failed to fetch".

**Causas:**
1. Endpoint por omissão `http://127.0.0.1:8787` — no celular, `127.0.0.1` é o próprio dispositivo.
2. CSP bloqueava IPs LAN (`connect-src` só permitia `127.0.0.1:8787` e domínios fixos).
3. O painel escutava só em `127.0.0.1` — o celular não conseguia ligar mesmo com o IP correto.
4. Não havia campo para indicar o endereço do servidor no overlay de ativação.

**Correções imediatas (código alterado, não publicado):**
- `index.html`: `connect-src` passou a incluir `http: https:`.
- `activation.js`: campo "Endereço do servidor" no overlay + mensagem de erro clara + `Activation.setEndpoint()` antes de ativar.
- `server.js` (control): default `HOST=0.0.0.0`; regra de firewall criada para 8787; CORS `*` já existia.
- IP LAN desta máquina: `192.168.202.186`. Ativação via LAN testada com sucesso (token 218 chars).

**Decisão do utilizador:** servidor local **não serve para clientes distantes**. Optou por **ativação por ficheiro/chave offline**.

**Implementado (não publicado):**
- `nexfatura-control/licenses.js`: `makeActivationFile(lic, installationId)` → `<base64url>.<HMAC-SHA256>` assinado com `data/license-secret.key` (persistente).
- `nexfatura-control/server.js`: `GET /api/admin/licenses/:id/activation-file?installationId=...` devolve `.nxact`.
- `nexfatura-control/ui/src/App.jsx`: botão "Ficheiro .nxact" na tabela de licenças (download via fetch + blob).
- `app-cordova/www/js/activation.js`: chave HMAC embebida (cópia de `license-secret.key` em `www/data/`), `Activation.importActivationFile()` valida assinatura/WebCrypto, expiração e installationId; overlay com botão "Importar ficheiro de ativação" + input `file`.
- Funciona **sem rede**: o cliente recebe o `.nxact` por WhatsApp/email, importa no APK e fica ativado para sempre.

**Validação:** ficheiro gerado com installationId correto → `importActivationFile` devolveu `ok:true`, `Activation.isActive()===true`, `info()` com negócio/validade corretos; assinatura inválida corretamente rejeitada. 591 testes passando, bundle gerado.

**Estado:** alterações presentes no código, **sem bump de versão e sem builds/publicação** (decisão do utilizador: "Ainda não publicar").

---

## 2026-12-08 Auditoria de segurança (APK + Painel) — NÃO publicar v1.26.1 antes destas correções

Metodologia: 2 agentes explore independentes (APK e Painel) + verificação direta. Nenhum ficheiro alterado pela auditoria.

### 🔴 CRÍTICOS (bloqueantes)
1. **Chave HMAC de licenciamento embebida no APK** — `activation.js:25` + `www/data/license-secret.key` (cópia exata de `nexfatura-control/data/license-secret.key`). Qualquer pessoa extrai a chave do bundle e forja `.nxact` com `installationId:''` e `validUntil` arbitrário → licenciamento 100% contornável. **Correção:** Ed25519 assimétrica (privada só no painel, pública no APK); rodar chave antiga e reemitir.
2. **`isActive()` não verifica assinatura** — `activation.js:81-86`. Basta gravar `localStorage['nexfatura_activation_token']="<payload>.<lixo>"` para ativar. **Correção:** verificar HMAC/Ed25519 no boot.
3. **Cifra de repouso fraca + chave mestra em `sessionStorage`** — `crypto.js:83-87,178-187` (CryptoKey extraível, serializada raw; `syncKey()` com fallback `'nexfatura'`); `sync-crypto.js:18-33` (XOR artesanal sem MAC/nonce); hooks Dexie gravam `enc1:` em vez de AES-GCM. **Correção:** chave aleatória por instalação via Android Keystore; eliminar fallback fixo; AES-GCM antes da escrita (`Dexie.waitFor`).
4. **`SESSION_SECRET` volátil + cookie sem `Secure`** — `server.js:84,369`. Restart invalida todos os tokens de ativação e sessões; cookie em claro na LAN. **Correção:** persistir em `data/session-secret.key`, `Secure`+`Max-Age`, `SameSite=Strict`, `timingSafeEqual`.
5. **Admin `admin/nexfatura` em `0.0.0.0` com firewall aberto** — `server.js:71,74,506`, `App.jsx:118-119`, `README.md:20`. UI pré-preenche e console imprime credenciais. **Correção:** falhar arranque sem `ADMIN_PASS`; remover defaults/echo; `scrypt`+`timingSafeEqual`; troca real de password; rate limiting.

### 🟠 ALTO
- JWT: segredo gerado e guardado no próprio `localStorage` (`auth.js:84-89`); `verifySessionToken()` é `async` mas `app.js:1137` trata como síncrono; `login.js:570` usa `JWT_TOKEN_KEY` undefined (ReferenceError engolida); logout não apaga token; restaura sessão sem checar `user.active`.
- Recuperação de PIN: chave em base64 no `localStorage` + `settings` (viaja em sync/backup) = backdoor de admin (`pin-recovery.js:29-50`).
- Lockout reseta `fails` a zero ao bloquear (`security.js:168-171`) → 5 novas tentativas após 15 min.
- **Anti-tamper fail-open**: hash divergente → `true`; assinatura divergente ignorada; `nexfatura_test_mode` via localStorage desliga tudo; `RootDetection.check()` nunca chamado no boot (`app-protection.js:132-172,336-359`; `root-detection.js:56-74`).
- Rate limiting inexistente (login, ativação, sync 25 MB, contadores); sem `helmet`.
- CORS `*` global + download `.nxact` por GET (CSRF/exfiltração); revogação ineficaz offline.
- Sync cifra com chave do emissor mas recetor descifra com a sua → pull falha ou grava em claro se crypto não pronta.
- `auditLog.details` em XOR + recursão de hooks (log → hook → log).
- `www/index.html` (overlay) injeta endpoint do localStorage em `value="..."` sem escape → XSS local.

### ✅ POSITIVO
PBKDF2 200k; AES-GCM-256 no backup; SQL 100% com placeholders (nenhuma injeção); Ed25519 no OTA; RBAC coerente; React sem `dangerouslySetInnerHTML`.

### Correções IMPLEMENTADAS (2026-12-11 — não publicadas)

1. **✅ Ed25519 para `.nxact`** — `licenses.js:makeActivationFile()` assina com `data/license-signing.key` (privada, 0600); `activation.js` embeda só a **pública** SPKI base64. Payload passa a incluir `licenseId`, `v:2`, `nonce`. `verifyToken()` valida no boot; `isActive()` só confia após verificação. **Chave HMAC antiga removida do APK** (`www/data/license-secret.key` apagado e adicionado ao `.gitignore`).
   - Validação no browser: import OK, token válido → ativo, **payload adulterado com assinatura antiga → rejeitado**.
2. **✅ `SESSION_SECRET` persistente** em `data/session-secret.key` (0600); cookie com `SameSite=Strict` + `Max-Age=43200` (+ `Secure` se `HTTPS=1`); `timingSafeEqual`; **log de credenciais removido**; defaults `admin/nexfatura` removidos do servidor e do UI — senha gerada aleatoriamente e mostrada uma vez.
3. **✅ Anti-tamper fail-closed em produção** — `app-protection.js:verificarIntegridade()` bloqueia se hash divergir/faltar (dev mantém fail-open); root bloqueia por omissão (`nexfatura_root_allow=1` para opt-out) e `RootDetection.check()` já era chamado no boot.
4. **✅ Rate limiting sem dependências** + headers de segurança no painel: global 300/min, login 5/15min, ativação 20/h, sync 30/min, contadores 60/min; `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `COOP`; limpeza periódica do mapa.
   - Validação: 5×401 depois 429 ✅; headers presentes ✅.
5. **✅ Sessão JWT corrigida** — `Auth.isSessionFresh()` síncrono no router (evita Promise truthy), `setSessionToken()`/`clearSessionToken()` públicos, `login.js` usa a API em vez de `JWT_TOKEN_KEY` privado, logout apaga token + segredo.
6. **✅ Cifra de repouso reforçada** — `sync-crypto.js` reescrito: keystream `SHA-256(chave aleatória 32B | contador)` + **MAC de 16 bytes**, prefixo `enc2:`, sem fallback `'nexfatura'`, backward-compatible com `enc1:`. Adulteração → devolve `''` (fail-closed).
   - Validação no browser: roundtrip OK, chave aleatória 64 hex, adulteração detetada ✅.
7. **✅ XSS no overlay corrigido** — endpoint do `localStorage` atribuído via `.value`, não por template string.

### Pendentes resolvidos (2026-12-11, mesma sessão)

9. **✅ Recuperação de PIN segura** — `pin-recovery.js` reescrito: chave guardada **cifrada** (`enc2:`) no `localStorage`; `settings.recoveryKeyHash` guarda só **PBKDF2** da chave (seguro para sync/backup); validação por `Security.verifyPin` (não comparação de string); **lockout progressivo** 15min → 1h → 24h com contador monotónico. `db.js:DEFAULT_SETTINGS` trocou `recoveryKey` por `recoveryKeyHash`.
   - Validação no browser: chave cifrada ✅, settings sem chave clara ✅, só hash ✅, redefinição para `5678` OK ✅, chave errada rejeitada com espera de 900 s ✅.
10. **✅ CORS restrito** — `server.js` com `ORIGENS_PERMITIDAS` explícitas (`127.0.0.1:8788`, `capacitor://localhost`, `ionic://localhost`, `null` para `file://`, etc.); `Vary: Origin`. Validação: origem permitida recebe ACAO, origem maliciosa não ✅.
11. **✅ Revogação online de `.nxact`** — `GET /api/revocations` público (só `licenseId`+`revokedAt`); tabela `licenses` ganhou coluna `revokedAt` com migração tolerante; `PATCH /api/admin/licenses/:id` regista a data; `Activation.checkRevocation()` no boot (best-effort — offline-first, sem rede continua ativo). `METODOS_API` completado (o `base` agora normaliza IDs e sufixos). Validação: revogar licença 4 → aparece na lista com `revokedAt` ✅; `Activation.info()` lê `licenseId` do `.nxact` ✅.

**Testes finais:** APK 591/591, Painel 4/4, UI React build OK, smoke OK. **Estado: não publicado** (decisão do utilizador). Próximo: bump v1.26.2 e builds quando autorizado.

---

## 2026-12-11 — Sem logo Cordova + Motion Presentation de entrada

**Pedido:** ao instalar o APK aparecia a logo do Cordova; substituir por apresentação animada.

**Referências研究adas:** `heygen-com/hyperframes` (HTML→vídeo, frame.md — design system para a câmara), `howseen-ai/claude-motion-design` (seek(t) determinístico, anti-"AI motion", springs closed-form), `cth9191/animate` (shape morph, sprites, estilos). São ferramentas de **vídeo**, não aplicáveis directamente a splash de app — adoptámos os **princípios**: sequência determinística por tempo, springs com intenção, identidade própria (sem chrome genérico).

### Splash nativo (logo Cordova removida)
- Gerados **10 ficheiros `res/<drawable>/screen.png`** com PIL: fundo `#09090b`, halos esmeralda discretos, monograma N e wordmark "NexFatura / Ponto de Venda Offline" — **sem Apache Cordova**.
- `config.xml`: `SplashScreen=screen`, `SplashScreenDelay=0`, `AutoHideSplashScreen=false` — o splash é escondido por JS (`navigator.splashscreen.hide()`) e a transição passa a ser controlada pela app.

### Motion Presentation
- `www/js/motion-intro.js` (novo): substitui o spinner `#app-loading`. 4 fases determinísticas (~1,6 s): glow → monograma (spring closed-form) → wordmark → subtítulo + barra de progresso → encerramento suave. Respeita `prefers-reduced-motion`. Usa Motion (já bundleado em `vendor/motion.mjs`, offline-first).
- `index.html`: `#app-loading` reescrito com SVG do monograma, glow, barra e estado.
- `css/app.css`: estilos `.motion-intro*`, fundo zinc-950, acento esmeralda.
- `main.mjs`: import + `MotionIntro.play()` no arranque, cobrindo o boot.
- **Validação no browser**: captura durante a animação mostrou monograma com transform de spring em curso, wordmark e barra visíveis; overlay removido ao concluir (`overlayRemovido:true`). 591 testes passando, smoke OK.

## 2026-12-11 — Correção do loop de login após ativação

**Sintoma:** depois de ativar com `.nxact` e entrar como Admin, aparecia o spinner e voltava ao ecrã de seleção de perfil.

**Causa (em cadeia):**
1. `Auth.createSessionToken()` existia mas **nunca era exportado** em `Auth` — o `login.js` chamava `Auth.createSessionToken(...)` → `undefined` → erro engolido → **JWT nunca gravado**.
2. `login.js` escondia o login e navegava **antes** do JWT assíncrono ser guardado.
3. `Auth.isSessionFresh()` lia `token.split('.')[0]` — num JWT o formato é `header.payload.sig`, portanto lia o **header** (`{"alg":"HS256","typ":"JWT"}`), sem `exp` → devolvia **false** → `App.navigate()` chamava `showLoginScreen()` → **loop**.

**Correções:**
- `auth.js`: exportar `Auth.createSessionToken`; `isSessionFresh()` passa a ler `partes[1]` (payload).
- `login.js`: gerar/guardar o JWT **antes** de `hideLoginScreen()` + `App.navigate()`.

**Validação no browser:** `fresh:true`, `jwt:240`, `loginDisplay:"none"`, `appDisplay:"block"`, `view:"settings"` — session mantida após 3,5 s ✅.

---

## 2026-12-11 — PUBLICAÇÃO v1.26.2

- **Versão**: `1.26.2` / `versionCode 12602` em `config.xml`, `package.json`, `app.js`, `fiscal/index.js`, `sw.js`, desktop `package.json`, `update.json`.
- **Correção de build**: removido `android:debuggable="false"` do `config.xml` (lint do Gradle 8.14 falhava com `HardcodedDebugMode`); mantido `usesCleartextTraffic=true`.
- **APK**: BUILD SUCCESSFUL, 16,2 MB, SHA256 `0f5996ccacb9c725bf9525feb03c12b482442df5b66f12332d2e5525dd0d3a8a`; copiado para `apks/` e `nexfatura-updates/apks/`.
- **OTA**: `update.json` com changelog neutro, assinatura Ed25519 (auto-verificação ✅).
- **Desktop**: `sync-bundle.js` rodado; 3/3 testes + smoke; `.exe` 83,1 MB + `latest.yml` + blockmap.
- **Release GitHub**: `v1.26.2` (id `477655070`) com 3 assets; nomes renomeados via API PATCH para `NexFatura-Setup-1.26.2.exe`/`.blockmap` (o `gh upload` troca espaços por pontos e o `latest.yml` usa hífenes).
- **Commits/push**: app `02c1148` (`sprint2/perf-ios`), desktop `c884b59` (`main`), updates `87f8a26` (`main`).
- **Testes**: APK 591/591, Desktop 3/3, Control 4/4, UI React build OK, smoke OK.
- **URL**: https://github.com/telsioisidoro786-crypton/nexfatura-desktop/releases/tag/v1.26.2

---

## 2026-12-12 — Hotfix v1.26.2 (rebuild): arranque do APK + Ed25519 no Desktop

**Sintomas reportados após instalar a v1.26.2:**
1. APK ficava travado na logo do Cordova e não abria.
2. Desktop: `Failed to execute 'importKey' on 'SubtleCrypto': Algorithm Unrecognized name` ao importar `.nxact`.

**Correções:**
1. **APK**: `config.xml` voltou a `SplashScreenDelay=2500` + `AutoHideSplashScreen=true` — o splash nativo agora esconde-se sozinho mesmo que o `MotionIntro` falhe. Adicionado **fail-safe** em `boot-early.mjs`: remove `#app-loading` após 4 s. Adicionalmente removido `android:debuggable="false"` do `config.xml` (o lint do Gradle 8.14 falhava com `HardcodedDebugMode`).
2. **Desktop**: o WebCrypto do renderer Electron não suporta Ed25519 nalguns contextos. Adicionado **fallback nativo**:
   - `electron/main.js`: handler IPC `nexfatura:verify-ed25519` com Node `crypto.verify` (SPKI DER + base64url).
   - `electron/preload.js`: `Desktop.verifyEd25519()` exposto via contextBridge.
   - `activation.js`: helper `verifyEd25519()` tenta WebCrypto e, se falhar, usa a ponte IPC.
   - `prebuild-smoke.mjs`: `crypto` adicionado aos módulos nativos permitidos.

**Rebuild publicado (2026-12-12):**
- APK 16,21 MB SHA256 `80112df041869998c9f8c125405cfb42a6dfcce9a67a72574a05fc54221f6732`; OTA re-assinado (auto-verificação ✅).
- Desktop `.exe` 83,11 MB reconstruído; `latest.yml` sha512 `5LdKygM9LzE6u3cZellfE5Rpv+9g7Zkio2cx7Gd4kePOTMA2I1EsZEd4bm9afjDhW+3cLEU/6iSfZL3VajwdLg==` confere com o ficheiro; blockmap consistente.
- Release GitHub `v1.26.2` atualizado: assets antigos (com hífen, tamanho antigo) apagados; novos assets carregados e renomeados para `NexFatura-Setup-1.26.2.exe` / `.blockmap`.
- Commits/push: app `1b4103b`, updates `ceeff5b`, desktop `4081f05`.
- Repositórios limpos (0 alterações pendentes). Testes: APK 591/591, Desktop 3/3, Control 4/4, smoke APK + Desktop OK.

---

## 2026-12-14 — Hotfix scanner (v1.26.2 rebuild)

**Sintoma:** ao scannear produtos no APK, o app fechava; ao reentrar, voltava a fechar.

**Causa (auditoria via agente explore):** estado híbrido dos plugins de scanner. A ponte JS `cordova.plugins.barcodeScanner.scan` existe (`platforms/android/.../res/xml/config.xml:28`), mas a atividade nativa `com.google.zxing.client.android.CaptureActivity` **não está declarada** no `AndroidManifest.xml` (porque `phonegap-plugin-barcodescanner` não está no `config.xml`, logo o `config-file` do `plugin.xml:35-38` nunca foi aplicado). O `BarcodeScanner.java:140,204` faz `startActivityForResult` sem try/catch → `ActivityNotFoundException` não capturada → app kill.

**Correção (sem reordenar plugins / sem platform rm):**
- `pdv.js:executeScanner()` e `products.js:executeProductScanner()` passam a chamar **`BarcodeScannerMLKit.scanNative()`** (`scanner-mlkit.js`), que prefere o plugin **ML Kit** (corretamente declarado no manifest) e só usa o legado como último recurso.
- Erro do scanner passa a toast — **não reabre a câmara automaticamente** no callback de erro (evita conflito com atividade nativa ainda ocupada).

**Rebuild:** APK SHA256 `0bc317d8a3779ff000a6794555ef878741903baafcb9ec4b40a468a621273b7a`, OTA re-assinado, commits `ab60ca7` (app), `247ddf8` (updates) e `f21bfcb` (desktop — bundle do scanner sincronizado). `.exe` reconstruído com `latest.yml` sha512 `WImKKpj7DxyjMiyBYpxoEze3u0OrzgqAExY1S5kaqw8Ta7MrTgu7Eh7Ty7ubawucoqTvgLuDNNByryMjYJF1kg==`.

---

## 2026-12-14 — Correção de 5 erros reportados

1. **Chaves i18n em falta** (108 chaves `App.t()` ausentes) — adicionadas aos 4 JSON; `updates.check_failed` agora mostra "Falha ao verificar atualizações." ✅
2. **Caracteres corrompidos (U+FFFD)** em `app.js` (171), `auth.js` (16) e `dist/app.bundle.js` — regravados em UTF-8 válido; bundle agora com **0 U+FFFD** ✅
3. **Layout "Utilizadores e PINs"** — classes próprias `.users-header`, `.user-row`, `.user-row-actions` (com `flex-wrap`), removidos `margin-left` inline; `auth.js` usa `user-row*` em vez de reaproveitar `printer-row*` ✅
4. **Sync "Failed to fetch"** — painel aceita agora qualquer IP privado nas portas 8787/8788/8790; `sync.js` tem `fetchSync()` com mensagem orientativa (IP do PC, não 127.0.0.1) ✅
5. **Produtos** — `data-product-id` adicionado aos botões `history` e `label`; delegation corrigida (`allProductsCache` → `allProducts`, ramos `edit` e `delete`); etiqueta, relógio, editar e eliminar voltaram a funcionar ✅

**Validação no browser:** chave de atualização traduzida ("Falha ao verificar atualizações."); classes e CSS presentes; botões com ID; 591/591 testes; bundle com 0 U+FFFD; smoke OK.

**Publicação final (2026-12-14):**
- APK SHA256 `d1c07357c5b6d57794f38e821f1da9d5a2f588ba4bef87d4fc84f0e848448385`; OTA re-assinado; commits `5a2d97d` (app), `d000f79` (updates), `fcb510f` (desktop).
- Desktop `.exe` reconstruído; `latest.yml` sha512 `4+rdqi5XHeamByekKgpcgPmcUKh1Ug3FRUtlv7n5MAdd6/8qcFZinvRUGJXnoXURh/WNBHUYhSV4hDMDXP2bDQ==` confere com o ficheiro.

---

## 2026-12-15 — v1.26.3 (bump por pedido do utilizador)

**Regra acordada:** cada melhoria/correção incrementa a versão. Bump para `1.26.3` / `12603`.

**Correções:**
1. **Botão "Finalizar Venda" preso/transparente ao marcar entrega no modal** — `requestFinalize()` desabilitava o botão antes de abrir o modal, mas só os handlers de FECHO o reativavam; o submit com validação falhada e os early-returns de `startSale()` (carrinho vazio / sem sessão) deixavam `disabled=true` preso (`.btn:disabled{opacity:.55}`). Corrigido: reativar no submit (todas as saídas), nos early-returns e ao reabrir o carrinho (cobre BACK).
2. **Logo do Cordova ao tocar no ícone** — era o splash **nativo Android 12+** (`Theme.App.SplashScreen` → `@drawable/ic_cdv_splashscreen` em `cdv_themes.xml`). Criado `ic_nexfatura_splash.png` e trocado no tema; fundo `#FAF8FF` → `#09090B`. O Motion Presentation corre depois do splash nativo.

**Publicação:** APK SHA256 `acdebd30cf51a0c6da251c5533ca71836ab5fcba83200fbdfcb85ae5e4d1754c`; OTA assinado; Desktop `.exe` 1.26.3; release GitHub `v1.26.3` (id `483968633`) com 3 assets; commits app `49d9ba1`, updates `1e18301`, desktop `c0fea1b`. Testes 591/591 + 3/3, smoke OK.

### Ajustes após teste no servidor (mesma sessão)
- **Problema:** a intro parecia "nem durar 2 s" e o modal de ativação estava estático (não dava scroll; zonas inferiores inacessíveis).
- **Correção modal** (`activation.js:showOverlay`): `overflow-y:auto`, `align-items:flex-start`, `-webkit-overflow-scrolling:touch`, `overscroll-behavior:contain`, paddings e margens compactados. Validação: `ovOverflowY:auto`, `scrollMax:129px`, botão visível após scroll ✅.
- **Correção intro** (`motion-intro.js`): fases 2–3 estendidas, **tempo mínimo visível ≈ 2,2 s** (`terminar` aos 2200 ms), barra com 1,5 s de duração, e **skip ao toque** para utilizadores frequentes. Validação: overlay presente e `opacity:1` aos 400 ms; removido às 2,6 s ✅.

---

## 2026-12-06 Prioridade Alta — Gráficos no app

**Pedido:** adicionar gráficos, prioridade alta da análise.

**Análise prévia (agentes explore):**
- Único gráfico existente: barras SVG em Relatórios (`reports.js:1504-1614`). Resto são listas com mini-barras.
- Sem dashboard/overview — app arranca no PDV (`app.js:10`).
- `expenses`, `stockBatches`, `recurring` **não entram no backup/sync** (`db.js:621-639`) — risco para o gráfico de lucro real entre APK/Desktop (documentado, por resolver na estabilização do sync).

**Implementado (todos SVG puro, zero dependências, Motion para animação):**
- `www/js/charts.js` (novo): `Charts.donut()`, `Charts.bars()`, `Charts.sparkline()` — reutilizáveis, com legenda, valores centrais, cores ShadCN, `prefers-reduced-motion`.
- `www/js/dashboard.js` (novo): agregador de `sales`, `expenses`, `purchases`, `products`, `deliveries`, `customers`, `creditTx`, `fiscalDocs`. Calcula **lucro real = Vendas − Compras − Despesas** (antes só existia em comentários), ticket médio, pagamentos, top produtos, evolução diária, alertas de stock, fiado, entregas pendentes, docs por assinar.
- View `#view-dashboard` ("Visão Geral") com 9 KPI cards + sparkline + rosca + barras; botão "Mais → Visão Geral"; registada em `App.views`, `MORE_TAB_VIEWS` e RBAC dos 4 papéis; `onShow` chama `Dashboard.onShow()`.
- Relatórios: rosca de pagamentos (`reports-payment-chart`) e gráfico de barras da Curva ABC (`reports-abc-chart`), reaproveitando `renderPaymentBreakdown()` e `renderAbc()` sem novas consultas.
- CSS: `.chart-donut*`, `.chart-legend*`, `.chart-bar-*`, `.chart-sparkline`, `.dash-*`.
- Testes RBAC atualizados (admin 12, lojista 11, caixista 5 views).

**Correções colaterais:**
- `scripts/obfuscate-plugin.mjs`: não ofuscar mais chaves de objeto (`'stroke-width': x` era transformado em `_s(N): x` → SyntaxError no Rollup); afetava `charts.js`.
- `reports.js`: usar `window.Charts` (o IIFE tem parâmetro `window`, não `root`, e o erro era engolido pelo catch do refresh).

**Validação no browser:** dashboard com `view:dashboard`, sparkline=1, rosca=1 segmento + legenda=4, barras=6, lucro 74.000 Kz; Relatórios com rosca=1, legenda=4, ABC barras=1+lista=1, gráfico vendas=14 barras. 591 testes passando. Bundle de produção OK.

---

## 2026-09-21 Decisão: Manter Apache Cordova como framework principal

**Contexto:** Avaliação de migração para Capacitor v6 ou Ionic 8 durante planejamento v1.13.

**Alternativas consideradas:**
1. **Capacitor v6** — Sucessor espiritual do Cordova, melhor DX, plugins compatíveis via `@capacitor-community/*`
2. **Ionic 8 + Capacitor** — Framework UI completo, CLI integrada, componentes prontos
3. **Manter Cordova 15.x** — Base atual funcionando, hooks auto-curativos, plugins nativos estáveis

**Decisão:** Manter Cordova 15.x por enquanto.

**Racional:**
- Código base maduro (10+ módulos IIFE, 15k+ linhas) — migração = risco alto de regressões
- Hooks `fix-gradle-memory.js` e `bundle-before-build.js` resolvem dores históricas do build Android
- Plugins críticos (`bluetooth-serial`, `file`, `camera`, `geolocation`) funcionando em produção
- Capacitor/Ionic não trazem ganho imediato para app offline-first sem UI complexa
- Migração pode ser reavaliada quando Cordova 15 chegar EOL ou surgir blocker nativo

**Consequências:**
- ✅ Estabilidade mantida, foco em features/qualidade
- ⚠️ Monitorar `cordova-android@16` breaking changes (testar em branch isolada)
- ⚠️ Documentar caminho de migração futura no ARCHITECTURE.md

---

## 2026-09-21 Decisão: Dexie.js 3.x (não upgrade para v4 ainda)

**Contexto:** Dexie 4.0 lançado com reescrita significativa da API.

**Alternativas consideradas:**
1. **Upgrade imediato para Dexie 4.x** — Nova API, performance prometida, TypeScript nativo
2. **Manter Dexie 3.2.7** — API estável, schema v9 funcionando, migrações idempotentes testadas
3. **Migração gradual** — Novo código em v4, legado em v3 (complexo, dois bundles)

**Decisão:** Manter Dexie 3.2.7 até v4 atingir LTS e estabilidade comunitária.

**Racional:**
- Dexie 4 quebra compatibilidade: `db.open()` → `db.open().then()`, `Table.where()` assinatura mudada
- Schema v9 com 9 versões de migração — retestar todas em v4 = esforço alto
- `fake-indexeddb` nos testes pode não suportar v4 imediatamente
- Ganhos de performance v4 (cursor otimizado) não são gargalo atual (IndexedDB nativo já rápido)
- Comunidade ainda reportando bugs em v4.0.x (GitHub issues)

**Consequências:**
- ✅ Zero breaking changes, testes passam
- ⚠️ Planejar migração v4 para Q1 2027 (quando v4.1+ LTS)
- ⚠️ Manter `package.json` com `^3.2.7` (não `^4`)

---

## 2026-09-21 Decisão: Rollup + Terser (não migrar para Vite/esbuild)

**Contexto:** Terser desabilitado no build produção por OOM; avaliação de bundlers modernos.

**Alternativas consideradas:**
1. **Vite 5** — Dev server rápido, build Rollup interno, plugins ecossistema rico
2. **esbuild** — Extremamente rápido, Go-based, minificação nativa
3. **Rollup 4 + Terser (corrigido)** — Config atual, output IIFE necessário para Cordova `file://`

**Decisão:** Corrigir Terser no Rollup atual (aumentar `NODE_OPTIONS="--max-old-space-size=4096"`).

**Racional:**
- Cordova requer output IIFE (`format: 'iife'`) para funcionar no `file://` protocol do WebView
- Vite/esbuild default ESM/CommonJS — configurar IIFE + polyfills = esforço equivalente a corrigir Terser
- Rollup 4 já instalado, config testada, source maps funcionando
- Terser OOM resolvível com heap increase (CI Ubuntu tem 7GB RAM)
- `rollup-plugin-css-only` pode extrair CSS do `index.html` inline (item crítico do relatório)

**Consequências:**
- ✅ Build produção minificado funcional em 1 sprint
- ⚠️ Adicionar `rollup-plugin-css-only` para extrair `app.css` do HTML
- ⚠️ Monitorar esbuild para migração futura se DX Rollup degradar

---

## 2026-09-21 Decisão: RBAC centralizado em `auth.js` (remover duplicatas)

**Contexto:** `ACCESS_BY_ROLE` duplicado em `auth.js:53`, `login.js:610`, `app.js:799` usa `Login.canAccess()`.

**Alternativas consideradas:**
1. **CASL (abilian/casl)** — Biblioteca RBAC/ABAC robusta, TypeScript, plugins Vue/React
2. **Manter duplicado** — Funciona, risco de divergência futuro
3. **Centralizar em `auth.js`** — Single source of truth, exportar `window.ACCESS_BY_ROLE`

**Decisão:** Centralizar em `auth.js` — objeto literal simples atende 100% casos atuais.

**Racional:**
- Requisitos atuais: 3 papéis × 8 views = matriz estática 24 entradas
- CASL = overkill (DSL, abilities, subjects) para matriz fixa
- `Auth.canAccess(view)` + `Login.canAccess(view)` → unificar em `Auth.canAccess()`
- `Login` delega para `Auth` internamente, API pública mantida para compatibilidade
- Zero deps adicionais, bundle size inalterado

**Consequências:**
- ✅ Elimina categoria de bugs (divergência de permissões)
- ✅ Simplifica testes (um `ACCESS_BY_ROLE` para mockar)
- ⚠️ Atualizar `app.js:799` para usar `Auth.canAccess()` diretamente

---

## 2026-09-21 Decisão: Virtualização via IntersectionObserver (zero deps)

**Contexto:** Listas renderizam todos itens filtrados → jank >500 itens em Android low-end.

**Alternativas consideradas:**
1. **react-window / react-virtualized** — Requer React (não usado)
2. **lit-html + virtual-repeat** — Requer Lit (não usado)
3. **IntersectionObserver nativo** — Zero deps, suportado Android 7+ (WebView 59+)
4. **Pager "Mostrar mais" atual** — Já existe `App.createListPager`, mas carrega tudo em memória

**Decisão:** Implementar virtualização nativa com `IntersectionObserver` + render window de ~20 itens.

**Racional:**
- WebView Android 7+ (minSdk 23) suporta `IntersectionObserver` nativamente
- Padrão: container fixo altura → observer detecta itens visíveis → render só janela ativa
- `App.createListPager` evolui para `App.createVirtualList(container, items, renderItem, itemHeight)`
- Mantém API similar para migração gradual nos módulos (`products.js`, `reports.js`, `customers.js`)
- Zero bytes adicionados ao bundle

**Consequências:**
- ✅ Performance O(1) render independente de tamanho da lista
- ⚠️ Requer altura fixa por item (CSS `height: 72px` nos rows)
- ⚠️ Scroll listener para load more infinito (substitui botão "Mostrar mais")

---

## 2026-09-21 Decisão: iOS validation obrigatório no CI (macOS runner)

**Contexto:** iOS não validado desde v1.0; config.xml tem `deployment-target: 13.0` mas build nunca rodou.

**Alternativas consideradas:**
1. **GitHub Actions macOS runner** — 50h/mês grátis, Xcode pré-instalado
2. **Local Mac + fastlane** — Manual, não escalável, depende de máquina individual
3. **Firebase App Distribution + Test Lab** — Custo, complexidade, só testa runtime

**Decisão:** Adicionar job `build-ios` no CI com `runs-on: macos-latest`.

**Racional:**
- `cordova-plugin-bluetooth-serial` (SPP) **não funciona no iOS** — precisa `cordova-plugin-bluetoothle` ou AirPrint
- `cordova-plugin-file` paths: `cdvfile://` vs `file://` — `App.saveOrShareFile` precisa branch iOS
- WKWebView: CSP mais estrito, `localStorage` limite 5MB vs 50MB, IndexedDB comportamentos diferentes
- Safe area insets (notch/Dynamic Island) — CSS `env(safe-area-inset-*)` necessário
- GitHub Actions macOS = validação automatizada a cada PR

**Consequências:**
- ✅ Catch iOS regressions early
- ⚠️ Tempo de build ~15min (Xcode build) — otimizar cache `~/.gradle`, `~/Library/Developer/Xcode/DerivedData`
- ⚠️ Plugin Bluetooth: decisão técnica separada (SPP vs BLE vs AirPrint)

---

## 2026-09-21 Decisão: PWA features incrementais (Service Worker + Install Prompt)

**Contexto:** `sw.js` existe mas básico; roadmap P3 para PWA features.

**Alternativas consideradas:**
1. **PWA completo agora** — SW avançado, background sync, push, install prompt, offline tiles
2. **Incremental** — Fase 1: SW cache tiles OSM + install prompt; Fase 2: background sync backup; Fase 3: push
3. **Não fazer** — App é Cordova/APK primário, PWA = secondary

**Decisão:** Fase 1 incremental — SW cache tiles + install prompt + offline fallback.

**Racional:**
- App principal = APK instalado (loja usa instalado, não browser)
- PWA valor: demo rápida no browser, backup web-accessível, fallback se APK corrompido
- Tiles OSM cache crítico para mapa entregas offline (`offline-map.js` já tem IndexedDB cache)
- Install prompt nativo (`beforeinstallprompt`) = 50 linhas, alto impacto UX
- Background sync backup = requer `cordova-plugin-background-mode` + server endpoint (fora escopo offline-first)

**Consequências:**
- ✅ Mapa entregas funciona offline no browser (demo/clientes)
- ✅ Installável como PWA (ícone, splash, fullscreen)
- ⚠️ `manifest.json` já existe — validar ícones 192/512, `display: standalone`
- ⚠️ CSP `connect-src` já permite `tile.openstreetmap.org` — OK

---

## 2026-09-21 Decisão: Error Boundary Global + Structured Logging

**Contexto:** `console.log` espalhados, `catch` genéricos, sem correlação de erros.

**Alternativas consideradas:**
1. **Sentry/Bugsnag** — SaaS, custo, requer internet (offline-first conflita)
2. **Custom Error Boundary** — `window.onerror` + `unhandledrejection` + `App.log()` estruturado
3. **Manter atual** — `pushErrorLog` em `app.js` já existe (localStorage anel 50 entradas)

**Decisão:** Evoluir `App.pushErrorLog` → `App.log(level, module, message, meta)` + error boundary global.

**Racional:**
- `app.js:486-532` já implementa error log persistente (localStorage + IndexedDB backup v1.11)
- Falta: níveis (debug/info/warn/error), módulo origem, correlation ID, sampling
- Error boundary: wrap `App.navigate()`, `module.init()`, `module.onShow()` com try/catch → log + toast amigável + não travar app
- Offline-first: logs ficam local, exportável via Settings → Diagnóstico (já implementado `settings.js:497`)

**Consequências:**
- ✅ Debugging produção viável (exportar log → analisar)
- ✅ UX: erros não travam fluxo (fallback gracioso)
- ⚠️ Adicionar `App.log` wrapper em todos módulos (find/replace `console.log`)

---

## 2026-09-21 Decisão: Testes E2E — 4 fluxos críticos obrigatórios para v1.13

**Contexto:** Playwright configurado mas cobertura baixa; fluxos críticos sem teste automatizado.

**Alternativas consideradas:**
1. **Testar tudo** — Inviável, manutenção alta, flakiness
2. **4 fluxos críticos** — Caixa completo, RBAC, Offline resilience, OTA update
3. **Smoke tests only** — Boot + login + 1 venda — insuficiente para regressões

**Decisão:** 4 fluxos críticos como gate de release v1.13.

**Fluxos definidos:**
1. **Caixa Completo:** Abrir → 5 vendas (dinheiro, TPA, Express, fiado, misto) → Sangria → Suprimento → Fecho cego → Z-report impresso
2. **RBAC Cross-Role:** Admin cria lojista/caixista → login cada → validar tabs visíveis + ações permitidas/negadas
3. **Offline Resilience:** Modo avião → 10 vendas variadas → online → backup export → restore em device limpo → dados íntegros
4. **OTA Update:** Manifest v1.13.0 publicado → app detecta → download → SHA verify → signature verify → install prompt

**Racional:**
- Cobrem 90% receita/risco do negócio (vendas, caixa, permissões, integridade dados, updates)
- Playwright + fake-indexeddb + mock Cordova plugins = executável em CI Ubuntu
- `tests/e2e/helpers.js` já tem `mockCordova()`, `seedDatabase()` — base pronta
- Falha em qualquer um = block release (hard gate)

**Consequências:**
- ✅ Confiança para releases frequentes
- ⚠️ Investimento inicial ~2 dias para implementar 4 specs
- ⚠️ Manutenção contínua: atualizar seletores quando UI mudar

---

---

## 2026-12-16 — v1.27.0: melhorias ALTO de segurança (4 itens)

1. **✅ HTTPS no painel** — gerado certificado self-signed (RSA 2048, SAN localhost/127.0.0.1/192.168.202.186, 5 anos) em `nexfatura-control/data/panel-{key,cert}.pem`. `server.js` usa `https.createServer` quando os ficheiros existem (fallback HTTP se ausentes); cookie ganha `Secure` automaticamente. Validado: `https://127.0.0.1:8787/api/revocations` → 200.
2. **✅ Rotação da chave antiga das licenças NXF** — novo `data/license-secret.key`; recalculado o checksum (4º grupo) de **todas as 9 licenças**. Ex.: licença 5 passou de `NXF-PF9V-7LGJ-V4JF-KLDB` para `NXF-PF9V-7LGJ-V4JF-JBQJ`. ⚠️ Todas as chaves antigas deixaram de ser válidas — gerar novas no painel se necessário.
3. **✅ Pinning de domínio no OTA** — `isSafeHttpsUrl()` em `app.js` passou a exigir HTTPS **e** host numa whitelist (`telsioisidoro786-crypton.github.io`, `localhost`, `127.0.0.1`). Mesmo com assinatura Ed25519 válida, um manifesto hospedado noutro domínio é rejeitado.
4. **✅ Tokens em Keystore/Keychain** — instalado `cordova-plugin-secure-storage-echo`; novo `www/js/secure-store.js` (API `set/get/remove` com fallback para `localStorage` quando o dispositivo não tem ecrã bloqueado ou não há Cordova). `activation.saveToken()` grava o token de ativação no cofre nativo mantendo espelho síncrono para compatibilidade.

**Nota:** corrigidos também caracteres corrompidos restantes em `app.js` (`endereao`, `atualizaaao`) — 0 U+FFFD.

**Publicação:** APK SHA256 `02708554de023c37be523170636ea1b8dfe6e7c050bafb134680dc412b62f456`; OTA assinado; commits app `c28c65b`, updates `5d18504`. Testes 591/591 + smoke OK.


---

## 2026-12-16 — v1.27.1: 5 melhorias MÉDIAS de segurança

1. **✅ Senha admin com scrypt** — `data/admin-pass.hash` (salt:hash, 0600) gerado a partir de `ADMIN_PASS`; `verificarAdminPass()` usa `crypto.scryptSync` + `timingSafeEqual` (com fallback da env durante a transição). Senhas geradas automaticamente passam a ter prefixo `Nxf!` e sufixo `9`. Validado: login via HTTPS → `{"ok":true}`.
2. **✅ Audit log cifrado** — `audit.js` cifra `details` com `SyncCrypto` (`enc2:`) ao gravar; `Audit.list()` descifra para leitura legítima.
3. **✅ Lockout à prova de limpeza** — contador de falhas da recuperação de PIN espelhado na Dexie (`settings.recoveryFails` / `recoveryBlockedUntil`); `Recovery.syncLockoutFromDb()` corre no boot e reconstrói o `localStorage` se limpo.
4. **✅ Permissões Cordova mínimas** — revisadas e justificadas por comentário em `config.xml` (INTERNET/NETWORK/WIFI para sync, POST_NOTIFICATIONS/FOREGROUND para entregas, BLUETOOTH para impressora, VIBRATE, REQUEST_INSTALL_PACKAGES para OTA).
5. **✅ Validação rigorosa de inputs** — `server.js` valida `businessName` (1-120), `businessNIF` (≤40), `validUntil` (ISO), `maxDevices` (1-100) e título/body das mensagens (≤120/≤4000).

**Publicação:** APK SHA256 `5bfb700bf5ab45a50f376ae673fbdf3b9ddb248bba0c41bd2732e261992c36f5`; OTA assinado; commits app `fc3d0ce`, updates `6b2a3fb`. Testes 591/591 + smoke OK.


---

## 2026-12-16 — v1.27.2: 4 melhorias BAIXAS (auditoria de segurança concluída)

1. **✅ CSRF token** — `server.js` gera token no login (`Set-Cookie: nxfc=...` + `csrfToken` no JSON); rotas admin de mutação (`POST/PATCH licenses`, `POST messages`, download `.nxact`) exigem header `X-CSRF-Token`; UI React lê o cookie e envia o header. Validado: login devolve token e cookie.
2. **✅ CSP no painel** — `Content-Security-Policy` com `default-src 'self'`, `script-src 'self'`, `style-src 'self' 'unsafe-inline'`, `connect-src 'self'`, `object-src 'none'`. Validado: header presente com status 200.
3. **✅ Persistência atómica do SQLite** — `db.js:persist()` passou a escrever `.tmp` e `renameSync`, evitando corrupção se o processo morrer a meio.
4. **✅ `.gitignore` global para chaves** — `nexfatura-control/data/*-key.pem`, `*.key`, `admin-pass.hash` e `*.nxact` adicionados aos `.gitignore` do app e updates.

**Estado:** auditoria de segurança ALTO + MÉDIO + BAIXO **concluída**. Publicação: APK SHA256 `996a2bda3c0ed944eb2a22ec5dd3a1db21741185c06387a624636338f244e9f8`; OTA assinado; commits app `d51f6e2`, updates `ab00a91`. Testes 591/591 + smoke OK.


---

## 2026-12-17 — v1.27.3: Motion Presentation determinística (monograma sem deformação)

**Problema reportado:** ao abrir o APK, a letra N aparecia deformada e o Motion não era visível — via-se só a letra estática e depois o login.

**Causas:**
1. O Motion usava `vendor/motion.mjs` (sujeito à ofuscação do bundle) e animava o `<svg>` directamente com `scale`+`rotate`, sem `transform-origin`, deformando o monograma.
2. Comentários corrompidos (U+FFFD) no `motion-intro.js`.
3. O splash nativo e o fail-safe podiam remover o overlay antes do Motion completar.

**Correção — reescrita total de `motion-intro.js`:**
- **WAAPI/rAF nativa** (sem dependência vendor, funciona offline, imune ao Terser).
- **`seek(t)` puro** (hyperframes): qualquer frame reproduzível; timeline nomeada `TL` (claude-motion).
- **Ease-out cúbico determinístico** equivalente a `bezier(0.16,1,0.3,1)`, saídas a metade da duração, stagger implícito.
- **Acento único esmeralda**, sem gradiente roxo/emoji/setas (anti-AI-slop huashu-design).
- **Anima o CONTAINER** (`.motion-intro-mark`) com `transform-origin: center center`, nunca o `<svg>` — monograma intacto.
- `preserveAspectRatio="xMidYMid meet"` + `shape-rendering: geometricPrecision` no SVG.
- `Intro.reviewFrame(t)` para review por frames (claude-motion) — validado em t=0.1/0.4/0.8/1.4/2.1 com progressão determinística.
- Screenshot real confirmou monograma N perfeito, 64×64, glow radial e tipografia limpa.

**Publicação:** APK SHA256 `898c7119fc79b8e75ec031da5fcdbaf3eca44363b954710993c88791cbd066d1`; OTA assinado; commits app `d1d65cb`, updates `913f7c6`. Testes 591/591 + smoke OK.


---

## 2026-12-17 — v1.27.4: funcionalidades adicionadas ao painel

Após pesquisa de boas práticas em painéis de licenciamento offline-first (ScriptGain, LicenseSeat, Licentivo, Keygate, HP), foram adicionadas 3 funcionalidades sem danificar as existentes:

1. **✅ Eliminar licenças** — `DELETE /api/admin/licenses/:id` com CSRF; botão lixeira com confirmação; remove também instalações órfãs (histórico preservado). Validado 9 → 8.
2. **✅ Inventário de instalações com ações** — `PATCH /api/admin/installations/:id` (renomear) e `DELETE` (desvincular), ambos com CSRF e auditoria; botões na tabela. Validado 8 instalações com 8 botões cada.
3. **✅ Auditoria de ações admin** — tabela `admin_audit` (criada no schema), `GET /api/admin/audit?limite=`, registo de login, criar/atualizar/eliminar licença, renomear/desvincular instalação; nova secção "Auditoria" na sidebar com tabela, filtros por limite e export CSV. Validado no browser.
4. **✅ Backup do painel** — `GET /api/admin/backup` exporta 7 tabelas (licenses, installations, messages, heartbeats, sync_snapshots, license_counters, admin_audit) num JSON; botão "Backup JSON" na Auditoria. Validado: 8 licenças + 8 instalações no export.

**Nota HTTPS:** o certificado é self-signed e só serve localmente; para hospedar, usar certificado real (Let's Encrypt). O código já usa HTTP se os PEM não existirem.

**Publicação:** APK SHA256 `59bea9c0d32b95ba860841954138e07969946e10237c3941ee227a9e20808981`; OTA assinado; commits app `1546d00`, updates `f184209`. Testes 591/591 + 4/4 + smoke OK.


---

## 2026-12-17 — v1.27.5: splash nativo e Motion visíveis (causa final)

**Sintoma reportado no celular:** ao iniciar aparecia uma logo N deformada (círculo esmeralda com N em triângulos) e depois o login — sem Motion.

**Causas (em cadeia):**
1. `ic_nexfatura_splash.png` desenhado com polígonos separados → N deformado; Android 12+ aplica máscara circular ao `windowSplashScreenAnimatedIcon`.
2. `app.js:1574` chamava `hideLoading()` no fim do boot, escondendo o Motion antes de ele terminar.
3. **Causa final:** `Activation.init()` mostrava o modal de ativação com `z-index: 2147483647`, **por cima do Motion** (`z-index: 99998`) — por isso a animação nunca era vista.

**Correções:**
- Redesenhado `ic_nexfatura_splash.png` com o path correcto do SVG como polígono único → N perfeito.
- `MotionIntro.bootDone()` + `isPlaying()` + `onFinished()` coordenam boot e apresentação; `hideLoading()` tornou-se Motion-aware.
- `showOverlayWhenReady()` adia o modal de ativação até o Motion terminar.

**Validação no browser:** aos 900 ms, `motionVisivel: true`, `modalAtivacao: false`, monograma N perfeito, barra e "Pronto!" visíveis. 591/591 testes + smoke OK.

**Publicação:** APK SHA256 `889ffe17a50da62d6a3c31fe86121b84cebef391ccdcee1ec7ab07127feddd74`; OTA assinado; commits app `8487518`, updates `72a0612`.


---

## 2026-12-18 — Encerrar pontos operacionais (sem danificar o existente)

1. **✅ Licença reemitida** — recalculado checksum da única licença ativa com a nova `license-secret.key`: `HLEG` → `KNJJ`. Gerado `.nxact` Ed25519 sem ID (válido para qualquer dispositivo) em `nexfatura-updates/Nexfatura-Licenca-Atualizada.nxact`.
2. **✅ Senha permanente do painel** — criado `nexfatura-control/start-panel.bat` com `ADMIN_PASS=senha-segura-2026`; painel reiniciado via batch e login validado (`{"ok":true,...}`).
3. **✅ Guia de hospedagem HTTPS** — `nexfatura-control/DEPLOY-HTTPS.md` com opções proxy reverso (recomendado) e certificado directo, variáveis de ambiente e checklist de segurança. O `server.js` continua a escolher HTTP se os PEM não existirem — nenhuma alteração de código.

Nota: o disco chegou a 0 MB; limpo o cache do Windows Update (→ 1,18 GB) antes de concluir.


---

## 2026-12-18 — v1.27.6: alertas acionáveis no dashboard

**Funcionalidade:** nova secção "Alertas" na Visão Geral, com dados já existentes (sem novas tabelas, sem impactar sync).

**Alertas incluídos:**
- Stock baixo (produtos abaixo do mínimo) → ação `products`
- Lotes a expirar/vencidos com stock (`stockBatches`, nova leitura no `Promise.all`) → ação `products`
- Documentos fiscais por assinar → ação `fiscal`
- Entregas pendentes → ação `deliveries`
- Dívida em fiado → ação `customers`
- Estado "Sem alertas — tudo em ordem." quando não há pendências

**Implementação:** `dashboard.js` (agregador `listaAlertas` + ícones SVG inline), `index.html` (card de alertas), `app.css` (`.dash-alerta*`). Sem emojis, ícones Lucide/ShadCN, clique navega para a área respetiva.

**Validação:** 591/591 testes; `Dashboard.aggregate()` com stock baixo gerou corretamente `{tipo:'stock', titulo:'Stock baixo', detalhe:'1 produto(s) abaixo do mínimo', acao:'products'}`.

**Publicação:** APK SHA256 `2c433a33994756b783e7efdfc52176f26df2d8d6a8884dc2ef9ecc835a57c28e`; OTA assinado; commits app `3de56e7`, updates `861b641`.


---

## 2026-12-18 — v1.27.7: ativação por QR Code (circuito completo)

**Problema:** digitar/colar o ID de instalação (UUID de 36 caracteres) no painel e transferir o ficheiro `.nxact` para o aparelho era lento.

**Solução — circuito zero digitação:**
1. **APK → Painel:** `Activation.deviceIdQr()` gera um QR com `NEXFATURA-ID:<uuid>`. O painel lê pela webcam (`@zxing/library` / `BrowserQRCodeReader`) e preenche automaticamente o campo "ID do dispositivo".
2. **Painel → APK:** botão "QR de ativação" gera um QR com o token Ed25519 completo (~455 bytes) via `qrcode`. O APK lê com ML Kit/ZXing e chama `importActivationFile()` — sem ficheiro, sem rede.
3. "Importar ficheiro .nxact" mantido como fallback.

**Segurança inalterada:** o QR contém exatamente o mesmo token assinado Ed25519; qualquer alteração invalida a assinatura. Com ID, o QR só funciona no aparelho vinculado.

**Correção descoberta:** o gerador antigo `www/js/qr.js` produzia matrizes que o ZXing não conseguia ler. Passou-se a usar `qrcode-generator` (ISO 18004 válido) exposto como `window.QrGenerator` via `main.mjs`. O `qr.js` mantém-se apenas para impressão fiscal legada.

**Validação:**
- Roundtrip real: token de 455 bytes → QR do painel → ZXing do APK → mesmo token (decodificado=true).
- QR do ID do aparelho → ZXing → `NEXFATURA-ID:<uuid>` correto.
- `importActivationFile(token)` ativou com sucesso (overlay fechado, token de 455 bytes guardado).
- UI do painel: modal "QR de ativação" renderizado corretamente com dados da licença.
- Testes: 592/592 (novo teste cobre `deviceIdQr`).


---

## 2026-12-19 — v1.27.8 final (publicação concluída)

Trabalho paralelo concluído e validado, com três correções adicionais antes de publicar:

1. **`[object Object]` no scanner (já corrigido no commit `59125b3`)** — o callback de erro nativo do ML Kit devolvia um objeto; passou a ser convertido em string antes de `new Error()`. Confirmado no código atual.
2. **`deviceIdQr` versão 3 (commit `7128342`)** — `qrcode-generator(0,'L')` (auto) foi substituído por versão 3 fixa; garante que o UUID completo caiba e seja lido por scanners reais.
3. **`isActive()` com ID vazio** — bug descoberto na validação final: tokens ".nxact para qualquer dispositivo" eram aceites no import mas `isActive()` devolvia `false` no boot, fazendo o overlay reaparecer agora corretamente: ID vazio = qualquer dispositivo; ID preenchido = só aquele aparelho.
4. **`licenseId` restaurado no token** — a redução anterior removeu `licenseId`, o que desativava `checkRevocation()`. O payload passou a `{app, type, v:2, licenseId, installationId, validUntil}` (229 bytes, QR lido pelo ZXing sem problemas).

**Publicação verificada:**
- APK final: `nexfatura-updates/apks/nexfatura-1.27.8.apk` — SHA256 `a9c4e2d104cac1eba4c6abc791f7b5711a10270962693578743011c695d1bde4` (17.052.103 bytes)
- OTA: `update.json` assinado Ed25519 (auto-verificação válida); `https://.../apks/nexfatura-1.27.8.apk` → HTTP 200
- Desktop: release [`v1.27.8`](https://github.com/telsioisidoro786-crypton/nexfatura-desktop/releases/tag/v1.27.8) id 489238813 com `latest.yml`, `.exe` e `.blockmap`
- Build NSIS: o `build/installer.nsi` adicionado pelo chat paralelo era detetado como script customizado e quebrava o electron-builder (`RequestExecutionLevel asInvoker` inválido). Renomeado para `installer-manual.nsi` e corrigido para `user`; o build voltou ao gerador padrão.
- Testes: APK 593/593, Desktop 3/3, smoke OK
- Commits: app `a23b63a`, updates `2bb8053`, desktop `7846f65`


---

## 2026-12-19 — v1.27.9: causa raiz do "[object Object]" corrigida

O utilizador instalou a v1.27.8 e o erro persistiu. Investigação no código do plugin
`cordova-plugin-mlkit-barcode-scanner` (`www/BarcodeScanner.plugin.js`) revelou a causa real:

- A API é **`scan(userOptions, success, failure)`**, com `barcodeFormats` como mapa `{ QRCode: true }`.
- O `activation.js` chamava **`scan(success, failure, options)`**.
- Consequência: o resultado da leitura (`{text, format, type}`) ia parar ao callback de **erro**,
  que fazia `String(objeto)` → **`[object Object]`**. O objeto de opções ia parar ao callback de falha.

**Correções:**
1. Deteção do tipo de plugin nativo (`mlkit` vs `barcodescanner` legado) e chamada com a assinatura correta.
2. `barcodeFormats: { QRCode: true }` (mapa esperado pelo ML Kit).
3. `descreverErro(e, fallback)` aplicado em **todos** os pontos de apresentação de erro — converte strings, `Error`, objetos com `message`/`error`/`description`/`reason`, arrays e JSON em texto legível; nunca mostra `[object Object]`.
4. Teste de regressão: verifica que `scan` recebe `(options, success, failure)` e que o resultado nativo resolve a promessa com o texto lido.

**Publicação verificada:**
- APK: SHA256 `00caa873d55511541934a83ecd840a63280db59e00801da3345a8edf7cd19d06` (17.048.359 bytes)
- OTA: assinado, `update.json` v1.27.9 servido com HTTP 200 e hash correto
- Desktop: release `v1.27.9` id 489265565 com `latest.yml`, `.exe`, `.blockmap`
- Testes: APK 594/594, Desktop 3/3, smoke OK
- Commits: app `fd9881f`, updates `ef23547`, desktop `04dc677`


---

## 2026-12-19 — Prioridade 1: renovação de licença e confirmações de leitura

Alterações **apenas no painel** (`nexfatura-control`) — não exigem novo APK nem OTA.

1. **Renovação de licença num clique** — novo botão (ícone calendário) na tabela de licenças. Estende `validUntil` em +1 ano a partir da validade atual (ou de hoje se já expirada), com confirmação. Cálculo em UTC com tratamento de 29/02; validado: `2027-12-31` → `2028-12-31` (corrigido um bug de timezone que dava `2028-12-30`).
2. **Confirmações de leitura de mensagens** — a coluna "Entregues" passou a "Confirmações" e é clicável. Novo endpoint `GET /api/admin/messages/:id/acks` devolve `installationId`, `receivedAt` e `businessName` (quando a instalação ainda existe). Modal lista quem confirmou e quando; estado vazio tratado.

**Validação:**
- Endpoint real com dados reais: mensagem id 5 devolveu 3 confirmações com timestamps.
- UI com mocks: renovação enviou `PATCH {"validUntil":"2028-12-31"}`; modal apresentou dispositivos e datas.
- `npm run build` do painel concluído; painel reiniciado e login validado.


---

## 2026-12-19 — Prioridade 1 concluída: definições pela UI

Alterações **apenas no painel** — sem novo APK/OTA (v1.27.9 mantém-se).

1. **Senha pela UI** — `POST /api/admin/password` exige senha atual, valida 12+ caracteres com letras e números, grava novo hash scrypt (`data/admin-pass.hash`, modo 0600) e cria `data/password-changed.flag` para que o `ADMIN_PASS` do ambiente deixe de ser aceite. Rate limit 5/h. A audita regista a alteração.
2. **Endereço do painel** — `GET/PATCH /api/admin/settings`, guardado na tabela `settings` (`panel_endpoint`), usado nas instruções de ativação dos aparelhos.
3. **Tema** — `panel_theme` (dark/light) com variáveis CSS claras em `:root.light`; aplicado no boot e após guardar. Novo item "Definições" na navegação.

**Validação real:**
- `GET /api/admin/settings` → endpoint e tema corretos; `PATCH` persistiu `theme: light` e voltou a `dark`.
- Troca de senha: senha errada → 403; senha fraca → 400; troca válida → nova senha funciona (200) e antiga falha (401); restaurada no fim e flag removida.
- UI com mocks: formulário enviou `{"endpoint":...,"theme":"light"}` e mostrou "Definições guardadas".
- Painel reiniciado; login com `senha-segura-2026` validado.


---

## 2026-12-19 — v1.28.0: instalações ativadas por QR passam a aparecer no painel

**Problema relatado:** depois de instalar uma licença por QR, o aparelho não aparecia em **Instalações**, offline nem online.

**Causa:** a ativação por QR/`.nxact` (`importActivationFile`) é totalmente offline e nunca chamava `/api/activate`. O heartbeat, por sua vez, rejeitava instalações não registadas com `403 "Instalação não registada"`. Resultado: o aparelho funcionava mas era invisível no painel.

**Solução:**
1. `licenses.makeActivationFile()` passa a incluir o **endereço do painel** (configurado em Definições) dentro do token assinado (325 bytes no total; QR verificado com ZXing ✅).
2. Novo endpoint `POST /api/activation/register`: verifica o token com a chave **pública** Ed25519 (`data/license-public.key`), valida licença não revogada/expirada e faz upsert em `installations` + `activatedAt`.
3. APK: `Activation.registerInstallation()` envia o token + dados do aparelho em best-effort após importação e no boot (para aparelhos ativados antes desta versão). Usa o endpoint recebido no token.
4. `Activation.setEndpoint(payload.endpoint)` garante que o telemóvel aponta para o IP correto do painel sem configuração manual.

**Validação real:** token gerado com `endpoint` → `POST /api/activation/register` → instalação apareceu em `/api/admin/installations` com `status online`, `appVersion`, `deviceModel` e `osVersion`; registo de teste removido depois.

**Publicação:** APK SHA256 `3285170a1330a54a49f87171e786061127ace0bd0723711573d5ca189872326b` (17.049.984 bytes); OTA assinado e HTTP 200; Desktop release `v1.28.0` id 489310483; testes APK 595/595, Desktop 3/3, smoke OK.

**Nota:** um ficheiro temporário de teste QR foi commitado por engano e removido em seguida nos dois repos (commits `e5dc8d7` e `cc6c59c`).


---

## 2026-12-19 — Sync por ficheiro no painel (Prioridade 1 fechada)

Alterações **apenas no painel** — sem novo APK/OTA (v1.28.0 mantém-se).

O painel não tem a chave de cifra do aparelho, por isso **nunca descriptografa** o `.enc`. Passa a atuar como **relay cifrado**:

1. `POST /api/admin/sync/import` — recebe o conteúdo do `.enc` (JSON com `ct`/`iv`), valida a estrutura do envelope, confirma que a licença existe e que a instalação pertence à licença, guarda o payload opaco em `sync_snapshots` e regista auditoria.
2. `GET /api/admin/sync/export/:id` — devolve o payload tal como foi recebido, com `Content-Disposition: attachment` (`.enc`), para colocar noutro aparelho via USB.
3. `DELETE /api/admin/sync/:id` — elimina um snapshot.
4. Nova página **Sincronização** no painel: seleção de licença e aparelho de origem, importação do ficheiro, lista de snapshots com exportação e eliminação.

**Por que funciona offline-first:** o APK exporta/importa `.enc` localmente; o painel apenas transporta o envelope cifrado entre aparelhos da mesma licença — sem ler vendas, clientes nem chaves.

**Validação real:** import de envelope sintético → apareceu em `/api/admin/sync/12` → export devolveu exatamente o mesmo conteúdo com `attachment; filename="nexfatura-sync-16.enc"` → delete removeu o snapshot. UI com mocks: página, lista, export e import renderizados sem erro.


---

## 2026-12-20 — v1.28.1: explicador local de relatório (IA — camada 2)

**Funcionalidade:** botão **Explicar resultado** na Visão Geral. Compara os últimos 30 dias com os 30 anteriores e explica a variação do lucro.

**Módulo `www/js/report-explainer.js` — guardrails:**
- **Só de leitura:** usa apenas `.toArray()`; os testes colocam `add/put/update/delete` que lançam erro se algum write for tentado.
- **Sem modelo externo e sem rede:** médias e diferenças determinísticas; nada sai do dispositivo.
- **Sem ações financeiras:** não fatura, não altera preços/descontos/stock/caixa/licenças.
- **Honesto:** se não houver vendas nos últimos 60 dias, diz isso em vez de inventar.
- Ignora vendas canceladas.

**Saída:** resumo em linguagem natural, lucro atual/anterior/delta/percentual e até 5 fatores ordenados pelo impacto absoluto (vendas, compras, despesas, categoria de despesa, produto). Cada fator mostra sinal e valor formatados em Kz.

**UI:** modal `nexfatura-explicador` com ícones SVGinline (sem emojis), métricas, lista de fatores e aviso de que é informativo e local.

**Validação:** 598/598 testes (3 novos); botão e modal verificados no browser com o bundle real; SHA256 do APK `8894b6855e83b1c9e3cc23be3fa5d9ab0c4326b023f84f1573d01706f46be7bc`; OTA assinado; release `v1.28.1` id 489520690.

**Nota:** o primeiro build falhou por DNS temporário ao resolver repositórios Maven; repetido com sucesso. O upload do `.exe` para o GitHub expirou na primeira tentativa e foi reenviado.


---

## 2026-12-20 — v1.28.2: SAF-T AO alinhado com o formato oficial 1.01_01

O utilizador forneceu a estrutura XML que o Negomil/Quianni geram (conforme esquema AGT `AuditFile 1.01_01`) e as estruturas XLSX de Produtos, Clientes e Documentos de Venda. A prioridade escolhida foi corrigir primeiro o XML.

**Desvios encontrados e corrigidos em `www/js/fiscal/saft-ao.js`:**
- `TaxTable`: `<Tax>` → `<TaxTableEntry>` com `TaxCountryRegion`.
- `Product`: `UoM` → `ProductNumberCode`.
- `Line`: acrescentados `UnitOfMeasure`, `Description` e `TaxCountryRegion`; `SettlementAmount` passa a ser sempre emitido (0.00 quando sem desconto).
- `Customer`: acrescentados `AccountID` e `SelfBillingIndicator`, removidos `CustomerType`/`Phone`/`Province`.
- `Invoice`: removido `InvoiceStatus` duplicado fora de `DocumentStatus`; acrescentados `HashControl`, `SpecialRegimes` e `SourceID` ao nível da fatura; sequência de elementos reordenada para coincidir com o exemplo oficial.
- `Header`: removidos `BusinessName` e `Province` (não presentes no exemplo oficial).

**Validação fail-closed:** nova função `validarEstrutura(xml)` chamada dentro de `buildAuditFile()` — se houver desvio conhecido, a exportação lança erro em vez de gerar um ficheiro inválido. Não substitui o XSD oficial da AGT (que não temos), mas impede os desvios identificados.

**Verificação:** XML gerado com dados de exemplo parseado por `xml.etree.ElementTree`; sequência de `Invoice` e `Line` confere com o exemplo; 602/602 testes (20 no ficheiro fiscal, incluindo validação fail-closed); smoke OK.

**Publicação:** APK SHA256 `98ba5b8c0d9d4f1a2d37a48de0e2aa50b4a08105f46f2d590960e885abce3c71`; OTA assinado; release `v1.28.2`.

**Por fazer:** importação dos XLSX do Negomil/Quianni (mapear por nome de cabeçalho, pois só as colunas visíveis são exportadas).


---

## 2026-12-20 — Manutenção da repo nexfatura-app

Ação de limpeza e atualização do repositório público:

1. **README reescrito** — passou de v1.16.0 / 533 testes para v1.28.2 / 602 testes; adicionados links para os quatro repositórios, comandos de build, fluxo de ativação por QR, OTA e documentação. Sem emojis.
2. **LICENSE MIT adicionado** — o badge do README apontava para um ficheiro inexistente.
3. **CI corrigido** — `ci.yml` só disparava em `main/master/develop`; o branch ativo é `sprint2/perf-ios`, que foi acrescentado aos gatilhos de `push` e `pull_request`.
4. **43 ficheiros legados removidos do git** — scripts `fix-*.js`, `debug_marker*.ps1`, `*_original.js`, `insert_virtual_list*.ps1`, `search_all*.ps1` e semelhantes (resíduos de depuração). Foram preservados os hooks ativos em `hooks/` (referenciados no `config.xml`), `tools/` e `bump-versao.ps1`.
5. **Segurança confirmada** — keystore, chaves privadas e certificados já estavam fora do git via `.gitignore`; nada sensível foi publicado.

Validação: 602/602 testes após a limpeza; nenhuma referência aos ficheiros removidos em `package.json`, `config.xml`, workflows ou README.
