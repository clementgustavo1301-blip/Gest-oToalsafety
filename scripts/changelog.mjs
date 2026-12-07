// Gera o CHANGELOG.md a partir de src/novidades/changelog.json (a fonte é o JSON; o .md é só para ler no GitHub).
//   npm run changelog            → reescreve o CHANGELOG.md
//   npm run changelog -- --conferir → só confere (sai com erro se o .md estiver desatualizado)
// Processo completo em docs/versoes.md.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** Seções na ordem em que aparecem em cada versão. */
export const SECOES = [
  ['novidade', 'Novidades'],
  ['mudanca', 'Mudanças'],
  ['correcao', 'Correções'],
  ['desempenho', 'Desempenho'],
  ['removido', 'Removido'],
]

const CABECALHO = `# Changelog

Todas as mudanças que importam para quem usa o sistema ficam aqui. No sistema, a tela **Novidades** (clique na versão
no rodapé do menu) mostra o mesmo conteúdo com busca e filtros.

> Este arquivo é gerado: edite \`src/novidades/changelog.json\` e rode \`npm run changelog\`.

O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e a versão segue o
[SemVer](https://semver.org/lang/pt-BR/) (\`MAIOR.MENOR.CORREÇÃO\`). Como lançar uma versão: [docs/versoes.md](docs/versoes.md).
`

const linha = (i) => `- ${i.titulo ? `**${i.titulo}**: ${i.texto}` : i.texto}`

function blocos(itens) {
  return SECOES.filter(([tipo]) => itens.some((i) => i.tipo === tipo)).map(
    ([tipo, nome]) => `### ${nome}\n${itens.filter((i) => i.tipo === tipo).map(linha).join('\n')}\n`,
  )
}

/** Texto do CHANGELOG.md para os dados do changelog.json. */
export function changelogMd(dados) {
  const partes = [CABECALHO, ['## [Não lançado]\n', ...blocos(dados.naoLancado)].join('\n')]
  for (const v of dados.versoes) {
    partes.push([`## [${v.versao}] - ${v.data}\n`, ...(v.resumo ? [`${v.resumo}\n`] : []), ...blocos(v.itens)].join('\n'))
  }
  return partes.join('\n')
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const raiz = new URL('../', import.meta.url)
  const dados = JSON.parse(readFileSync(new URL('src/novidades/changelog.json', raiz), 'utf8'))
  const destino = new URL('CHANGELOG.md', raiz)
  const novo = changelogMd(dados)
  if (process.argv.includes('--conferir')) {
    const atual = readFileSync(destino, 'utf8').replace(/\r\n/g, '\n')
    if (atual !== novo) {
      console.error('CHANGELOG.md desatualizado: rode "npm run changelog".')
      process.exit(1)
    }
    console.log('CHANGELOG.md em dia.')
  } else {
    writeFileSync(destino, novo)
    console.log('CHANGELOG.md gerado de src/novidades/changelog.json.')
  }
}
