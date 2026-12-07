# API e serviços

[← Documentação](README.md)

## Funções da Vercel (`api/`)
| Rota | Método | O que faz |
|---|---|---|
| `/api/cron-report` | GET/POST | resumo diário da operação (agendados, executados, atrasados, próximos 9 dias), texto reescrito pelo Gemini e enviado ao Telegram. Cron em `vercel.json`: `0 18 * * *` (UTC = 15:00 em Brasília). Exige `CRON_SECRET` |
| `/api/supabase-webhook` | POST | chamado pelo banco quando nasce um vínculo pendente em `user_links`; avisa no Telegram com botão "Aprovar". Exige `SUPABASE_WEBHOOK_SECRET` |
| `/api/telegram-webhook` | POST | botões do Telegram: aprovar vínculo e menus de relatório |
| `/api/calendar` | GET | agenda `.ics` de treinamentos, filtrada por nome (`?name=`) |
| `/api/sgg` | GET/POST/PUT | repasse ao SGG da aba Integração ([detalhes](integracao-sgg.md)) |
| `/api/clickup-webhook` | POST | recebe do ClickUp o card de Totalsafety ganho TOTALSAFETY e grava em `totalsafety` (valor e card bruto em `totalsafety_restrito`, só Admin da Diretoria / IPA leem) ([detalhes](totalsafety.md)). Chave opcional: `CLICKUP_WEBHOOK_SECRET` ou `CLICKUP_WEBHOOK_TOKEN` |
| `/api/portal` | GET/POST | Portal do cliente: entrar/sair (cookie de sessão), dados do grupo/empresa do acesso e consultas ao SGG com cache. Exige `PORTAL_SESSAO_SEGREDO` ([detalhes](portal-cliente.md)) |
| `/api/portal-acessos` | GET/POST | acessos do Portal do cliente pela equipe: listar, criar, resetar senha, ativar/desativar. Exige login de SST/Diretoria/Admin/IPA ([detalhes](portal-cliente.md)) |
| `/api/clickup-importar` | POST | importa o Totalsafety pelo link do card (lê o card no ClickUp só com GET). Exige login de SST/Diretoria/Admin/IPA e `CLICKUP_API_TOKEN` ([detalhes](totalsafety.md)) |

`api/_utils.js` reúne o cliente Supabase do servidor (chave de serviço), o Gemini (`gemini-2.0-flash`, com texto padrão se demorar mais de 7 s), o envio ao Telegram e os relatórios.

## Serviços do front (`src/services/`)
| Arquivo | Para que serve |
|---|---|
| `storageService.js` | CRUD central (grupos, empresas, contratos, entregáveis, treinamentos, convocações, estoque, perfis), cache, upload para o bucket `documents` |
| `companyChatService.js` | chat por empresa, menções, anexos |
| `trainingClassesService.js` | turmas e inscrições (com realtime) |
| `turmaSignatureService.js` | links de assinatura de turma |
| `customTrainingsService.js` | catálogo de cursos |
| `aiService.js` + `dbAgent.js` | assistente **EcoIA** (OpenAI `gpt-4o-mini` ou Gemini), com ferramentas de agenda e de consulta/alteração no banco limitadas a uma lista de tabelas |
| `cpfService.js` | validação e consulta de CPF |
| `pdfReportGenerator.js`, `wordReportGenerator.js` | relatório SST em PDF e DOCX |
| `proposalPdfGenerator.js` | proposta comercial |
| `schedulePdfGenerator.js` | cronogramas (inclusive o operacional IPA) |

Em `src/utils/`: planilha XLSX própria (`xlsxWriter.js`), entregáveis em planilha, certificados (PDF/PPTX), regras de validade (`deliverableTiming.js`), política de erros (`errorPolicy.js`), compressão de arquivos, leitura de PDF (`pdfParser.js`).

## Variáveis de ambiente (nomes)
| Onde | Variáveis |
|---|---|
| Front (`VITE_*`, vão para o navegador) | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_GEMINI_API_KEY`, `VITE_OPENAI_API_KEY`, `VITE_CPFCNPJ_API_TOKEN` |
| Funções da Vercel | `SUPABASE_SERVICE_ROLE_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `TELEGRAM_WEBHOOK_SECRET`, `SUPABASE_WEBHOOK_SECRET`, `CRON_SECRET`, `CALENDAR_API_TOKEN`, `SGG_API_KEY` (opcional `SGG_BASE_URL`), `CLICKUP_API_TOKEN` (opcionais `CLICKUP_WEBHOOK_SECRET`, `CLICKUP_WEBHOOK_TOKEN`), `PORTAL_SESSAO_SEGREDO` |

Modelo local: `.env.local.example`. As funções de `api/` só rodam no deploy da Vercel ou com `vercel dev`; o `npm run dev` sobe só o front.
