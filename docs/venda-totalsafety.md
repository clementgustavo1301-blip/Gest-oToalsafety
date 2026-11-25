# Venda Totalsafety

[← Documentação](README.md)

Aba **Venda Totalsafety** (`/vendas-totalsafety`, menu para SST, Diretoria/Admin e IPA). Recebe do ClickUp as vendas **ganhas** com **Contratação = TOTALSAFETY** (lista "🤝 Negócios") e organiza o início do cliente:

1. **Empresa** — acha a empresa pelo CNPJ; se não existir, cadastra (com grupo novo ou existente) pelas funções do sistema.
2. **Entregáveis** — o **painel de Entregáveis do sistema** (`DeliverablesViewer`) só com os da venda: "Registrar Entregável" (o mesmo formulário), "Cadastrar em Lote", cartões, Tornar Pendente/Marcar Entregue, editar, anexar PDF. O que for cadastrado ali fica ligado à venda; dá também para ligar entregáveis que a empresa já tem (sem alterá-los).
3. **Palestra/Treinamento** — o **calendário de treinamentos da empresa** (`TrainingCalendar`, o da aba Calendário) com o "Novo Agendamento na Agenda".
4. **Integração SGG** — a própria aba Integração, aberta dentro da venda.
5. **Acompanhamento ("mini ClickUp")** — os cartões de entregável do próprio sistema (DeliverablesViewer, só os da venda); o status é mudado pelos botões dos cartões (Marcar Entregue, Editar etc.), sem botões novos. A cada mudança o status da venda é recalculado pelos entregáveis ligados: pendente/agendado/adiado = A fazer; em_elaboracao = Em andamento; entregue/nao_se_aplica/cancelado = Concluído (todos a fazer → A fazer; todos concluídos → Concluído; senão Em andamento). Na venda: descrição do card (formatada), comentários, anexos (os do card + enviados) e histórico.

## Regra de construção
**Não inventar o que já existe no sistema** (decisão do usuário, 2026-11-25): a aba reaproveita as telas e funções do sistema — painel de Entregáveis (`DeliverablesViewer`, com "Registrar Entregável", cartões, Tornar Pendente, editar, anexar PDF), funções de `services/storageService.js`, a aba Integração e o agendamento de treinamentos. Só é criado o que não existe (ex.: tabelas da venda, webhook, status por entregável na venda). Quando um componente do sistema precisa de algo a mais, entra como **prop opcional** (ex.: `onlyIds`/`onAdded` no `DeliverablesViewer`), sem mudar o comportamento de sempre.

## Como a venda chega (webhook)
`POST /api/clickup-webhook` (`api/clickup-webhook.js`), com o **card completo** no corpo — o mesmo formato do GET de tarefa do ClickUp (solto ou embrulhado em `{ "payload": {...} }`). Não consulta o ClickUp.
- Só grava se `status` = **ganho** e o campo **Contratação** = **TOTALSAFETY**; o resto responde `200 {ignorado: true}`.
- Grava/atualiza `vendas_totalsafety` pelo id do card (reenvio não duplica; status, empresa, comentários e anexos da tela não são alterados).
- Liga automaticamente à empresa com o mesmo CNPJ.
- Campos lidos: nome do card, "Empresa:" da descrição, descrição/escopo, CNPJ, Cidade, Estado, Grau de Risco, Quantidade de Funcionários, 💸 Oportunidade, VENDEDOR, Id Agendor, Whatsapp, data de entrega (due_date) e anexos.
- **Segurança (opcional)**: sem variável configurada aceita qualquer chamada (decisão de 2026-11-25). Para exigir, configure na Vercel `CLICKUP_WEBHOOK_SECRET` (assinatura `X-Signature` do webhook da API do ClickUp) ou `CLICKUP_WEBHOOK_TOKEN` (enviado no cabeçalho `x-webhook-token` ou em `?token=`).
- Usa `VITE_SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` (já existentes na Vercel).

## Banco
Script **`supabase/venda_totalsafety.sql`** (só cria objetos novos; pode rodar de novo):
`vendas_totalsafety`, `venda_totalsafety_comentarios`, `venda_totalsafety_anexos`, `venda_totalsafety_historico`, `venda_totalsafety_entregaveis`, a função `pode_ver_vendas_totalsafety()` e o gatilho que grava as datas de "Em andamento"/"Concluído".
RLS ligado em todas; acesso só para usuários com vínculo aprovado em SST, Diretoria, Admin ou IPA; nenhum acesso anônimo. A venda só nasce pelo webhook (service role).
Anexos vão para o bucket `documents`, pasta `vendas-totalsafety/<id da venda>/`, pelas regras de upload que o sistema já usa.

> **Antes de publicar**: rodar `supabase/venda_totalsafety.sql` no SQL Editor do Supabase de produção. Sem as tabelas, a aba mostra erro ao carregar e o webhook responde 500.

## Rodar local (sem tocar a produção)
Banco local no Docker com uma cópia do backup — feito em 2026-11-25 em `C:\Gest-local` (fora do repositório):
1. `supabase init` e `supabase start --workdir C:\Gest-local -x edge-runtime,vector,logflare,imgproxy,supavisor` (API em `http://127.0.0.1:54321`, Studio em `http://127.0.0.1:54323`).
2. Restaurar o backup no container `supabase_db_Gest-local` com `psql --single-transaction`: `roles.sql`, `schema.sql`, `SET session_replication_role = replica`, `data.sql`. Do schema `auth` só `users` e `identities`; do `storage` só `buckets` e `objects` (as outras tabelas internas mudam de versão). Depois as regras do Storage (trecho "6. Storage" de `supabase/company_chat.sql`) e `supabase/venda_totalsafety.sql`.
3. `.env.local` (ignorado pelo git) apontando para o local: `VITE_SUPABASE_URL=http://127.0.0.1:54321`, `VITE_SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` do `supabase status -o env`.
4. `npm run dev`. Login: os usuários do backup entram com a senha de sempre; há também um usuário de teste local (credenciais em `C:\Gest-local\credenciais-teste.txt`).
5. As funções de `api/` não rodam no `npm run dev`; para o webhook use `vercel dev` ou chame `POST` do módulo em um script Node.

## Código
`src/vendas/` (por feature): `VendasPage.tsx` (lista + rotas), `VendaDetalhe.tsx` (passos e acompanhamento), `api.ts` (Supabase + funções do sistema), `tipos.ts`, `formato.ts`, `vendas.css` (preso em `.vendas`, cores do tema).
Fora da pasta: rota em `src/App.jsx`, item de menu em `src/components/Sidebar.jsx` e tipos mínimos `src/services/storageService.d.ts`, `src/context/AuthContext.d.ts`, `src/data/deliverables.d.ts` (padrão do `schedulePdfGenerator.d.ts`; não mudam o JavaScript).
