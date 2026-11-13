# 🧾 NexFatura — PDV Offline

> Sistema de ponto de venda offline para Angola — faturação AGT/SAF-T, gestão de stock, clientes, entregas, compras e relatórios, tudo sem depender da internet.

[![Versão](https://img.shields.io/badge/versão-1.13.1-059669?style=for-the-badge)](https://github.com/telsioisidoro786-crypton/nexfatura-app/releases)
[![Plataforma](https://img.shields.io/badge/plataforma-Cordova%20Android-059669?style=for-the-badge)](https://cordova.apache.org/)
[![Licença](https://img.shields.io/badge/licença-MIT-059669?style=for-the-badge)](LICENSE)

---

## 📖 Sobre

**NexFatura** é um PDV (Ponto de Venda) 100 % **offline-first** pensado para pequenos e médios negócios em Angola. Funciona inteiramente no aparelho — sem servidor, sem nuvem, sem mensalidade — e está preparado para a conformidade fiscal da **AGT (Direção Geral dos Impostos)** com emissão de documentos fiscais (FT/NC), cadeia de hash e exportação SAF-T (AO).

### ✨ Destaques da versão 1.13.1

| Área | O que há de novo |
|------|------------------|
| **🧾 Documentos Fiscais** | Nova vista completa: lista de FT/NC emitidas, verificação da cadeia de hash, assinatura RSA-PSS, fila de sincronização e exportação SAF-T (AO). |
| **📦 Alerta de stock baixo** | Badge no header dos produtos avisa quando o stock está abaixo do limiar (padrão: 5 unidades, configurável em Definições). |
| **🔒 Imutabilidade fiscal** | Documentos fiscais são append-only: não se apagam nem se alteram — apenas assinam e sincronizam. |
| **🎨 Marca própria** | Logótipo vetorial esmeralda, sem "cara de IA", sem roxo. Interface limpa e profissional. |

---

## 🚀 Funcionalidades

### PDV (Caixa)
- Venda rápida com código de barras (câmera ou digitação)
- Carrinho persistente (sobrevive a fecho abrupto da app)
- Múltiplos métodos de pagamento: dinheiro, Express, transferência, crédito ao cliente
- Aviso imediato quando a venda esgota ou baixa o stock de um produto

### Fiscal AGT / SAF-T (Angola)
- Emissão automática de **FT** (Fatura) e **NC** (Nota de Crédito) por série
- Numeração sequencial sem gaps, com cadeia de hash (DP 312/18)
- Assinatura digital RSA-PSS em cada documento
- Verificação da integridade da cadeia (deteta adulterações)
- Exportação de ficheiro **SAF-T (AO)** para auditoria da AGT

### Gestão
- **Produtos**: cadastro, código de barras, preço, stock, limiar mínimo, categoria
- **Clientes**: cadastro, NIF, contacto, saldo a crédito (fiado)
- **Entregas**: acompanhamento de entregas a domicílio com pagamento na entrega
- **Compras**: registo de entradas de stock por fornecedor, com geração de dívida a pagar
- **Caixa (Register)**: abertura/fecho de sessão, sangria, suprimento, histórico de movimentos

### Relatórios
- Total vendido, nº de pedidos, descontos concedidos
- Filtro por período (hoje, 7 dias, 30 dias, personalizado)
- Top de produtos, repartição por método de pagamento
- Exportação CSV e PDF (gerados localmente, sem bibliotecas externas)

---

## 🛠️ Tecnologias

- **Cordova** — embalagem para Android (APK)
- **Dexie / IndexedDB** — base de dados local offline
- **Rollup** — bundler único (`dist/app.bundle.js`), sem CDN
- **Web Crypto API** — assinatura RSA-PSS e hash SHA-256
- **Vanilla JavaScript** — sem frameworks pesados, arranque rápido em aparelhos modestos

---

## 📱 Como instalar

### Via OTA (recomendado)
Se já tem o NexFatura instalado:

1. Abra a aplicação
2. Vá a **Definições → Verificar atualizações**
3. Se aparecer **Nova versão 1.13.1**, toque em **Atualizar**
4. O APK é descarregado, verificado pela assinatura digital e instalado

### Via APK direto
Baixe o ficheiro em:  
👉 `https://telsioisidoro786-crypton.github.io/nexfatura-updates/apks/nexfatura-1.13.1.apk`

> ⚠️ No Android, ative a opção «Instalar aplicações de fontes desconhecidas» para o navegador que vai usar.

---

## 🏗️ Estrutura do projeto

```
app-cordova/
├── www/
│   ├── index.html              # Shell da aplicação (SPA de página única)
│   ├── dist/
│   │   └── app.bundle.js       # Bundle único (gerado pelo Rollup)
│   ├── img/                    # Logótipo e ícones (vetorial SVG + rasterizado)
│   ├── i18n/                   # Traduções (pt-AO, en, es, fr)
│   ├── css/app.css             # Tokens de tema (esmeralda, claro/escuro)
│   └── js/
│       ├── app.js              # Router, utilitários globais, alerta de stock
│       ├── db.js               # Dexie schema + migrações v1→v10
│       ├── pdv.js              # Lógica do ponto de venda
│       ├── products.js         # Catálogo e ajustes de stock
│       ├── customers.js        # Clientes e crédito
│       ├── deliveries.js       # Entregas
│       ├── purchases.js        # Compras e fornecedores
│       ├── reports.js          # Relatórios (CSV/PDF)
│       ├── register.js         # Sessão de caixa
│       ├── settings.js         # Definições (empresa, tema, língua, limiar stock)
│       ├── login.js / auth.js  # Autenticação e RBAC (admin/lojista/caixista)
│       ├── fiscal/             # Motor fiscal AGT/SAF-T
│       │   ├── index.js        # Montagem → window.Fiscal
│       │   ├── store.js        # Documentos append-only + assinatura
│       │   ├── sync.js         # Fila de sincronização offline (outbox)
│       │   ├── saft-ao.js      # Exportador SAF-T (AO)
│       │   ├── hashchain.js    # Cadeia de hash (DP 312/18)
│       │   ├── money.js / tax-rules.js / validate.js / sequence.js / sha256.js
│       ├── fiscal-ui.js        # UI «Documentos Fiscais» (v1.14)
│       └── vendor/             # Dexie, ZXing, JsBarcode (não bundlados)
├── tests/                      # Testes unitários + E2E (Playwright)
├── config.xml                  # Configuração Cordova
├── package.json
└── build-android.log           # Log do último build (temporário)
```

---

## 🔐 Segurança e conformidade

- **Documentos fiscais imutáveis**: hooks da base de dados recusam qualquer `UPDATE`/`DELETE` em `fiscalDocs` fora do fluxo oficial de assinatura
- **Assinatura RSA-PSS**: cada documento fiscal é assinado com chave gerada localmente
- **Cadeia de hash**: o hash de cada documento incorpora o hash do anterior — qualquer alteração retroativa é detetada pela verificação da cadeia
- **OTA assinado**: o manifesto de atualização é assinado com Ed25519; a aplicação recusa atualizações com assinatura inválida
- **Sem dados na nuvem**: tudo fica no aparelho. Backups manuais via «Exportar Backup» (com checksum)

---

## 🧪 Como contribuir / desenvolver

### Pré-requisitos
- Node.js (v18+)
- Android Studio + SDK (para build do APK)

### Comandos úteis

```bash
# Instalar dependências
npm install

# Rodar testes unitários
npm test

# Rodar testes E2E (Playwright)
npm run test:e2e

# Gerar o bundle (obrigatório após editar www/js/*.js)
npm run bundle

# Build do APK de release
npm run build:android:release

# Verificar formatação (ficheiro por ficheiro — nunca lint:fix global)
npx prettier --write www/js/app.js
```

> ⚠️ **Regra de ouro**: nunca rode `lint:fix` global. Formate ficheiro por ficheiro com Prettier e rode `node --check` após cada edição de JS.

---

## 📊 Versão atual

**v1.13.1** — publicado via OTA  
📅 Lançamento: 14 de novembro de 2026  
📦 APK: 4.71 MB  
🔑 Assinado com Ed25519

---

## 📞 Suporte

Problemas ou sugestões? Abra uma [issue](https://github.com/telsioisidoro786-crypton/nexfatura-app/issues) no repositório ou contacte o programador responsável.

---

**NexFatura** — O seu ponto de venda, sempre ligado ao negócio, mesmo sem internet.
