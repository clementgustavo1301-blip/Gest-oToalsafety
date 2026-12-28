# Integração SGG (PGR/PCMSO → SGG)

[← Documentação](README.md)

Aba **Integração SGG** (`/integracao`), para SST, Diretoria/Admin e IPA. Entrou em produção em 2026-11-23 (PR #1). Veio da POC **IpaPlus**.

## O que faz
Lê o **PGR** e o **PCMSO** em PDF (formatos Sistema ESO, Vida Care e GHER) **no navegador** e:
1. cadastra no **SGG** (app.sgg.net.br, API v3) setores, cargos (com vínculo ao setor), **funcionários** (pela ficha de registro dos empregados) e recomendação de exames;
2. gera as planilhas de importação do SGG: modelo de riscos, exames complementares e avaliação de riscos;
3. anexa os **ASOs assinados** no SGG (etapa 9), lançando o exame e emitindo o ASO quando faltam.

Nada é gravado sem revisão e confirmação na tela. Os dados lidos ficam no navegador (localStorage), não no Supabase.

## Onde está
| | |
|---|---|
| Código | `src/integracao/` (tudo da aba; ver o [README da pasta](../src/integracao/README.md)) |
| Servidor | `api/sgg.js` |
| No resto do sistema | rota em `src/App.jsx`, item de menu em `src/components/Sidebar.jsx`, dependências `@tanstack/react-query`, `@tanstack/react-table`, `xlsx`, `tesseract.js` |

## Como o SGG é chamado
O SGG não aceita chamada direta do navegador e a chave não pode ir para o browser. A tela chama `/api/sgg?sgg_recurso=<recurso>&…` com o token de login do Supabase, e a função:
1. confere o login e se o usuário tem vínculo aprovado em SST, Diretoria ou Admin (ou papel Admin / setor IPA);
2. aceita só `empresa`, `setor`, `cargo`, `funcionario`, `avaliacao_de_riscos`, `recomendacao_de_exames` e, para o ASO, `exames-realizados` (GET/POST), `solicitacoes-exames` (GET), `aso` (POST) e `exames-realizados-documento` (POST), com os métodos que a aba usa — **nunca DELETE**;
3. envia ao SGG com a chave `SGG_API_KEY`.

Respostas da função: `L401` sem login ou sessão expirada · `L403` sem vínculo que libere · `C500` variável faltando na Vercel · `R400` recurso ou método não permitido.

## Configuração
Vercel → `SGG_API_KEY` (Production e Preview). Também usa `VITE_SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY`, que as outras funções já usam.

## Funcionários
Etapa depois de Cargos. Lê a ficha de registro (PDF; pode ter várias empresas). Como a ficha não traz sexo nem setor: o **setor** vem do cargo no SGG; o **sexo** é sugerido pelo primeiro nome e, sem palpite, fica **masculino** (marcado para conferir). Funcionário com CPF já cadastrado na empresa não é enviado. Aceita também o modelo "Registro de empregado" (traz o sexo); se o PDF for só imagem, é lido por OCR no navegador. Detalhes no [README da pasta](../src/integracao/README.md).

## ASO (etapa 9)
Sobe vários PDFs de **ASO assinado** de uma vez (cada PDF pode ter vários ASOs, separados por funcionário) e, para cada um:
- **exame clínico já no SGG** (mesmo CPF e data) → anexa o PDF (`POST /exames-realizados-documento/`); se o exame ainda não tem ASO, emite (`POST /aso/`) e anexa;
- **exame não lançado** → lança os complementares que faltam e o clínico (`POST /exames-realizados/`), emite o ASO e anexa.

Regras:
- Nada é enviado sem **Revisar** e **Confirmar**. Sem exclusão pela API (exame, ASO e anexo só se apagam na tela do SGG).
- **Trava:** exame novo só é lançado se o CNPJ do ASO tiver cadastro no SGG, e o nome do ASO bater com o do SGG. Diferença de até 2 letras (erro de leitura) só gera aviso; mais que isso bloqueia. Ao anexar num exame que já existe (CPF e data batem), empresa diferente bloqueia e nome diferente é aviso.
- `servico_realizado` padrão **Não** (Sim manda cobrança ao financeiro). A API só aceita Apto/Inapto.
- **Formato do corpo:** nos recursos do ASO o SGG respondeu D012 ao JSON comum e só leu o "JSON ASCII" (acentos como `\u00e3`, `/` como `\/`). A tela manda sempre JSON à função com `&sgg_formato=json_ascii|json|formulario|multipart`, e a função monta o corpo nesse formato. Troca de formato só em D011/D012 (o SGG não leu, logo não gravou).
- **PDF até 3 MB por ASO** (a função da Vercel recebe no máximo 4,5 MB por chamada e o PDF vai em base64). Maior que isso: anexar direto no SGG.
- O Log não guarda PDF, resultado nem CPF desses recursos. A aba Log tem "O que aconteceu" (diagnóstico só no navegador, sem dados pessoais) com **Baixar log**.
- Emitir o ASO pela API já põe o evento na fila do **eSocial**.

Testes (dados fictícios, sem rede): `npm run test:aso` (`scripts/testar-aso.mjs`).

## Limites conhecidos do SGG
- **Avaliação de riscos pela API**: a chave atual não tem permissão (S006). Use a planilha de avaliação gerada na etapa 5 (Importar de EXCEL no SGG).
- **Periodicidade de exame acima de 12 meses**: a API só aceita 1 a 12. A tela envia 12 e lista no fim da etapa 7 o que ajustar no SGG (com CSV).
- **Catálogos de agentes e de exames** não têm API: vão pelas planilhas das etapas 4 e 6.
