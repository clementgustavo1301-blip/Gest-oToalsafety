-- =====================================================================================
-- Responsáveis por empresa, além dos do grupo
-- O grupo continua com Supervisor, Técnico Responsável e Visitas (colunas supervisor / tecnico_responsavel /
-- visitas_tecnicas da empresa seguem sendo a cópia do grupo, mantida pelos gatilhos sync_*_team_* de sempre).
-- Agora a empresa pode ter também os SEUS, que aparecem junto com os do grupo:
--   supervisor_empresa, tecnico_empresa — pessoas só desta empresa (além das do grupo)
--   visitas_empresa — periodicidade só desta empresa (quando preenchida, vale no lugar da do grupo)
-- Trocar o grupo não mexe nessas colunas (os gatilhos só tocam as colunas do grupo).
--
-- Só acrescenta colunas (nada é apagado nem alterado). Pode rodar de novo. Rodar ANTES de publicar o front.
-- =====================================================================================
alter table public.companies add column if not exists supervisor_empresa text;
alter table public.companies add column if not exists tecnico_empresa text;
alter table public.companies add column if not exists visitas_empresa text;

comment on column public.companies.supervisor_empresa is 'Supervisor só desta empresa (além do supervisor do grupo).';
comment on column public.companies.tecnico_empresa is 'Técnico responsável só desta empresa (além do técnico do grupo).';
comment on column public.companies.visitas_empresa is 'Periodicidade de visitas só desta empresa, em dias; vazio = usa a do grupo.';
