// Tela "Novidades do sistema" (/novidades): changelog.json é a fonte; o CHANGELOG.md é gerado dele (npm run changelog).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { changelogMd } from '../../scripts/changelog.mjs'
import { areasDe, changelog, filtrar, FILTRO_VAZIO, NAO_LANCADO, TIPOS, todasVersoes, type Changelog } from '../../src/novidades/changelog'

const ler = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const versaoPkg = JSON.parse(ler('../../package.json')).version

/** "1.10.0" > "1.9.0" */
const comparar = (a: string, b: string) => {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number))
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]
}

describe('changelog.json (fonte das novidades)', () => {
  it('a primeira versão é a do package.json e as versões descem sem repetir', () => {
    const vs = changelog.versoes.map((v) => v.versao)
    expect(vs[0]).toBe(versaoPkg)
    vs.forEach((v) => expect(v).toMatch(/^\d+\.\d+\.\d+$/))
    for (let n = 1; n < vs.length; n++) expect(comparar(vs[n - 1], vs[n])).toBeGreaterThan(0)
  })

  it('datas válidas e em ordem; todo item tem tipo conhecido, área e texto', () => {
    const datas = changelog.versoes.map((v) => v.data)
    for (const d of datas) {
      expect(d).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(Number.isNaN(Date.parse(d))).toBe(false)
    }
    expect([...datas].sort().reverse()).toEqual(datas)
    for (const i of todasVersoes(changelog).flatMap((v) => v.itens)) {
      expect(Object.keys(TIPOS)).toContain(i.tipo)
      expect(i.area.trim()).not.toBe('')
      expect(i.texto.trim()).not.toBe('')
    }
  })

  it('CHANGELOG.md está em dia com o JSON (senão: npm run changelog)', () => {
    expect(ler('../../CHANGELOG.md')).toBe(changelogMd(changelog))
  })
})

const exemplo: Changelog = {
  naoLancado: [{ tipo: 'correcao', area: 'Relatórios', texto: 'Exportação sem acento quebrado.' }],
  versoes: [
    {
      versao: '1.1.0',
      data: '2026-12-07',
      itens: [
        { tipo: 'novidade', area: 'Portal do cliente', titulo: 'Portal do cliente', texto: 'cliente vê os ASOs.' },
        { tipo: 'correcao', area: 'Integração SGG', texto: 'Leitura de cargo sem CBO.' },
      ],
    },
    { versao: '1.0.0', data: '2026-12-01', resumo: 'Primeira.', itens: [{ tipo: 'desempenho', area: 'Sistema', texto: 'Cache.' }] },
  ],
}

describe('filtro da tela de novidades', () => {
  it('sem filtro: tudo, com "Ainda não lançado" no topo', () => {
    const r = filtrar(exemplo, FILTRO_VAZIO)
    expect(r.map((v) => v.versao)).toEqual([NAO_LANCADO, '1.1.0', '1.0.0'])
    expect(r.flatMap((v) => v.itens)).toHaveLength(4)
  })

  it('"Não lançado" vazio não aparece', () => {
    expect(todasVersoes({ ...exemplo, naoLancado: [] }).map((v) => v.versao)).toEqual(['1.1.0', '1.0.0'])
  })

  it('por tipo (vários), área e versão; versão sem item some', () => {
    expect(filtrar(exemplo, { ...FILTRO_VAZIO, tipos: ['correcao'] }).map((v) => v.versao)).toEqual([NAO_LANCADO, '1.1.0'])
    expect(filtrar(exemplo, { ...FILTRO_VAZIO, tipos: ['novidade', 'desempenho'] }).flatMap((v) => v.itens)).toHaveLength(2)
    expect(filtrar(exemplo, { ...FILTRO_VAZIO, area: 'Sistema' }).map((v) => v.versao)).toEqual(['1.0.0'])
    expect(filtrar(exemplo, { ...FILTRO_VAZIO, versao: '1.1.0' }).flatMap((v) => v.itens)).toHaveLength(2)
  })

  it('busca sem acento, por palavras, em título, texto, área e tipo', () => {
    const achados = (busca: string) => filtrar(exemplo, { ...FILTRO_VAZIO, busca }).flatMap((v) => v.itens.map((i) => i.texto))
    expect(achados('exportacao')).toEqual(['Exportação sem acento quebrado.'])
    expect(achados('PORTAL asos')).toEqual(['cliente vê os ASOs.'])
    expect(achados('integracao')).toEqual(['Leitura de cargo sem CBO.'])
    expect(achados('correção')).toHaveLength(2)
    expect(achados('nada disso')).toEqual([])
  })

  it('áreas em ordem alfabética, sem repetir', () => {
    expect(areasDe(exemplo)).toEqual(['Integração SGG', 'Portal do cliente', 'Relatórios', 'Sistema'])
  })
})
