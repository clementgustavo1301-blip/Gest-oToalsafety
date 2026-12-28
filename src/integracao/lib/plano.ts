/**
 * Cruza dados do PGR/PCMSO com o que já existe no SGG e monta os payloads
 * conforme docs/Projeto/Mapeamento PGR-PCMSO → SGG.md.
 * Nada aqui grava: só calcula o que falta.
 */
import { resolverClassificacaoRisco } from './matriz'
import type { Cargo, Dados, Exame, SggAvaliacao, SggCargo, SggRecomendacao, SggSetor } from '../types'
import { mapear, type Config, type LocalSetor } from './config'
import { tempoExposicao } from './exposicao'

export type Status = 'existe' | 'falta' | 'bloqueado'

/** Normaliza nome p/ comparar: maiúsculas, sem acento, sem DE/DA/DO, espaços únicos. */
export function norm(s: string | null | undefined) {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/\b(DE|DA|DO|DAS|DOS|E)\b/g, ' ')
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()
}


/** dd/mm/aaaa -> aaaa-mm-dd */
export function isoDe(br: string | undefined) {
  const m = br?.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  return m ? `${m[3]}-${m[2]}-${m[1]}` : ''
}

/** Código da empresa no SGG. Sem vínculo escolhido, cai no CNPJ (ambíguo se houver 2+ cadastros: erro D3020). */
export const idEmpresa = (d: Dados) => d.empresa.id_sgg ?? `CNPJ_CPF_${d.empresa.cnpj}`

export function setoresDoCargo(c: Cargo, cfg: Config) {
  const ambs = Array.isArray(c?.ambientes) ? c.ambientes : []
  if (cfg.escopoSetor === 'todos') return ambs
  return c.ambiente_principal ? [c.ambiente_principal] : ambs.slice(0, 1)
}

export function acharCargo(sgg: SggCargo[], c: Cargo) {
  const n = norm(c.cargo)
  const porNome = sgg.filter((x) => norm(x.cargo) === n)
  if (porNome.length) return porNome[0]
  return undefined
}

export const setoresSgg = (x: SggCargo) =>
  (Array.isArray(x?.setor) ? x.setor : String(x?.setor ?? '').split(','))
    .map((s) => norm(String(s)))
    .filter(Boolean)

// ---------------- Setores ----------------
export interface LinhaSetor {
  key: string
  nome: string
  descricao: string
  sgg?: SggSetor
  status: Status
  motivo?: string
  local: LocalSetor
  payload: Record<string, unknown>
}

const CNPJ_OK = /^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/

/**
 * localAmb (doc SGG - Setor): 1 = próprio empregador; 2/3 = terceiros → exige estabelecimento_tipo, CNPJ e
 * razao_externo (D2015); no 1 esses campos não podem ir (D2009). Só pessoa jurídica (PJ) nesta tela.
 */
export function planoSetores(d: Dados, sgg: SggSetor[], cfg?: Config): LinhaSetor[] {
  return d.ambientes.map((a) => {
    const achado = sgg.find((s) => norm(s.setor) === norm(a.nome))
    const local: LocalSetor = cfg?.localSetor[a.nome] ?? { local: 1 }
    const terceiro = local.local !== 1
    let motivo: string | undefined
    if (!achado && terceiro && (!local.razao?.trim() || !CNPJ_OK.test(local.cnpj ?? '')))
      motivo = 'Local de terceiros: informe razão social e CNPJ (00.000.000/0000-00) do estabelecimento'
    return {
      key: a.nome,
      nome: a.nome,
      descricao: a.descricao,
      sgg: achado,
      status: achado ? 'existe' : motivo ? 'bloqueado' : 'falta',
      motivo,
      local,
      payload: {
        id_empresa: idEmpresa(d),
        setor: a.nome,
        GHE: 'N',
        localAmb: local.local,
        ...(terceiro
          ? { estabelecimento_tipo: 'PJ', CNPJ: local.cnpj ?? '', razao_externo: (local.razao ?? '').trim() }
          : {}),
        descricao_ambiente: a.descricao,
        situacao: 'Ativo',
      },
    }
  })
}

// ---------------- Cargos ----------------
export interface LinhaCargo {
  key: string
  cargo: Cargo
  setoresAlvo: string[]
  sgg?: SggCargo
  /** setores do PGR em que o cargo existe no SGG mas não está vinculado */
  semVinculo: string[]
  status: Status
  motivo?: string
  payload: Record<string, unknown>
  /** PUT /cargo/ para vincular setores faltantes a um cargo que já existe */
  vinculo?: { key: string; payload: Record<string, unknown>; novos: string[] }
}

/** campos editáveis do cargo devolvidos pelo GET; reenviados como estão no PUT (doc: SGG - Cargo › PUT) */
const CAMPOS_CARGO = [
  'codigo_rh', 'codigo_esocial', 'CBO', 'cargo', 'funcao', 'atividade', 'descricao_atividades',
  'requisitos_da_funcao', 'recomendacoes', 'procecimentos_acidentes', 'resp_empregado', 'observacoes',
  'atividades_especiais',
] as const

/**
 * Payload do PUT /cargo/ que só acrescenta setores: reenvia os dados atuais do SGG (não altera nada)
 * e manda id_setor = setores já vinculados + novos (vale tanto se o PUT substitui quanto se soma).
 * replicar_para_funcionario = N para não reescrever o histórico dos funcionários.
 */
function payloadVinculo(d: Dados, c: Cargo, achado: SggCargo, novosIds: string[]) {
  const atual = achado as unknown as Record<string, unknown>
  const p: Record<string, unknown> = { id_cargo: achado.id_cargo, id_empresa: idEmpresa(d) }
  for (const k of CAMPOS_CARGO) {
    const v = atual[k]
    if (v !== undefined && v !== null && String(v).trim() !== '') p[k] = v
  }
  // schema do PUT /cargo/: codigo_esocial é inteiro (GET devolve texto; texto dá D012)
  if (p.codigo_esocial !== undefined) {
    const n = Number(p.codigo_esocial)
    if (Number.isInteger(n) && n > 0) p.codigo_esocial = n
    else delete p.codigo_esocial
  }
  // obrigatórios no PUT; se vazios no SGG, usa o PGR
  p.funcao ??= achado.cargo
  p.descricao_atividades ??= c.atividades ?? achado.cargo
  const ids = (achado.id_setor ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  p.id_setor = [...new Set([...ids, ...novosIds])].join(', ')
  p.replicar_para_funcionario = 'N'
  return p
}

/** Documento sem CBO (ex.: Vida Care): o SGG exige CBO; é o valor já usado lá para cargos sem CBO. */
export const CBO_SEM = '0000-00'

/** CBO no formato do SGG/doc ("0101-01"): 6 dígitos → NNNN-NN; vazio → 0000-00; outro formato fica como veio */
export function cboSgg(cbo: string | null | undefined): string {
  const d = (cbo ?? '').replace(/\D/g, '')
  if (!d) return CBO_SEM
  return d.length === 6 ? `${d.slice(0, 4)}-${d.slice(4)}` : (cbo ?? '').trim()
}

export function planoCargos(d: Dados, cfg: Config, setores: SggSetor[], cargos: SggCargo[]): LinhaCargo[] {
  return d.cargos.map((c) => {
    const alvo = setoresDoCargo(c, cfg)
    const achado = acharCargo(cargos, c)
    const faltaSetor = alvo.filter((s) => !setores.some((x) => norm(x.setor) === norm(s)))
    const semVinculo = achado ? alvo.filter((s) => !setoresSgg(achado).includes(norm(s))) : []
    const idsSetor = alvo
      .map((s) => setores.find((x) => norm(x.setor) === norm(s))?.id_setor)
      .filter(Boolean)
      .join(', ')
    const idsNovos = semVinculo
      .map((s) => setores.find((x) => norm(x.setor) === norm(s))?.id_setor)
      .filter((x): x is string => !!x)
    const vinculo =
      achado && semVinculo.length && idsNovos.length === semVinculo.length
        ? { key: `vinculo|${c.cargo}`, payload: payloadVinculo(d, c, achado, idsNovos), novos: semVinculo }
        : undefined
    let status: Status = achado ? 'existe' : 'falta'
    let motivo: string | undefined
    if (!achado && faltaSetor.length) {
      status = 'bloqueado'
      motivo = `Cadastre antes o setor: ${faltaSetor.join(', ')}`
    }
    return {
      key: c.cargo,
      cargo: c,
      setoresAlvo: alvo,
      sgg: achado,
      semVinculo,
      vinculo,
      status,
      motivo,
      payload: {
        id_empresa: idEmpresa(d),
        CBO: cboSgg(c.cbo),
        cargo: c.cargo,
        funcao: c.cargo,
        descricao_atividades: c.atividades ?? c.cargo,
        recomendacoes: c.recomendacoes ?? undefined,
        id_setor: idsSetor,
      },
    }
  })
}

// ---------------- Avaliação de riscos ----------------
export interface LinhaAvaliacao {
  key: string
  setor: string
  cargo: Cargo
  idSetor?: string
  idCargo?: string
  existente?: SggAvaliacao
  status: Status
  motivo?: string
  payload: Record<string, unknown>
}

/**
 * Mapeamento automático PGR → SGG (sem parâmetros na tela):
 * matriz ECOSAFETY só em PGR emitido pela Ecosafety (lib/matriz.ts), senão o nível do PGR; exposição do PGR; quantitativos (Ruído) como Qualitativa porque o PGR
 * não traz instrumento/marca/modelo (obrigatórios p/ Quantitativa) — medição vai em observações;
 * envia_esocial = Não; sem EPIs.
 */
function riscoPayload(d: Dados, r: Cargo['riscos'][number], cfg: Config) {
  const cls = resolverClassificacaoRisco(d, r, cfg.nivelPadrao)
  const m = cls.matriz
  const obs = [
    r.metodologia && `Metodologia: ${r.metodologia}`,
    r.tolerancia && `Tolerância: ${r.tolerancia}`,
    r.encontrado && `Encontrado: ${r.encontrado}`,
    r.probabilidade && `Probabilidade: ${r.probabilidade} (${r.probabilidade_n})`,
    r.severidade && `Severidade: ${r.severidade} (${r.severidade_n})`,
    r.estimativa && `Estimativa: ${r.estimativa}`,
    r.observacoes,
  ]
    .filter(Boolean)
    .join(' | ')
  return {
    risco: mapear(cfg.mapAgente, r.agente),
    envia_esocial: 'Não',
    ...(m
      ? { matriz_risco: m.matriz, peso_criterio_nivel_1: m.probabilidade, peso_criterio_nivel_2: m.severidade }
      : { nivel_risco: cls.nivel ?? '' }),
    tipo_avaliacao: 'Qualitativa',
    tempo_exposicao: r.exposicao ? { tipo: tempoExposicao(r.exposicao) || r.exposicao, detalhes: '' } : undefined,
    perigos: r.perigos ?? undefined,
    dados_adicionais: {
      descricao: r.perigos ?? '',
      sugestoes: r.medidas ?? '',
      riscos: r.danos ?? '',
      observacoes: obs,
    },
  }
}

export function planoAvaliacoes(
  d: Dados,
  cfg: Config,
  setores: SggSetor[],
  cargos: SggCargo[],
  avaliacoes: SggAvaliacao[],
): LinhaAvaliacao[] {
  const data = isoDe(d.empresa?.pgr_inicio)
  const validade = isoDe(d.empresa?.pgr_validade)
  const listaCargosDados = Array.isArray(d?.cargos) ? d.cargos : []
  const listaSetoresSgg = Array.isArray(setores) ? setores : []
  const listaCargosSgg = Array.isArray(cargos) ? cargos : []
  const listaAvaliacoesSgg = Array.isArray(avaliacoes) ? avaliacoes : []
  const out: LinhaAvaliacao[] = []
  for (const c of listaCargosDados) {
    const riscosCargo = Array.isArray(c?.riscos) ? c.riscos : []
    if (!riscosCargo.length) continue
    for (const s of setoresDoCargo(c, cfg)) {
      const setor = listaSetoresSgg.find((x) => norm(x.setor) === norm(s))
      const cargo = acharCargo(listaCargosSgg, c)
      const existente = listaAvaliacoesSgg.find(
        (a) => norm(a.setor) === norm(s) && (Array.isArray(a?.cargos) ? a.cargos : []).some((n) => norm(n) === norm(c.cargo)),
      )
      const faltaNivel = riscosCargo.some((r) => resolverClassificacaoRisco(d, r, cfg.nivelPadrao).origem === 'vazio')
      let status: Status = existente ? 'existe' : 'falta'
      let motivo: string | undefined
      if (!existente) {
        if (!setor) motivo = `Setor ${s} não existe no SGG`
        else if (!cargo) motivo = 'Cargo não existe no SGG'
        else if (!setoresSgg(cargo).includes(norm(s))) motivo = `Cargo não vinculado ao setor ${s} no SGG (erro D40012)`
        else if (faltaNivel) motivo = 'Falta Nível do Risco ou Matriz (defina no card acima)'
        if (motivo) status = 'bloqueado'
      }
      out.push({
        key: `${s}|${c.cargo}`,
        setor: s,
        cargo: c,
        idSetor: setor?.id_setor,
        idCargo: cargo?.id_cargo,
        existente,
        status,
        motivo,
        payload: {
          empresa: idEmpresa(d),
          id_setor: setor?.id_setor ?? '',
          ids_cargos: cargo?.id_cargo ?? '',
          data,
          data_validade: validade,
          riscos: riscosCargo.map((r) => riscoPayload(d, r, cfg)),
        },
      })
    }
  }
  return out
}

// ---------------- Recomendação de exames ----------------
export interface LinhaRecomendacao {
  key: string
  setor: string
  cargo: Cargo
  exame: Exame
  exameSgg: string
  existente?: SggRecomendacao
  status: Status
  motivo?: string
  /** periodicidade do PCMSO acima de 12: vai 12 pela API e o usuário ajusta no SGG para este valor */
  ajustarPara?: number
  payload: Record<string, unknown>
}

/** A API aceita periodicidade de 1 a 12 meses. */
export const PERIODICIDADE_MAX_API = 12

const sn = (b: boolean) => (b ? 'S' : 'N')

export function planoRecomendacoes(
  d: Dados,
  cfg: Config,
  setores: SggSetor[],
  cargos: SggCargo[],
  recs: SggRecomendacao[],
): LinhaRecomendacao[] {
  const out: LinhaRecomendacao[] = []
  for (const c of d.cargos) {
    for (const s of setoresDoCargo(c, cfg)) {
      const setor = setores.find((x) => norm(x.setor) === norm(s))
      const cargo = acharCargo(cargos, c)
      for (const e of c.exames) {
        const exameSgg = mapear(cfg.mapExame, e.exame)
        const existente = recs.find(
          (r) =>
            setor && cargo && r.id_setor === setor.id_setor && r.id_cargo === cargo.id_cargo && norm(r.exame) === norm(exameSgg),
        )
        let status: Status = existente ? 'existe' : 'falta'
        let motivo: string | undefined
        if (!existente) {
          if (!setor) motivo = `Setor ${s} não existe no SGG`
          else if (!cargo) motivo = 'Cargo não existe no SGG'
          else if (!setoresSgg(cargo).includes(norm(s))) motivo = `Cargo não vinculado ao setor ${s} no SGG`
          if (motivo) status = 'bloqueado'
        }
        const per = e.periodicidade_meses
        // acima de 12: vai 12 (máximo da API) e entra na lista de ajuste manual, salvo se já está certo no SGG
        const ajustarPara =
          e.periodico && per && per > PERIODICIDADE_MAX_API && existente?.periodicidade !== String(per) ? per : undefined
        out.push({
          key: `${s}|${c.cargo}|${e.exame}`,
          setor: s,
          cargo: c,
          exame: e,
          exameSgg,
          existente,
          status,
          motivo,
          ajustarPara,
          payload: {
            id_empresa: idEmpresa(d),
            id_setor: setor?.id_setor ?? '',
            id_cargo: cargo?.id_cargo ?? '',
            exame: exameSgg,
            admissao: sn(e.admissional),
            periodico: sn(e.periodico),
            // doc: "Em branco ou número de 1 a 12"
            periodicidade: e.periodico && per ? String(Math.min(per, PERIODICIDADE_MAX_API)) : '',
            mud_riscos_ocup: sn(e.mudanca_risco),
            ret_trab: sn(e.retorno),
            demissao: sn(e.demissional),
            sexo: 'Ambos',
            observacoes: e.observacoes ?? undefined,
          },
        })
      }
    }
  }
  return out
}

// ---------------- Catálogos (sem API) ----------------
export function agentesDistintos(d: Dados) {
  const m = new Map<string, { tipo: string; agente: string; cargos: number; perigos: Set<string> }>()
  for (const c of d.cargos)
    for (const r of c.riscos) {
      const k = `${r.tipo}|${r.agente}`
      const it = m.get(k) ?? { tipo: r.tipo, agente: r.agente, cargos: 0, perigos: new Set<string>() }
      it.cargos++
      if (r.perigos) it.perigos.add(r.perigos)
      m.set(k, it)
    }
  return [...m.values()].sort((a, b) => a.tipo.localeCompare(b.tipo) || a.agente.localeCompare(b.agente))
}

export function examesDistintos(d: Dados) {
  const m = new Map<string, { exame: string; codigo_esocial: string; cargos: number }>()
  for (const c of d.cargos)
    for (const e of c.exames) {
      const it = m.get(e.exame) ?? { exame: e.exame, codigo_esocial: e.codigo_esocial, cargos: 0 }
      it.cargos++
      m.set(e.exame, it)
    }
  return [...m.values()].sort((a, b) => a.exame.localeCompare(b.exame))
}

export const valoresDistintos = (d: Dados, f: (r: Cargo['riscos'][number]) => string | null) =>
  [...new Set(d.cargos.flatMap((c) => c.riscos.map(f)).filter((x): x is string => !!x))].sort()

