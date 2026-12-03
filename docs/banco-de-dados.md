# Banco de dados (Supabase)

[← Documentação](README.md)

Postgres 17 no Supabase (região São Paulo). Estado levantado do banco de **produção** em 2026-11-23.

> **A fonte da verdade é o banco, não a pasta `supabase/`.** Os scripts SQL do repositório são histórico de alterações feitas no editor SQL e não reproduzem o banco atual (ver [Diferenças](#diferenças-entre-supabasesql-e-produção)).

## Tabelas (`public`)
Todas com chave `id uuid` e RLS ligado.

| Tabela | Para que serve |
|---|---|
| `groups` | grupo econômico (supervisor, técnico responsável, visitas técnicas) |
| `group_contacts` | contatos do grupo |
| `companies` | empresa cliente (`cnpj` único, `category`, `group_id`, flags `gestao_*`, lat/lng) |
| `contracts` | contratos (`group_id` preenchido = vale para o grupo inteiro) |
| `deliverables` | entregáveis: `title`, `type` (programa, laudo, documento, treinamento), `status`, datas (vencimento, validade, entrega, emissão, envio, última revisão), `responsible_id`, arquivo |
| `trainings` | treinamentos agendados (`status`, `demand_type`) |
| `custom_trainings` | catálogo de cursos |
| `training_classes` | turmas (assinaturas em jsonb) |
| `training_enrollments` | inscritos (índice único turma + CPF) |
| `turma_signing_tokens` | links de assinatura de turma |
| `convocations` | convocação por empresa e ano (`jan`…`dec`; único por empresa + ano) |
| `inventory` | estoque |
| `cat_records` | CAT (campos do eSocial S-2210) |
| `company_messages` | chat por empresa (respostas por `reply_to_id`) |
| `user_notifications` | menções no chat |
| `profiles` | perfil do usuário (1—1 com `auth.users`) |
| `user_links` | vínculos setor/papel/status — é o que define o acesso |
| `ipa_campaigns`, `ipa_partners` | módulo IPA |
| `automation_leads`, `automation_logs`, `automation_messages`, `automation_settings` | bot comercial de outro produto (fora do domínio SST) |

## Relações
```
groups 1—N companies 1—N { contracts, deliverables, trainings, convocations, company_messages, user_notifications }
groups 1—N group_contacts
contracts 1—N deliverables          deliverables 1—N trainings
profiles 1—N { deliverables.responsible_id, trainings.responsible_id, user_links }
training_classes 1—N { training_enrollments, turma_signing_tokens }
auth.users 1—1 profiles
```
Exclusão de empresa/grupo apaga em cascata os filhos.

## Funções e triggers
| Função | Uso |
|---|---|
| `get_turma_signing_token`, `complete_turma_signing_token` | assinatura de turma pelo link público |
| `get_db_size` | tela de Armazenamento |
| `is_approved_admin` | políticas de `user_links` |
| `notify_telegram_webhook` | novo vínculo pendente → `/api/supabase-webhook` (via `pg_net`) |
| `set_default_deliverable_validity` | validade padrão do entregável pelo título |
| `sync_company_team_to_group`, `sync_group_team_to_companies` | mantém equipe do grupo e das empresas iguais |
| `set_company_messages_updated_at` | `updated_at` do chat |

Triggers: as funções acima + `moddatetime` em `convocations` e `group_contacts`.
Realtime: `company_messages`, `training_classes`, `training_enrollments`, `user_notifications`, `automation_*`.
Extensões: `pg_net`, `moddatetime`, `pgcrypto`, `uuid-ossp`, `pg_stat_statements`, `supabase_vault`.
Sem views nem enums: os "tipos" são `CHECK` em colunas texto.

## Storage
Um bucket, **`documents`**. Caminho dos arquivos: `<pasta>/<hex>_<timestamp>.<ext>`; limite de 25 MB e lista de extensões no front (`storageService.js`), com compressão antes do envio.

## Diferenças entre `supabase/*.sql` e produção
- **Só em produção** (nenhum script cria): `profiles`, `user_links`, `cat_records`, `ipa_campaigns`, `ipa_partners`, `automation_*`, função `notify_telegram_webhook` e trigger `on_user_link_pending`.
- **Só nos scripts** (não existem em produção): tabela `standard_deliverables`, `ipa_professionals`, CHECK de `deliverables.type` e de `contracts.status`, colunas `updated_at` com `moddatetime` em várias tabelas, função `inherit_group_team_on_company_insert`.
- Batem com produção: `security_hardening.sql`, `alteracoes_solicitadas.sql`, `atualizar_datas_validade_documentos.sql`, `update_schema.sql` e as colunas de `company_chat.sql` e `migrations_atualizacoes_recentes.sql`.

Para ter o esquema real em arquivo, use o backup ([Backup do banco](backup.md)) — o `schema.sql` gerado é o estado atual.

## Contrato do grupo
Decisão do usuário (2026-11-27): um contrato pode valer para o **grupo inteiro** ou para **uma empresa** (como sempre).
- `contracts.group_id` (`supabase/contrato_do_grupo.sql`, só acrescenta; rodar antes de publicar o front). Preenchido = vale para o grupo; o contrato continua registrado numa empresa do grupo (`company_id`), então as telas de sempre não mudam.
- `getContractsByCompany(empresa)` devolve os contratos da empresa **e** os do grupo dela (uma vez só). Contratos sem `group_id` (todos os de hoje) se comportam exatamente como antes.
- Usado pela Totalsafety ("O contrato vale para todo o grupo?").

## Responsáveis por empresa
Decisão do usuário (2026-11-27): o grupo continua com Supervisor, Técnico Responsável e Visitas, e a empresa do grupo pode ter **também os seus**, que aparecem **junto** com os do grupo.
- Colunas novas em `companies` (`supabase/responsavel_por_empresa.sql`, só acrescenta; rodar **antes** de publicar o front): `supervisor_empresa`, `tecnico_empresa`, `visitas_empresa`.
- `supervisor` / `tecnico_responsavel` / `visitas_tecnicas` da empresa continuam sendo a cópia do grupo, mantida pelos gatilhos `sync_group_team_to_companies` e `sync_company_team_to_group` (não mudaram; não olham as colunas novas). Trocar o grupo **mantém** os da empresa.
- Visitas: a da empresa, quando preenchida, vale no lugar da do grupo (`effVisitas`; a do grupo fica em `effVisitasGrupo`).
- Front: `resolveCompaniesWithHeritage` devolve também `effSupervisorEmpresa` / `effTecnicoEmpresa` (vazios quando não tem ou quando a empresa não é de grupo); `companySupervisors` / `companyTecnicos` listam as pessoas. Editar em **Editar empresa → "Responsáveis só desta empresa"**. Aparecem em Empresas, detalhe da empresa, chat da empresa, exportação; contam no Dashboard, na TV do SST e nos filtros por responsável (Entregáveis, Cronograma).
- Sem nenhum campo "da empresa" preenchido, tudo sai igual ao de antes (conferido com a cópia local da produção: 121 empresas, 51 grupos).
- Se o front subir antes do SQL, salvar empresa continua funcionando (os campos novos são descartados na gravação de reserva).
- Testes: `tests/empresas/responsaveis.test.js`; banco local: `supabase/tests/responsavel_por_empresa.sql`.
