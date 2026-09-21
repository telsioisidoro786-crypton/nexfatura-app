# NexFatura — Ponto de Venda Offline

<p align="center">
  <img src="www/img/logo.png" alt="NexFatura Logo" width="120"/>
</p>

<p align="center">
  <strong>Sistema de Ponto de Venda offline para Android</strong><br>
  <em>Feito em Angola, para o mercado angolano</em>
</p>

<p align="center">
  <a href="#-funcionalidades">Funcionalidades</a> •
  <a href="#-arquitetura">Arquitetura</a> •
  <a href="#-instala%C3%A7%C3%A3o">Instalacao</a> •
  <a href="#-estrutura-do-projeto">Estrutura</a> •
  <a href="#-testes">Testes</a> •
  <a href="#-build-e-release">Build</a> •
  <a href="#-contribuindo">Contribuir</a>
</p>

---

## Funcionalidades

### Ponto de Venda (PDV)
- Carrinho de compras com busca e leitura de codigo de barras (ZXing)
- Descontos por item (Kz fixo) e por venda (Kz ou percentual, ate 100%)
- Multiplos metodos de pagamento: numerario, Multibanco, transferencia, taxa
- Recibo termico com logo da empresa, reimpresao e partilha via WhatsApp
- Vinculo opcional com encomenda de entrega a domicilio

### Produtos
- CRUD completo com categorias, precos e codigo de barras
- Geracao automatica de codigo de barras (Code128, verificacao de duplicados)
- Gestao de estoque com alerta de estoque minimo
- Ajuste manual de estoque com justificativa e historico completo (stock trail)
- Impressao de etiquetas de codigo de barras

### Registo de Caixa
- Abertura de sessao com valor de fundo
- Sangria (levantamento) e suprimento (injecao de fundo)
- Fecho cego com reconciliacao: caixa digita o valor contado, o sistema revela o esperado
- Relatorio Z (resumo do dia)

### Clientes e Credito (Fiado)
- Directorio de clientes com dados de contacto
- Sistema de credito: registo de vendas a fiado, historico de pagamentos
- Lembretes via WhatsApp com saldo devedor

### Fornecedores e Compras
- Directorio de fornecedores
- Ordens de compra com entrada de estoque automatica
- Actualizacao opcional do custo unitario dos produtos
- Contas a pagar (payables): status open/partial/paid, pagamentos parciais

### Entregas a Domicilio
- Maquina de estados: pendente > em rota > entregue / falhada
- Prova de entrega: GPS, assinatura digital, fotografia
- Cash on Delivery (COD) com proteccao anti-duplicado
- Mapa offline com cache de tiles (Leaflet + IndexedDB)
- Partilha de estado via WhatsApp

### Relatorios
- Dashboard com metricas (total vendido, ticket medio, itens vendidos)
- Grafico SVG com vista diaria (14 dias) e semanal (8 semanas)
- Historico de vendas com filtro
- Cancelamento e devolucao com repor estoque automatico
- Exportacao CSV e PDF

### Seguranca
- PIN protegido com PBKDF2 (150.000 iteracoes, salt aleatorio)
- Migracao automatica do formato legado no primeiro login
- Bloqueio de 15 minutos apos 5 tentativas erradas (por utilizador)
- Utilizadores com PIN padrao "1234" sao obrigados a mudar no primeiro acesso

### Correcoes de Bug (v1.11.1)
- **Race condition em stock**: Removida validacao immediata de stock no `addToCart()` — validao definitiva ocorre em `startSale` dentro de transacao DB (previne bloqueio falso e lost updates).
- **Timezone relatorios**: Ajustado `getCutoff()` em `reports.js` para considerar offset timezone ao calcular "inicio do dia", evitando deslocamento de um dia em Angola (UTC+1).
- **Timeout geolocation**: Refeito `getPosition()` em `deliveries.js` — remove corrida entre timeout nativo (12s) e safeguard (15s), adiciona cancelamento adequado do timeout quando posicao e obtida, e trata permissoes de forma isolada.

### Impressao Termica
- Suporte Bluetooth Classic (SPP), BLE Web API e WebUSB
- Fila de impressao FIFO com isolamento de falhas
- Impressao de recibos, etiquetas de codigo de barras e logotipo

---

## Arquitetura

```
┌─────────────────────────────────────────────────────┐
│                   CORDOVA SHELL                      │
│  ┌───────────┐  ┌──────────┐  ┌──────────────────┐ │
│  │  Plugins   │  │ WebViews │  │   Android/iOS    │ │
│  │ (BT,Cam,   │  │          │  │   Native APIs    │ │
│  │  GPS,File) │  │          │  │                  │ │
│  └─────┬─────┘  └────┬─────┘  └────────┬─────────┘ │
│        │              │                 │             │
│  ┌─────┴──────────────┴─────────────────┴─────────┐ │
│  │              CAMADA DE APLICACAO                │ │
│  │                                                 │ │
│  │  app.js (Router, Utilitarios Globais)           │ │
│  │    ├── auth.js (Login, CRUD Utilizadores)       │ │
│  │    ├── pdv.js + pdv-core.js (Ponto de Venda)    │ │
│  │    ├── products.js (Produtos, Estoque)           │ │
│  │    ├── register.js (Caixa, Sangria, Suprimento) │ │
│  │    ├── customers.js (Clientes, Credito)          │ │
│  │    ├── purchases.js (Fornecedores, Compras)     │ │
│  │    ├── deliveries.js (Entregas, COD, GPS)       │ │
│  │    ├── reports.js (Relatorios, Graficos)        │ │
│  │    └── settings.js (Configuracoes, Logo)        │ │
│  │                                                 │ │
│  │  INFRAESTRUTURA                                 │ │
│  │    ├── db.js (Dexie Schema, Migrations)         │ │
│  │    ├── security.js (PBKDF2, Lockout)            │ │
│  │    ├── printer.js (ESC/POS, BLE/USB)            │ │
│  │    ├── print-queue.js (FIFO Serial)             │ │
│  │    ├── pdf.js (Gerador PDF Custom)              │ │
│  │    └── offline-map.js (Leaflet + Tile Cache)    │ │
│  │                                                 │ │
│  │  VENDOR                                         │ │
│  │    ├── dexie.min.js (IndexedDB Wrapper)         │ │
│  │    ├── zxing.min.js (Barcode Scanner)           │ │
│  │    ├── JsBarcode.all.min.js (Barcode Generator) │ │
│  │    └── leaflet/ (Mapa Offline)                  │ │
│  └─────────────────────────────────────────────────┘ │
│                                                     │
│  ┌─────────────────────────────────────────────────┐ │
│  │              CAMADA DE DADOS                    │ │
│  │         IndexedDB via Dexie.js                  │ │
│  │    16 tabelas: products, sales, users,          │ │
│  │    customers, suppliers, deliveries, etc.       │ │
│  └─────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────┘
```

### Principios de Design

- **Offline-first**: Todos os dados ficam em IndexedDB. Nenhum backend necessario.
- **Zero dependencias externas em runtime**: Bibliotecas vendoradas localmente (Dexie, ZXing, JsBarcode, Leaflet).
- **Sepacao de responsabilidades**: Logica de negocio (pdv-core.js) separada da UI (pdv.js).
- **Seguranca em profundidade**: PBKDF2, lockout, migracao automatica, deteccao de PIN padrao.

### Stack Tecnica

| Camada | Tecnologia |
|--------|-----------|
| Plataforma | Apache Cordova (Android 23+) |
| UI | HTML/CSS/JS vanilla (SPA, sem framework) |
| Banco de Dados | IndexedDB via Dexie.js |
| Seguranca | WebCrypto API (PBKDF2-SHA256) |
| Impressao | ESC/POS via Bluetooth Serial / BLE / WebUSB |
| Mapas | Leaflet com cache offline (IndexedDB) |
| Testes | Node.js `node:test` com sandbox VM |
| Build | Gradle (Cordova Android 15.1.0) |
| OTA | GitHub Pages + manifest SHA256 |

---

## Instalacao

### Pre-requisitos

- [Node.js](https://nodejs.org/) >= 18
- [Java JDK](https://adoptium.net/) >= 17
- [Android SDK](https://developer.android.com/studio) (compileSdk 36)
- [Apache Cordova CLI](https://cordova.apache.org/docs/en/latest/) >= 12
- Git

### Passo a Passo

```bash
# 1. Clonar o repositorio
git clone https://github.com/TelsioIsidoro/nexfatura-app.git
cd nexfatura-app

# 2. Instalar dependencias
npm install

# 3. Instalar plataforma Android (so na primeira vez)
cordova platform add android

# 4. Build de desenvolvimento
cordova build android

# 5. Build de release (precisa de keystore)
cordova build android --release -- --packageType=apk

# 6. Instalar no dispositivo
cordova run android
```

### Estrutura do Keystore (Release)

O ficheiro `build.json` (excluido do git) deve conter:

```json
{
  "android": {
    "release": {
      "keystore": "nexfatura-release.keystore",
      "storePassword": "SUA_SENHA",
      "alias": "nexfatura",
      "password": "SUA_SENHA"
    }
  }
}
```

---

## Estrutura do Projeto

```
app-cordova/
├── config.xml                    # Configuracao Cordova (plugins, permissoes, SDK)
├── package.json                  # Metadados npm, versao, scripts
├── build.json                    # Configuracao de assinatura (gitignored)
├── bump-versao.ps1               # Script de sincronizacao de versao
├── hooks/
│   └── fix-gradle-memory.js      # Hook: corrige -Xmx para maquinas 4GB
├── scripts/
│   └── boot-smoke.mjs            # Smoke test de carregamento de modulos
├── tests/
│   ├── helpers/
│   │   └── env.mjs               # Sandbox VM para testes Node.js
│   └── *.test.mjs                # 14 suites de testes
├── ota-publish/
│   ├── update.json               # Manifesto de actualizacao OTA
│   └── apks/                     # Historico de APKs
├── www/                          # Assets web (deployed to Android)
│   ├── index.html                # SPA shell (1200 linhas)
│   ├── css/
│   │   └── app.css               # Design system completo (1898 linhas)
│   ├── img/
│   │   ├── icon.png              # Icone da app
│   │   └── logo.png              # Logotipo
│   ├── lib/
│   │   └── leaflet/              # Biblioteca de mapas (local)
│   └── js/
│       ├── vendor/               # Dexie.js, ZXing
│       ├── JsBarcode.all.min.js  # Geracao de codigo de barras
│       ├── app.js                # Router SPA, utilitarios globais
│       ├── db.js                 # Schema Dexie, migrations, helpers
│       ├── auth.js               # Login, CRUD utilizadores
│       ├── security.js           # PBKDF2, lockout
│       ├── pdv-core.js           # Logica pura do PDV (testavel)
│       ├── pdv.js                # Frontend do PDV
│       ├── products.js           # Produtos e estoque
│       ├── register.js           # Registo de caixa
│       ├── customers.js          # Clientes e credito
│       ├── purchases.js          # Fornecedores e compras
│       ├── deliveries.js         # Entregas a domicilio
│       ├── reports.js            # Relatorios e graficos
│       ├── settings.js           # Configuracoes da empresa
│       ├── printer.js            # Impressao termica (ESC/POS)
│       ├── print-queue.js        # Fila de impressao FIFO
│       ├── pdf.js                # Gerador PDF customizado
│       └── offline-map.js        # Mapa offline (Leaflet + IndexedDB)
└── NexFatura/                    # Vault Obsidian (gitignored)
```

### Ordene de Carregamento dos Scripts

Os scripts sao carregados no `index.html` nesta ordem exacta (dependencias primeiro):

1. `vendor/dexie.min.js`
2. `vendor/zxing.min.js`
3. `JsBarcode.all.min.js`
4. `db.js`
5. `print-queue.js`
6. `printer.js`
7. `app.js`
8. `pdv-core.js`
9. `pdv.js`
10. `products.js`
11. `register.js`
12. `customers.js`
13. `purchases.js`
14. `leaflet.js`
15. `offline-map.js`
16. `deliveries.js`
17. `pdf.js`
18. `reports.js`
19. `settings.js`
20. `security.js`
21. `auth.js`

---

## Base de Dados

16 tabelas Dexie/IndexedDB:

| Tabela | Descricao |
|--------|----------|
| `products` | Produtos com estoque, barcode, minStockThreshold |
| `categories` | Categorias de produtos |
| `sales` | Transaccoes de venda |
| `saleItems` | Itens individuais por venda |
| `registerSessions` | Sesoes de caixa (abrir/fechar) |
| `registerMovements` | Movimentos: venda, sangria, suprimento, compra, COD |
| `settings` | Configuracao da empresa (singleton, id=1) |
| `printers` | Configuracoes de impressoras salvas |
| `users` | Utilizadores com roles (admin/cashier), pinHash PBKDF2 |
| `customers` | Directorio de clientes |
| `creditTx` | Transaccoes de credito (fiado) |
| `suppliers` | Directorio de fornecedores |
| `purchases` | Ordens de compra |
| `purchaseItems` | Itens por compra |
| `deliveries` | Encomendas de entrega a domicilio |
| `deliveryItems` | Itens por entrega |
| `stockTrails` | Auditoria de movimentacoes de estoque |
| `payables` | Contas a pagar (fornecedores) |
| `errorLogs` | Log de erros (ring buffer, 50 entradas) |

---

## Testes

### Executar Todos os Testes

```bash
npm test
```

### Suites de Teste

| Suite | O que testa |
|-------|-----------|
| `pdv-core.test.mjs` | Totais, descontos (% e Kz), construtor de entrega, WhatsApp |
| `auth-security.test.mjs` | PBKDF2 hash/verify, migracao legada, lockout |
| `cod.test.mjs` | COD anti-duplicado, decisao de cobranca |
| `print-queue.test.mjs` | Serializacao FIFO, isolamento de falhas |
| `format-kz.test.mjs` | Formatacao de moeda pt-AO ("1.250,50 Kz") |
| `escape-html.test.mjs` | Prevencao de XSS em atributos |
| `csv.test.mjs` | Exportacao CSV pt-AO (ponto-e-virgula) |
| `error-log.test.mjs` | Ring buffer de 50 entradas, deduplicacao |
| `pdf-smoke.test.mjs` | Estrutura PDF valida, acentos, multi-pagina |
| `payables.test.mjs` | Lifecycle open/partial/paid, pagamentos parciais |
| `parse-currency.test.mjs` | Parsing de entrada de moeda pt-AO |
| `stocktrail.test.mjs` | Construtor de movimentacao de estoque |
| `db-migrations.test.mjs` | Migracoes: settings, admin, backfill, defaults |
| `db-helpers.test.mjs` | hashPin, generateReceiptNumber, generateBarcode |
| `stock-race-test.mjs` | Valida que addToCart nao bloqueia stock prematuramente |
| `timezone-report-test.mjs` | Valida getCutoff() com fuso horario Angola (UTC+1) |
| `geolocation-timeout-test.mjs` | Valida getPosition() handling de timeouts e permissoes |

### Smoke Test de Boot

```bash
node scripts/boot-smoke.mjs
```

Carrega todos os 20 modulos na ordem exacta do `index.html` e verifica que nenhum lancar erro na inicializacao.

### Como Funcionam os Testes

Os testes rodam em Node.js (sem navegador) usando um sandbox VM que simula o `window` do browser:

- `localStorage` e `sessionStorage` simulados com Map
- `document.readyState = 'loading'` impede o boot automatico do `app.js`
- `crypto` do Node.js e reutilizado para PBKDF2
- Modulos sao carregados via `vm.runInNewContext`

---

## Build e Release

### Build de Desenvolvimento

```bash
cordova build android
```

### Build de Release

```bash
cordova build android --release -- --packageType=apk
```

O APK e gerado em:
```
platforms/android/app/build/outputs/apk/release/app-release.apk
```

### Bump de Versao

```bash
# Bump de patch (1.11.0 -> 1.11.1)
.\bump-versao.ps1

# Bump de minor (1.11.0 -> 1.12.0)
.\bump-versao.ps1 -Minor

# Bump de major (1.11.0 -> 2.0.0)
.\bump-versao.ps1 -Major

# Definir versao explicitamente
.\bump-versao.ps1 -Set 1.12.0
```

O script sincroniza a versao em 3 ficheiros:
1. `package.json` -> `"version"`
2. `config.xml` -> `widget version="X.Y.Z"`
3. `www/js/app.js` -> `App.updateConfig.version` + `versionCode`

### Actualizacao OTA

1. Colocar o APK em `ota-publish/apks/`
2. Actualizar `ota-publish/update.json` com a nova versao, SHA256 e changelog
3. Fazer push para o GitHub (GitHub Pages serve o manifesto)

```json
{
  "version": "1.11.0",
  "versionCode": 11100,
  "releaseDate": "2026-08-25",
  "downloadUrl": "https://telsioisidoro786-crypton.github.io/nexfatura-updates/apks/nexfatura-1.11.0.apk",
  "sha256": "...",
  "changelog": ["Descricao da actualizacao"]
}
```

---

## Plugins Cordova

| Plugin | Funcao |
|--------|-------|
| `cordova-plugin-bluetooth-serial` | Impressao via Bluetooth Classic |
| `cordova-plugin-camera` | Captura de logo e fotografia de entrega |
| `cordova-plugin-file` | Acesso a ficheiros (PDF, APK) |
| `cordova-plugin-file-opener2` | Abrir PDFs e APKs |
| `cordova-plugin-geolocation` | GPS para entregas |
| `cordova-plugin-inappbrowser` | Links externos |
| `cordova-plugin-splashscreen` | Tela de splash |
| `cordova-plugin-x-socialsharing` | Partilha via WhatsApp |
| `phonegap-plugin-barcodescanner` | Leitura de codigo de barras |
| `cordova-plugin-android-permissions` | Permissoes Android em runtime |

---

## Contribuindo

### Padroes de Codigo

- **IIFEs**: Cada modulo expoe uma unica global em `window` (ex: `window.PDV`, `window.Auth`)
- **Ordem de dependencia**: scripts devem ser carregados na ordem listada acima
- **Tratamento de erros**: sempre usar try/catch, registar em `App.pushErrorLog()`
- **Formatacao de moeda**: sempre usar `App.formatKz()` para valores em Kz
- **Escape HTML**: sempre usar `App.escapeHtml()` antes de inserir no DOM
- **Nomenclatura**: camelCase para funcoes/variaveis, PascalCase para "classes" (Auth, Security)

### Adicionar um Novo Modulo

1. Criar o ficheiro em `www/js/meu-modulo.js`
2. Seguir o padrao IIFE:
   ```javascript
   /* meu-modulo.js */
   window.MeuModulo = (function () {
     'use strict';
     
     function minhaFuncao() { /* ... */ }
     
     return { minhaFuncao };
   })();
   ```
3. Adicionar o `<script>` no `index.html` (na posicao correcta de dependencia)
4. Adicionar ao `scripts/boot-smoke.mjs`
5. Criar teste em `tests/meu-modulo.test.mjs`

### Adicionar um Novo Teste

1. Criar `tests/meu-modulo.test.mjs`
2. Usar o sandbox do `tests/helpers/env.mjs`:
   ```javascript
   import { describe, it } from 'node:test';
   import assert from 'node:assert/strict';
   import { createSandbox, loadModule } from './helpers/env.mjs';
   
   describe('MeuModulo', () => {
     it('deve fazer algo', () => {
       const sb = createSandbox();
       loadModule(sb, 'db.js');
       loadModule(sb, 'meu-modulo.js');
       // testes...
     });
   });
   ```
3. Executar: `node --test tests/meu-modulo.test.mjs`

### Commits

- Usar mensagens em portugues ou ingles
- Formato: `tipo: descricao curta` (ex: `fix: corrigir fecho de caixa com sangria pendente`)
- Tipos: `feat`, `fix`, `refactor`, `test`, `docs`, `chore`

---

## Licenca

[Apache License 2.0](LICENSE)

---

## Autor

**NexFatura Team** — Telsio Isidoro

- GitHub: [@TelsioIsidoro](https://github.com/TelsioIsidoro)
- Email: dev@nexfatura.com
