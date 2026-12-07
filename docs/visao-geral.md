# Visão geral

[← Documentação](README.md)

## O que é
Gestão de SST e saúde ocupacional dos clientes da Ecosafety:
- **empresas e grupos econômicos**;
- **entregáveis**: programas, laudos e documentos (PGR, PCMSO, LTCAT…), com validade;
- **treinamentos**, com inscrição e assinatura de turma por link público e certificados;
- **convocações**, **CAT** (comunicação de acidente, com formulário público), **estoque** e **chat por empresa**;
- módulo **IPA**: operação de campo de saúde ocupacional (unidade móvel, campanhas, palestras, clínicas parceiras, ASOs, SOC);
- **Integração SGG**: leitura de PGR/PCMSO, ficha de funcionário e ASO assinado, e cadastro no SGG ([detalhes](integracao-sgg.md));
- **Portal do cliente** (`/portal`): o cliente vê a própria situação de SST com login próprio, criado na edição do grupo ou da empresa ([detalhes](portal-cliente.md));
- **Totalsafety**: contratos Totalsafety ganhos no ClickUp → grupo/empresas, entregáveis, treinamentos, integração e acompanhamento ([detalhes](totalsafety.md)).

Versão atual no `package.json` e no rodapé do menu; histórico na tela **Novidades** (`/novidades`, clique na versão), vindo de `src/novidades/changelog.json`; o [`CHANGELOG.md`](../CHANGELOG.md) é gerado dele ([como lançar](versoes.md)).

Marcas no código: **TotalSafety** (SST), **EcoClinic** (clínica), **EcoIA** (assistente de IA).

## Stack
| | |
|---|---|
| Front | React 19 + Vite 5 + react-router 7; JSX no núcleo, TypeScript no módulo IPA e na Integração |
| Estilo | CSS global (`src/index.css`, tema claro/escuro via `data-theme`), estilos inline, ícones `lucide-react` |
| Back | Supabase (Postgres 17, Auth por e-mail e senha, Storage, Realtime) + funções serverless da Vercel em `api/` |
| Deploy | Vercel, pela integração com o GitHub (push na `main` = produção; PR = preview) |
| CI | só `.github/workflows/keep_alive.yml` (consulta o Supabase a cada 3 dias para o projeto não pausar) |
| Qualidade | `npm run lint` (oxlint); `npm run build` roda `tsc -b` + Vite; testes: `npm test` (Vitest) e `npm run test:aso` |
| Versão | SemVer manual, só no sistema: `package.json` + `src/novidades/changelog.json` (tela Novidades; gera o `CHANGELOG.md`) + rodapé do menu ([como lançar](versoes.md)) |

## Rotas
A raiz é `src/main.jsx` → `src/App.jsx`. O módulo IPA (`src/App.tsx`) é carregado sob demanda em `/ipa/*`.

| Tipo | Rotas |
|---|---|
| Públicas | `/login`, `/cat-form`, `/inscricao[/:turmaId]`, `/inscricao-treinamento[/:turmaId]`, `/assinar-turma[/:turmaId]`, `/portal` (Portal do cliente, login próprio) |
| Protegidas | `/` (Dashboard), `/calendar`, `/companies`, `/company/:companyId`, `/deliverables`, `/inventory`, `/ai-assistant`, `/convocations`, `/contacts`, `/schedule-generator`, `/exams-budget`, `/reports`, `/settings`, `/team`, `/storage`, `/cat`, `/certificates`, `/training-certificates`, `/sst/tv`, `/integracao`, `/totalsafety[/:totalsafetyId]` |
| IPA | `/ipa`, `/ipa/tv`, `/ipa/calendar`, `/ipa/map`, `/ipa/campaigns`, `/ipa/partners`, `/ipa/reports` |

## Acesso
1. Login pelo Supabase Auth (e-mail e senha).
2. Perfil em `profiles` (criado na 1ª entrada).
3. **Vínculos em `user_links`**: setor + papel + status. Sem vínculo aprovado, o app mostra o pedido de vínculo (`ProfileSetup`); a aprovação é feita em **Equipe e acessos** e avisada no Telegram.

Setores e papéis: SST {Técnico, Supervisor}, Clínica {Enfermagem, Médico, Recepcionista}, Treinamento {Administrativo}, Administrativo {Financeiro, RH, Gerente}, Diretoria {Admin}, IPA {Analista}.
Regras: `hasAccess` em `src/context/AuthContext.jsx` (papel Admin e setor IPA veem tudo); guardas `ProtectedRoute.jsx` e `HasAccess.jsx`; menu em `src/components/Sidebar.jsx`.

## Domínio
| Entidade | Tabela | Observação |
|---|---|---|
| Grupo econômico | `groups` | supervisor, técnico responsável, visitas técnicas — herdados pelas empresas (a empresa pode ter também os seus: ver [banco-de-dados.md](banco-de-dados.md#responsáveis-por-empresa)) |
| Empresa | `companies` | `cnpj` único; `category` (ex.: "TotalSafety - Natal"); flags `gestao_pgr/cipa/sipat/epi/s2240` |
| Contrato | `contracts` | |
| Entregável | `deliverables` | programa/laudo/documento, status, validade, arquivo; validade padrão por título (PGR 2 anos; PCMSO e laudos 1 ano) |
| Treinamento | `trainings` | agenda de NR por empresa |
| Turma / inscrição | `training_classes`, `training_enrollments`, `turma_signing_tokens` | inscrição e assinatura por link |
| Catálogo de cursos | `custom_trainings` | |
| Convocação | `convocations` | empresa × ano (jan…dez) |
| CAT | `cat_records` | campos do eSocial S-2210 |
| Chat | `company_messages`, `user_notifications` | anexos no Storage |
| Estoque / contatos | `inventory`, `group_contacts` | |
| IPA | `ipa_campaigns`, `ipa_partners` | campanhas de campo e clínicas parceiras |

Detalhes em [Banco de dados](banco-de-dados.md).

## Organização do código
O projeto é organizado **por tipo de arquivo**, em pastas planas:
```
src/
  pages/        uma página por arquivo
  components/   modais e componentes
  services/     acesso a dados (storageService.js), chat, turmas, IA, geradores de PDF/DOCX
  utils/        planilhas, certificados, regras de validade, política de erros, compressão
  context/      Auth, Theme, AI
  hooks/ lib/ data/ assets/
  integracao/   exceção: a aba Integração fica numa pasta própria, por feature
api/            funções serverless da Vercel
supabase/       scripts SQL (histórico — ver banco-de-dados.md)
```
Os dados passam por `src/services/storageService.js`: CRUD central, cache em memória + sessionStorage (25 s fresco, até 10 min reaproveitado enquanto revalida) e conversão `snake_case` → `camelCase`.

Arquivos sem uso (nenhum import): `components/Header.tsx`, `components/IPASidebar.tsx`, `components/AddContractModal.jsx`, `pages/LogisticsPage.jsx` (e `components/LogisticsReport.jsx`), `data/mockData.js`.
