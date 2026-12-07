# Versões (SemVer) e changelog

[← Documentação](README.md)

O sistema tem versão no formato **`MAIOR.MENOR.CORREÇÃO`** ([SemVer](https://semver.org/lang/pt-BR/)), por exemplo `1.4.2`.
A versão fica no `package.json`, aparece no **rodapé do menu** (`v1.4.2`; passando o mouse, mostra o commit do build) e cada versão lançada ganha uma **tag** `v1.4.2` no Git.
O que mudou em cada versão fica no [`CHANGELOG.md`](../CHANGELOG.md).

O lançamento é **manual** (sem Action ou bot no GitHub).

## Qual número subir
Olhe os commits desde a última versão (`git log v1.4.2..main --oneline`):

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
Numa branch (ex.: `chore/versao-1.5.0`):

1. No `CHANGELOG.md`, troque `## [Não lançado]` por `## [1.5.0] - AAAA-MM-DD` e crie um `## [Não lançado]` vazio acima dele. Atualize os links do fim do arquivo:
   ```
   [Não lançado]: https://github.com/clementgustavo1301-blip/Gest-oToalsafety/compare/v1.5.0...HEAD
   [1.5.0]: https://github.com/clementgustavo1301-blip/Gest-oToalsafety/compare/v1.4.2...v1.5.0
   ```
2. Suba o número no `package.json` e no `package-lock.json`:
   ```
   npm version 1.5.0 --no-git-tag-version
   ```
3. Commit `chore: versão 1.5.0`, PR e junção na `main` (a Vercel publica).
4. Depois da junção, crie a tag no commit da `main` e envie:
   ```
   git switch main && git pull
   git tag -a v1.5.0 -m "v1.5.0"
   git push origin v1.5.0
   ```
5. (Opcional) No GitHub, **Releases → Draft a new release**, escolha a tag `v1.5.0` e cole o trecho da versão do `CHANGELOG.md`.

## Conferir
- Rodapé do menu em produção mostra a versão nova.
- `git tag --list "v*"` lista as versões lançadas.
