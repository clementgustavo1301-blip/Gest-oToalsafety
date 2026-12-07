// "Novidades do sistema" (clique na versão do menu): o CHANGELOG.md vira o texto do modal.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { textoNovidades } from '../../src/components/Novidades'

const real = readFileSync(new URL('../../CHANGELOG.md', import.meta.url), 'utf8')
const versao = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version

describe('novidades (CHANGELOG no sistema)', () => {
  it('CHANGELOG real: começa pela versão do package.json, sem título, introdução nem "Não lançado" vazio', () => {
    const t = textoNovidades(real)
    expect(t.startsWith(`## Versão ${versao} · `)).toBe(true)
    expect(t).not.toMatch(/^# Changelog|Keep a Changelog|Não lançado|\]\(https:\/\/github/m)
    expect(t).toMatch(/## Versão 1\.0\.0 · 07\/12\/2026/)
  })
  it('"Não lançado" com conteúdo aparece como "Ainda não lançado"', () => {
    const md = '# Changelog\n\nintro\n\n## [Não lançado]\n\n### Correções\n- algo\n\n## [1.0.0] - 2026-12-07\n\n### Novidades\n- x\n'
    const t = textoNovidades(md)
    expect(t.startsWith('## Ainda não lançado')).toBe(true)
    expect(t).toContain('## Versão 1.0.0 · 07/12/2026')
  })
})
