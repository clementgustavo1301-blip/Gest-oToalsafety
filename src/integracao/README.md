# Aba Integração — PGR/PCMSO → SGG

Lê o **PGR** e o **PCMSO** (PDF do Sistema ESO ou da Vida Care) no navegador e cadastra no **SGG** (app.sgg.net.br, API v3): setores, cargos, **funcionários** (pela ficha de registro), recomendação de exames; e gera as planilhas de importação do SGG (modelo de riscos, exames complementares e avaliação de riscos). Veio da POC **IpaPlus** (`github.com/arivanjuniordev/IpaPlus`, pasta `ui/`), onde está a documentação completa (`docs/`).

Rota: **`/integracao`** · Menu: **Integração SGG** (SST, Diretoria/Admin, IPA).

## Organização (por feature — tudo da aba fica aqui)
```
src/integracao/
  IntegracaoPage.tsx   página (QueryClient e CSS próprios)
  IntegracaoApp.tsx    etapas 1–7 + Log
  integracao.css       estilos, todos presos em .integracao (não vazam para o sistema)
  api/                 cliente do SGG (via /api/sgg), erros, consultas, log local
  pdf/                 leitura dos PDFs (pdf.js) — Sistema ESO e Vida Care
  lib/                 planos de cadastro, planilhas (SheetJS), matriz de risco, exposição
  etapas/ components/  telas
api/sgg.js             repasse ao SGG (função da Vercel)
```
Fora desta pasta, só: rota em `src/App.jsx`, item de menu em `src/components/Sidebar.jsx` e as dependências `@tanstack/react-query`, `@tanstack/react-table`, `xlsx` (SheetJS, do CDN oficial) e `tesseract.js` (OCR) no `package.json`.

## Como o SGG é chamado
O SGG não aceita chamada direta do navegador (CORS) e a chave não pode ir para o browser. A tela chama **`/api/sgg?sgg_recurso=<recurso>&…`** com o token de login do Supabase; a função `api/sgg.js`:
1. confere o token (`auth.getUser`) e se o usuário tem **vínculo aprovado** em SST, Diretoria ou Admin (ou role Admin / setor IPA);
2. só aceita `empresa` (GET/POST), `setor` (GET/POST), `cargo` (GET/POST/PUT), `funcionario` (GET/POST), `avaliacao_de_riscos` (GET/POST), `recomendacao_de_exames` (GET/POST) — **DELETE nunca**;
3. injeta a chave (Basic `base64("<chave>:")`) e repassa o corpo como **JSON puro**.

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

## Dados
O resultado da leitura dos PDFs (inclusive os dados pessoais da ficha de registro) e as escolhas da tela ficam no **localStorage** do navegador (chaves `ipaplus.*`); nada é gravado no Supabase.
