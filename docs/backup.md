# Backup do banco (Supabase)

[← Documentação](README.md)

> **O backup tem dados pessoais e de login** (e-mails e senhas criptografadas dos usuários, sessões, dados das empresas). **Nunca coloque os arquivos neste repositório** — ele é público. Guarde fora daqui (ex.: `C:\backups\supabase\`) ou num repositório privado.

## Como fazer
Requisitos: [Supabase CLI](https://supabase.com/docs/guides/cli) e **Docker Desktop rodando** (o CLI executa o `pg_dump` numa imagem Docker; na 1ª vez baixa ~1,7 GB).

Numa janela do PowerShell (ela pede a senha do banco, que não aparece nem fica salva):
```powershell
powershell -ExecutionPolicy Bypass -File tools\backup-supabase.ps1
```
Gera `C:\backups\supabase\gestao_totalsafety_<data_hora>\` com:
| Arquivo | Conteúdo |
|---|---|
| `roles.sql` | papéis do banco |
| `schema.sql` | estrutura completa (tabelas, políticas, funções, triggers) — o estado real do banco |
| `data.sql` | dados de todas as tabelas (formato COPY) |

Detalhes da conexão:
- O endereço direto do banco (`db.<ref>.supabase.co`) só tem **IPv6**; em rede sem IPv6 use o **Session pooler** (`aws-1-sa-east-1.pooler.supabase.com:5432`, usuário `postgres.<ref>`), que é o que o script faz.
- A senha é a do **banco Postgres** (não a do login no site). O Supabase não mostra essa senha; só permite redefinir em *Project Settings › Database*. Redefinir não afeta o app (que usa as chaves da API), mas quebra qualquer integração que conecte direto no Postgres com a senha antiga.

## Não entra no backup
- **Arquivos do Storage** (bucket `documents`): o dump traz só a lista. Para copiar os arquivos é preciso a chave de serviço e um script à parte.
- Configurações de Auth, chaves de API, variáveis da Vercel.

## Como restaurar (num banco de teste)
```
psql --single-transaction --variable ON_ERROR_STOP=1 --file roles.sql --file schema.sql --command "SET session_replication_role = replica" --file data.sql --dbname <url-do-banco-destino>
```
`session_replication_role = replica` desliga as chaves estrangeiras durante a carga (necessário: `company_messages` tem referência circular). Se der erro de permissão em `supabase_admin`, comente as linhas `ALTER ... OWNER TO "supabase_admin"` do `schema.sql`.

Doc oficial: [Backup and Restore using the CLI](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore).
