-- =====================================================================================
-- Contrato do grupo
-- Um contrato pode valer para o GRUPO inteiro (todas as empresas dele) ou para uma empresa (como sempre).
-- O contrato do grupo continua registrado numa empresa do grupo (company_id, a "principal"), então todas as
-- telas de hoje seguem funcionando; group_id marca que ele vale para o grupo, e as outras empresas do grupo
-- também o enxergam (getContractsByCompany).
-- group_id vazio = contrato da empresa, exatamente como hoje (os contratos existentes não mudam).
--
-- Só acrescenta uma coluna. Pode rodar de novo. Rodar ANTES de publicar o front.
-- =====================================================================================
alter table public.contracts add column if not exists group_id uuid references public.groups (id) on delete set null;
create index if not exists contracts_group_idx on public.contracts (group_id);
comment on column public.contracts.group_id is 'Preenchido = contrato vale para o grupo inteiro (registrado em company_id, uma empresa do grupo).';
