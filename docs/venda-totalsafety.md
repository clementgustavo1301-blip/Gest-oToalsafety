# Venda Totalsafety

[← Documentação](README.md)

Aba **Venda Totalsafety** (`/vendas-totalsafety`, menu para SST, Diretoria/Admin e IPA). Recebe do ClickUp as vendas **ganhas** com **Contratação = TOTALSAFETY** (lista "🤝 Negócios") e organiza o início do cliente:

1. **Empresa e contrato** — acha a empresa pelo CNPJ; se não existir, cadastra (com grupo novo ou existente) pelas funções do sistema. Com a empresa ligada, o **contrato** da venda: o formulário "Novo Contrato" do sistema (`AddContractModal` + `addContract`, tabela `contracts`), já com descrição e valor da venda, ou um contrato que a empresa já tem. "Anexar contrato" (ou "Trocar arquivo do contrato") envia o PDF/DOC pelo upload do sistema e grava no contrato; "Alterar datas (renovação)" corrige início/fim (ambos por `updateContract`).
2. **Entregáveis** — o **painel de Entregáveis do sistema** (`DeliverablesViewer`) só com os da venda: "Registrar Entregável" (o mesmo formulário), "Cadastrar em Lote", cartões, Tornar Pendente/Marcar Entregue, editar, anexar PDF. O que for cadastrado ali fica ligado à venda; dá também para ligar entregáveis que a empresa já tem (sem alterá-los).
3. **Palestra/Treinamento** — o **calendário de treinamentos da empresa** (`TrainingCalendar`, o da aba Calendário) com o "Novo Agendamento na Agenda".
4. **Integração SGG** — a própria aba Integração, aberta dentro da venda.
5. **Acompanhamento ("mini ClickUp")** — separado em: **Entregáveis** (progresso "N de M concluídos", cada um com a etiqueta de status dos cartões do sistema — `STATUS_CONFIG` exportado do `DeliverablesViewer` — e a validade; a gestão fica no passo 2), contrato com o aviso de renovação, **Comentários** da equipe (20 por vez, mais novos primeiro, "Carregar mais comentários"), **Anexos** (os do card + enviados) e **Auditoria** (mudanças de status da venda: quem e quando). Comentário e auditoria não se misturam.

## Ver PDF dentro da tela
Contrato, anexos enviados e o arquivo dos cartões de entregável (botão **Visualizar**, só dentro da venda) abrem numa janela na própria tela, com o leitor de PDF do navegador (páginas, zoom, baixar, imprimir); imagens também. Outros tipos e o botão "Abrir em nova aba" abrem fora. Fecha com Esc ou no X.
Os **anexos do ClickUp** continuam abrindo em aba nova: o link do ClickUp exige login lá e o ClickUp bloqueia exibição dentro de outro site.
Código: `src/vendas/VisualizadorArquivo.tsx` (janela, com as classes `modal-*` do sistema) e `src/vendas/visualizador.ts`; no `DeliverablesViewer`, prop opcional `onOpenFile` (sem ela o cartão continua com "Baixar" em aba nova, como no resto do sistema).

## Status da venda (é um contrato — não tem "Concluído")
- **Aguardando iniciar** — como chega do ClickUp, sem nenhuma ação na tela.
- **Em andamento** — automático na primeira ação: ligar/cadastrar empresa, contrato, entregável (cadastrar, ligar ou mudar nos cartões), agendamento, comentário ou anexo.
- **Cancelado** — só pelo botão **Cancelar venda** (pede o motivo, que vai para os comentários). **Reabrir venda** volta para Em andamento.
- Cada mudança fica na **auditoria** (quem e quando), separada dos comentários.

## Renovação
A data de **fim do contrato** avisa a renovação — no topo da venda e no cartão da lista: "Contrato até dd/mm/aaaa"; **"Renovar: vence em N dias"** quando faltam até **60 dias** (`DIAS_AVISO_RENOVACAO` em `src/vendas/api.ts`); "Contrato vencido em …" depois do fim; "Fim do contrato não informado" sem contrato. Na lista, o filtro **A renovar** junta as vencidas e as que vencem em até 60 dias (canceladas ficam de fora). Como o contrato é o da tabela `contracts`, ele também conta em "Contratos Ativos" do Dashboard.

## Regra de construção
**Não inventar o que já existe no sistema** (decisão do usuário, 2026-11-25): a aba reaproveita as telas e funções do sistema — painel de Entregáveis (`DeliverablesViewer`, com "Registrar Entregável", cartões, Tornar Pendente, editar, anexar PDF), contratos (`contracts`, `AddContractModal`, `addContract`/`updateContract`), funções de `services/storageService.js`, a aba Integração e o agendamento de treinamentos. Só é criado o que não existe (ex.: tabelas da venda, webhook, importação). Quando um componente/função do sistema precisa de algo a mais, entra como **opcional** (ex.: `onlyIds`/`onAdded` no `DeliverablesViewer`, `initial` no `AddContractModal`, datas no `updateContract`), sem mudar o comportamento de sempre.

## Importar pelo link do card
Na lista, **Importar do ClickUp**: cola o link do card (ex.: `https://app.clickup.com/t/90000001/abc123xyz`, também aceita `/t/<id>` ou só o id) e a venda abre. `POST /api/clickup-importar` (`api/clickup-importar.js`):
- Exige login com o mesmo acesso da Integração SGG (SST, Diretoria, Admin ou IPA).
- Lê o card na API do ClickUp — **só GET**, nada é alterado no ClickUp.
- Mesmas regras do webhook (mesmo `gravarVenda`): só card **ganho** com **Contratação = TOTALSAFETY** (senão explica o motivo); importar de novo atualiza os dados do ClickUp sem duplicar e sem mexer em status/empresa/contrato.
- **Variável**: `CLICKUP_API_TOKEN` = token pessoal da API do ClickUp (`pk_...`, em ClickUp → Configurações → Apps → API Token), de alguém com acesso à lista Negócios. Criada pelo usuário na Vercel (e no `.env.local` para testar local).

## Como a venda chega (webhook)
`POST /api/clickup-webhook` (`api/clickup-webhook.js`), com o **card completo** no corpo — o mesmo formato do GET de tarefa do ClickUp (solto ou embrulhado em `{ "payload": {...} }`). Não consulta o ClickUp.
- Só grava se `status` = **ganho** e o campo **Contratação** = **TOTALSAFETY**; o resto responde `200 {ignorado: true}`.
- Grava/atualiza `vendas_totalsafety` pelo id do card (reenvio não duplica; status, empresa, comentários e anexos da tela não são alterados).
- Liga automaticamente à empresa com o mesmo CNPJ.
- Campos lidos: nome do card, "Empresa:" da descrição, descrição/escopo, CNPJ, Cidade, Estado, Grau de Risco, Quantidade de Funcionários, 💸 Oportunidade, VENDEDOR, Id Agendor, Whatsapp e anexos. O card completo fica guardado em `dados_clickup` (o vencimento do card não é usado).
- **Segurança (opcional)**: sem variável configurada aceita qualquer chamada (decisão de 2026-11-25). Para exigir, configure na Vercel `CLICKUP_WEBHOOK_SECRET` (assinatura `X-Signature` do webhook da API do ClickUp) ou `CLICKUP_WEBHOOK_TOKEN` (enviado no cabeçalho `x-webhook-token` ou em `?token=`).
- Usa `VITE_SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` (já existentes na Vercel).

## Banco
Script **`supabase/venda_totalsafety.sql`** (só cria objetos novos; pode rodar de novo): tabelas `vendas_totalsafety` (com `contract_id` → `contracts`), `venda_totalsafety_comentarios`, `venda_totalsafety_anexos`, `venda_totalsafety_historico` (auditoria), `venda_totalsafety_entregaveis`, o gatilho das datas de "Em andamento"/"Cancelado" e a função de acesso. Nenhuma tabela existente é alterada.

Segurança (validado com `supabase db advisors` — nenhum aviso de segurança na feature — e com as regras de RLS/privilégios das skills do Supabase):
- **Quem acessa**: vínculo aprovado em SST, Diretoria, Admin ou IPA, pela função `private.pode_ver_vendas_totalsafety()` — SECURITY DEFINER num schema que a API **não expõe**, `search_path = ''`, só confere o próprio usuário (`auth.uid()`). Nas políticas vai como `(select ...)`: uma vez por consulta, não por linha.
- **Permissões mínimas e explícitas** (desde mai/2026 tabela nova pode não ser exposta à API sozinha; e o padrão antigo dava tudo, até DELETE/TRUNCATE): anônimo nada; usuário logado lê, muda **só** `status`, `company_id` e `contract_id` da venda (os dados do ClickUp ficam somente leitura) e só **inclui** comentário/anexo/auditoria/vínculo (nada é alterado nem apagado pela tela); comentário, anexo e auditoria só em nome próprio. A venda nasce só no servidor (webhook/importação, service role).
- **Índices**: chaves estrangeiras indexadas; comentários paginados por cursor `(created_at, id)` com índice próprio (sem OFFSET).
- **Teste de RLS**: `supabase/tests/venda_totalsafety_rls.sql` — roda só no banco local, dentro de uma transação desfeita, simulando usuário com acesso, sem acesso e anônimo (como rodar no cabeçalho do arquivo).

Anexos vão para o bucket `documents`, pasta `vendas-totalsafety/<id da venda>/`, pelas regras de upload do sistema (o bucket é público, como no resto do sistema: quem tiver o link abre o arquivo).

> **Antes de publicar**: rodar `supabase/venda_totalsafety.sql` no SQL Editor do Supabase de produção. Sem as tabelas, a aba mostra erro ao carregar e o webhook responde 500.

## Rodar local (sem tocar a produção)
Banco local no Docker com uma cópia do backup — feito em 2026-11-25 em `C:\Gest-local` (fora do repositório):
1. `supabase init` e `supabase start --workdir C:\Gest-local -x edge-runtime,vector,logflare,imgproxy,supavisor` (API em `http://127.0.0.1:54321`, Studio em `http://127.0.0.1:54323`).
2. Restaurar o backup no container `supabase_db_Gest-local` com `psql --single-transaction`: `roles.sql`, `schema.sql`, `SET session_replication_role = replica`, `data.sql`. Do schema `auth` só `users` e `identities`; do `storage` só `buckets` e `objects` (as outras tabelas internas mudam de versão). Depois as regras do Storage (trecho "6. Storage" de `supabase/company_chat.sql`) e `supabase/venda_totalsafety.sql`.
3. `.env.local` (ignorado pelo git) apontando para o local: `VITE_SUPABASE_URL=http://127.0.0.1:54321`, `VITE_SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` do `supabase status -o env`.
4. `npm run dev`. Login: os usuários do backup entram com a senha de sempre; há também um usuário de teste local (credenciais em `C:\Gest-local\credenciais-teste.txt`).
5. As funções de `api/` não rodam no `npm run dev`. Para testar a importação (e a Integração SGG) local: `npx vite --config vite.local.config.mjs --port 5190` — arquivo só da máquina (fora do git por `.git/info/exclude`) que usa o `vite.config.ts` do projeto e serve `/api/*` no próprio Vite, relendo o `.env.local` a cada chamada.

## Testes
`npm test` (Vitest, só desenvolvimento — não entra no build). Ficam em `tests/vendas/` (fora de `api/`, porque na Vercel todo arquivo de `api/` vira função) e cobrem só esta aba:
- `clickup-webhook.test.js` — leitura do card, filtro ganho + TOTALSAFETY, chave opcional, gravação sem duplicar e sem mexer em status/empresa/contrato;
- `clickup-importar.test.js` — link → id, leitura do card (só GET, token), login/acesso, card que não é venda (422);
- `api.test.ts` — status e auditoria (mudança concorrente, falha da auditoria), renovação (limites de 60 dias), contrato pelas funções do sistema, importação, paginação dos comentários por cursor, vínculo de entregáveis sem duplicar;
- `situacao.test.ts` — a etiqueta do Acompanhamento igual à dos cartões do sistema;
- `visualizador.test.ts` — o que abre na janela (PDF, imagem) e o que vai para aba nova.
Supabase, storageService e ClickUp são simulados; os dados de card são fictícios (o repositório é público).

Banco: `supabase/tests/venda_totalsafety_rls.sql` (só local, transação desfeita) confere RLS e permissões — quem tem acesso vê e muda o status, não edita dados do ClickUp, não apaga/trunca, não comenta em nome de outro; quem não tem acesso não vê nada; anônimo não lê nem chama a função de acesso. E `supabase db advisors --local` sem avisos de segurança nos objetos da feature.

## Código
`src/vendas/` (por feature): `VendasPage.tsx` (lista + rotas), `VendaDetalhe.tsx` (passos e acompanhamento), `api.ts` (Supabase + funções do sistema), `situacao.ts` (etiqueta do entregável pelas regras do sistema), `tipos.ts`, `formato.ts`, `vendas.css` (preso em `.vendas`, cores do tema).
Fora da pasta: rota em `src/App.jsx`, item de menu em `src/components/Sidebar.jsx` tipos mínimos `src/services/storageService.d.ts`, `src/context/AuthContext.d.ts`, `src/data/deliverables.d.ts`, `src/utils/deliverableTiming.d.ts`, `src/components/DeliverablesViewer.d.ts`, `TrainingCalendar.d.ts`, `AddContractModal.d.ts` (padrão do `schedulePdfGenerator.d.ts`; não mudam o JavaScript). Mudanças pequenas em arquivos do sistema, todas opcionais (sem elas o comportamento é o de sempre): `DeliverablesViewer` (`onlyIds`, `onAdded`, `onOpenFile`, exporta `STATUS_CONFIG`), `AddContractModal` (`initial`), `storageService` (`updateContract` aceita início/fim; entregáveis e treinamentos lidos em páginas de 1000 — corrige o corte do Supabase em 1000 linhas).
