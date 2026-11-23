# Backup (só leitura) do Supabase do Gestão Totalsafety via Session pooler (IPv4).
# Doc: docs/backup.md
#
# Uso (numa janela do PowerShell — a senha é pedida aqui e não aparece nem fica salva):
#   powershell -ExecutionPolicy Bypass -File tools\backup-supabase.ps1
# Os arquivos vão para C:\backups\supabase\ — NÃO colocar no repositório (é público).
#
# Requisitos: Supabase CLI e Docker Desktop rodando (o CLI executa o pg_dump numa imagem Docker).
param(
  [string]$Ref = 'uqwdepwqrrwzwesfysbz',
  # o endereço direto (db.<ref>.supabase.co) só tem IPv6; o pooler aws-1 de São Paulo é o do projeto
  [string]$Pooler = 'aws-1-sa-east-1.pooler.supabase.com',
  # fora do repositório (público): o backup tem dados pessoais
  [string]$Destino = 'C:\backups\supabase'
)
$ErrorActionPreference = 'Stop'

docker version --format '{{.Server.Version}}' *> $null
if ($LASTEXITCODE -ne 0) { throw 'Docker Desktop não está rodando. Abra o Docker e rode de novo.' }

$dest = Join-Path $Destino "gestao_totalsafety_$(Get-Date -Format yyyy-MM-dd_HHmm)"
New-Item -ItemType Directory -Force $dest | Out-Null

$sec = Read-Host 'Senha do banco Postgres (Supabase > Project Settings > Database)' -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
$enc = [uri]::EscapeDataString([Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr))
[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
$url = "postgresql://postgres.${Ref}:${enc}@${Pooler}:5432/postgres"

function Dump([string]$arquivo, [string[]]$extra) {
  & supabase db dump --db-url $url -f (Join-Path $dest $arquivo) @extra
  if ($LASTEXITCODE -ne 0) { throw "Falhou $arquivo (senha errada = 'password authentication failed')" }
}
Dump 'roles.sql' @('--role-only')
Dump 'schema.sql' @()
Dump 'data.sql' @('--use-copy', '--data-only', '-x', 'storage.buckets_vectors', '-x', 'storage.vector_indexes')
Remove-Variable enc, url -ErrorAction SilentlyContinue

Write-Host "`nBackup salvo em $((Resolve-Path $dest).Path)" -ForegroundColor Green
Get-ChildItem $dest | Format-Table Name, @{n = 'KB'; e = { [math]::Round($_.Length / 1KB, 1) } } -AutoSize
