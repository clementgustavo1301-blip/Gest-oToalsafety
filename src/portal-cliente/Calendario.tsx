/**
 * Calendário do cliente: o mês em grade (cada dia resume visitas, DDS e exames) e, ao lado, o detalhe do dia tocado.
 * No celular a grade vira lista por dia: o que vem pela frente primeiro, o que já passou no fim (fechado).
 */
import { useState, type CSSProperties } from 'react'
import { corTipo, deIso, hojeIso, plural, TIPOS_AGENDA, type ItemAgenda, type Mes } from './regras'
import './agenda.css'

const SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
/** quantos exames aparecem no detalhe antes de "ver todos" */
const EXAMES_VISIVEIS = 8
const maiuscula = (s: string) => s.replace(/^./, (c) => c.toUpperCase())
const semPonto = (s: string) => s.trim().replace(/[\s.]+$/, '')

interface Dia { data: string; eventos: ItemAgenda[]; exames: ItemAgenda[] }
interface Marca { rotulo: string; cor: string; feito: boolean }

function nomeDia(d: string, hoje: string) {
  const longo = deIso(d).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })
  return d === hoje ? `Hoje · ${longo}` : maiuscula(longo)
}

/** o que cabe na célula do dia: um rótulo por tipo de evento e uma linha só para os exames */
function marcas(dia: Dia): Marca[] {
  const ev = new Map<string, Marca & { n: number }>()
  for (const e of dia.eventos) {
    const rotulo = e.tipos.slice(0, 2).join(' + ') || 'Evento'
    const m = ev.get(rotulo)
    if (m) ev.set(rotulo, { ...m, n: m.n + 1, feito: m.feito && e.feito })
    else ev.set(rotulo, { rotulo, cor: corTipo(e.tipos[0]), feito: e.feito, n: 1 })
  }
  const lista: Marca[] = [...ev.values()].map((m) => ({ ...m, rotulo: m.n > 1 ? `${m.n}× ${m.rotulo}` : m.rotulo }))
  if (dia.exames.length)
    lista.push({ rotulo: plural(dia.exames.length, 'exame', 'exames'), cor: corTipo('Exame'), feito: dia.exames.every((x) => x.feito) })
  return lista
}

/** plural das situações (sitExames) */
const PLURAL_SIT: Record<string, string> = {
  Feito: 'feitos', 'Feito em parte': 'feitos em parte', 'Em andamento': 'em andamento', Faltou: 'faltaram',
  'Sem confirmação': 'sem confirmação', Agendado: 'agendados',
}
/** "2 feitos · 1 em andamento" */
function resumoExames(exames: ItemAgenda[]) {
  const n = new Map<string, number>()
  for (const x of exames) n.set(x.situacao, (n.get(x.situacao) ?? 0) + 1)
  return [...n].map(([s, q]) => `${q} ${q > 1 ? (PLURAL_SIT[s] ?? s.toLowerCase()) : s.toLowerCase()}`).join(' · ')
}

const classeSit = (s: string) =>
  s === 'Feito' || s === 'Realizado' ? ' ok' : s === 'Agendado' || s === 'Em andamento' ? '' : ' espera'

function DetalheDia({ dia, hoje, variasEmpresas }: { dia: Dia; hoje: string; variasEmpresas: boolean }) {
  const [todos, setTodos] = useState(false)
  const exames = [...dia.exames].sort((a, b) => (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR'))
  const visiveis = todos ? exames : exames.slice(0, EXAMES_VISIVEIS)
  const vazio = !dia.eventos.length && !exames.length
  return (
    <div className={`ag-detalhe${dia.data === hoje ? ' hoje' : ''}`}>
      <h4>{nomeDia(dia.data, hoje)}</h4>
      {vazio && <p className="muted">Nada marcado neste dia.</p>}
      {dia.eventos.map((e) => (
        <article key={e.id} className="ag-evento" style={{ borderLeftColor: corTipo(e.tipos[0]) }}>
          <div className="ag-cab">
            <b>{semPonto(e.titulo)}</b>
            <span className={`ag-sit${classeSit(e.situacao)}`}>{e.situacao}</span>
          </div>
          <small>{[e.hora && `às ${e.hora}`, e.tipos.join(' · '), variasEmpresas && e.empresa].filter(Boolean).join(' · ')}</small>
        </article>
      ))}
      {exames.length > 0 && (
        <article className="ag-evento ag-exames" style={{ borderLeftColor: corTipo('Exame') }}>
          <div className="ag-cab">
            <b>{plural(exames.length, 'exame', 'exames')}</b>
            <small>{resumoExames(exames)}</small>
          </div>
          <ul>
            {visiveis.map((x) => (
              <li key={x.id}>
                <span>
                  {x.nome || 'Funcionário'}
                  <small>{[x.motivo, variasEmpresas && x.empresa].filter(Boolean).join(' · ')}</small>
                </span>
                <span className={`ag-sit${classeSit(x.situacao)}`}>{x.situacao}</span>
              </li>
            ))}
          </ul>
          {exames.length > EXAMES_VISIVEIS && (
            <button className="ag-link" onClick={() => setTodos(!todos)}>
              {todos ? 'Mostrar menos' : `Ver todos (${exames.length})`}
            </button>
          )}
        </article>
      )}
    </div>
  )
}

const ordem = (t: string) => (TIPOS_AGENDA.indexOf(t) + TIPOS_AGENDA.length + 1) % (TIPOS_AGENDA.length + 1)
/** resumo do mês, que também serve de legenda das cores */
function ResumoMes({ itens, nome }: { itens: ItemAgenda[]; nome: string }) {
  const linhas = new Map<string, { n: number; feitos: number }>()
  for (const i of itens)
    for (const t of i.exame ? ['Exame'] : i.tipos.length ? i.tipos : ['Outro']) {
      const l = linhas.get(t) ?? { n: 0, feitos: 0 }
      linhas.set(t, { n: l.n + 1, feitos: l.feitos + (i.feito ? 1 : 0) })
    }
  if (!linhas.size) return null
  return (
    <section className="ag-resumo">
      <h4>Em {nome}</h4>
      <ul>
        {[...linhas].sort(([a], [b]) => ordem(a) - ordem(b)).map(([t, l]) => (
          <li key={t}>
            <i style={{ background: corTipo(t) }} aria-hidden />
            <span>{t === 'Exame' ? 'Exames' : t}</span>
            <b>{l.n}</b>
            <small>{l.feitos === l.n ? (l.n === 1 ? 'feito' : 'todos feitos') : l.feitos ? plural(l.feitos, 'feito', 'feitos') : ''}</small>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function Calendario({ mes, itens, buscando, onMudar }: { mes: Mes; itens: ItemAgenda[]; buscando: boolean; onMudar: (desloc: number) => void }) {
  const hoje = hojeIso()
  const [escolha, setEscolha] = useState<{ mes: string; dia: string } | null>(null)

  const doMes = itens.filter((i) => i.data >= mes.de && i.data <= mes.ate)
  const porDia = new Map<string, Dia>()
  for (const i of [...doMes].sort((a, b) => `${a.data}${a.hora || '99'}`.localeCompare(`${b.data}${b.hora || '99'}`))) {
    const d = porDia.get(i.data) ?? { data: i.data, eventos: [], exames: [] }
    ;(i.exame ? d.exames : d.eventos).push(i)
    porDia.set(i.data, d)
  }
  const comItens = [...porDia.keys()].sort()
  const atual = hoje >= mes.de && hoje <= mes.ate
  const padrao = atual ? (porDia.has(hoje) ? hoje : (comItens.find((d) => d >= hoje) ?? hoje)) : (comItens[0] ?? mes.de)
  const sel = escolha?.mes === mes.chave ? escolha.dia : padrao
  const diaSel = porDia.get(sel) ?? { data: sel, eventos: [], exames: [] }
  const variasEmpresas = new Set(doMes.map((i) => i.empresa).filter(Boolean)).size > 1

  const ateHoje = (Number(hoje.slice(0, 4)) - Number(mes.de.slice(0, 4))) * 12 + Number(hoje.slice(5, 7)) - Number(mes.de.slice(5, 7))
  const vazios = deIso(mes.de).getDay()
  const total = deIso(mes.ate).getDate()

  // celular: o que vem pela frente primeiro; o que já passou fica no fim, fechado
  const proximos = comItens.filter((d) => !atual || d >= hoje)
  const passados = atual ? comItens.filter((d) => d < hoje) : []

  return (
    <section className="vg-bloco ag">
      <header className="ag-topo">
        <div className="ag-nav">
          <button aria-label="Mês anterior" onClick={() => onMudar(-1)}>‹</button>
          <h3>{maiuscula(deIso(mes.de).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }))}</h3>
          <button aria-label="Próximo mês" onClick={() => onMudar(1)}>›</button>
          {ateHoje !== 0 && <button className="ag-hoje" onClick={() => onMudar(ateHoje)}>Hoje</button>}
        </div>
        {buscando && <p className="muted pequeno" role="status">Buscando os exames…</p>}
      </header>

      <div className="ag-corpo">
        <div className="ag-grade" role="group" aria-label="Dias do mês">
          {SEMANA.map((s) => <span key={s} className="ag-sem" aria-hidden>{s}</span>)}
          {Array.from({ length: vazios }, (_, k) => <span key={`v${k}`} className="ag-fora" aria-hidden />)}
          {Array.from({ length: total }, (_, k) => {
            const d = `${mes.de.slice(0, 8)}${String(k + 1).padStart(2, '0')}`
            const dia = porDia.get(d)
            const ms = dia ? marcas(dia) : []
            const fds = [0, 6].includes(deIso(d).getDay())
            const cls = ['ag-cel', d === hoje && 'hoje', d < hoje && 'foi', fds && 'fds', d === sel && 'sel'].filter(Boolean).join(' ')
            return (
              <button
                key={d} className={cls} aria-pressed={d === sel} onClick={() => setEscolha({ mes: mes.chave, dia: d })}
                aria-label={`${nomeDia(d, hoje)}: ${ms.length ? ms.map((m) => m.rotulo).join(', ') : 'nada marcado'}`}
              >
                <b>{k + 1}</b>
                {ms.slice(0, 3).map((m) => (
                  <span key={m.rotulo} className={`ag-marca${m.feito ? ' feito' : ''}`} style={{ '--c': m.cor } as CSSProperties} aria-hidden>
                    {m.feito ? <em>✓</em> : <i />}{m.rotulo}
                  </span>
                ))}
                {ms.length > 3 && <span className="ag-mais" aria-hidden>+{ms.length - 3}</span>}
              </button>
            )
          })}
          {Array.from({ length: (7 - ((vazios + total) % 7)) % 7 }, (_, k) => <span key={`f${k}`} className="ag-fora" aria-hidden />)}
        </div>
        <aside className="ag-lado" aria-live="polite">
          <DetalheDia key={sel} dia={diaSel} hoje={hoje} variasEmpresas={variasEmpresas} />
          <ResumoMes itens={doMes} nome={deIso(mes.de).toLocaleDateString('pt-BR', { month: 'long' })} />
        </aside>
      </div>

      <div className="ag-lista">
        {proximos.map((d) => <DetalheDia key={d} dia={porDia.get(d)!} hoje={hoje} variasEmpresas={variasEmpresas} />)}
        {!proximos.length && <p className="muted">{buscando ? 'Buscando…' : passados.length ? 'Nada mais marcado neste mês.' : 'Nada marcado neste mês.'}</p>}
        {passados.length > 0 && (
          <details className="ag-passados">
            <summary>Já passou neste mês ({plural(passados.length, 'dia', 'dias')})</summary>
            {passados.map((d) => <DetalheDia key={d} dia={porDia.get(d)!} hoje={hoje} variasEmpresas={variasEmpresas} />)}
          </details>
        )}
      </div>
    </section>
  )
}
