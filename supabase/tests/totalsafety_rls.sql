-- Teste de RLS e permissões do Totalsafety — rodar SÓ no banco LOCAL (Docker), nunca em produção:
--   docker exec -i supabase_db_Gest-local psql -U postgres -v ON_ERROR_STOP=1 \
--     -v com_acesso="'<uuid de usuário com vínculo SST aprovado>'" -v sem_acesso="'<uuid sem vínculo>'" \
--     < supabase/tests/totalsafety_rls.sql
-- Tudo roda dentro de uma transação desfeita no fim (rollback): não deixa dados.
-- Cada verificação levanta erro se falhar; no fim imprime "RLS OK".
\set QUIET on
begin;

-- dados de teste (como postgres, sem RLS)
insert into public.totalsafety (id, clickup_task_id, titulo)
values ('00000000-0000-0000-0000-0000000000a1', 'teste-rls', 'Contrato teste RLS');
insert into public.totalsafety_restrito (totalsafety_id, valor) values ('00000000-0000-0000-0000-0000000000a1', 999.99);
-- o usuário com acesso é Admin da Diretoria / IPA? (decide se ele deve ver o valor)
select set_config('teste.ve_valor', (select exists (select 1 from public.user_links where user_id = :com_acesso
  and status = 'approved' and ((role = 'Admin' and sector = 'Diretoria') or sector = 'IPA')))::text, true);
-- contrato e empresa fictícios (criados aqui, desfeitos no rollback)
insert into public.contracts (id, contract_number) values ('00000000-0000-0000-0000-0000000000c1', 'TESTE-RLS');
insert into public.companies (id, name, cnpj) values ('00000000-0000-0000-0000-0000000000b1', 'EMPRESA TESTE RLS', '00.000.000/0009-99');
select set_config('teste.empresa', '00000000-0000-0000-0000-0000000000b1', true);
select set_config('teste.contrato', '00000000-0000-0000-0000-0000000000c1', true);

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
select pg_temp.conferir((select count(*) from public.totalsafety where clickup_task_id = 'teste-rls') = 1, 'com acesso deve ver o Totalsafety');
-- valor: só Admin da Diretoria / IPA (vem do teste.ve_valor, conferido como postgres no começo)
select pg_temp.conferir(
  (select count(*) from public.totalsafety_restrito where totalsafety_id = '00000000-0000-0000-0000-0000000000a1')
    = case when current_setting('teste.ve_valor')::boolean then 1 else 0 end,
  'valor só para Admin da Diretoria / IPA');
do $$ begin
  update public.totalsafety_restrito set valor = 1;
  raise exception 'FALHOU: a tela não altera valor';
exception when insufficient_privilege then null; end $$;
do $$ begin
  insert into public.totalsafety_restrito (totalsafety_id, valor) values (gen_random_uuid(), 1);
  raise exception 'FALHOU: a tela não grava valor';
exception when insufficient_privilege then null; end $$;
-- muda status (coluna liberada) → gatilho grava em_andamento_em
update public.totalsafety set status = 'Em andamento' where clickup_task_id = 'teste-rls';
select pg_temp.conferir((select em_andamento_em is not null from public.totalsafety where clickup_task_id = 'teste-rls'), 'gatilho deve gravar em_andamento_em');
-- status fora da lista é recusado pela regra da tabela
savepoint s1;
do $$ begin
  update public.totalsafety set status = 'Concluído' where clickup_task_id = 'teste-rls';
  raise exception 'FALHOU: status Concluído deveria ser recusado';
exception when check_violation then null; end $$;
rollback to s1;
-- grupo e tipo de contrato: colunas liberadas
update public.totalsafety set contrato_grupo = true where clickup_task_id = 'teste-rls';
select pg_temp.conferir((select contrato_grupo from public.totalsafety where clickup_task_id = 'teste-rls'), 'tipo de contrato gravado');
-- empresas do Totalsafety: marcar, ligar contrato e desmarcar
insert into public.totalsafety_empresas (totalsafety_id, company_id) values ('00000000-0000-0000-0000-0000000000a1', current_setting('teste.empresa')::uuid);
update public.totalsafety_empresas set contract_id = current_setting('teste.contrato')::uuid where totalsafety_id = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.conferir((select contract_id::text from public.totalsafety_empresas where totalsafety_id = '00000000-0000-0000-0000-0000000000a1') = current_setting('teste.contrato'), 'contrato da empresa ligado');
do $$ begin
  update public.totalsafety_empresas set company_id = gen_random_uuid();
  raise exception 'FALHOU: trocar a empresa do vínculo deveria ser negado (só contract_id)';
exception when insufficient_privilege then null; end $$;
delete from public.totalsafety_empresas where totalsafety_id = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.conferir((select count(*) from public.totalsafety_empresas where totalsafety_id = '00000000-0000-0000-0000-0000000000a1') = 0, 'desmarcar empresa');
insert into public.totalsafety_empresas (totalsafety_id, company_id) values ('00000000-0000-0000-0000-0000000000a1', current_setting('teste.empresa')::uuid);
-- dados do ClickUp não são editáveis pela tela (sem permissão na coluna)
do $$ begin
  update public.totalsafety set titulo = 'x' where clickup_task_id = 'teste-rls';
  raise exception 'FALHOU: titulo deveria ser somente leitura';
exception when insufficient_privilege then null; end $$;
-- nada de apagar nem truncar
do $$ begin
  delete from public.totalsafety where clickup_task_id = 'teste-rls';
  raise exception 'FALHOU: delete deveria ser negado';
exception when insufficient_privilege then null; end $$;
do $$ begin
  truncate public.totalsafety_comentarios;
  raise exception 'FALHOU: truncate deveria ser negado';
exception when insufficient_privilege then null; end $$;
-- o Totalsafety nasce só pelo servidor (webhook/importação)
do $$ begin
  insert into public.totalsafety (clickup_task_id, titulo) values ('x', 'x');
  raise exception 'FALHOU: insert de Totalsafety deveria ser negado';
exception when insufficient_privilege then null; end $$;
-- comentário em nome próprio: ok; em nome de outro: recusado
insert into public.totalsafety_comentarios (totalsafety_id, texto, user_id) values ('00000000-0000-0000-0000-0000000000a1', 'ok', :com_acesso);
do $$ begin
  insert into public.totalsafety_comentarios (totalsafety_id, texto, user_id) values ('00000000-0000-0000-0000-0000000000a1', 'falso', gen_random_uuid());
  raise exception 'FALHOU: comentário em nome de outro deveria ser recusado';
exception when insufficient_privilege then null; end $$;
-- comentário não pode ser alterado nem apagado
do $$ begin
  update public.totalsafety_comentarios set texto = 'x';
  raise exception 'FALHOU: comentário deveria ser imutável';
exception when insufficient_privilege then null; end $$;
-- auditoria em nome próprio
insert into public.totalsafety_historico (totalsafety_id, de, para, user_id) values ('00000000-0000-0000-0000-0000000000a1', 'Aguardando iniciar', 'Em andamento', :com_acesso);
-- ligar o mesmo entregável duas vezes: o segundo é ignorado (DO NOTHING, só INSERT)
insert into public.totalsafety_entregaveis (totalsafety_id, deliverable_id)
  select '00000000-0000-0000-0000-0000000000a1', id from public.deliverables limit 1;
insert into public.totalsafety_entregaveis (totalsafety_id, deliverable_id)
  select '00000000-0000-0000-0000-0000000000a1', id from public.deliverables limit 1
  on conflict (totalsafety_id, deliverable_id) do nothing;
select pg_temp.conferir((select count(*) from public.totalsafety_entregaveis where totalsafety_id = '00000000-0000-0000-0000-0000000000a1') = 1, 'vínculo não duplica');
-- escopo do contrato: grava e regrava (upsert, como a tela faz) em nome próprio
insert into public.totalsafety_escopo_contrato (contract_id, arquivo, escopo, user_id)
  values (current_setting('teste.contrato')::uuid, 'a.pdf', '{"grupos":[]}', :com_acesso);
insert into public.totalsafety_escopo_contrato (contract_id, arquivo, escopo, user_id)
  values (current_setting('teste.contrato')::uuid, 'b.pdf', '{"grupos":[]}', :com_acesso)
  on conflict (contract_id) do update set arquivo = excluded.arquivo, escopo = excluded.escopo, user_id = excluded.user_id;
select pg_temp.conferir((select arquivo from public.totalsafety_escopo_contrato where contract_id = current_setting('teste.contrato')::uuid) = 'b.pdf', 'escopo regravado');
do $$ begin
  update public.totalsafety_escopo_contrato set user_id = gen_random_uuid() where contract_id = current_setting('teste.contrato')::uuid;
  raise exception 'FALHOU: escopo em nome de outro deveria ser recusado';
exception when insufficient_privilege then null; end $$;
do $$ begin
  delete from public.totalsafety_escopo_contrato;
  raise exception 'FALHOU: escopo não pode ser apagado pela tela';
exception when insufficient_privilege then null; end $$;
savepoint s2;
do $$ begin
  update public.totalsafety_escopo_contrato set escopo = '[]' where contract_id = current_setting('teste.contrato')::uuid;
  raise exception 'FALHOU: escopo precisa ser objeto';
exception when check_violation then null; end $$;
rollback to s2;
reset role;

-- ================================================= Admin da Diretoria (fictício, criado aqui e desfeito no rollback): vê o valor
-- vínculo já "approved" (o gatilho do Telegram só avisa vínculo "pending")
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000d1', 'diretoria-teste@exemplo.invalid');
insert into public.profiles (id, name) values ('00000000-0000-0000-0000-0000000000d1', 'Diretoria teste');
insert into public.user_links (user_id, sector, role, status) values ('00000000-0000-0000-0000-0000000000d1', 'Diretoria', 'Admin', 'approved');
select pg_temp.entrar('00000000-0000-0000-0000-0000000000d1');
set local role authenticated;
select pg_temp.conferir((select valor from public.totalsafety_restrito where totalsafety_id = '00000000-0000-0000-0000-0000000000a1') = 999.99, 'Admin da Diretoria vê o valor');
reset role;
-- Diretoria sem papel Admin: vê o Totalsafety, não o valor
update public.user_links set role = 'Gerente' where user_id = '00000000-0000-0000-0000-0000000000d1';
select pg_temp.entrar('00000000-0000-0000-0000-0000000000d1');
set local role authenticated;
select pg_temp.conferir((select count(*) from public.totalsafety where clickup_task_id = 'teste-rls') = 1, 'Diretoria vê o Totalsafety');
select pg_temp.conferir((select count(*) from public.totalsafety_restrito) = 0, 'Diretoria sem papel Admin não vê valor');
reset role;
-- setor IPA: vê o valor
update public.user_links set sector = 'IPA' where user_id = '00000000-0000-0000-0000-0000000000d1';
select pg_temp.entrar('00000000-0000-0000-0000-0000000000d1');
set local role authenticated;
select pg_temp.conferir((select valor from public.totalsafety_restrito where totalsafety_id = '00000000-0000-0000-0000-0000000000a1') = 999.99, 'IPA vê o valor');
reset role;

-- ================================================= usuário SEM acesso (logado, sem vínculo SST/Diretoria/Admin/IPA)
select pg_temp.entrar(:sem_acesso);
set local role authenticated;
select pg_temp.conferir((select count(*) from public.totalsafety) = 0, 'sem acesso não vê contratos Totalsafety');
select pg_temp.conferir((select count(*) from public.totalsafety_comentarios) = 0, 'sem acesso não vê comentários');
select pg_temp.conferir((select count(*) from public.totalsafety_historico) = 0, 'sem acesso não vê auditoria');
select pg_temp.conferir((select count(*) from public.totalsafety_escopo_contrato) = 0, 'sem acesso não vê escopo');
select pg_temp.conferir((select count(*) from public.totalsafety_restrito) = 0, 'sem acesso não vê valor');
select pg_temp.conferir((select count(*) from public.totalsafety_empresas) = 0, 'sem acesso não vê empresas do Totalsafety');
delete from public.totalsafety_empresas;
update public.totalsafety_escopo_contrato set arquivo = 'x';
update public.totalsafety set status = 'Cancelado' where clickup_task_id = 'teste-rls';
reset role;
select pg_temp.conferir((select status from public.totalsafety where clickup_task_id = 'teste-rls') = 'Em andamento', 'sem acesso não muda status');
select pg_temp.conferir((select arquivo from public.totalsafety_escopo_contrato where contract_id = current_setting('teste.contrato')::uuid) = 'b.pdf', 'sem acesso não regrava escopo');
select pg_temp.conferir((select count(*) from public.totalsafety_empresas where totalsafety_id = '00000000-0000-0000-0000-0000000000a1') = 1, 'sem acesso não desmarca empresa');
select pg_temp.entrar(:sem_acesso);
set local role authenticated;
do $$ begin
  insert into public.totalsafety_comentarios (totalsafety_id, texto, user_id) values ('00000000-0000-0000-0000-0000000000a1', 'x', (select auth.uid()));
  raise exception 'FALHOU: sem acesso não comenta';
exception when insufficient_privilege then null; end $$;
do $$ begin
  insert into public.totalsafety_escopo_contrato (contract_id, arquivo, escopo, user_id)
    values (current_setting('teste.contrato')::uuid, 'x.pdf', '{}', (select auth.uid()))
    on conflict (contract_id) do update set arquivo = excluded.arquivo, user_id = excluded.user_id;
  raise exception 'FALHOU: sem acesso não grava escopo';
exception when insufficient_privilege then null; end $$;
reset role;

-- ================================================= anônimo
set local role anon;
do $$ begin
  perform 1 from public.totalsafety;
  raise exception 'FALHOU: anon não lê contratos Totalsafety';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform 1 from public.totalsafety_escopo_contrato;
  raise exception 'FALHOU: anon não lê escopo';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform 1 from public.totalsafety_restrito;
  raise exception 'FALHOU: anon não lê valor';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform 1 from public.totalsafety_empresas;
  raise exception 'FALHOU: anon não lê empresas do Totalsafety';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform private.pode_ver_totalsafety();
  raise exception 'FALHOU: anon não chama a função de acesso';
exception when insufficient_privilege then null; end $$;
reset role;

\set QUIET off
select 'RLS OK' as resultado;
rollback;
