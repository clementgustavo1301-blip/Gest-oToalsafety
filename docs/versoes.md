# Versões (SemVer) e changelog

[← Documentação](README.md)

O sistema tem versão no formato **`MAIOR.MENOR.CORREÇÃO`** ([SemVer](https://semver.org/lang/pt-BR/)), por exemplo `1.4.2`.
A versão fica **no próprio sistema**: no `package.json` e no rodapé do menu (`v1.4.2`; passando o mouse, mostra o commit do build).
Clicando na versão do menu abre a tela **Novidades do sistema** (`/novidades`, qualquer setor logado), com o que mudou em cada versão, busca e filtros por tipo, área e versão (clicar na área de um item filtra por ela).

O lançamento é **manual** e **nada fica fora do sistema**: sem tag, Release, Action ou bot no GitHub (decisão do usuário).

## Onde fica o changelog
| Arquivo | Papel |
|---|---|
| [`src/novidades/changelog.json`](../src/novidades/changelog.json) | **A fonte.** É o que a tela de novidades lê. Edite só aqui. |
| [`CHANGELOG.md`](../CHANGELOG.md) | **Gerado** do JSON por `npm run changelog`, para ler no GitHub. Não edite à mão. |
| `src/novidades/` | Tela (`NovidadesPage.tsx`), filtro (`changelog.ts`) e estilo. |
| `scripts/changelog.mjs` | Gera o `CHANGELOG.md`. `npm run changelog -- --conferir` só confere. |

Um teste (`tests/sistema/novidades.test.ts`) falha se o `CHANGELOG.md` estiver diferente do JSON, se a primeira versão do JSON não for a do `package.json`, se as versões/datas estiverem fora de ordem ou se algum item tiver tipo desconhecido ou estiver sem área/texto.

Formato do JSON:
```json
{
  "naoLancado": [ { "tipo": "correcao", "area": "Relatórios", "texto": "Relatório para a empresa mostra só os dados dela." } ],
  "versoes": [
    {
      "versao": "1.1.0", "data": "2026-12-07", "resumo": "(opcional)",
      "itens": [ { "tipo": "novidade", "area": "Portal do cliente", "titulo": "Portal do cliente", "texto": "em `/portal`, o cliente…" } ]
    }
  ]
}
```
- `tipo`: `novidade` (feat) · `correcao` (fix) · `desempenho` (perf) · `mudanca` (algo que funciona diferente) · `removido`.
- `area`: parte do sistema, para o filtro. Use uma que já exista quando servir: Portal do cliente, Totalsafety, Integração SGG, Entregáveis, Relatórios, Treinamentos, Chat, Empresas, Login, Sistema.
- `titulo` (opcional): aparece em negrito antes do texto. Texto entre crases vira `código`.
- Versões da mais nova para a mais velha.

## Qual número subir
Olhe o que está em `naoLancado` (e os commits desde a última versão):

| Teve… | Sobe | Exemplo |
|---|---|---|
| mudança que quebra algo para quem usa (tela/fluxo removido, SQL obrigatório que muda dados, troca de login) | **MAIOR** | `1.4.2` → `2.0.0` |
| `feat:` (função nova) | **MENOR** | `1.4.2` → `1.5.0` |
| só `fix:` / `perf:` | **CORREÇÃO** | `1.4.2` → `1.4.3` |
| só `docs:` / `chore:` / `test:` | nada | não precisa lançar |

Ao subir MAIOR, MENOR e CORREÇÃO voltam a zero; ao subir MENOR, CORREÇÃO volta a zero.

## Durante o trabalho
Cada PR com mudança que o usuário percebe acrescenta um item em **`naoLancado`** no `changelog.json` e roda `npm run changelog`.
Itens em `naoLancado` aparecem na tela como "Ainda não lançado".

Escreva para quem usa o sistema, não para quem programa: "Relatório para a empresa mostra só os dados dela", e não "fix filtro em ReportsPage".

## Lançar uma versão
Pode ser no próprio PR da novidade (a versão entra no ar junto) ou num PR à parte (ex.: `chore/versao-1.5.0`):

1. No `changelog.json`, crie no topo de `versoes` a `{ "versao": "1.5.0", "data": "AAAA-MM-DD", "itens": [...] }` com tudo o que estava em `naoLancado` (que fica `[]`).
2. Suba o número no `package.json` e no `package-lock.json` (sem criar tag):
   ```
   npm version 1.5.0 --no-git-tag-version
   ```
3. `npm run changelog` e `npm test`.
4. Commit `chore: versão 1.5.0` e junção na `main` (a Vercel publica).

## Conferir
- Rodapé do menu em produção mostra a versão nova; clicando nela, a tela de novidades marca essa versão como "sua versão".
- `naoLancado` vazio e `CHANGELOG.md` em dia (`npm run changelog -- --conferir`).
