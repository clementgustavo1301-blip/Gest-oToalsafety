/** Gráficos em SVG do Portal do cliente (sem biblioteca). Todos: dica ao passar o mouse ou com o teclado e "Ver em tabela". */
import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { Legenda, Tabela, type Serie } from './Graficos'

/** Largura real do espaço: o SVG é desenhado em pixels, então o texto não encolhe no celular. */
function useLargura() {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(0)
  useEffect(() => {
    if (!ref.current) return
    const o = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)))
    o.observe(ref.current)
    return () => o.disconnect()
  }, [])
  return [ref, w] as const
}

/** Curva suave que nunca passa dos pontos (cúbica monotônica, Fritsch–Carlson). */
function curva(p: [number, number][]): string {
  if (p.length < 2) return p.length ? `M${p[0][0]},${p[0][1]}` : ''
  const n = p.length
  const d = p.slice(1).map((b, i) => (b[1] - p[i][1]) / (b[0] - p[i][0]))
  const t = p.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2))
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) t[i] = t[i + 1] = 0
    else {
      const h = Math.hypot(t[i] / d[i], t[i + 1] / d[i])
      if (h > 3) {
        t[i] = (3 * t[i]) / h
        t[i + 1] = (3 * t[i + 1]) / h
      }
    }
  }
  return p.slice(1).reduce((s, b, i) => {
    const a = p[i]
    const h = (b[0] - a[0]) / 3
    return `${s}C${a[0] + h},${a[1] + t[i] * h} ${b[0] - h},${b[1] - t[i + 1] * h} ${b[0]},${b[1]}`
  }, `M${p[0][0]},${p[0][1]}`)
}

/** Teto "redondo" do eixo, divisível em 2 partes inteiras. */
function teto(max: number) {
  const passos = [2, 4, 6, 8, 10, 20, 30, 40, 50, 60, 80, 100, 150, 200, 300, 400, 500, 600, 800, 1000]
  return passos.find((x) => x >= max) ?? Math.ceil(max / 1000) * 1000
}

function Balao({ x, y, w, titulo, linhas }: { x: number; y: number; w: number; titulo: string; linhas: { nome: string; valor: number | string; cor?: string }[] }) {
  return (
    <div className="sv-balao" style={{ left: Math.min(Math.max(x, 70), Math.max(70, w - 70)), top: y }}>
      <span>{titulo}</span>
      {linhas.map((l) => (
        <div key={l.nome}>
          {l.cor && <i style={{ background: l.cor }} aria-hidden />}
          <b>{l.valor}</b> {l.nome}
        </div>
      ))}
    </div>
  )
}

/** Escolhe o ponto com as setas do teclado. */
const teclas = (n: number, i: number | null, set: (i: number | null) => void) => (e: KeyboardEvent) => {
  if (e.key === 'Escape') return set(null)
  const passo = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
  if (!passo) return
  e.preventDefault()
  set(Math.min(n - 1, Math.max(0, (i ?? (passo > 0 ? -1 : n)) + passo)))
}

export function Area({ pontos, unidade, cor = '#17966a', altura = 230, escuro = false, coluna = 'Mês' }: {
  pontos: { rotulo: string; valor: number }[]; unidade: string; cor?: string; altura?: number; escuro?: boolean; coluna?: string
}) {
  const [ref, w] = useLargura()
  const [i, setI] = useState<number | null>(null)
  const id = useId()
  const m = { l: 46, r: 26, t: 24, b: 28 }
  const topo = teto(Math.max(1, ...pontos.map((p) => p.valor)))
  const px = (k: number) => m.l + (k * (w - m.l - m.r)) / Math.max(1, pontos.length - 1)
  const py = (v: number) => m.t + (1 - v / topo) * (altura - m.t - m.b)
  const pts = pontos.map((p, k): [number, number] => [px(k), py(p.valor)])
  const linha = curva(pts)
  const base = altura - m.b
  const maior = pontos.reduce((a, p, k) => (p.valor > pontos[a].valor ? k : a), 0)
  const pular = Math.max(1, Math.ceil(pontos.length / Math.max(1, Math.floor((w - m.l) / 52))))
  const mover = (e: PointerEvent) => {
    const r = ref.current!.getBoundingClientRect()
    setI(Math.min(pontos.length - 1, Math.max(0, Math.round(((e.clientX - r.left - m.l) / (w - m.l - m.r)) * (pontos.length - 1)))))
  }
  return (
    <>
      <div
        ref={ref} className={`sv${escuro ? ' sv-escuro' : ''}`} style={{ height: altura }} tabIndex={0} role="img"
        aria-label={`${unidade} por mês: ${pontos.map((p) => `${p.rotulo} ${p.valor}`).join(', ')}`}
        onPointerDown={mover} onPointerMove={mover} onPointerLeave={(e) => e.pointerType === 'mouse' && setI(null)} onBlur={() => setI(null)} onKeyDown={teclas(pontos.length, i, setI)}
      >
        {w > 0 && (
          <svg width={w} height={altura} aria-hidden>
            <defs>
              <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor={cor} stopOpacity={0.28} />
                <stop offset="1" stopColor={cor} stopOpacity={0} />
              </linearGradient>
            </defs>
            {[0, topo / 2, topo].map((v) => (
              <g key={v}>
                <line x1={m.l - 16} x2={w - m.r + 12} y1={py(v)} y2={py(v)} className="sv-grade" />
                <text x={m.l - 24} y={py(v) + 4} textAnchor="end">{v}</text>
              </g>
            ))}
            <path d={`${linha}L${pts.at(-1)![0]},${base}L${pts[0][0]},${base}Z`} fill={`url(#${id})`} />
            <path d={linha} fill="none" stroke={cor} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
            {pontos.map((p, k) =>
              (pontos.length - 1 - k) % pular === 0 ? (
                <text key={p.rotulo} x={px(k)} y={altura - 8} textAnchor="middle">{p.rotulo}</text>
              ) : null,
            )}
            {i === null && (
              <>
                {[...new Set([maior, pontos.length - 1])].map((k) => (
                  <g key={k}>
                    <circle cx={px(k)} cy={py(pontos[k].valor)} r={4.5} fill={cor} className="sv-ponto" />
                    <text x={px(k)} y={py(pontos[k].valor) - 11} className="sv-forte" textAnchor="middle">{pontos[k].valor}</text>
                  </g>
                ))}
              </>
            )}
            {i !== null && (
              <>
                <line x1={px(i)} x2={px(i)} y1={m.t - 6} y2={base} className="sv-mira" />
                <circle cx={px(i)} cy={py(pontos[i].valor)} r={5.5} fill={cor} className="sv-ponto" />
              </>
            )}
          </svg>
        )}
        {i !== null && <Balao x={px(i)} y={py(pontos[i].valor)} w={w} titulo={pontos[i].rotulo} linhas={[{ nome: unidade, valor: pontos[i].valor }]} />}
      </div>
      <Tabela colunas={[coluna, unidade]} linhas={pontos.map((p) => [p.rotulo, p.valor])} />
    </>
  )
}

/** Coluna com topo arredondado e base reta. */
const topoRedondo = (x: number, y: number, w: number, h: number) => {
  const r = Math.min(5, w / 2, h)
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`
}

export function ColunasSvg({ meses, series, altura = 230, fmt = String }: { fmt?: (n: number) => string; meses: { rotulo: string; valores: Record<string, number> }[]; series: Serie[]; altura?: number }) {
  const [ref, w] = useLargura()
  const [i, setI] = useState<number | null>(null)
  const usadas = series.filter((s) => meses.some((m) => m.valores[s.id]))
  const total = (m: (typeof meses)[number]) => usadas.reduce((n, s) => n + (m.valores[s.id] ?? 0), 0)
  const m = { l: 6, r: 6, t: 24, b: 28 }
  const topo = Math.max(1, ...meses.map(total))
  const faixa = (w - m.l - m.r) / Math.max(1, meses.length)
  const lc = Math.min(24, faixa * 0.56)
  const util = altura - m.t - m.b
  const meio = (k: number) => m.l + faixa * (k + 0.5)
  return (
    <>
      <Legenda series={usadas} />
      <div
        ref={ref} className="sv" style={{ height: altura }} tabIndex={0} role="img"
        aria-label={meses.map((x) => `${x.rotulo}: ${usadas.map((s) => `${fmt(x.valores[s.id] ?? 0)} ${s.nome}`).join(', ')}`).join('; ')}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setI(null)} onBlur={() => setI(null)} onKeyDown={teclas(meses.length, i, setI)}
      >
        {w > 0 && (
          <svg width={w} height={altura} aria-hidden>
            <line x1={m.l} x2={w - m.r} y1={altura - m.b} y2={altura - m.b} className="sv-base" />
            {meses.map((x, k) => {
              let y = altura - m.b
              const partes = usadas.filter((s) => x.valores[s.id])
              return (
                <g key={x.rotulo} onPointerEnter={() => setI(k)} onPointerDown={() => setI(k)} opacity={i === null || i === k ? 1 : 0.45}>
                  <rect x={m.l + faixa * k} y={0} width={faixa} height={altura} fill="transparent" />
                  {partes.map((s, n) => {
                    const h = Math.max(2, (x.valores[s.id] / topo) * util - (n ? 2 : 0))
                    y -= h + (n ? 2 : 0)
                    return n === partes.length - 1 ? (
                      <path key={s.id} d={topoRedondo(meio(k) - lc / 2, y, lc, h)} fill={s.cor} />
                    ) : (
                      <rect key={s.id} x={meio(k) - lc / 2} y={y} width={lc} height={h} fill={s.cor} />
                    )
                  })}
                  <text x={meio(k)} y={y - 8} textAnchor="middle" className="sv-forte">{total(x) >= 1000 && fmt(total(x)).length * 7.5 > faixa ? `${Math.round(total(x) / 1000)} mil` : fmt(total(x))}</text>
                  <text x={meio(k)} y={altura - 8} textAnchor="middle">{faixa < 40 ? x.rotulo.slice(0, 3) : x.rotulo}</text>
                </g>
              )
            })}
          </svg>
        )}
        {i !== null && (
          <Balao
            x={meio(i)} y={altura - m.b - (total(meses[i]) / topo) * util - 14} w={w} titulo={meses[i].rotulo}
            linhas={usadas.filter((s) => meses[i].valores[s.id]).map((s) => ({ nome: s.nome, valor: fmt(meses[i].valores[s.id]), cor: s.cor }))}
          />
        )}
      </div>
      <Tabela colunas={['Mês', ...usadas.map((s) => s.nome)]} linhas={meses.map((x) => [x.rotulo, ...usadas.map((s) => fmt(x.valores[s.id] ?? 0))])} />
    </>
  )
}

/** Pedaços de um círculo; `pathLength` deixa a conta em porcentagem. */
function Arcos({ partes, r, traco, destaque, trilha }: { partes: { id: string; valor: number; cor: string }[]; r: number; traco: number; destaque?: string | null; trilha: string }) {
  const total = partes.reduce((n, p) => n + p.valor, 0)
  const vivas = partes.filter((p) => p.valor > 0)
  const folga = vivas.length > 1 ? (3 / (2 * Math.PI * r)) * 100 : 0
  return (
    <g transform="rotate(-90)">
      <circle r={r} fill="none" stroke={trilha} strokeWidth={traco} />
      {vivas.map((p, k) => {
        const fatia = (p.valor / total) * 100
        const inicio = (vivas.slice(0, k).reduce((n, x) => n + x.valor, 0) / total) * 100
        return (
          <circle
            key={p.id} r={r} fill="none" stroke={p.cor} strokeWidth={destaque === p.id ? traco + 4 : traco} pathLength={100}
            strokeDasharray={vivas.length > 1 ? `${Math.max(0.5, fatia - folga)} 100` : undefined} strokeDashoffset={-(inicio + folga / 2)} opacity={!destaque || destaque === p.id ? 1 : 0.35}
          />
        )
      })}
    </g>
  )
}

export function Rosca({ partes, rotuloCentro, coluna }: { partes: { id: string; nome: string; valor: number; cor: string }[]; rotuloCentro: string; coluna: string }) {
  const [sel, setSel] = useState<string | null>(null)
  const total = partes.reduce((n, p) => n + p.valor, 0)
  const atual = partes.find((p) => p.id === sel)
  if (!total) return <p className="vazio">Nada no período.</p>
  return (
    <>
      <div className="sv-rosca">
        <svg viewBox="-82 -82 164 164" role="img" aria-label={partes.map((p) => `${p.nome}: ${p.valor}`).join(', ')}>
          <Arcos partes={partes} r={64} traco={20} destaque={sel} trilha="transparent" />
          <text y={2} textAnchor="middle" className="sv-centro">{atual ? atual.valor : total}</text>
          <text y={22} textAnchor="middle" className="sv-centro-nota">{atual ? atual.nome.toLowerCase() : rotuloCentro}</text>
        </svg>
        <ul>
          {partes.filter((p) => p.valor).map((p) => (
            <li
              key={p.id} tabIndex={0} className={sel === p.id ? 'sel' : undefined}
              onPointerEnter={() => setSel(p.id)} onPointerLeave={(e) => e.pointerType === 'mouse' && setSel(null)} onFocus={() => setSel(p.id)} onBlur={() => setSel(null)}
            >
              <i style={{ background: p.cor }} aria-hidden />
              <span>{p.nome}</span>
              <b>{p.valor}</b>
              <small>{Math.round((p.valor / total) * 100)}%</small>
            </li>
          ))}
        </ul>
      </div>
      <Tabela colunas={[coluna, 'Quantidade']} linhas={partes.map((p) => [p.nome, p.valor])} />
    </>
  )
}

export function Anel({ partes, centro, nota, tamanho = 92, traco = 9, trilha = '#eef3f0' }: {
  partes: { id: string; nome: string; valor: number; cor: string }[]; centro: string; nota?: string; tamanho?: number; traco?: number; trilha?: string
}) {
  const r = tamanho / 2 - traco / 2 - 2
  return (
    <svg
      className="sv-anel" width={tamanho} height={tamanho} viewBox={`${-tamanho / 2} ${-tamanho / 2} ${tamanho} ${tamanho}`} role="img"
      aria-label={partes.filter((p) => p.valor).map((p) => `${p.valor} ${p.nome}`).join(', ')}
    >
      <Arcos partes={partes} r={r} traco={traco} trilha={trilha} />
      <text y={nota ? 2 : tamanho * 0.07} textAnchor="middle" style={{ fontSize: tamanho * 0.22, fontWeight: 600 }}>{centro}</text>
      {nota && <text y={tamanho * 0.15} textAnchor="middle" style={{ fontSize: Math.max(11, tamanho * 0.085) }} className="sv-nota">{nota}</text>}
    </svg>
  )
}

const ICONES: Record<string, ReactNode> = {
  geral: <><path d="M4 11 12 4l8 7" /><path d="M6 9.5V20h12V9.5" /></>,
  treino: <><circle cx="12" cy="6.5" r="2.8" /><path d="M4 20v-4.5c0-2.2 1.8-4 4-4h8c2.2 0 4 1.8 4 4V20" /><path d="M9 20v-4M15 20v-4" /></>,
  aso: <><path d="M7 3h7l4 4v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" /><path d="M14 3v4h4M9 14l2 2 4-4.5" /></>,
  escudo: <><path d="M12 3l7.5 2.8v5.4c0 4.6-3 8-7.5 9.8-4.5-1.8-7.5-5.2-7.5-9.8V5.8L12 3Z" /><path d="M8.8 12l2.3 2.3 4.2-4.6" /></>,
  custo: <><circle cx="12" cy="12" r="8.5" /><path d="M14.8 9.2c-.5-.9-1.5-1.4-2.8-1.4-1.7 0-2.8.8-2.8 2s1.1 1.8 2.8 2.1c1.7.3 2.9.9 2.9 2.2s-1.2 2.1-2.9 2.1c-1.4 0-2.5-.5-3-1.5M12 6.2v11.6" /></>,
  ajuda: <><circle cx="12" cy="12" r="8.5" /><path d="M9.6 9.6c.2-1.3 1.2-2.1 2.5-2.1 1.4 0 2.5.9 2.5 2.2 0 1.9-2.5 2-2.5 4M12 16.6v.1" /></>,
  agenda: <><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
}
export const Icone = ({ nome }: { nome: keyof typeof ICONES }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {ICONES[nome]}
  </svg>
)
