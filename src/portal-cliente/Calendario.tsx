/** Agenda do cliente: lista por dia (principal) e mês pequeno ao lado; no celular, o mês vira uma faixa de dias. */
import { useEffect, useRef, useState } from 'react'
import { corTipo, dataBr, deIso, hojeIso, plural, somarDias, TIPOS_AGENDA, type ItemAgenda, type Mes } from './regras'
import './agenda.css'

const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const maiuscula = (s: string) => s.replace(/^./, (c) => c.toUpperCase())

function nomeDia(d: string, hoje: string): [string, string] {
  const longo = deIso(d).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })
  const semana = deIso(d).toLocaleDateString('pt-BR', { weekday: 'long' })
  if (d === hoje) return ['Hoje', `${semana}, ${longo}`]
  if (d === somarDias(hoje, 1)) return ['Amanhã', `${semana}, ${longo}`]
  return [maiuscula(semana), longo]
}

function Item({ i, hoje }: { i: ItemAgenda; hoje: string }) {
  const passou = !i.feito && i.data < hoje
  return (
    <li className={`ag-item${i.feito ? ' feito' : ''}`} style={{ borderLeftColor: corTipo(i.tipos[0]) }}>
      <time>{i.hora || <span aria-label="sem hora marcada">—</span>}</time>
      <div>
        <b>{i.nome ? `${i.titulo.split(' · ')[0]} · ${i.nome}` : i.titulo}</b>
        <span className="ag-linha">{[i.empresa, i.extra].filter(Boolean).join(' · ')}</span>
        <span className="ag-marcas">
          {i.tipos.map((t) => (
            <span key={t} className="ag-tipo">
              <i style={{ background: corTipo(t) }} aria-hidden />
              {t}
            </span>
          ))}
          <span className={`ag-sit${i.feito ? ' ok' : passou ? ' espera' : ''}`}>{i.feito && '✓ '}{i.situacao}</span>
        </span>
      </div>
    </li>
  )
}

export function Calendario({ mes, itens, buscando, onMudar }: { mes: Mes; itens: ItemAgenda[]; buscando: boolean; onMudar: (desloc: number) => void }) {
  const hoje = hojeIso()
  const [tipo, setTipo] = useState('')
  /** meses em que o usuário pediu para ver os dias que já passaram */
  const [comPassados, setComPassados] = useState<string | null>(null)
  const [alvo, setAlvo] = useState<{ dia: string } | null>(null)
  const lista = useRef<HTMLDivElement>(null)
  const faixa = useRef<HTMLDivElement>(null)

  const doMes = itens.filter((i) => i.data >= mes.de && i.data <= mes.ate)
  const tipos = TIPOS_AGENDA.filter((t) => doMes.some((i) => i.tipos.includes(t)))
  const ativo = tipos.some((t) => t === tipo) ? tipo : ''
  const filtrados = doMes.filter((i) => !ativo || i.tipos.includes(ativo))
  const porDia = new Map<string, ItemAgenda[]>()
  for (const i of [...filtrados].sort((a, b) => `${a.data}${a.hora || '99'}`.localeCompare(`${b.data}${b.hora || '99'}`)))
    porDia.set(i.data, [...(porDia.get(i.data) ?? []), i])

  const atual = hoje >= mes.de && hoje <= mes.ate
  const mostrarTudo = !atual || comPassados === mes.chave
  const dias = [...porDia.keys()].filter((d) => mostrarTudo || d >= hoje)
  const antes = [...porDia].filter(([d]) => d < hoje).reduce((n, [, l]) => n + l.length, 0)
  const proximo = itens
    .filter((i) => i.exame && !i.feito && i.data >= hoje)
    .sort((a, b) => `${a.data}${a.hora}`.localeCompare(`${b.data}${b.hora}`))[0]

  // rola até o dia tocado (depois de abrir os dias passados, se for o caso)
  useEffect(() => {
    if (!alvo) return
    const calmo = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    lista.current?.querySelector(`[data-dia="${alvo.dia}"]`)?.scrollIntoView({ behavior: calmo ? 'auto' : 'smooth', block: 'start' })
  }, [alvo])
  // no celular, a faixa já abre no dia de hoje (só rola a faixa, não a página)
  useEffect(() => {
    const f = faixa.current
    const d = f?.querySelector<HTMLElement>('.hoje')
    if (f) f.scrollLeft = d ? d.offsetLeft - f.clientWidth / 2 + d.clientWidth / 2 : 0
  }, [mes.chave])

  const irPara = (d: string) => {
    if (atual && d < hoje) setComPassados(mes.chave)
    setAlvo({ dia: d })
  }
  const vazios = deIso(mes.de).getDay()
  const total = deIso(mes.ate).getDate()

  return (
    <div className="ag">
      <aside className="ag-lado">
        <section className="vg-bloco ag-mes">
          <div className="ag-topo">
            <button aria-label="Mês anterior" onClick={() => onMudar(-1)}>‹</button>
            <h3>{maiuscula(deIso(mes.de).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }))}</h3>
            <button aria-label="Próximo mês" onClick={() => onMudar(1)}>›</button>
          </div>
          <div className="ag-dias" ref={faixa}>
            {SEMANA.map((s) => <span key={s} className="ag-sem" aria-hidden>{s[0].toUpperCase()}</span>)}
            {Array.from({ length: vazios }, (_, k) => <span key={k} className="ag-vazio" aria-hidden />)}
            {Array.from({ length: total }, (_, k) => {
              const d = somarDias(mes.de, k)
              const l = porDia.get(d) ?? []
              const cores = [...new Set(l.map((i) => corTipo(i.tipos[0])))].slice(0, 3)
              return (
                <button
                  key={d} className={`${d === hoje ? 'hoje' : ''}${d < hoje ? ' foi' : ''}`} disabled={!l.length} onClick={() => irPara(d)}
                  aria-label={`${dataBr(d)}: ${l.length ? plural(l.length, 'agendamento', 'agendamentos') : 'nada marcado'}`}
                >
                  <small aria-hidden>{SEMANA[deIso(d).getDay()]}</small>
                  <b>{k + 1}</b>
                  <span aria-hidden>{cores.map((c) => <i key={c} style={{ background: c }} />)}</span>
                </button>
              )
            })}
          </div>
          <p className="ag-resumo">
            {plural(doMes.filter((i) => !i.exame).length, 'visita ou treinamento', 'visitas e treinamentos')} ·{' '}
            {plural(new Set(doMes.filter((i) => i.exame).map((i) => i.pessoa)).size, 'pessoa com exame', 'pessoas com exame')}
          </p>
        </section>
        {proximo && (
          <section className="ag-proximo">
            <span>Próximo exame</span>
            <b>{proximo.nome}</b>
            <span>{nomeDia(proximo.data, hoje)[0]}, {dataBr(proximo.data).slice(0, 5)}{proximo.hora && ` às ${proximo.hora}`}</span>
          </section>
        )}
      </aside>

      <section className="vg-bloco ag-lista" ref={lista}>
        {tipos.length > 1 && (
          <div className="pt-chips" role="group" aria-label="Tipo">
            {['', ...tipos].map((t) => (
              <button key={t} aria-pressed={ativo === t} onClick={() => setTipo(t)}>
                {t && <i style={{ background: corTipo(t) }} aria-hidden />}
                {t || 'Tudo'}
              </button>
            ))}
          </div>
        )}
        {atual && antes > 0 && (
          <button className="ag-antes" onClick={() => setComPassados(mostrarTudo ? null : mes.chave)}>
            {mostrarTudo ? 'Esconder o que já passou' : `Ver o que já passou (${antes})`}
          </button>
        )}
        {dias.map((d) => {
          const [a, b] = nomeDia(d, hoje)
          return (
            <div key={d} data-dia={d} className={`ag-dia${d === hoje ? ' hoje' : ''}`}>
              <h4>{a} <span>{b}</span></h4>
              <ul>{porDia.get(d)!.map((i) => <Item key={i.id} i={i} hoje={hoje} />)}</ul>
            </div>
          )
        })}
        {!dias.length && (
          <p className="vazio">{buscando ? 'Buscando…' : atual && antes ? 'Nada mais marcado neste mês.' : 'Nada marcado neste mês.'}</p>
        )}
        <button className="ag-seguinte" onClick={() => { onMudar(1); window.scrollTo({ top: 0 }) }}>
          Ver {deIso(somarDias(mes.ate, 1)).toLocaleDateString('pt-BR', { month: 'long' })} ›
        </button>
      </section>
    </div>
  )
}
