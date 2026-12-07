-- =====================================================================================
-- Portal do cliente (docs/portal-cliente.md)
-- Acessos do cliente (e-mail + senha, ligados a um grupo, a algumas empresas do grupo ou a uma empresa) e cache
-- das consultas ao SGG.
--
-- O cliente NÃO usa o login do Supabase: as tabelas do sistema liberam tudo para qualquer usuário
-- autenticado. Por isso estas tabelas não têm nenhum privilégio para anon/authenticated (RLS ligado, sem
-- políticas): só as funções da Vercel (service role) leem e gravam — api/portal.js e api/portal-acessos.js.
--
-- Só cria objetos novos (nenhuma tabela existente é alterada). Idempotente: pode rodar de novo.
-- Rodar no SQL Editor do Supabase.
-- =====================================================================================

-- ---------------------------------------------------------------- acessos do cliente
create table if not exists public.portal_acessos (
  id uuid primary key default gen_random_uuid(),
  -- exatamente um dos dois: acesso do grupo (todas as empresas dele) ou de uma empresa só
  group_id uuid references public.groups (id) on delete cascade,
  company_id uuid references public.companies (id) on delete cascade,
  -- acesso do grupo restrito às empresas de portal_acesso_empresas. Restrito sem empresa = não vê nada
  -- (nunca volta a ver o grupo todo, nem se as empresas escolhidas forem apagadas)
  restrito boolean not null default false,
  email text not null,
  -- scrypt$N$r$p$sal$resumo (base64url); a senha em si não é guardada
  senha_hash text not null,
  ativo boolean not null default true,
  -- sobe ao resetar a senha ou desativar: derruba as sessões abertas
  sessao_versao integer not null default 1,
  -- senhas erradas seguidas e bloqueio temporário
  falhas integer not null default 0,
  bloqueado_ate timestamptz,
  ultimo_acesso timestamptz,
  senha_gerada_em timestamptz not null default now(),
  criado_por uuid references auth.users (id) on delete set null,
  criado_em timestamptz not null default now(),
  constraint portal_acessos_um_alvo check (num_nonnulls(group_id, company_id) = 1),
  constraint portal_acessos_restrito_grupo check (not restrito or group_id is not null),
  constraint portal_acessos_email_valido check (email = lower(btrim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')
);

create unique index if not exists portal_acessos_email_idx on public.portal_acessos (email);
create index if not exists portal_acessos_group_idx on public.portal_acessos (group_id);
create index if not exists portal_acessos_company_idx on public.portal_acessos (company_id);
create index if not exists portal_acessos_criado_por_idx on public.portal_acessos (criado_por);

-- banco onde a tabela já existia sem a coluna
alter table public.portal_acessos add column if not exists restrito boolean not null default false;
do $$ begin
  alter table public.portal_acessos add constraint portal_acessos_restrito_grupo check (not restrito or group_id is not null);
exception when duplicate_object then null;
end $$;

-- empresas escolhidas de um acesso restrito (só empresas do grupo do acesso; o servidor confere ao criar e ao ler)
create table if not exists public.portal_acesso_empresas (
  acesso_id uuid not null references public.portal_acessos (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  primary key (acesso_id, company_id)
);
create index if not exists portal_acesso_empresas_company_idx on public.portal_acesso_empresas (company_id);

-- ---------------------------------------------------------------- cache das consultas ao SGG
-- chave = tipo|id do SGG|mês (ex.: exames|643|2026-11). dados = só os campos que o portal mostra.
create table if not exists public.portal_cache (
  chave text primary key,
  dados jsonb not null,
  atualizado_em timestamptz not null default now()
);

-- ---------------------------------------------------------------- privilégios
-- Nada para o navegador (anon/authenticated); a service role passa por cima da RLS.
revoke all on public.portal_acessos, public.portal_acesso_empresas, public.portal_cache from public, anon, authenticated;
grant all on public.portal_acessos, public.portal_acesso_empresas, public.portal_cache to service_role;

alter table public.portal_acessos enable row level security;
alter table public.portal_acesso_empresas enable row level security;
alter table public.portal_cache enable row level security;
