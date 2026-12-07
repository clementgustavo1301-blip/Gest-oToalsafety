/** Visão geral do Portal do cliente (visual "Destaque", escolhido pelo usuário em 2026-12-02). */
import { useState, type ReactNode } from 'react'
import { Anel, Area, ColunasSvg, Rosca } from './Svg'
import { CATEGORIAS, dataBr, hojeIso, O_QUE_E_PENDENTE, plural, SITS_EVENTO, SITS_PROGRAMA, type ItemAgenda, type SitPrograma } from './regras'
import { CLIENTE } from './dados'
import './visao.css'

export type AbaDestino = 'exames' | 'treinamentos' | 'programas' | 'calendario'
export interface Resumo {
  cliente: string
  ativos: number
  asos: number
  /** dos exames clínicos, quantos têm ASO no SGG */
  comAso: number
  vencem: number
  vencidos: number
  emDia: number
  aplicaveis: number
  comExame: number
  eventos30: number
  atencao: { texto: string; grave: boolean; aba: AbaDestino }[]
  /** exames clínicos do período; null enquanto busca */
  curva: { rotulo: string; valor: number }[] | null
  categorias: Record<string, number>
  programas: { rotulo: string; valores: Partial<Record<SitPrograma, number>> }[]
  eventosMes: { rotulo: string; valores: Record<string, number> }[]
  proximos: ItemAgenda[]
  buscando: boolean
  conferindo: boolean
}

const CURTO: Record<SitPrograma, (n: number) => string> = {
  em_dia: (n) => `${n} em dia`,
  vencer: (n) => plural(n, 'vence em 60 dias', 'vencem em 60 dias'),
  vencido: (n) => plural(n, 'vencido', 'vencidos'),
  pendente: (n) => plural(n, 'pendente', 'pendentes'),
  nao_se_aplica: (n) => plural(n, 'não se aplica', 'não se aplicam'),
}

export function Bloco({ titulo, nota, className = '', children }: { titulo: string; nota?: string; className?: string; children: ReactNode }) {
  return (
    <section className={`vg-bloco ${className}`}>
      <header>
        <h3>{titulo}</h3>
        {nota && <span>{nota}</span>}
      </header>
      {children}
    </section>
  )
}

export const Curva = ({ r, escuro, altura }: { r: Pick<Resumo, 'curva'>; escuro?: boolean; altura?: number }) =>
  r.curva ? (
    <Area pontos={r.curva} unidade="exames clínicos" cor={escuro ? '#7fe0b0' : '#17966a'} escuro={escuro} altura={altura} />
  ) : (
    <div className={`vg-espera${escuro ? ' escuro' : ''}`} style={{ height: altura ?? 230 }} role="status">Buscando…</div>
  )

const Categorias = ({ r }: { r: Resumo }) => (
  <Rosca coluna="Categoria" rotuloCentro="exames" partes={CATEGORIAS.map((c) => ({ id: c.id, nome: c.id, cor: c.cor, valor: r.categorias[c.id] ?? 0 }))} />
)

export function AneisProgramas({ linhas }: { linhas: Resumo['programas'] }) {
  return (
    <>
    <div className="vg-aneis">
      {linhas.map((p) => {
        // quem não se aplica fica fora: as linhas de baixo somam o número do meio
        const partes = SITS_PROGRAMA.filter((s) => s.id !== 'nao_se_aplica').map((s) => ({ id: s.id, nome: s.nome.toLowerCase(), cor: s.cor, valor: p.valores[s.id] ?? 0 }))
        const vale = partes.reduce((n, x) => n + x.valor, 0)
        return (
          <div key={p.rotulo} className="vg-anel">
            <Anel partes={partes} centro={vale ? String(vale) : '—'} nota={vale ? 'no total' : undefined} tamanho={96} />
            <div>
              <b>{p.rotulo}</b>
              {!vale && <span>Não se aplica</span>}
              {partes.filter((x) => x.valor).map((x) => (
                <span key={x.id}><i style={{ background: x.cor }} aria-hidden />{CURTO[x.id](x.valor)}</span>
              ))}
            </div>
          </div>
        )
      })}
    </div>
    {linhas.some((p) => p.valores.pendente) && <p className="muted pequeno pt-rodape"><b>Pendente:</b> {CLIENTE ? 'ainda não consta como entregue.' : O_QUE_E_PENDENTE}</p>}
    </>
  )
}

function Atencao({ r, ir }: { r: Resumo; ir: (a: AbaDestino) => void }) {
  const [tudo, setTudo] = useState(false)
  const n = 4
  if (!r.atencao.length) return <p className="muted">{r.conferindo ? 'Conferindo…' : 'Nada pendente: está tudo em dia.'}</p>
  return (
    <>
      <ul className="vg-atencao">
        {(tudo ? r.atencao : r.atencao.slice(0, n)).map((a, k) => {
          const [o, onde] = a.texto.split(' · ')
          return (
            <li key={`${a.texto}${k}`}>
              <button className={a.grave ? 'grave' : undefined} onClick={() => ir(a.aba)}>
                <i aria-hidden>{a.grave ? '✕' : '!'}</i>
                <span>
                  <b>{o}</b>
                  {onde && <small>{onde}</small>}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      {r.atencao.length > n && (
        <button className="vg-link" onClick={() => setTudo((v) => !v)}>{tudo ? 'Ver menos' : `Ver mais ${r.atencao.length - n}`}</button>
      )}
    </>
  )
}

function Proximos({ r, ir }: { r: Resumo; ir: (a: AbaDestino) => void }) {
  if (!r.proximos.length) return <p className="muted">{r.buscando ? 'Buscando…' : 'Nada agendado.'}</p>
  return (
    <>
      <ul className="vg-proximos">
        {r.proximos.slice(0, 5).map((p) => (
          <li key={p.id}>
            <time dateTime={p.data}>
              <b>{p.data.slice(8)}</b>
              {['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][Number(p.data.slice(5, 7)) - 1]}
            </time>
            <span>
              <b title={`${p.titulo} · ${dataBr(p.data)}`}>{p.titulo}</b>
              <small>{[p.hora, p.empresa].filter(Boolean).join(' · ')}</small>
            </span>
          </li>
        ))}
      </ul>
      <button className="vg-link" onClick={() => ir('calendario')}>Abrir calendário</button>
    </>
  )
}

const Espera = ({ quando, children }: { quando: boolean; children: ReactNode }) => (quando ? <>…</> : <>{children}</>)

export function VisaoGeral({ r, ir }: { r: Resumo; ir: (a: AbaDestino) => void }) {
  const pct = r.aplicaveis ? Math.round((r.emDia / r.aplicaveis) * 100) : 0
  return (
    <div className="vg vg-destaque">
      <section className="vg-faixa">
        <div className="vg-faixa-topo">
          <Anel
            tamanho={150} traco={13} trilha="rgba(255,255,255,.16)" centro={`${pct}%`} nota="em dia"
            partes={[{ id: 'ok', nome: 'programas em dia', valor: r.emDia, cor: '#7fe0b0' }, { id: 'nao', nome: 'fora do prazo', valor: r.aplicaveis - r.emDia, cor: 'rgba(255,255,255,.16)' }]}
          />
          <div className="vg-faixa-texto">
            <h2>{r.cliente}</h2>
            <p>{r.emDia} de {r.aplicaveis} programas e laudos em dia hoje{r.vencem > 0 && `, ${r.vencem} deles ${r.vencem === 1 ? 'vence' : 'vencem'} em 60 dias`}</p>
            <dl>
              <div><dt>Funcionários ativos</dt><dd><Espera quando={r.buscando}>{r.ativos}</Espera></dd></div>
              <div><dt>Exames clínicos no período</dt><dd><Espera quando={r.buscando}>{r.asos}<small>{r.comAso} com ASO</small></Espera></dd></div>
              <div><dt>Exames vencidos hoje</dt><dd><Espera quando={r.conferindo}>{r.vencidos}</Espera></dd></div>
              <div><dt>Próximos 30 dias</dt><dd><Espera quando={r.buscando}>{r.comExame + r.eventos30}<small>{plural(r.comExame, 'pessoa', 'pessoas')} com exame, {plural(r.eventos30, 'visita ou treino', 'visitas e treinos')}</small></Espera></dd></div>
            </dl>
          </div>
        </div>
        <h3>Exames clínicos por {r.eventosMes.length === 1 ? 'dia' : 'mês'} <span>no período{r.eventosMes.length > 1 && ` · o último mês só até dia ${hojeIso().slice(8)}`}</span></h3>
        <Curva r={r} escuro altura={190} />
      </section>
      <Bloco titulo="Precisa de atenção"><Atencao r={r} ir={ir} /></Bloco>
      <div className="vg-linha metade">
        <Bloco titulo="Programas legais" nota="hoje"><AneisProgramas linhas={r.programas} /></Bloco>
        <Bloco titulo="Exames por categoria" nota="no período"><Categorias r={r} /></Bloco>
        <Bloco titulo="Treinamentos e visitas" nota="no período · registros desde jun/26"><ColunasSvg meses={r.eventosMes} series={SITS_EVENTO} /></Bloco>
        <Bloco titulo="Próximos"><Proximos r={r} ir={ir} /></Bloco>
      </div>
    </div>
  )
}
