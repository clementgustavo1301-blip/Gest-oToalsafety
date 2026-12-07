# Documentação — Gestão Totalsafety

Sistema interno da Ecosafety para gestão de **SST e saúde ocupacional** dos clientes (título do app: "Sistema IPA — Gestão de Saúde Ocupacional").

| Documento | Conteúdo |
|---|---|
| [Visão geral](visao-geral.md) | o que o sistema faz, stack, rotas, acesso por setor/papel, organização do código |
| [Banco de dados](banco-de-dados.md) | tabelas, relações, funções, triggers, storage e a diferença entre os scripts SQL e o banco de produção |
| [API e serviços](api-e-servicos.md) | funções da Vercel (`api/`), serviços do front, variáveis de ambiente |
| [Integração SGG](integracao-sgg.md) | aba Integração (PGR/PCMSO → SGG) |
| [Totalsafety](totalsafety.md) | contratos Totalsafety ganhos no ClickUp → empresa, entregáveis, acompanhamento |
| [Portal do cliente](portal-cliente.md) | página do cliente (`/portal`): acessos por grupo/empresa, senha, segurança, dados e cache do SGG |
| [Backup do banco](backup.md) | como fazer e restaurar o backup do Supabase |
| [Versões e changelog](versoes.md) | SemVer, como lançar uma versão e escrever as novidades (`changelog.json` → tela Novidades e [`CHANGELOG.md`](../CHANGELOG.md)) |

Leitura do código e do banco feita em 2026-11-23 (commit `93bf831`); atualizada em 2026-12-07 (versão `1.0.0`).
