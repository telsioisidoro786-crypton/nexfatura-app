# NexFatura — Análise de mercado e posicionamento

> Documento de referência para decisões futuras. Atualizado em 2026-12-21.

---

## 1. Nota metodológica

A ferramenta de pesquisa integrada exigia créditos indisponíveis, por esta análise usar **fontes diretas**: sites oficiais e páginas de investidores. Os números publicados são valores institucionais/comerciais, não auditorias independentes. Para Angola não existem dados públicos comparáveis — a secção sobre Negomil/Quianni baseia-se nos formatos de exportação que o próprio utilizador disponibilizou e no conhecimento do mercado local.

Fontes consultadas:
- [Loyverse](https://loyverse.com/) e [preços](https://loyverse.com/pricing)
- [Yoco](https://www.yoco.com/za/)
- [Moniepoint](https://moniepoint.com/)
- [Block / Square — Investor Relations](https://investors.block.xyz/)
- [Toast — Investor Relations](https://investors.toasttab.com/)

---

## 2. Quem existe no mercado

| Segmento | Quem | Escala pública | Característica principal |
|---|---|---|---|
| Angola — concorrência direta | Negomil, Quianni | — | ERPs locais, SAF-T AO 1.01_01 validado, exportação XLSX, canal de contabilistas |
| PDV offline global | Loyverse | 350.000+ comerciantes, 170 países, $31 mil milhões/ano em vendas, 30+ idiomas | App gratuito em telemóvel, vende offline, back-office na nuvem |
| PDV + pagamentos na África do Sul | Yoco | 250.000+ empresas | Máquinas de cartão, sem mensalidade, POS e fidelidade, "sem Wi-Fi" |
| Fintech + POS na Nigéria/África | Moniepoint | 30M+ contas, $17B TPv/mês, 26M pagamentos/dia, $250B/ano, ₦1T em crédito (2025) | POS como canal de pagamentos, banca e crédito |
| Gigantes globais | Block/Square, Toast | "billions of purchases" (Toast) | Software + pagamentos + serviços financeiros + hardware |

**Leitura:** existem produtos parecidos, mas nenhum combina simultaneamente offline-first real, fiscalidade angolana no aparelho, licenciamento criptográfico e ativação por QR. O Loyverse é o mais próximo no uso, mas é cloud-first e não tem SAF-T AO. Os ERPs angolanos são conformes mas são desktop/servidor e dependentes de infraestrutura.

---

## 3. Onde eles ganham dinheiro

| Fonte de receita | Exemplo observado |
|---|---|
| Taxa sobre pagamentos | Yoco (taxas baixas, volume alto); Moniepoint ($250B/ano processados) |
| Crédito ao comerciante | Moniepoint emprestou ₦1 trilião em 2025 |
| Hardware | Yoco vende máquinas entre R699 e R3.499 |
| Add-ons SaaS | Loyverse: histórico ilimitado $5/mês, funcionários $5/mês, inventário avançado $25/mês |
| Parceiros e integrações | Programa de parceiros Loyverse; contabilidade e e-commerce |
| Fidelidade e dados | Mantêm o comerciante dentro do ecossistema |

**Conclusão:** o dinheiro não está em vender software de PDV. O PDV é o canal que liga o comerciante a pagamentos, crédito e serviços.

---

## 4. Onde estão a acertar

1. Entrada gratuita, cobrança na profundidade (Loyverse).
2. Offline comunicado como benefício, não como limitação (Loyverse, Yoco).
3. Hardware como âncora de confiança, não como centro do produto.
4. Finanças embutidas: dados de venda viram crédito (Moniepoint, Square, Toast).
5. Conformidade local como fossa defensiva (Negomil/Quianni em Angola).
6. Canal de parceiros e contabilistas.
7. Suporte rápido, idioma local e marca confiável.

---

## 5. Posição do NexFatura

### Vantagens atuais
- Offline-first real: vende, fatura, imprime e exporta SAF-T sem internet nem servidor.
- Segurança: Ed25519, cifra autenticada, keystore, anti-tamper fail-closed, root detection.
- Ativação por QR: sem digitar ID, sem transferir ficheiro, sem rede.
- Painel com instalações, licenças, auditoria, mensagens, backup e OTA assinado.
- Camada 1 (alertas) e Camada 2 (explicador local do lucro) — análise sem modelo externo.
- Sem mensalidade, sem nuvem obrigatória e sem bloqueio de dados.

### Desvantagens face aos concorrentes
- Sem número de validação AGT próprio (o `SoftwareValidationNumber` fica vazio se não for configurado).
- Validação SAF-T estrutural, não contra o XSD oficial.
- Sem aceitação de pagamentos direta (EMIS/Multicaixa) — depende de acordo bancário.
- Sem crédito, conta bancária ou hardware próprio.
- Multi-loja apenas parcial (`branchId` no schema).
- Sem canal formal de contabilistas/parceiros.

---

## 6. Como ficar à frente do Negomil/Quianni

### Prioridade 1 — conformidade (a fossa deles)

| Ação | Estado | Por que é decisivo |
|---|---|---|
| Obter número de validação AGT e emitir `SoftwareValidationNumber` real | Pendente | É a credencial que o Negomil/Quianni já possuem. Sem ela, o nosso SAF-T é tecnicamente correto mas não "certificado". |
| Validar o XML contra o XSD oficial `1.01_01` | Pendente | Temos validação estrutural; o XSD é o padrão que eles usam. |
| Publicar declaração de conformidade no site/README | Pendente | Transforma conformidade em argumento de venda. |

### Prioridade 2 — usar o formato deles como porta de entrada

| Ação | Estado | Impacto |
|---|---|---|
| Importar os XLSX de Produtos, Clientes e Documentos de Venda | **Próximo passo** | O lojista migra do Negomil/Quianni sem perder dados. Viramos "compatíveis por design". |
| Manter exportação SAF-T idêntica ao formato oficial | ✅ v1.28.2 | O contabilista recebe o ficheiro que já conhece. |

### Prioridade 3 — explorar o que eles não têm

| Ação | Estado | Diferencial |
|---|---|---|
| APK offline-first em telemóvel barato | ✅ | Eles são ERP de secretária; nós vendemos no balcão, sem internet. |
| Ativação por QR e licenciamento Ed25519 | ✅ | Onboarding em segundos, sem digitar ID nem servidor. |
| Segurança publicada (whitepaper) | Pendente | Faz do nosso modelo de segurança uma vantagem comercial. |
| Explicador local do lucro | ✅ v1.28.1 | Nenhum ERP local oferece análise explicativa sem nuvem. |
| Modo contabilista no painel (exportação em lote, acesso só de leitura, auditoria) | Pendente | Ganha o canal que hoje é deles. |
| Multi-loja completa | Parcial (`branchId`) | Crescer com o cliente sem mudar de sistema. |
| OTA assinado | ✅ | Corrigimos e melhoramos sem loja de aplicações. |

### Prioridade 4 — não copiar

- Cloud obrigatória — destrói a nossa vantagem.
- Pagamentos próprios sem acordo bancário — risco regulatório.
- Camada 3 LLM — custo, privacidade e alucinação; decidimos não implementar.
- Contabilidade PGC completa — deliberadamente fora do escopo.

---

## 7. Síntese

O Negomil/Quianni ganham hoje por **certificação AGT, conformidade e rede de contabilistas**. O NexFatura ganha por **offline-first, mobilidade, segurança, ativação sem atrito e ausência de mensalidade**.

A jogada mais forte não é copiar o ERP deles, mas tornar o NexFatura o **destino natural de quem já usa os formatos deles**: importar os XLSX, exportar o mesmo SAF-T e dar ao contabilista uma ferramenta melhor. Depois, fechar a diferença em certificação e acrescentar as capacidades que um ERP de secretária não tem.

---

## 8. Atualizações futuras

Sempre que aparecer um dado novo de mercado (concorrente, preço, parceria, alteração fiscal), acrescentar aqui com data e fonte. Este documento é vivo e serve de base para decidir o que implementar a seguir.
