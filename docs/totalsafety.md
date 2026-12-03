# Totalsafety

[← Documentação](README.md)

Aba **Totalsafety** (`/totalsafety`, menu para SST, Diretoria/Admin e IPA). Recebe do ClickUp os contratos Totalsafety **ganhas** com **Contratação = TOTALSAFETY** (lista "🤝 Negócios") e organiza o início do cliente:

1. **Grupo e empresas** — o Totalsafety é do **grupo econômico** (decisão do usuário, 2026-11-27): escolhe o grupo (o CNPJ do card só vira **sugestão**: "Usar este grupo e marcar a empresa"; ou um grupo do sistema; ou cadastra um grupo novo) e **marca as empresas do grupo** que o contrato cobre (uma ou várias; dá para cadastrar empresa nova no grupo — herda a equipe do grupo). Cada empresa marcada mostra a **equipe** (supervisor, técnico e visitas do grupo e, juntos, os só da empresa — ver `docs/banco-de-dados.md#responsáveis-por-empresa`) e o **"Editar empresa"** do sistema (`EditCompanyModal`). Trocar de grupo tira as empresas marcadas. **Contrato**: "O contrato vale para todo o grupo?" — **Sim**: um contrato só (registrado no sistema na empresa do card — mesmo CNPJ — ou na primeira do Totalsafety, e marcado com o grupo, `contracts.group_id`); dá para usar como contrato do grupo um que já existe numa empresa do Totalsafety (pede confirmação: ele passa a valer para o grupo inteiro no sistema); **Não**: um contrato para cada empresa. Cada contrato: "Novo Contrato" do sistema (`AddContractModal` + `addContract`) ou um que já existe, "Anexar/Trocar arquivo", "Alterar datas (renovação)" e o escopo (Cláusula 1).
2. **Entregáveis** — por empresa do Totalsafety, com **filtro** (o mesmo nos passos 2, 3 e 5: escolher uma empresa num passo vale para os outros) "Todas as empresas do grupo no Totalsafety" ou uma: o **painel de Entregáveis do sistema** (`DeliverablesViewer`) de cada empresa, só com os do Totalsafety: "Registrar Entregável" (o mesmo formulário), "Cadastrar em Lote", cartões, Tornar Pendente/Marcar Entregue, editar, anexar PDF. O que for cadastrado ali fica ligado ao Totalsafety; dá também para ligar entregáveis que a empresa já tem (sem alterá-los).
3. **Palestras/Treinamentos/Visitas** — o **calendário de treinamentos** (`TrainingCalendar`, o da aba Calendário) de cada empresa do Totalsafety, com o mesmo filtro por empresa.
4. **Integração SGG** — a própria aba Integração, aberta dentro do Totalsafety.
5. **Acompanhamento ("mini ClickUp")** — separado em: **Situação do Totalsafety** (o que está feito e o que falta em cada passo: grupo e empresas, contrato, entregáveis, palestras/treinamentos, visitas e um lembrete da Integração SGG; clicar abre o passo — regras em `src/totalsafety/resumo.ts`), **Entregáveis** (progresso "N de M entregues" sem contar os "não se aplica", com vencidos e pendentes contados à parte e no topo da lista, cada um com a etiqueta de status dos cartões do sistema — `STATUS_CONFIG` exportado do `DeliverablesViewer` — e a validade, somando as empresas do Totalsafety com filtro por empresa; a gestão fica no passo 2), contrato(s) com o aviso de renovação (o do grupo, ou o de cada empresa), **Palestras/Treinamentos/Visitas** (a mesma agenda do passo 3, separada em palestras/treinamentos e visitas — visita é o agendamento com "visita" no título; para cada um: agendados, concluídos, adiados, não feitos, o próximo e os agendados com data que já passou), **Comentários** da equipe (20 por vez, mais novos primeiro, "Carregar mais comentários"), **Anexos** (os do card + enviados) e **Auditoria** (mudanças de status do Totalsafety: quem e quando). Comentário e auditoria não se misturam.

## Valor (só Admin da Diretoria / IPA)
Valor do Totalsafety (campo "Oportunidade" do card) e valor do contrato só aparecem para quem tem vínculo aprovado **Admin no setor Diretoria** ou **setor IPA** — a mesma regra do menu do sistema para Relatórios / Armazenamento / Equipe e acessos (decisão do usuário, 2026-11-27). Para os outros (ex.: SST) a tela não mostra valor nenhum (lista, dados do card, contrato, formulário do contrato).
A trava é **no banco**: valor e card bruto do ClickUp (que também traz a Oportunidade) ficam em `totalsafety_restrito`, que a RLS só devolve para esses perfis (`private.pode_ver_valor_totalsafety()`); sem permissão, a consulta nem traz o valor. A descrição do card fica em `totalsafety.descricao_md`.
O PDF do contrato (que tem a Cláusula 3 — Dos Valores) continua abrindo para a equipe da aba (decisão do usuário).
Limite: o valor da tabela `contracts` do sistema tem a regra de acesso do sistema (aberta a quem está logado); a aba só não mostra.

## Escopo do contrato
Com o PDF do contrato anexado, o cartão **Contrato** (passo 1) mostra o escopo: a **CLÁUSULA 1 — DO OBJETO** inteira, separada em parágrafo 1.1, grupos 1.1.1, 1.1.2… com os itens a), b)… e subitens (i), e o "Parágrafo único". Para na CLÁUSULA 2. Timbre/endereço que se repetem em todas as páginas são ignorados.
**Gravado no banco** (tabela `totalsafety_escopo_contrato`, uma linha por contrato): na primeira vez que o Totalsafety abre com o PDF, o escopo é lido do Storage e gravado (com o arquivo de onde veio, quem leu e quando — "lido do contrato em…"); depois vem do banco. Se o arquivo do contrato for trocado, lê o novo e grava por cima. PDF digitalizado (sem texto), .doc/.docx ou contrato sem a Cláusula 1 mostram um aviso e nada é gravado.
Código: `src/totalsafety/escopo.ts` (leitura da cláusula, função pura), `src/totalsafety/escopoPdf.ts` (abre o PDF com o pdf.js e `integracao/pdf/texto.ts`, carregado só quando precisa), `src/totalsafety/EscopoContrato.tsx`; banco em `escopoGravado` / `gravarEscopo` / `carregarEscopo` (`src/totalsafety/api.ts`).

## Ver PDF dentro da tela
Contrato, anexos enviados e o arquivo dos cartões de entregável (botão **Visualizar**, só dentro do Totalsafety) abrem numa janela na própria tela, com o leitor de PDF do navegador (páginas, zoom, baixar, imprimir); imagens também. Outros tipos e o botão "Abrir em nova aba" abrem fora. Fecha com Esc ou no X.
Os **anexos do ClickUp** continuam abrindo em aba nova: o link do ClickUp exige login lá e o ClickUp bloqueia exibição dentro de outro site.
Código: `src/totalsafety/VisualizadorArquivo.tsx` (janela, com as classes `modal-*` do sistema) e `src/totalsafety/visualizador.ts`; no `DeliverablesViewer`, prop opcional `onOpenFile` (sem ela o cartão continua com "Baixar" em aba nova, como no resto do sistema).

## Status do Totalsafety (é um contrato — não tem "Concluído")
- **Aguardando iniciar** — como chega do ClickUp, sem nenhuma ação na tela.
- **Em andamento** — automático na primeira ação: ligar/cadastrar empresa, contrato, entregável (cadastrar, ligar ou mudar nos cartões), agendamento, comentário ou anexo.
- **Cancelado** — só pelo botão **Cancelar Totalsafety** (pede o motivo, que vai para os comentários). **Reabrir Totalsafety** volta para Em andamento.
- Cada mudança fica na **auditoria** (quem e quando), separada dos comentários.

## Renovação
A data de **fim do contrato** avisa a renovação — no topo do Totalsafety e no cartão da lista: "Contrato até dd/mm/aaaa"; **"Renovar: vence em N dias"** quando faltam até **60 dias** (`DIAS_AVISO_RENOVACAO` em `src/totalsafety/api.ts`); "Contrato vencido em …" depois do fim; "Fim do contrato não informado" sem contrato. Na lista, o filtro **A renovar** junta as vencidas e as que vencem em até 60 dias (canceladas ficam de fora). Como o contrato é o da tabela `contracts`, ele também conta em "Contratos Ativos" do Dashboard.

## Regra de construção
**Não inventar o que já existe no sistema** (decisão do usuário, 2026-11-25): a aba reaproveita as telas e funções do sistema — painel de Entregáveis (`DeliverablesViewer`, com "Registrar Entregável", cartões, Tornar Pendente, editar, anexar PDF), contratos (`contracts`, `AddContractModal`, `addContract`/`updateContract`), funções de `services/storageService.js`, a aba Integração e o agendamento de treinamentos. Só é criado o que não existe (ex.: tabelas do Totalsafety, webhook, importação). Quando um componente/função do sistema precisa de algo a mais, entra como **opcional** (ex.: `onlyIds`/`onAdded` no `DeliverablesViewer`, `initial` no `AddContractModal`, datas no `updateContract`), sem mudar o comportamento de sempre.

## Importar pelo link do card
Na lista, **Importar do ClickUp**: cola o link do card (ex.: `https://app.clickup.com/t/90000001/abc123xyz`, também aceita `/t/<id>` ou só o id) e o Totalsafety abre. `POST /api/clickup-importar` (`api/clickup-importar.js`):
- Exige login com o mesmo acesso da Integração SGG (SST, Diretoria, Admin ou IPA).
- Lê o card na API do ClickUp — **só GET**, nada é alterado no ClickUp.
- Mesmas regras do webhook (mesmo `gravarTotalsafety`): só card **ganho** com **Contratação = TOTALSAFETY** (senão explica o motivo); importar de novo atualiza os dados do ClickUp sem duplicar e sem mexer em status/empresa/contrato.
- **Variável**: `CLICKUP_API_TOKEN` = token pessoal da API do ClickUp (`pk_...`, em ClickUp → Configurações → Apps → API Token), de alguém com acesso à lista Negócios. Criada pelo usuário na Vercel (e no `.env.local` para testar local).

## Como o Totalsafety chega (webhook)
`POST /api/clickup-webhook` (`api/clickup-webhook.js`), com o **card completo** no corpo — o mesmo formato do GET de tarefa do ClickUp (solto ou embrulhado em `{ "payload": {...} }`). Não consulta o ClickUp.
- Só grava se `status` = **ganho** e o campo **Contratação** = **TOTALSAFETY**; o resto responde `200 {ignorado: true}`.
- Grava/atualiza `totalsafety` pelo id do card (reenvio não duplica; status, empresa, comentários e anexos da tela não são alterados).
- Chega **sem grupo nem empresa** (ligar é manual, no passo 1; o CNPJ do card aparece como sugestão).
- Campos lidos: nome do card, "Empresa:" da descrição, descrição/escopo, CNPJ, Cidade, Estado, Grau de Risco, Quantidade de Funcionários, 💸 Oportunidade, VENDEDOR, Id Agendor, Whatsapp e anexos. O card completo fica guardado em `dados_clickup` (o vencimento do card não é usado).
- **Segurança (opcional)**: sem variável configurada aceita qualquer chamada (decisão de 2026-11-25). Para exigir, configure na Vercel `CLICKUP_WEBHOOK_SECRET` (assinatura `X-Signature` do webhook da API do ClickUp) ou `CLICKUP_WEBHOOK_TOKEN` (enviado no cabeçalho `x-webhook-token` ou em `?token=`).
- Usa `VITE_SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` (já existentes na Vercel).

## Banco
Script **`supabase/totalsafety.sql`** (só cria objetos novos; pode rodar de novo): tabelas `totalsafety` (com `contract_id` → `contracts`), `totalsafety_comentarios`, `totalsafety_anexos`, `totalsafety_historico` (auditoria), `totalsafety_entregaveis`, `totalsafety_restrito` (valor + card bruto, só Admin da Diretoria / IPA leem; quem grava é o servidor), `totalsafety_escopo_contrato` (escopo do contrato: `contract_id` → `contracts`, `arquivo`, `escopo` jsonb; a equipe lê e grava/regrava em nome próprio, não apaga), o gatilho das datas de "Em andamento"/"Cancelado" e as funções de acesso (aba; valor). Nenhuma tabela existente é alterada.

Segurança (validado com `supabase db advisors` — nenhum aviso de segurança na feature — e com as regras de RLS/privilégios das skills do Supabase):
- **Quem acessa**: vínculo aprovado em SST, Diretoria, Admin ou IPA, pela função `private.pode_ver_totalsafety()` — SECURITY DEFINER num schema que a API **não expõe**, `search_path = ''`, só confere o próprio usuário (`auth.uid()`). Nas políticas vai como `(select ...)`: uma vez por consulta, não por linha.
- **Permissões mínimas e explícitas** (desde mai/2026 tabela nova pode não ser exposta à API sozinha; e o padrão antigo dava tudo, até DELETE/TRUNCATE): anônimo nada; usuário logado lê, muda **só** `status`, `group_id`, `contrato_grupo` e `contract_id` do Totalsafety (os dados do ClickUp ficam somente leitura); nas **empresas do Totalsafety** (`totalsafety_empresas`) marca, desmarca e liga o contrato (`contract_id`); e só **inclui** comentário/anexo/auditoria/vínculo (nada é alterado nem apagado pela tela); comentário, anexo e auditoria só em nome próprio. O Totalsafety nasce só no servidor (webhook/importação, service role).
- **Índices**: chaves estrangeiras indexadas; comentários paginados por cursor `(created_at, id)` com índice próprio (sem OFFSET).
- **Teste de RLS**: `supabase/tests/totalsafety_rls.sql` — roda só no banco local, dentro de uma transação desfeita, simulando usuário com acesso, sem acesso e anônimo (como rodar no cabeçalho do arquivo).

Anexos vão para o bucket `documents`, pasta `contratos Totalsafety-totalsafety/<id do Totalsafety>/`, pelas regras de upload do sistema (o bucket é público, como no resto do sistema: quem tiver o link abre o arquivo).

> **Antes de publicar**: rodar no SQL Editor do Supabase de produção, nesta ordem: `supabase/contrato_do_grupo.sql` (coluna `contracts.group_id`), `supabase/responsavel_por_empresa.sql` (responsáveis por empresa) e `supabase/totalsafety.sql`. Sem as tabelas, a aba mostra erro ao carregar e o webhook responde 500. Se o front subir antes dos dois primeiros, as telas do sistema continuam funcionando (testado: contratos e salvar empresa caem no comportamento de antes).

## Rodar local (sem tocar a produção)
Banco local no Docker com uma cópia do backup — feito em 2026-11-25 em `C:\Gest-local` (fora do repositório):
1. `supabase init` e `supabase start --workdir C:\Gest-local -x edge-runtime,vector,logflare,imgproxy,supavisor` (API em `http://127.0.0.1:54321`, Studio em `http://127.0.0.1:54323`).
2. Restaurar o backup no container `supabase_db_Gest-local` com `psql --single-transaction`: `roles.sql`, `schema.sql`, `SET session_replication_role = replica`, `data.sql`. Do schema `auth` só `users` e `identities`; do `storage` só `buckets` e `objects` (as outras tabelas internas mudam de versão). Depois as regras do Storage (trecho "6. Storage" de `supabase/company_chat.sql`) e `supabase/totalsafety.sql`.
3. `.env.local` (ignorado pelo git) apontando para o local: `VITE_SUPABASE_URL=http://127.0.0.1:54321`, `VITE_SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` do `supabase status -o env`.
4. `npm run dev`. Login: os usuários do backup entram com a senha de sempre; há também um usuário de teste local (credenciais em `C:\Gest-local\credenciais-teste.txt`).
5. As funções de `api/` não rodam no `npm run dev`. Para testar a importação (e a Integração SGG) local: `npx vite --config vite.local.config.mjs --port 5190` — arquivo só da máquina (fora do git por `.git/info/exclude`) que usa o `vite.config.ts` do projeto e serve `/api/*` no próprio Vite, relendo o `.env.local` a cada chamada.

## Testes
`npm test` (Vitest, só desenvolvimento — não entra no build). Ficam em `tests/totalsafety/` (fora de `api/`, porque na Vercel todo arquivo de `api/` vira função) e cobrem só esta aba:
- `clickup-webhook.test.js` — leitura do card, filtro ganho + TOTALSAFETY, chave opcional, gravação sem duplicar e sem mexer em status/empresa/contrato;
- `clickup-importar.test.js` — link → id, leitura do card (só GET, token), login/acesso, card que não é Totalsafety (422);
- `api.test.ts` — status e auditoria (mudança concorrente, falha da auditoria), renovação (limites de 60 dias), contrato pelas funções do sistema, importação, paginação dos comentários por cursor, vínculo de entregáveis sem duplicar, escopo do contrato (vem do banco se é o mesmo arquivo; arquivo trocado lê e grava por cima; sem Cláusula 1 não grava; falha ao gravar aparece);
- `situacao.test.ts` — a etiqueta do Acompanhamento igual à dos cartões do sistema;
- `resumo.test.ts` — contagens de entregáveis e treinamentos (próximo, agendados que já passaram) e o que falta em cada passo;
- `visualizador.test.ts` — o que abre na janela (PDF, imagem) e o que vai para aba nova;
- `escopo.test.ts` — leitura da Cláusula 1 (contrato fictício): grupos, itens, subitens, linha quebrada "NR-" + "01", timbre de página, "Cláusula 8" no meio do texto não encerra, para na Cláusula 2.
Supabase, storageService e ClickUp são simulados; os dados de card são fictícios (o repositório é público).

Banco: `supabase/tests/totalsafety_rls.sql` (só local, transação desfeita) confere RLS e permissões — quem tem acesso vê e muda o status, não edita dados do ClickUp, não apaga/trunca, não comenta em nome de outro; quem não tem acesso não vê nada; anônimo não lê nem chama a função de acesso. E `supabase db advisors --local` sem avisos de segurança nos objetos da feature.

## Código
`src/totalsafety/` (por feature): `TotalsafetyPage.tsx` (lista + rotas), `TotalsafetyDetalhe.tsx` (passos e acompanhamento), `api.ts` (Supabase + funções do sistema), `situacao.ts` (etiqueta do entregável pelas regras do sistema), `tipos.ts`, `formato.ts`, `totalsafety.css` (preso em `.contratos Totalsafety`, cores do tema).
Fora da pasta: rota em `src/App.jsx`, item de menu em `src/components/Sidebar.jsx` tipos mínimos `src/services/storageService.d.ts`, `src/context/AuthContext.d.ts`, `src/data/deliverables.d.ts`, `src/utils/deliverableTiming.d.ts`, `src/components/DeliverablesViewer.d.ts`, `TrainingCalendar.d.ts`, `AddContractModal.d.ts` (padrão do `schedulePdfGenerator.d.ts`; não mudam o JavaScript). Mudanças pequenas em arquivos do sistema, todas opcionais (sem elas o comportamento é o de sempre): `DeliverablesViewer` (`onlyIds`, `onAdded`, `onOpenFile`, exporta `STATUS_CONFIG`), `AddContractModal` (`initial`), `storageService` (`updateContract` aceita início/fim; entregáveis e treinamentos lidos em páginas de 1000 — corrige o corte do Supabase em 1000 linhas).

## Avisos de confirmação
Na tela do Totalsafety, as perguntas (trocar grupo, tirar empresa, tipo de contrato, usar contrato da empresa para o grupo, cancelar/reabrir o Totalsafety) usam um aviso próprio no visual dos modais do sistema (`src/totalsafety/AvisoConfirmacao.tsx` + `aviso.ts`), não as janelas do navegador (`window.confirm`/`prompt`/`alert`). Esc ou "Voltar" cancela. Os componentes do sistema usados dentro do Totalsafety (cartões de entregáveis, calendário) continuam com as janelas deles.
