/**
 * Leitor da "FICHA DE REGISTRO DOS EMPREGADOS" (uma página "Frente" por funcionário; PDF pode trazer
 * várias empresas). Formulário de layout fixo: o topo é texto corrido ("Nome: … portador da C.T.P.S.")
 * e o bloco de dados pessoais tem 3 colunas — os valores da coluna da esquerda ficam em x < 205.
 * Não traz sexo nem setor (obrigatórios no SGG): sexo vem de lib/sexo.ts, setor do cargo no SGG.
 */
import type { FichaFuncionario } from '../types'
import { textoLinha, type Linha, type Pagina } from './texto'

/** limite da coluna da esquerda do bloco de dados pessoais */
const COL_ESQ = 205

const MESES: Record<string, string> = {
  janeiro: '01', fevereiro: '02', marco: '03', abril: '04', maio: '05', junho: '06',
  julho: '07', agosto: '08', setembro: '09', outubro: '10', novembro: '11', dezembro: '12',
}

const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const limpa = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim()

export function ehFichaRegistro(paginas: Pagina[]): boolean {
  return paginas.slice(0, 3).some((p) => p.linhas.some((l) => /FICHA DE REGISTRO DOS EMPREGADOS/i.test(textoLinha(l))))
}

/** "16 de março de 2026" → "16/03/2026" */
export function dataPorExtenso(s: string | undefined): string | undefined {
  const m = semAcento(s ?? '').toLowerCase().match(/(\d{1,2})\s+de\s+([a-z]+)\s+de\s+(\d{4})/)
  const mes = m && MESES[m[2]]
  return m && mes ? `${m[1].padStart(2, '0')}/${mes}/${m[3]}` : undefined
}

/** texto da coluna da esquerda depois do rótulo, na mesma linha */
function valorEsq(l: Linha | undefined, rotulo: RegExp): string {
  if (!l) return ''
  const i = l.itens.findIndex((it) => rotulo.test(it.str))
  if (i < 0) return ''
  const fimRotulo = l.itens[i].x2
  // o rótulo pode vir junto do valor no mesmo item ("Estado civil Solteiro")
  const resto = l.itens[i].str.replace(rotulo, '')
  return limpa([resto, ...l.itens.filter((it) => it.x >= fimRotulo - 1 && it.x < COL_ESQ && it !== l.itens[i]).map((it) => it.str)].join(' '))
}

function fichaDaPagina(p: Pagina): FichaFuncionario | null {
  const linhas = p.linhas.map((l) => ({ l, t: limpa(textoLinha(l)) }))
  const tudo = linhas.map((x) => x.t).join('\n')
  if (!/FICHA DE REGISTRO DOS EMPREGADOS/i.test(tudo)) return null
  const linhaCom = (re: RegExp) => linhas.find((x) => re.test(x.t))
  const achar = (re: RegExp) => tudo.match(re)?.[1]?.trim()

  const nome = achar(/Nome:\s*(.+?)\s+portador da/i)
  const cpf = (achar(/C\.P\.F\.\s*\/\s*CIC n\.:\s*([\d.\-/]+)/i) ?? '').replace(/\D/g, '')
  if (!nome || cpf.length !== 11) return null

  const funcaoCbo = tudo.match(/fun[çc][ãa]o de:\s*(.*?)\s*CBO:\s*(\d*)/i)
  const nasc = linhas.find((x, i) => /^a\s+\d{2}\/\d{2}\/\d{4}/.test(x.t) && /nascido em/i.test(linhas[i - 1]?.t ?? ''))
  const linhaNasc = linhaCom(/^nascido em/i)

  // endereço: "Residência <rua>" + linhas seguintes da coluna da esquerda até "Cidade"
  const iRes = linhas.findIndex((x) => /^Resid[êe]ncia/i.test(x.t))
  const iCid = linhas.findIndex((x) => /^Cidade\b/i.test(x.t))
  const endereco: string[] = []
  if (iRes >= 0) {
    endereco.push(valorEsq(linhas[iRes].l, /^Resid[êe]ncia/i))
    for (let i = iRes + 1; i < (iCid > iRes ? iCid : iRes + 3); i++)
      endereco.push(limpa(linhas[i].l.itens.filter((it) => it.x > 60 && it.x < COL_ESQ).map((it) => it.str).join(' ')))
  }
  const end = limpa(endereco.join(' '))
  const [ruaNum, bairro] = end.includes(' - ') ? [end.slice(0, end.lastIndexOf(' - ')), end.slice(end.lastIndexOf(' - ') + 3)] : [end, '']
  const [logradouro, numero] = ruaNum.includes(',') ? [ruaNum.slice(0, ruaNum.indexOf(',')), ruaNum.slice(ruaNum.indexOf(',') + 1)] : [ruaNum, '']

  const rescisao = achar(/Data Rescis[ãa]o:\s*(\d{2}\/\d{2}\/\d{4})/i)
  return {
    pagina: p.n,
    numero_ficha: achar(/EMPREGADOS N[ºo°]\s*(\d+)/i),
    empresa: limpa(achar(/Da firma:\s*(.+)/i)),
    empresa_cnpj: achar(/CNPJ\s*\/\s*CEI\s*:\s*([\d./-]+)/i) ?? '',
    nome: limpa(nome),
    cpf,
    ctps: limpa(achar(/C\.T\.P\.S\. n\.:\s*([\d\s./-]+?)\s*C\.T\.P\.S/i)) || undefined,
    nit: (achar(/sob n\.º\s*(\d{11})/i) ?? '') || undefined,
    matricula: achar(/Matricula eSocial\s*(\S+)/i),
    data_admissao: dataPorExtenso(achar(/admitido em:\s*(.+?)\s+para exercer/i)),
    data_nascimento: nasc?.t.match(/(\d{2}\/\d{2}\/\d{4})/)?.[1],
    naturalidade: valorEsq(linhaNasc?.l, /^nascido em/i) || undefined,
    funcao: limpa(funcaoCbo?.[1]),
    cbo: funcaoCbo?.[2] ?? '',
    // por coluna: o nome pode encostar no rótulo da coluna do meio ("…Gn.º Registro")
    nome_mae: valorEsq(linhaCom(/^e de\b/i)?.l, /^e de/i) || undefined,
    nome_pai: valorEsq(linhaCom(/^Filho de\b/i)?.l, /^Filho de/i) || undefined,
    estado_civil: valorEsq(linhaCom(/^Estado civil/i)?.l, /^Estado civil/i) || undefined,
    logradouro: limpa(logradouro) || undefined,
    numero: limpa(numero) || undefined,
    bairro: limpa(bairro) || undefined,
    cidade: valorEsq(linhaCom(/^Cidade\b/i)?.l, /^Cidade/i) || undefined,
    cep: achar(/^CEP\s+(\d{5}-?\d{3})/im),
    data_rescisao: rescisao,
  }
}

/** Todas as fichas do PDF (páginas que não são ficha são ignoradas). */
export function lerFichas(paginas: Pagina[]): FichaFuncionario[] {
  return paginas.map(fichaDaPagina).filter((f): f is FichaFuncionario => f !== null)
}
