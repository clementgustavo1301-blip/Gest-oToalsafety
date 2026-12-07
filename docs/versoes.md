# Versões (SemVer) e changelog

[← Documentação](README.md)

O sistema tem versão no formato **`MAIOR.MENOR.CORREÇÃO`** ([SemVer](https://semver.org/lang/pt-BR/)), por exemplo `1.4.2`.
A versão fica **no próprio sistema**: no `package.json`, no rodapé do menu (`v1.4.2`; passando o mouse, mostra o commit do build) e no [`CHANGELOG.md`](../CHANGELOG.md), com o que mudou em cada versão.
Clicando na versão do menu abre **"Novidades do sistema"**, que mostra o `CHANGELOG.md` dentro do sistema (`src/components/Novidades.tsx`): o que for escrito lá aparece para quem usa, a partir do próximo deploy.

O lançamento é **manual** e **nada fica fora do sistema**: sem tag, Release, Action ou bot no GitHub (decisão do usuário).

## Qual número subir
Olhe o que está em `## [Não lançado]` no `CHANGELOG.md` (e os commits desde a última versão):

| Teve… | Sobe | Exemplo |
|---|---|---|
| mudança que quebra algo para quem usa (tela/fluxo removido, SQL obrigatório que muda dados, troca de login) | **MAIOR** | `1.4.2` → `2.0.0` |
| `feat:` (função nova) | **MENOR** | `1.4.2` → `1.5.0` |
| só `fix:` / `perf:` | **CORREÇÃO** | `1.4.2` → `1.4.3` |
| só `docs:` / `chore:` / `test:` | nada | não precisa lançar |

Ao subir MAIOR, MENOR e CORREÇÃO voltam a zero; ao subir MENOR, CORREÇÃO volta a zero.

## Durante o trabalho
Cada PR com mudança que o usuário percebe acrescenta uma linha em **`## [Não lançado]`** no `CHANGELOG.md`, na seção certa:
- **Novidades** (feat) · **Correções** (fix) · **Desempenho** (perf) · **Mudanças** (algo que funciona diferente) · **Removido**.

Escreva para quem usa o sistema, não para quem programa: "Relatório para a empresa mostra só os dados dela", e não "fix filtro em ReportsPage".

## Lançar uma versão
Pode ser no próprio PR da novidade (a versão entra no ar junto) ou num PR à parte (ex.: `chore/versao-1.5.0`):

1. No `CHANGELOG.md`, crie `## [1.5.0] - AAAA-MM-DD` logo abaixo de `## [Não lançado]` e passe para ela tudo o que estava em "Não lançado" (que fica vazio).
2. Suba o número no `package.json` e no `package-lock.json` (sem criar tag):
   ```
   npm version 1.5.0 --no-git-tag-version
   ```
3. Commit `chore: versão 1.5.0` e junção na `main` (a Vercel publica).

## Conferir
- Rodapé do menu em produção mostra a versão nova.
- O `CHANGELOG.md` tem a versão com a data e "Não lançado" vazio.
