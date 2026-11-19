# 🧾 NexFatura — PDV Offline

> Sistema de ponto de venda offline para Angola — faturação AGT/SAF-T, gestão de stock, clientes, entregas, compras, relatórios, impressora térmica Bluetooth e scanner de código de barras via ML Kit. Tudo sem depender da internet.

[![Versão](https://img.shields.io/badge/versão-1.16.0-059669?style=for-the-badge)](https://github.com/telsioisidoro786-crypton/nexfatura-app/releases)
[![Plataforma](https://img.shields.io/badge/plataforma-Cordova%20Android-059669?style=for-the-badge)](https://cordova.apache.org/)
[![Licença](https://img.shields.io/badge/licença-MIT-059669?style=for-the-badge)](LICENSE)
[![Testes](https://img.shields.io/badge/testes-533%2F533-059669?style=for-the-badge)](https://github.com/telsioisidoro786-crypton/nexfatura-app/actions)
[![OTA](https://img.shields.io/badge/OTA-v1.16.0-059669?style=for-the-badge)](https://github.com/telsioisidoro786-crypton/nexfatura-updates)

---

## 📖 Sobre

**NexFatura** é um PDV (Ponto de Venda) 100 % **offline-first** pensado para pequenos e médios negócios em Angola. Funciona inteiramente no aparelho — sem servidor, sem nuvem, sem mensalidade — e está preparado para a conformidade fiscal da **AGT (Direção Geral dos Impostos)** com emissão de documentos fiscais (FT/NC), cadeia de hash e exportação SAF-T (AO).

### ✨ Destaques da versão 1.16.0

| Área | O que há de novo |
|------|------------------|
| **🔒 Segurança completa** | Blindagem total: integridade do bundle, assinatura APK, `AndroidInsecureFileAccessEnabled=false`, keystore com senha forte, `auditLog` criptografado, JWT de sessão, timeout absoluto (8h) e inatividade (15 min), rate limiting de login |
| **💱 Câmbio de moeda** | Frankfurter API (AOA → USD, EUR) com cache offline em IndexedDB |
| **📍 Geocoding híbrido** | Nominatim online quando há conexão; cache offline (IndexedDB) quando não há |
| **🖨️ Impressora térmica** | ESC/POS via Bluetooth (plugin Cordova dedicado) — recibos físicos no cliente |
| **📷 Scanner de código de barras** | Google ML Kit — leitura rápida e offline de EAN-13, UPC, QR, etc. |
| **🧾 Documentos Fiscais** | FT/NC com cadeia de hash, assinatura RSA-PSS, exportação SAF-T (AO) |
| **📦 Alerta de stock** | Badge no header quando stock abaixo do limiar (configurável em Definições) |

---

## 🚀 Funcionalidades

### PDV (Caixa)
- Venda rápida com código de barras (câmera via ML Kit ou digitação)
- Carrinho persistente (sobrevive a fecho abrupto da app)
- Múltiplos métodos de pagamento: dinheiro, Express, transferência, crédito ao cliente
- Aviso imediato quando a venda esgota ou baixa o stock de um produto
- Impressão de recibo em impressora térmica Bluetooth

### Fiscal AGT / SAF-T (Angola)
- Emissão automática de **FT** (Fatura) e **NC** (Nota de Crédito) por série
- Numeração sequencial sem gaps, com cadeia de hash (DP 312/18)
- Assinatura digital RSA-PSS em cada documento
- Verificação da integridade da cadeia (deteta adulterações)
- Exportação de ficheiro **SAF-T (AO)** para auditoria da AGT
- Documentos fiscais são **append-only**: não se apagam nem se alteram

### Gestão
- **Produtos**: cadastro, código de barras, preço, stock, limiar mínimo, categoria
- **Clientes**: cadastro, NIF, contacto, saldo a crédito (fiado), endereço com geocoding
- **Entregas**: acompanhamento de entregas a domicílio com pagamento na entrega e geocoding
- **Compras**: registo de entradas de stock por fornecedor, com geração de dívida a pagar
- **Caixa (Register)**: abertura/fecho de sessão, sangria, suprimento, histórico de movimentos
- **Pro-forma**: orçamentos com estados (rascunho, enviado, aceite, rejeitado, expirado, convertido)

### Relatórios
- Total vendido, nº de pedidos, descontos concedidos
- Filtro por período (hoje, 7 dias, 30 dias, personalizado)
- Top de produtos, repartição por método de pagamento
- Exportação CSV e PDF (gerados localmente, sem bibliotecas externas)

---

## 🛡️ Segurança e conformidade

| Camada | Proteção |
|--------|----------|
| **Código** | Bundle ofuscado, hash de integridade (`app.bundle.hash`) verificado no boot |
| **APK** | Assinatura com keystore RSA-2048; certificado SHA-256 verificado em tempo de execução |
| **Dispositivo** | FLAG_SECURE (sem screenshot), anti-root, anti-debug, anti-inspeção (F12/DevTools) |
| **Dados** | Criptografia AES-GCM-256 em repouso (clientes, fornecedores, vendas, compras, proformas, definições, auditoria) |
| **Backup** | Backup automático encriptado opcional (AES-GCM + PIN), cloud-sync com retry |
| **Acesso** | RBAC (admin 9 views, lojista 8, caixista 3), PIN forçado na primeira login, lockout após 5 falhas (15 min) |
| **Sessão** | Timeout de inatividade (15 min), timeout absoluto (8h), token JWT verificado em cada navegação |
| **Privacidade** | Consentimento LGPD/GDPR, esquecimento, anonimização, portabilidade de dados |

---

## 📱 Como instalar

### Via OTA (recomendado)
Se já tem o NexFatura instalado:

1. Abra a aplicação
2. Vá a **Definições → Verificar atualizações**
3. Se aparecer **Nova versão 1.16.0**, toque em **Atualizar**
4. O APK é descarregado, verificado pela assinatura Ed25519 e instalado

### Via APK direto
Baixe o ficheiro em:  
👉 `https://telsioisidoro786-crypton.github.io/nexfatura-updates/apks/nexfatura-1.16.0.apk`

> ⚠️ **Nota importante:** A versão 1.16.0 foi assinada com uma **nova keystore**. No Android, não é possível atualizar um APK assinado com chave diferente. Desinstale a versão antiga antes de instalar a 1.16.0.
>
> Ative a opção «Instalar aplicações de fontes desconhecidas» para o navegador que vai usar.

---

## 🏗️ Estrutura do projeto

```
app-cordova/
├── www/
│   ├── index.html              # Shell da aplicação (SPA de página única)
│   ├── dist/
│   │   ├── app.bundle.js       # Bundle único (gerado pelo Rollup)
│   │   └── app.bundle.hash     # SHA-256 do bundle (verificação de integridade)
│   ├── img/                    # Logótipo e ícones (vetorial SVG)
│   ├── i18n/                   # Traduções (pt-AO, en, es, fr)
│   ├── css/app.css             # Tokens de tema (esmeralda, claro/escuro)
│   └── js/
│       ├── app.js              # Router, utilitários globais, alerta de stock, OTA config
│       ├── db.js               # Dexie schema + migrações v1→v14 + campos sensíveis
│       ├── pdv.js              # Lógica do ponto de venda
│       ├── products.js         # Catálogo e ajustes de stock
│       ├── customers.js        # Clientes e crédito
│       ├── deliveries.js       # Entregas com geocoding
│       ├── purchases.js        # Compras e fornecedores
│       ├── reports.js          # Relatórios (CSV/PDF)
│       ├── register.js         # Sessão de caixa
│       ├── settings.js         # Definições (empresa, tema, câmbio, geocoding, impressora, scanner)
│       ├── login.js / auth.js  # Autenticação, RBAC, JWT, session timeout
│       ├── crypto.js           # PBKDF2-SHA256 + AES-GCM-256 (dados em repouso)
│       ├── audit.js            # Auditoria de acesso
│       ├── privacy.js          # LGPD/GDPR (consentimento, esquecimento, anonimização)
│       ├── cloud-sync.js       # Backup remoto com retry + histórico
│       ├── fx.js               # Câmbio via Frankfurter API (cache offline)
│       ├── geocoding.js        # Geocoding híbrido (Nominatim + cache IndexedDB)
│       ├── printer.js          # Impressão térmica (Bluetooth Serial / Web Bluetooth / WebUSB)
│       ├── printer-escpos.js   # Impressora térmica ESC/POS via plugin Cordova dedicado
│       ├── scanner-mlkit.js    # Leitor de código de barras via Google ML Kit
│       ├── print-queue.js      # Fila FIFO de impressão (serialização)
│       ├── crash-reporter.js   # Captura de erros offline-first
│       ├── fiscal/             # Motor fiscal AGT/SAF-T
│       │   ├── index.js        # Montagem → window.Fiscal
│       │   ├── store.js        # Documentos append-only + assinatura RSA-PSS
│       │   ├── sync.js         # Fila de sincronização offline (outbox)
│       │   ├── saft-ao.js      # Exportador SAF-T (AO)
│       │   ├── hashchain.js    # Cadeia de hash (DP 312/18)
│       │   ├── money.js / tax-rules.js / validate.js / sequence.js / sha256.js
│       ├── fiscal-ui.js        # UI «Documentos Fiscais» (v1.14)
│       ├── proforma.js         # Lógica de pro-forma
│       ├── proforma-ui.js      # UI de pro-forma
│       ├── offline-map.js      # Mapa offline (Leaflet com cache de tiles)
│       ├── notifications.js    # Notificações locais (Cordova + Web API)
│       ├── root-detection.js   # Detecção de dispositivo rootado
│       ├── app-protection.js   # Anti-inspeção, anti-debug, FLAG_SECURE
│       └── vendor/             # Dexie, ZXing, JsBarcode (não bundlados)
├── plugins/                    # Plugins Cordova (bluetooth-printer, mlkit, etc.)
├── tests/                      # Testes unitários + E2E (Playwright)
├── config.xml                  # Configuração Cordova
├── package.json
└── build.json                  # Configuração de signing do APK (keystore)
```

---

## 🔐 Segurança — Checklist completo

| Item | Status |
|------|--------|
| Ofuscação de código JS | ✅ |
| Root detection nativo (Android) | ✅ |
| Verificação de assinatura APK (SHA-256 do certificado) | ✅ |
| Integridade do bundle (hash separado) | ✅ |
| Backup criptografado (AES-GCM + PIN) | ✅ |
| Session timeout absoluto (8h) | ✅ |
| Token JWT de sessão | ✅ |
| Rate limiting de login (5 falhas → 15 min) | ✅ |
| `AndroidInsecureFileAccessEnabled = false` | ✅ |
| Keystore com senha forte | ✅ |
| `auditLog.details` criptografado | ✅ |
| FLAG_SECURE (sem screenshot) | ✅ |
| Anti-debug / Anti-inspeção | ✅ |
| LGPD/GDPR (consentimento, esquecimento, anonimização, portabilidade) | ✅ |
| Cloud sync com retry + histórico | ✅ |

---

## 🧪 Como contribuir / desenvolver

### Pré-requisitos
- Node.js (v18+)
- Android Studio + SDK (para build do APK)
- Conexão com internet (apenas para build do Gradle e atualizações OTA)

### Comandos úteis

```bash
# Instalar dependências
npm install

# Rodar testes unitários
npm test

# Rodar testes E2E (Playwright — máquina com ≥4 GB RAM recomendado)
npm run test:e2e

# Gerar o bundle (obrigatório após editar www/js/*.js)
npm run bundle

# Build do APK de release
npm run build:android:release

# Verificar formatação (ficheiro por ficheiro — nunca lint:fix global)
npx prettier --write www/js/app.js

# Verificar sintaxe de um ficheiro JS
node --check www/js/app.js
```

> ⚠️ **Regras de ouro:**
> 1. Nunca rode `lint:fix` global. Formate ficheiro por ficheiro com Prettier.
> 2. Rode `node --check` após cada edição de JS.
> 3. Após editar qualquer ficheiro em `www/js/`, rode `npm run bundle` antes de testar no Android.
> 4. O `index.html` carrega **apenas** `dist/app.bundle.js` — nunca edite ficheiros soltos em `www/js/` para teste direto no navegador.

---

## 📊 Versão atual

**v1.16.0** — publicado via OTA  
📅 Lançamento: 19 de novembro de 2026  
📦 APK: 15.60 MB  
🔑 Assinado com Ed25519 (nova keystore)  
🔗 Manifesto OTA: `https://telsioisidoro786-crypton.github.io/nexfatura-updates/update.json`

---

## 📞 Suporte

Problemas ou sugestões? Abra uma [issue](https://github.com/telsioisidoro786-crypton/nexfatura-app/issues) no repositório ou contacte o programador responsável.

---

## 📄 Licença

MIT License — veja o ficheiro `LICENSE` para detalhes.

---

**NexFatura** — O seu ponto de venda, sempre ligado ao negócio, mesmo sem internet.
