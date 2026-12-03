-- =====================================================================================
-- Totalsafety
-- Contratos ganhos no ClickUp (lista "Negócios", status "ganho", Contratação = TOTALSAFETY)
-- chegam pelo webhook (api/clickup-webhook.js) ou pela importação do link do card
-- (api/clickup-importar.js) e viram um acompanhamento simples ("mini ClickUp"): status do
-- contrato, contrato (tabela contracts), entregáveis, comentários, anexos e auditoria.
--
-- Só cria objetos novos (nenhuma tabela existente é alterada; o contrato do grupo está em contrato_do_grupo.sql).
-- Idempotente: pode rodar de novo.
-- Rodar no SQL Editor do Supabase (ou localmente: ver docs/totalsafety.md).
-- Validado com `supabase db advisors` e as regras de RLS/privilégios das skills do Supabase.
-- =====================================================================================

-- ---------------------------------------------------------------- quem pode ver/editar
-- Vínculo aprovado em SST, Diretoria ou Admin (ou papel Admin / setor IPA, que no sistema têm acesso
-- total — igual ao hasAccess do front). SECURITY DEFINER para ler user_links sem depender da RLS dela;
-- fica no schema "private" (não exposto pela API) e só confere o próprio usuário (auth.uid()).
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.pode_ver_totalsafety()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_links
    where user_id = (select auth.uid())
      and status = 'approved'
      and (role = 'Admin' or sector in ('SST', 'Diretoria', 'Admin', 'IPA'))
  );
$$;
revoke all on function private.pode_ver_totalsafety() from public, anon;
grant execute on function private.pode_ver_totalsafety() to authenticated;

-- Valor do Totalsafety (e o card bruto do ClickUp, que traz o campo "Oportunidade"): só Admin da Diretoria ou setor IPA
-- — a mesma regra do menu do sistema para Relatórios / Armazenamento / Equipe e acessos (isAdminDiretoria).
create or replace function private.pode_ver_valor_totalsafety()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_links
    where user_id = (select auth.uid())
      and status = 'approved'
      and ((role = 'Admin' and sector = 'Diretoria') or sector = 'IPA')
  );
$$;
revoke all on function private.pode_ver_valor_totalsafety() from public, anon;
grant execute on function private.pode_ver_valor_totalsafety() to authenticated;

-- ---------------------------------------------------------------- contratos Totalsafety
create table if not exists public.totalsafety (
  id uuid primary key default gen_random_uuid(),
  -- card do ClickUp (chave para não duplicar quando o webhook chega de novo)
  clickup_task_id text not null unique,
  clickup_url text,
  titulo text not null,
  empresa_nome text,
  cnpj text,
  cidade text,
  uf text,
  grau_risco text,
  qtd_funcionarios integer,
  -- valor e card bruto ficam em totalsafety_restrito (só Admin da Diretoria / IPA)
  vendedores jsonb not null default '[]'::jsonb,
  escopo text,
  -- descrição do card em markdown (como o ClickUp mostra)
  descricao_md text,
  agendor_id text,
  whatsapp text,
  anexos_clickup jsonb not null default '[]'::jsonb,
  -- grupo econômico do Totalsafety (escolhido na tela); as empresas cobertas ficam em totalsafety_empresas
  group_id uuid references public.groups (id) on delete set null,
  -- o contrato vale para todo o grupo? true = um contrato só (contract_id); false = um por empresa
  -- (totalsafety_empresas.contract_id); null = ainda não definido
  contrato_grupo boolean,
  -- contrato do grupo (tabela contracts do sistema: início, fim, valor, arquivo) — a data de fim avisa a renovação
  contract_id uuid references public.contracts (id) on delete set null,
  -- chega "Aguardando iniciar"; vira "Em andamento" na primeira ação na tela; "Cancelado" só pelo botão
  status text not null default 'Aguardando iniciar' check (status in ('Aguardando iniciar', 'Em andamento', 'Cancelado')),
  em_andamento_em timestamptz,
  cancelado_em timestamptz,
  recebido_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
-- chaves estrangeiras com índice (o "on delete set null" de empresa/contrato procura por elas)
create index if not exists totalsafety_contract_idx on public.totalsafety (contract_id);
create index if not exists totalsafety_group_idx on public.totalsafety (group_id);

-- ---------------------------------------------------------------- empresas do Totalsafety (uma ou várias do grupo)
create table if not exists public.totalsafety_empresas (
  totalsafety_id uuid not null references public.totalsafety (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  -- contrato só desta empresa (quando o contrato NÃO vale para todo o grupo)
  contract_id uuid references public.contracts (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (totalsafety_id, company_id)
);
create index if not exists totalsafety_empresas_company_idx on public.totalsafety_empresas (company_id);
create index if not exists totalsafety_empresas_contract_idx on public.totalsafety_empresas (contract_id);

-- ---------------------------------------------------------------- dados restritos do Totalsafety (valor, card bruto)
-- Tabela à parte para a RLS esconder a linha inteira de quem não pode ver valor (a tela mostra "Valor" só se ela vier).
create table if not exists public.totalsafety_restrito (
  totalsafety_id uuid primary key references public.totalsafety (id) on delete cascade,
  valor numeric(14, 2),
  -- card completo como chegou do ClickUp (para consulta / campos futuros)
  dados_clickup jsonb
);

-- ---------------------------------------------------------------- comentários
create table if not exists public.totalsafety_comentarios (
  id uuid primary key default gen_random_uuid(),
  totalsafety_id uuid not null references public.totalsafety (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  autor text,
  texto text not null check (length(trim(texto)) > 0),
  created_at timestamptz not null default now()
);
-- a tela pagina por cursor (created_at, id), do mais novo para o mais antigo
create index if not exists totalsafety_comentarios_data_idx on public.totalsafety_comentarios (totalsafety_id, created_at desc, id desc);
create index if not exists totalsafety_comentarios_user_idx on public.totalsafety_comentarios (user_id);

-- ---------------------------------------------------------------- anexos (arquivos no bucket "documents")
create table if not exists public.totalsafety_anexos (
  id uuid primary key default gen_random_uuid(),
  totalsafety_id uuid not null references public.totalsafety (id) on delete cascade,
  nome text not null,
  caminho text not null,
  tamanho bigint,
  tipo text,
  user_id uuid references auth.users (id) on delete set null,
  autor text,
  created_at timestamptz not null default now()
);
create index if not exists totalsafety_anexos_registro_idx on public.totalsafety_anexos (totalsafety_id);
create index if not exists totalsafety_anexos_user_idx on public.totalsafety_anexos (user_id);

-- ---------------------------------------------------------------- auditoria: mudanças de status do contrato (iniciado, cancelado, reaberto)
create table if not exists public.totalsafety_historico (
  id uuid primary key default gen_random_uuid(),
  totalsafety_id uuid not null references public.totalsafety (id) on delete cascade,
  de text,
  para text not null,
  user_id uuid references auth.users (id) on delete set null,
  autor text,
  created_at timestamptz not null default now()
);
create index if not exists totalsafety_historico_registro_idx on public.totalsafety_historico (totalsafety_id);
create index if not exists totalsafety_historico_user_idx on public.totalsafety_historico (user_id);

-- ---------------------------------------------------------------- entregáveis ligados ao Totalsafety (os da empresa, tabela deliverables)
create table if not exists public.totalsafety_entregaveis (
  totalsafety_id uuid not null references public.totalsafety (id) on delete cascade,
  deliverable_id uuid not null references public.deliverables (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (totalsafety_id, deliverable_id)
);
create index if not exists totalsafety_entregaveis_deliverable_idx on public.totalsafety_entregaveis (deliverable_id);

-- ---------------------------------------------------------------- escopo do contrato (CLÁUSULA 1 — DO OBJETO, lida do PDF anexado)
-- Uma linha por contrato (tabela contracts do sistema, que não é alterada). "arquivo" é o file_path de onde
-- o escopo foi lido: se o arquivo do contrato for trocado, a tela lê de novo e grava por cima.
-- escopo = { titulo, paragrafos[{numero,texto}], grupos[{numero,titulo,itens[{letra,texto,sub[{marca,texto}]}]}], observacoes[] }
create table if not exists public.totalsafety_escopo_contrato (
  contract_id uuid primary key references public.contracts (id) on delete cascade,
  arquivo text not null,
  escopo jsonb not null check (jsonb_typeof(escopo) = 'object'),
  user_id uuid references auth.users (id) on delete set null,
  lido_em timestamptz not null default now()
);
create index if not exists totalsafety_escopo_user_idx on public.totalsafety_escopo_contrato (user_id);

-- ---------------------------------------------------------------- datas automáticas do status
create or replace function public.totalsafety_datas()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.atualizado_em := now();
  if new.status is distinct from old.status then
    if new.status = 'Em andamento' and new.em_andamento_em is null then new.em_andamento_em := now(); end if;
    if new.status = 'Cancelado' then new.cancelado_em := now(); end if;
    if new.status <> 'Cancelado' then new.cancelado_em := null; end if;
  end if;
  return new;
end;
$$;
revoke all on function public.totalsafety_datas() from public, anon, authenticated;
drop trigger if exists totalsafety_datas on public.totalsafety;
create trigger totalsafety_datas
  before update on public.totalsafety
  for each row execute function public.totalsafety_datas();

-- ---------------------------------------------------------------- permissões (mínimas e explícitas)
-- Desde mai/2026 tabelas novas podem não ser expostas à API automaticamente; e o padrão antigo dava
-- tudo (inclusive DELETE/TRUNCATE) a anon/authenticated. Aqui cada papel recebe só o que a tela usa.
revoke all on public.totalsafety, public.totalsafety_comentarios, public.totalsafety_anexos,
  public.totalsafety_historico, public.totalsafety_entregaveis, public.totalsafety_escopo_contrato,
  public.totalsafety_restrito, public.totalsafety_empresas from public, anon, authenticated;
-- a tela lê o Totalsafety e muda só status, grupo e contrato (os dados do ClickUp não são editáveis por ela)
grant select on public.totalsafety to authenticated;
grant update (status, group_id, contrato_grupo, contract_id) on public.totalsafety to authenticated;
-- empresas do Totalsafety: marcar, desmarcar e ligar o contrato de cada uma
grant select, insert, delete on public.totalsafety_empresas to authenticated;
grant update (contract_id) on public.totalsafety_empresas to authenticated;
-- comentários, anexos, auditoria e vínculos: só ler e incluir (nada é alterado nem apagado pela tela)
grant select, insert on public.totalsafety_comentarios, public.totalsafety_anexos,
  public.totalsafety_historico, public.totalsafety_entregaveis to authenticated;
-- escopo do contrato: ler e gravar/regravar (upsert = insert + update); apagar não
grant select, insert, update on public.totalsafety_escopo_contrato to authenticated;
-- valor / card bruto: a tela só lê (quem grava é o servidor); a RLS deixa ler só Admin da Diretoria / IPA
grant select on public.totalsafety_restrito to authenticated;
-- webhook e importação (servidor, service role)
grant all on public.totalsafety, public.totalsafety_comentarios, public.totalsafety_anexos,
  public.totalsafety_historico, public.totalsafety_entregaveis, public.totalsafety_escopo_contrato,
  public.totalsafety_restrito, public.totalsafety_empresas to service_role;

-- ---------------------------------------------------------------- RLS
alter table public.totalsafety enable row level security;
alter table public.totalsafety_comentarios enable row level security;
alter table public.totalsafety_anexos enable row level security;
alter table public.totalsafety_historico enable row level security;
alter table public.totalsafety_entregaveis enable row level security;
alter table public.totalsafety_escopo_contrato enable row level security;
alter table public.totalsafety_restrito enable row level security;
alter table public.totalsafety_empresas enable row level security;

-- (select ...) em volta da função: avaliada uma vez por consulta, não uma vez por linha
drop policy if exists "Totalsafety: equipe lê" on public.totalsafety;
create policy "Totalsafety: equipe lê" on public.totalsafety
  for select to authenticated using ((select private.pode_ver_totalsafety()));
-- o Totalsafety nasce só pelo webhook ou pela importação (service role); a equipe atualiza status/grupo/contrato
drop policy if exists "Totalsafety: equipe atualiza" on public.totalsafety;
create policy "Totalsafety: equipe atualiza" on public.totalsafety
  for update to authenticated
  using ((select private.pode_ver_totalsafety()))
  with check ((select private.pode_ver_totalsafety()));

drop policy if exists "Comentários: equipe lê" on public.totalsafety_comentarios;
create policy "Comentários: equipe lê" on public.totalsafety_comentarios
  for select to authenticated using ((select private.pode_ver_totalsafety()));
drop policy if exists "Comentários: autor escreve" on public.totalsafety_comentarios;
create policy "Comentários: autor escreve" on public.totalsafety_comentarios
  for insert to authenticated with check ((select private.pode_ver_totalsafety()) and user_id = (select auth.uid()));

drop policy if exists "Anexos: equipe lê" on public.totalsafety_anexos;
create policy "Anexos: equipe lê" on public.totalsafety_anexos
  for select to authenticated using ((select private.pode_ver_totalsafety()));
drop policy if exists "Anexos: autor envia" on public.totalsafety_anexos;
create policy "Anexos: autor envia" on public.totalsafety_anexos
  for insert to authenticated with check ((select private.pode_ver_totalsafety()) and user_id = (select auth.uid()));

drop policy if exists "Histórico: equipe lê" on public.totalsafety_historico;
create policy "Histórico: equipe lê" on public.totalsafety_historico
  for select to authenticated using ((select private.pode_ver_totalsafety()));
drop policy if exists "Histórico: autor registra" on public.totalsafety_historico;
create policy "Histórico: autor registra" on public.totalsafety_historico
  for insert to authenticated with check ((select private.pode_ver_totalsafety()) and user_id = (select auth.uid()));

drop policy if exists "Entregáveis do Totalsafety: equipe lê" on public.totalsafety_entregaveis;
create policy "Entregáveis do Totalsafety: equipe lê" on public.totalsafety_entregaveis
  for select to authenticated using ((select private.pode_ver_totalsafety()));
drop policy if exists "Entregáveis do Totalsafety: equipe liga" on public.totalsafety_entregaveis;
create policy "Entregáveis do Totalsafety: equipe liga" on public.totalsafety_entregaveis
  for insert to authenticated with check ((select private.pode_ver_totalsafety()));

drop policy if exists "Escopo do contrato: equipe lê" on public.totalsafety_escopo_contrato;
create policy "Escopo do contrato: equipe lê" on public.totalsafety_escopo_contrato
  for select to authenticated using ((select private.pode_ver_totalsafety()));
drop policy if exists "Escopo do contrato: equipe grava" on public.totalsafety_escopo_contrato;
create policy "Escopo do contrato: equipe grava" on public.totalsafety_escopo_contrato
  for insert to authenticated with check ((select private.pode_ver_totalsafety()) and user_id = (select auth.uid()));
drop policy if exists "Escopo do contrato: equipe regrava" on public.totalsafety_escopo_contrato;
create policy "Escopo do contrato: equipe regrava" on public.totalsafety_escopo_contrato
  for update to authenticated
  using ((select private.pode_ver_totalsafety()))
  with check ((select private.pode_ver_totalsafety()) and user_id = (select auth.uid()));

drop policy if exists "Valor do Totalsafety: só Admin da Diretoria / IPA" on public.totalsafety_restrito;
create policy "Valor do Totalsafety: só Admin da Diretoria / IPA" on public.totalsafety_restrito
  for select to authenticated using ((select private.pode_ver_valor_totalsafety()));

drop policy if exists "Empresas do Totalsafety: equipe lê" on public.totalsafety_empresas;
create policy "Empresas do Totalsafety: equipe lê" on public.totalsafety_empresas
  for select to authenticated using ((select private.pode_ver_totalsafety()));
drop policy if exists "Empresas do Totalsafety: equipe marca" on public.totalsafety_empresas;
create policy "Empresas do Totalsafety: equipe marca" on public.totalsafety_empresas
  for insert to authenticated with check ((select private.pode_ver_totalsafety()));
drop policy if exists "Empresas do Totalsafety: equipe liga contrato" on public.totalsafety_empresas;
create policy "Empresas do Totalsafety: equipe liga contrato" on public.totalsafety_empresas
  for update to authenticated
  using ((select private.pode_ver_totalsafety()))
  with check ((select private.pode_ver_totalsafety()));
drop policy if exists "Empresas do Totalsafety: equipe desmarca" on public.totalsafety_empresas;
create policy "Empresas do Totalsafety: equipe desmarca" on public.totalsafety_empresas
  for delete to authenticated using ((select private.pode_ver_totalsafety()));
