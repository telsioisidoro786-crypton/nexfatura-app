# NexFatura — PDV Offline

> Sistema de ponto de venda offline-first para Angola. Faturação AGT/SAF-T, stock, clientes, entregas, compras, despesas, relatórios e impressão térmica — sem depender de internet.

![Versão](https://img.shields.io/badge/versão-1.28.2-059669?style=for-the-badge)
![Testes](https://img.shields.io/badge/testes-602%2F602-059669?style=for-the-badge)
![Plataforma](https://img.shields.io/badge/plataforma-Cordova%20Android-059669?style=for-the-badge)
![Licença](https://img.shields.io/badge/licença-MIT-059669?style=for-the-badge)

---

## Sobre

O NexFatura é um PDV pensado para pequenos e médios negócios em Angola. Funciona inteiramente no aparelho: não exige servidor, nuvem nem mensalidade. Quando há rede, sincroniza de forma opcional com o **NexFatura Desktop** e o **NexFatura Control**; quando não há, continua a vender normalmente.

O projeto é composto por quatro repositórios:

| Repositório | Função |
|---|---|
| [nexfatura-app](https://github.com/telsioisidoro786-crypton/nexfatura-app) | APK/Android (este repositório) |
| [nexfatura-desktop](https://github.com/telsioisidoro786-crypton/nexfatura-desktop) | Aplicação Windows (Electron) |
| [nexfatura-control](https://github.com/telsioisidoro786-crypton/nexfatura-control) | Painel de administração (Node + React/ShadCN) — distribuído localmente |
| [nexfatura-updates](https://github.com/telsioisidoro786-crypton/nexfatura-updates) | Manifesto OTA assinado e APKs publicados |

---

## Funcionalidades

### PDV e vendas
- Carrinho persistente, desconto em Kz ou percentagem, troco e taxa de entrega
- Pagamento misto, dinheiro, Multicaixa, Express e fiado
- Leitura de códigos de barras e QR com Google ML Kit (offline)
- Recibo térmico Bluetooth (APK) e USB (Desktop), duas vias e QR fiscal
- Proformas com conversão em venda e documento fiscal

### Fiscalidade AGT / SAF-T AO
- Emissão de **FT** e **NC** com numeração sequencial e cadeia de hash
- Assinatura digital dos documentos e verificação de integridade
- Exportação **SAF-T (AO) 1.01_01** alinhada com o formato oficial da AGT
- Validação estrutural do XML antes de exportar (fail-closed)
- Documentos fiscais append-only

### Gestão
- Produtos com stock mínimo, lotes/validade e etiquetas
- Clientes com fiado, extratos e lembretes
- Compras, fornecedores, contas a pagar e pagamentos parciais
- Despesas operacionais, entregas com GPS e caixa físico (abertura, sangria, fecho)
- Contratos recorrentes, alertas de stock e validade

### Análise e IA local
- Visão Geral com vendas, pedidos, ticket médio, lucro real, compras e despesas
- Gráficos de pagamentos, top produtos e evolução
- **Alertas acionáveis** (stock, lotes, fiscal, entregas, fiado)
- **Explicador do resultado**: compara 30 dias com os anteriores e explica o lucro
  com regras determinísticas — 100 % local, só leitura, sem modelo externo

### Segurança e licenciamento
- Cifra autenticada dos dados em repouso e PBKDF2 com bloqueio progressivo
- Licenciamento **Ed25519** com ativação offline por `.nxact`
- Ativação por **QR Code**: o telemóvel lê o código gerado no painel, sem digitar o ID
- Keystore/Keychain, anti-tamper fail-closed e deteção de root
- OTA assinado Ed25519 com pinning; CSRF, scrypt e rate limiting no painel

### Sincronização
- APK ↔ Desktop por nuvem cifrada ou ficheiro `.enc` via USB
- O painel funciona como relay cifrado de snapshots `.enc` (nunca lê os dados)
- Contadores globais por blocos com fallback offline

---

## Começar a usar

### Requisitos
- Node.js 18+ e npm
- Android SDK e JDK 17 para builds Android
- Cordova CLI (`npm i -g cordova`)

### Comandos

```bash
npm install          # instalar dependências
npm test             # executar os 602 testes
npm run bundle       # gerar www/dist/app.bundle.js
node scripts/prebuild-smoke.mjs   # validação antes da build
npm run build:android:release     # gerar o APK release
```

O painel de administração é arrancado com `start-panel.bat` na pasta `nexfatura-control` e fica disponível em `https://127.0.0.1:8787`. As credenciais e o certificado são configurados localmente — ver `DEPLOY-HTTPS.md`.

### Ativação

1. No painel, abrir **Licenças** e gerar o **QR de ativação**.
2. No aparelho, escolher **Ler QR de ativação** no ecrã de ativação.
3. O aparelho regista-se automaticamente no painel assim que tiver rede.

O ficheiro `.nxact` e o botão "Mostrar ID do dispositivo" continuam disponíveis como alternativas.

---

## Atualizações (OTA)

O manifesto assinado está em:
`https://telsioisidoro786-crypton.github.io/nexfatura-updates/update.json`

Os instaladores Windows e as notas de release estão em:
`https://github.com/telsioisidoro786-crypton/nexfatura-desktop/releases/latest`

---

## Documentação

| Ficheiro | Conteúdo |
|---|---|
| `ARCHITECTURE.md` | Arquitetura e fluxo de dados |
| `MARKET.md` | Pesquisa de mercado e posicionamento face à concorrência |
| `REPORT.md` | Relatório técnico e estado das publicações |
| `HISTORY.md` | Histórico de versões |
| `CHECKLIST.md` | Rotina de publicação e pendências |
| `decisions.md` | Decisões técnicas e segurança |

---

## Licença

MIT — ver [LICENSE](LICENSE).
