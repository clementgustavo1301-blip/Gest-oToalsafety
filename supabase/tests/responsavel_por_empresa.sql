-- Teste: responsáveis só da empresa x sincronização do grupo — rodar SÓ no banco LOCAL (Docker):
--   docker exec -i supabase_db_Gest-local psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/responsavel_por_empresa.sql
-- Tudo dentro de uma transação desfeita no fim (rollback). Dados fictícios. Imprime "RESPONSAVEIS OK".
\set QUIET on
begin;
create or replace function pg_temp.conferir(ok boolean, msg text) returns void language plpgsql as $$
begin if not ok then raise exception 'FALHOU: %', msg; end if; end $$;

insert into public.groups (id, name, supervisor, tecnico_responsavel, visitas_tecnicas)
  values ('00000000-0000-0000-0000-0000000000e1', 'GRUPO TESTE', 'Sup Grupo', 'Tec Grupo', '7');
insert into public.companies (id, group_id, name, cnpj, supervisor, tecnico_responsavel, visitas_tecnicas) values
  ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000e1', 'EMPRESA A TESTE', '00.000.000/0001-01', 'Sup Grupo', 'Tec Grupo', '7'),
  ('00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000e1', 'EMPRESA B TESTE', '00.000.000/0001-02', 'Sup Grupo', 'Tec Grupo', '7');

-- responsável só da empresa A: não muda o grupo nem a empresa B
update public.companies set supervisor_empresa = 'Sup A', tecnico_empresa = 'Tec A', visitas_empresa = '15'
  where id = '00000000-0000-0000-0000-0000000000e2';
select pg_temp.conferir((select supervisor || tecnico_responsavel || visitas_tecnicas from public.groups where id = '00000000-0000-0000-0000-0000000000e1') = 'Sup GrupoTec Grupo7', 'grupo não muda');
select pg_temp.conferir((select coalesce(supervisor_empresa, '') || coalesce(tecnico_empresa, '') || supervisor from public.companies where id = '00000000-0000-0000-0000-0000000000e3') = 'Sup Grupo', 'empresa B não muda');

-- troca no grupo: chega às empresas (como sempre) e mantém os da empresa
update public.groups set supervisor = 'Sup Novo', tecnico_responsavel = 'Tec Novo', visitas_tecnicas = '30'
  where id = '00000000-0000-0000-0000-0000000000e1';
select pg_temp.conferir((select supervisor || tecnico_responsavel || visitas_tecnicas from public.companies where id = '00000000-0000-0000-0000-0000000000e2') = 'Sup NovoTec Novo30', 'troca do grupo chega à empresa');
select pg_temp.conferir((select supervisor_empresa || tecnico_empresa || visitas_empresa from public.companies where id = '00000000-0000-0000-0000-0000000000e2') = 'Sup ATec A15', 'troca do grupo mantém os da empresa');

-- troca do supervisor do grupo feita pela empresa (comportamento de sempre): vai para o grupo e a irmã, sem tocar os da empresa
update public.companies set supervisor = 'Sup Pela Empresa' where id = '00000000-0000-0000-0000-0000000000e3';
select pg_temp.conferir((select supervisor from public.groups where id = '00000000-0000-0000-0000-0000000000e1') = 'Sup Pela Empresa', 'sincronização de sempre continua');
select pg_temp.conferir((select supervisor || supervisor_empresa from public.companies where id = '00000000-0000-0000-0000-0000000000e2') = 'Sup Pela EmpresaSup A', 'irmã recebe o do grupo e mantém o seu');

\set QUIET off
select 'RESPONSAVEIS OK' as resultado;
rollback;
