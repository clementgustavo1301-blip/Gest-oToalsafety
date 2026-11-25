-- Teste de RLS e permissões da Venda Totalsafety — rodar SÓ no banco LOCAL (Docker), nunca em produção:
--   docker exec -i supabase_db_Gest-local psql -U postgres -v ON_ERROR_STOP=1 \
--     -v com_acesso="'<uuid de usuário com vínculo SST aprovado>'" -v sem_acesso="'<uuid sem vínculo>'" \
--     < supabase/tests/venda_totalsafety_rls.sql
-- Tudo roda dentro de uma transação desfeita no fim (rollback): não deixa dados.
-- Cada verificação levanta erro se falhar; no fim imprime "RLS OK".
\set QUIET on
begin;

-- dados de teste (como postgres, sem RLS)
insert into public.vendas_totalsafety (id, clickup_task_id, titulo)
values ('00000000-0000-0000-0000-0000000000a1', 'teste-rls', 'Venda teste RLS');

-- simula login: papel authenticated + claims do JWT (é assim que o Supabase faz)
create or replace function pg_temp.entrar(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
create or replace function pg_temp.conferir(ok boolean, msg text) returns void language plpgsql as $$
begin if not ok then raise exception 'FALHOU: %', msg; end if; end $$;
grant execute on function pg_temp.conferir(boolean, text) to authenticated, anon;

-- ================================================= usuário COM acesso (SST aprovado)
select pg_temp.entrar(:com_acesso);
set local role authenticated;
select pg_temp.conferir((select count(*) from public.vendas_totalsafety where clickup_task_id = 'teste-rls') = 1, 'com acesso deve ver a venda');
-- muda status (coluna liberada) → gatilho grava em_andamento_em
update public.vendas_totalsafety set status = 'Em andamento' where clickup_task_id = 'teste-rls';
select pg_temp.conferir((select em_andamento_em is not null from public.vendas_totalsafety where clickup_task_id = 'teste-rls'), 'gatilho deve gravar em_andamento_em');
-- status fora da lista é recusado pela regra da tabela
savepoint s1;
do $$ begin
  update public.vendas_totalsafety set status = 'Concluído' where clickup_task_id = 'teste-rls';
  raise exception 'FALHOU: status Concluído deveria ser recusado';
exception when check_violation then null; end $$;
rollback to s1;
-- dados do ClickUp não são editáveis pela tela (sem permissão na coluna)
do $$ begin
  update public.vendas_totalsafety set titulo = 'x' where clickup_task_id = 'teste-rls';
  raise exception 'FALHOU: titulo deveria ser somente leitura';
exception when insufficient_privilege then null; end $$;
-- nada de apagar nem truncar
do $$ begin
  delete from public.vendas_totalsafety where clickup_task_id = 'teste-rls';
  raise exception 'FALHOU: delete deveria ser negado';
exception when insufficient_privilege then null; end $$;
do $$ begin
  truncate public.venda_totalsafety_comentarios;
  raise exception 'FALHOU: truncate deveria ser negado';
exception when insufficient_privilege then null; end $$;
-- a venda nasce só pelo servidor (webhook/importação)
do $$ begin
  insert into public.vendas_totalsafety (clickup_task_id, titulo) values ('x', 'x');
  raise exception 'FALHOU: insert de venda deveria ser negado';
exception when insufficient_privilege then null; end $$;
-- comentário em nome próprio: ok; em nome de outro: recusado
insert into public.venda_totalsafety_comentarios (venda_id, texto, user_id) values ('00000000-0000-0000-0000-0000000000a1', 'ok', :com_acesso);
do $$ begin
  insert into public.venda_totalsafety_comentarios (venda_id, texto, user_id) values ('00000000-0000-0000-0000-0000000000a1', 'falso', gen_random_uuid());
  raise exception 'FALHOU: comentário em nome de outro deveria ser recusado';
exception when insufficient_privilege then null; end $$;
-- comentário não pode ser alterado nem apagado
do $$ begin
  update public.venda_totalsafety_comentarios set texto = 'x';
  raise exception 'FALHOU: comentário deveria ser imutável';
exception when insufficient_privilege then null; end $$;
-- auditoria em nome próprio
insert into public.venda_totalsafety_historico (venda_id, de, para, user_id) values ('00000000-0000-0000-0000-0000000000a1', 'Aguardando iniciar', 'Em andamento', :com_acesso);
-- ligar o mesmo entregável duas vezes: o segundo é ignorado (DO NOTHING, só INSERT)
insert into public.venda_totalsafety_entregaveis (venda_id, deliverable_id)
  select '00000000-0000-0000-0000-0000000000a1', id from public.deliverables limit 1;
insert into public.venda_totalsafety_entregaveis (venda_id, deliverable_id)
  select '00000000-0000-0000-0000-0000000000a1', id from public.deliverables limit 1
  on conflict (venda_id, deliverable_id) do nothing;
select pg_temp.conferir((select count(*) from public.venda_totalsafety_entregaveis where venda_id = '00000000-0000-0000-0000-0000000000a1') = 1, 'vínculo não duplica');
reset role;

-- ================================================= usuário SEM acesso (logado, sem vínculo SST/Diretoria/Admin/IPA)
select pg_temp.entrar(:sem_acesso);
set local role authenticated;
select pg_temp.conferir((select count(*) from public.vendas_totalsafety) = 0, 'sem acesso não vê vendas');
select pg_temp.conferir((select count(*) from public.venda_totalsafety_comentarios) = 0, 'sem acesso não vê comentários');
select pg_temp.conferir((select count(*) from public.venda_totalsafety_historico) = 0, 'sem acesso não vê auditoria');
update public.vendas_totalsafety set status = 'Cancelado' where clickup_task_id = 'teste-rls';
reset role;
select pg_temp.conferir((select status from public.vendas_totalsafety where clickup_task_id = 'teste-rls') = 'Em andamento', 'sem acesso não muda status');
select pg_temp.entrar(:sem_acesso);
set local role authenticated;
do $$ begin
  insert into public.venda_totalsafety_comentarios (venda_id, texto, user_id) values ('00000000-0000-0000-0000-0000000000a1', 'x', (select auth.uid()));
  raise exception 'FALHOU: sem acesso não comenta';
exception when insufficient_privilege then null; end $$;
reset role;

-- ================================================= anônimo
set local role anon;
do $$ begin
  perform 1 from public.vendas_totalsafety;
  raise exception 'FALHOU: anon não lê vendas';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform private.pode_ver_vendas_totalsafety();
  raise exception 'FALHOU: anon não chama a função de acesso';
exception when insufficient_privilege then null; end $$;
reset role;

\set QUIET off
select 'RLS OK' as resultado;
rollback;
