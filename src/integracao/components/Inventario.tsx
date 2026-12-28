import { mapear, type Config } from '../lib/config'
import { tempoExposicao } from '../lib/exposicao'
import { resolverClassificacaoRisco } from '../lib/matriz'
import type { Cargo, Dados, Risco } from '../types'

/** Ordem e títulos iguais ao PGR (Sistema ESO): "INVENTÁRIO DE RISCOS <grupo> - <cargo>" */
const GRUPOS: { tipo: string; titulo: string }[] = [
  { tipo: 'Físico', titulo: 'FÍSICOS' },
  { tipo: 'Químico', titulo: 'QUÍMICOS' },
  { tipo: 'Biológico', titulo: 'BIOLÓGICOS' },
  { tipo: 'Ergonômico', titulo: 'ERGONÔMICOS' },
  { tipo: 'Acidente', titulo: 'ACIDENTES / MECÂNICOS' },
]

function Campo({ rotulo, valor }: { rotulo: string; valor: string | null | undefined }) {
  if (!valor) return null
  return (
    <div className="inv-linha">
      <b>{rotulo}:</b> {valor}
    </div>
  )
}

function RiscoBloco({ r, config, dados }: { r: Risco; config: Config; dados: Dados }) {
  const agenteSgg = mapear(config.mapAgente, r.agente ?? '')
  const cls = resolverClassificacaoRisco(dados, r, config.nivelPadrao)
  const m = cls.matriz
  return (
    <div className="inv-risco">
      <div className="inv-agente">{r.agente || '—'}</div>
      <Campo rotulo="Exposição" valor={r.exposicao} />
      <Campo rotulo="Tolerância" valor={r.tolerancia} />
      <Campo rotulo="Encontrado" valor={r.encontrado} />
      <Campo rotulo="Perigos, fontes e circunstâncias" valor={r.perigos} />
      <Campo rotulo="Metodologia" valor={r.metodologia} />
      <Campo rotulo="Medidas administrativas ou de organização do trabalho" valor={r.medidas} />
      <Campo rotulo="Possíveis danos à saúde" valor={r.danos} />
      <div className="inv-linha inv-3">
        <span>
          <b>Probabilidade:</b> {r.probabilidade} {r.probabilidade_n != null && `(${r.probabilidade_n})`}
        </span>
        <span>
          <b>Severidade:</b> {r.severidade} {r.severidade_n != null && `(${r.severidade_n})`}
        </span>
        <span>
          <b>Nível do Risco:</b> {r.nivel_risco}
        </span>
      </div>
      <Campo rotulo="Estimativa" valor={r.estimativa} />
      <Campo rotulo="Observações" valor={r.observacoes} />
      <div className="inv-sgg">
        → SGG: agente <code>{agenteSgg}</code> ·{' '}
        {m ? (
          <>
            matriz <code>{m.matriz}</code> · <code>{m.probabilidade}</code> × <code>{m.severidade}</code>
            {cls.origem === 'padrao' && ' (padrão)'}
          </>
        ) : cls.nivel ? (
          <>
            nível <code>{cls.nivel}</code>
            {cls.origem === 'padrao' && ' (padrão)'}
          </>
        ) : (
          <span className="aviso">sem nível (obrigatório no SGG)</span>
        )}{' '}
        · exposição{' '}
        <code>{tempoExposicao(r.exposicao) || r.exposicao || '—'}</code> · Qualitativa
      </div>
    </div>
  )
}

/** Inventário de riscos de um cargo, no mesmo layout do PGR, + como cada risco vai para o SGG. */
export function Inventario({ cargo, config, dados }: { cargo: Cargo; config: Config; dados: Dados }) {
  const listaRiscos = Array.isArray(cargo?.riscos) ? cargo.riscos : []
  const tipoDe = (r: Risco) => String(r?.tipo ?? '').trim() || 'Outros'
  const conhecidos = new Set(GRUPOS.map((g) => g.tipo))
  const grupos = [
    ...GRUPOS,
    ...[...new Set(listaRiscos.map(tipoDe))].filter((t) => !conhecidos.has(t)).map((t) => ({ tipo: t, titulo: t.toUpperCase() })),
  ]
  return (
    <div className="inv">
      {grupos.map((g) => {
        const riscos = listaRiscos.filter((r) => tipoDe(r) === g.tipo)
        if (!riscos.length) return null
        return (
          <section key={g.tipo} className="inv-grupo">
            <h4 className="inv-titulo">
              INVENTÁRIO DE RISCOS {g.titulo} - {cargo.cargo}
            </h4>
            {riscos.map((r, i) => (
              <RiscoBloco key={i} r={r} config={config} dados={dados} />
            ))}
          </section>
        )
      })}
    </div>
  )
}
