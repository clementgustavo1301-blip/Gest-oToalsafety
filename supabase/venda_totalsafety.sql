-- =====================================================================================
-- Venda Totalsafety
-- Vendas ganhas no ClickUp (lista "Negócios", status "ganho", Contratação = TOTALSAFETY)
-- chegam pelo webhook (api/clickup-webhook.js) ou pela importação do link do card
-- (api/clickup-importar.js) e viram um acompanhamento simples ("mini ClickUp"): status do
-- contrato, contrato (tabela contracts), entregáveis, comentários, anexos e auditoria.
--
-- Só cria objetos novos (nenhuma tabela existente é alterada). Idempotente: pode rodar de novo.
-- Rodar no SQL Editor do Supabase (ou localmente: ver docs/venda-totalsafety.md).
-- Validado com `supabase db advisors` e as regras de RLS/privilégios das skills do Supabase.
-- =====================================================================================

-- ---------------------------------------------------------------- quem pode ver/editar
-- Vínculo aprovado em SST, Diretoria ou Admin (ou papel Admin / setor IPA, que no sistema têm acesso
-- total — igual ao hasAccess do front). SECURITY DEFINER para ler user_links sem depender da RLS dela;
-- fica no schema "private" (não exposto pela API) e só confere o próprio usuário (auth.uid()).
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.pode_ver_vendas_totalsafety()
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
revoke all on function private.pode_ver_vendas_totalsafety() from public, anon;
grant execute on function private.pode_ver_vendas_totalsafety() to authenticated;

-- ---------------------------------------------------------------- vendas
create table if not exists public.vendas_totalsafety (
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
  valor numeric(14, 2),
  vendedores jsonb not null default '[]'::jsonb,
  escopo text,
  agendor_id text,
  whatsapp text,
  anexos_clickup jsonb not null default '[]'::jsonb,
  -- card completo como chegou (para consulta / campos futuros)
  dados_clickup jsonb,
  -- empresa do sistema ligada à venda (achada pelo CNPJ ou cadastrada na tela)
  company_id uuid references public.companies (id) on delete set null,
  -- contrato da venda (tabela contracts do sistema: início, fim, valor, arquivo) — a data de fim avisa a renovação
  contract_id uuid references public.contracts (id) on delete set null,
  -- chega "Aguardando iniciar"; vira "Em andamento" na primeira ação na tela; "Cancelado" só pelo botão
  status text not null default 'Aguardando iniciar' check (status in ('Aguardando iniciar', 'Em andamento', 'Cancelado')),
  em_andamento_em timestamptz,
  cancelado_em timestamptz,
  recebido_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
-- chaves estrangeiras com índice (o "on delete set null" de empresa/contrato procura por elas)
create index if not exists vendas_totalsafety_company_idx on public.vendas_totalsafety (company_id);
create index if not exists vendas_totalsafety_contract_idx on public.vendas_totalsafety (contract_id);

-- ---------------------------------------------------------------- comentários
create table if not exists public.venda_totalsafety_comentarios (
  id uuid primary key default gen_random_uuid(),
  venda_id uuid not null references public.vendas_totalsafety (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  autor text,
  texto text not null check (length(trim(texto)) > 0),
  created_at timestamptz not null default now()
);
-- a tela pagina por cursor (created_at, id), do mais novo para o mais antigo
create index if not exists venda_ts_comentarios_venda_data_idx on public.venda_totalsafety_comentarios (venda_id, created_at desc, id desc);
create index if not exists venda_ts_comentarios_user_idx on public.venda_totalsafety_comentarios (user_id);

-- ---------------------------------------------------------------- anexos (arquivos no bucket "documents")
create table if not exists public.venda_totalsafety_anexos (
  id uuid primary key default gen_random_uuid(),
  venda_id uuid not null references public.vendas_totalsafety (id) on delete cascade,
  nome text not null,
  caminho text not null,
  tamanho bigint,
  tipo text,
  user_id uuid references auth.users (id) on delete set null,
  autor text,
  created_at timestamptz not null default now()
);
create index if not exists venda_ts_anexos_venda_idx on public.venda_totalsafety_anexos (venda_id);
create index if not exists venda_ts_anexos_user_idx on public.venda_totalsafety_anexos (user_id);

-- ---------------------------------------------------------------- auditoria: mudanças de status da venda (iniciada, cancelada, reaberta)
create table if not exists public.venda_totalsafety_historico (
  id uuid primary key default gen_random_uuid(),
  venda_id uuid not null references public.vendas_totalsafety (id) on delete cascade,
  de text,
  para text not null,
  user_id uuid references auth.users (id) on delete set null,
  autor text,
  created_at timestamptz not null default now()
);
create index if not exists venda_ts_historico_venda_idx on public.venda_totalsafety_historico (venda_id);
create index if not exists venda_ts_historico_user_idx on public.venda_totalsafety_historico (user_id);

-- ---------------------------------------------------------------- entregáveis ligados à venda (os da empresa, tabela deliverables)
create table if not exists public.venda_totalsafety_entregaveis (
  venda_id uuid not null references public.vendas_totalsafety (id) on delete cascade,
  deliverable_id uuid not null references public.deliverables (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (venda_id, deliverable_id)
);
create index if not exists venda_ts_entregaveis_deliverable_idx on public.venda_totalsafety_entregaveis (deliverable_id);

-- ---------------------------------------------------------------- datas automáticas do status
create or replace function public.vendas_totalsafety_datas()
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
revoke all on function public.vendas_totalsafety_datas() from public, anon, authenticated;
drop trigger if exists vendas_totalsafety_datas on public.vendas_totalsafety;
create trigger vendas_totalsafety_datas
  before update on public.vendas_totalsafety
  for each row execute function public.vendas_totalsafety_datas();

-- ---------------------------------------------------------------- permissões (mínimas e explícitas)
-- Desde mai/2026 tabelas novas podem não ser expostas à API automaticamente; e o padrão antigo dava
-- tudo (inclusive DELETE/TRUNCATE) a anon/authenticated. Aqui cada papel recebe só o que a tela usa.
revoke all on public.vendas_totalsafety, public.venda_totalsafety_comentarios, public.venda_totalsafety_anexos,
  public.venda_totalsafety_historico, public.venda_totalsafety_entregaveis from public, anon, authenticated;
-- a tela lê a venda e muda só status, empresa e contrato (os dados do ClickUp não são editáveis por ela)
grant select on public.vendas_totalsafety to authenticated;
grant update (status, company_id, contract_id) on public.vendas_totalsafety to authenticated;
-- comentários, anexos, auditoria e vínculos: só ler e incluir (nada é alterado nem apagado pela tela)
grant select, insert on public.venda_totalsafety_comentarios, public.venda_totalsafety_anexos,
  public.venda_totalsafety_historico, public.venda_totalsafety_entregaveis to authenticated;
-- webhook e importação (servidor, service role)
grant all on public.vendas_totalsafety, public.venda_totalsafety_comentarios, public.venda_totalsafety_anexos,
  public.venda_totalsafety_historico, public.venda_totalsafety_entregaveis to service_role;

-- ---------------------------------------------------------------- RLS
alter table public.vendas_totalsafety enable row level security;
alter table public.venda_totalsafety_comentarios enable row level security;
alter table public.venda_totalsafety_anexos enable row level security;
alter table public.venda_totalsafety_historico enable row level security;
alter table public.venda_totalsafety_entregaveis enable row level security;

-- (select ...) em volta da função: avaliada uma vez por consulta, não uma vez por linha
drop policy if exists "Vendas: equipe lê" on public.vendas_totalsafety;
create policy "Vendas: equipe lê" on public.vendas_totalsafety
  for select to authenticated using ((select private.pode_ver_vendas_totalsafety()));
-- a venda nasce só pelo webhook ou pela importação (service role); a equipe atualiza status/empresa/contrato
drop policy if exists "Vendas: equipe atualiza" on public.vendas_totalsafety;
create policy "Vendas: equipe atualiza" on public.vendas_totalsafety
  for update to authenticated
  using ((select private.pode_ver_vendas_totalsafety()))
  with check ((select private.pode_ver_vendas_totalsafety()));

drop policy if exists "Comentários: equipe lê" on public.venda_totalsafety_comentarios;
create policy "Comentários: equipe lê" on public.venda_totalsafety_comentarios
  for select to authenticated using ((select private.pode_ver_vendas_totalsafety()));
drop policy if exists "Comentários: autor escreve" on public.venda_totalsafety_comentarios;
create policy "Comentários: autor escreve" on public.venda_totalsafety_comentarios
  for insert to authenticated with check ((select private.pode_ver_vendas_totalsafety()) and user_id = (select auth.uid()));

drop policy if exists "Anexos: equipe lê" on public.venda_totalsafety_anexos;
create policy "Anexos: equipe lê" on public.venda_totalsafety_anexos
  for select to authenticated using ((select private.pode_ver_vendas_totalsafety()));
drop policy if exists "Anexos: autor envia" on public.venda_totalsafety_anexos;
create policy "Anexos: autor envia" on public.venda_totalsafety_anexos
  for insert to authenticated with check ((select private.pode_ver_vendas_totalsafety()) and user_id = (select auth.uid()));

drop policy if exists "Histórico: equipe lê" on public.venda_totalsafety_historico;
create policy "Histórico: equipe lê" on public.venda_totalsafety_historico
  for select to authenticated using ((select private.pode_ver_vendas_totalsafety()));
drop policy if exists "Histórico: autor registra" on public.venda_totalsafety_historico;
create policy "Histórico: autor registra" on public.venda_totalsafety_historico
  for insert to authenticated with check ((select private.pode_ver_vendas_totalsafety()) and user_id = (select auth.uid()));

drop policy if exists "Entregáveis da venda: equipe lê" on public.venda_totalsafety_entregaveis;
create policy "Entregáveis da venda: equipe lê" on public.venda_totalsafety_entregaveis
  for select to authenticated using ((select private.pode_ver_vendas_totalsafety()));
drop policy if exists "Entregáveis da venda: equipe liga" on public.venda_totalsafety_entregaveis;
create policy "Entregáveis da venda: equipe liga" on public.venda_totalsafety_entregaveis
  for insert to authenticated with check ((select private.pode_ver_vendas_totalsafety()));
