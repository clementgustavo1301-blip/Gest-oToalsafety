# Aba Integração — PGR/PCMSO → SGG

Lê o **PGR** e o **PCMSO** (PDF do Sistema ESO, da Vida Care ou no modelo **GHER**) no navegador e cadastra no **SGG** (app.sgg.net.br, API v3): setores, cargos, **funcionários** (pela ficha de registro), recomendação de exames; e gera as planilhas de importação do SGG (modelo de riscos, exames complementares e avaliação de riscos). Veio da POC **IpaPlus** (`github.com/arivanjuniordev/IpaPlus`, pasta `ui/`), onde está a documentação completa (`docs/`).

Rota: **`/integracao`** · Menu: **Integração SGG** (SST, Diretoria/Admin, IPA).

## Organização (por feature — tudo da aba fica aqui)
```
src/integracao/
  IntegracaoPage.tsx   página (QueryClient e CSS próprios)
  IntegracaoApp.tsx    etapas 1–7 + Log
  integracao.css       estilos, todos presos em .integracao (não vazam para o sistema)
  api/                 cliente do SGG (via /api/sgg), erros, consultas, log local
  pdf/                 leitura dos PDFs (pdf.js) — Sistema ESO, Vida Care e GHER
  lib/                 planos de cadastro, planilhas (SheetJS), matriz de risco, exposição
  etapas/ components/  telas
api/sgg.js             repasse ao SGG (função da Vercel)
```
Fora desta pasta, só: rota em `src/App.jsx`, item de menu em `src/components/Sidebar.jsx` e as dependências `@tanstack/react-query`, `@tanstack/react-table`, `xlsx` (SheetJS, do CDN oficial) e `tesseract.js` (OCR) no `package.json`.

## Como o SGG é chamado
O SGG não aceita chamada direta do navegador (CORS) e a chave não pode ir para o browser. A tela chama **`/api/sgg?sgg_recurso=<recurso>&…`** com o token de login do Supabase; a função `api/sgg.js`:
1. confere o token (`auth.getUser`) e se o usuário tem **vínculo aprovado** em SST, Diretoria ou Admin (ou role Admin / setor IPA);
2. só aceita `empresa` (GET/POST), `setor` (GET/POST), `cargo` (GET/POST/PUT), `funcionario` (GET/POST), `avaliacao_de_riscos` (GET/POST), `recomendacao_de_exames` (GET/POST) e, para o ASO, `exames-realizados` (GET/POST), `solicitacoes-exames` (GET), `aso` (POST), `exames-realizados-documento` (POST) — **DELETE nunca**;
3. injeta a chave (Basic `base64("<chave>:")`) e repassa o corpo como **JSON puro**; com `&sgg_formato=` (só a etapa ASO usa) remonta o corpo em JSON ASCII, formulário ou multipart (`corpoSgg`).

Variáveis na Vercel: **`SGG_API_KEY`** (nova) e `SUPABASE_SERVICE_ROLE_KEY` + `VITE_SUPABASE_URL` (já usadas pelas outras funções). Opcional: `SGG_BASE_URL`.

## Rodar local
`npm run dev` (Vite) não executa as funções de `api/` → a tela abre, mas as chamadas ao SGG dão 404. Para testar com o SGG: `vercel dev` (com as variáveis acima no `.env.local`).

## Funcionários (etapa 4)
Envia-se a **"Ficha de registro dos empregados"** (PDF, uma página por funcionário; pode ter várias empresas — escolhe-se a empresa pelo CNPJ da ficha). A ficha não traz sexo nem setor:
- **cargo**: o do SGG com o mesmo nome (abreviações expandidas: AUX → AUXILIAR…) e/ou CBO da função;
- **setor**: o setor ao qual esse cargo está vinculado no SGG (etapa Cargos);
- **sexo**: sugerido pelo primeiro nome (`lib/sexo.ts`, só no navegador); sem palpite fica **M**, marcado para conferir.
Quem já está no SGG (mesmo CPF) aparece como "Já existe". Código: `pdf/ficha.ts`, `lib/funcionarios.ts`, `etapas/EtapaFuncionarios.tsx`.

Também aceita o modelo **"Registro de empregado"** (`pdf/registro.ts`), que traz o sexo. Quando o PDF é só imagem, é lido por **OCR no navegador** (`pdf/ocr.ts`, tesseract.js 7 em português): baixa só o motor e o pacote de idioma (CDN jsDelivr, 1ª vez; depois cache) — nenhum dado sai do navegador; ~10 s por página. CPF é conferido pelo dígito verificador e datas são validadas; se não conferir, a linha fica bloqueada para conferir na ficha.

## ASO (etapa 9)
Código: `pdf/aso.ts` (leitura; página sem texto vai para o OCR), `lib/aso.ts` (plano e trava), `api/aso.ts` (consulta e envio), `api/diagnostico.ts` ("O que aconteceu" na aba Log), `etapas/EtapaAso.tsx` (sempre montada: trocar de etapa não perde os PDFs nem o envio).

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

## Dados
O resultado da leitura dos PDFs (inclusive os dados pessoais da ficha de registro) e as escolhas da tela ficam no **localStorage** do navegador (chaves `ipaplus.*`); nada é gravado no Supabase.
