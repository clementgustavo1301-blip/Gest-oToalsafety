/**
 * Tela "Novidades do sistema" (/novidades): o que mudou em cada versão, com busca e filtros.
 * Abre ao clicar na versão no rodapé do menu. Os dados vêm de src/novidades/changelog.json. Ver docs/versoes.md.
 */
import { Search, Sparkles, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { areasDe, changelog, dataBr, filtrar, FILTRO_VAZIO, NAO_LANCADO, TIPOS, todasVersoes, type Filtro, type Tipo } from './changelog'
import './novidades.css'

const VERSAO_ATUAL = import.meta.env.VITE_APP_VERSION as string

/** Texto com `código` entre crases. */
function Texto({ t }: { t: string }) {
  return <>{t.split('`').map((p, n) => (n % 2 ? <code key={n}>{p}</code> : p))}</>
}

export default function NovidadesPage() {
  const [f, setF] = useState<Filtro>(FILTRO_VAZIO)
  const versoes = useMemo(() => todasVersoes(changelog), [])
  const areas = useMemo(() => areasDe(changelog), [])
  const lista = useMemo(() => filtrar(changelog, f), [f])
  const total = lista.reduce((s, v) => s + v.itens.length, 0)
  const filtrando = f.busca || f.tipos.length || f.area || f.versao
  // quantos itens de cada tipo com os outros filtros (para o número no botão do tipo)
  const porTipo = useMemo(() => {
    const itens = filtrar(changelog, { ...f, tipos: [] }).flatMap((v) => v.itens)
    return (t: Tipo) => itens.filter((i) => i.tipo === t).length
  }, [f])
  const alternarTipo = (t: Tipo) =>
    setF((a) => ({ ...a, tipos: a.tipos.includes(t) ? a.tipos.filter((x) => x !== t) : [...a.tipos, t] }))

  return (
    <div className="novidades-tela">
      <header>
        <h1 className="text-h1">
          <Sparkles size={20} /> Novidades do sistema
        </h1>
        <p className="text-subtitle">
          O que mudou em cada versão. Você está na versão <strong>{VERSAO_ATUAL}</strong>.
        </p>
      </header>

      <div className="card nov-filtros">
        <label className="nov-busca">
          <Search size={15} />
          <input
            placeholder="Buscar (ex.: portal, ASO, relatório)"
            value={f.busca}
            onChange={(e) => setF({ ...f, busca: e.target.value })}
          />
        </label>
        <select className="nov-sel" value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })} aria-label="Área">
          <option value="">Todas as áreas</option>
          {areas.map((a) => (
            <option key={a}>{a}</option>
          ))}
        </select>
        <select className="nov-sel" value={f.versao} onChange={(e) => setF({ ...f, versao: e.target.value })} aria-label="Versão">
          <option value="">Todas as versões</option>
          {versoes.map((v) => (
            <option key={v.versao} value={v.versao}>
              {v.versao === NAO_LANCADO ? 'Ainda não lançado' : `Versão ${v.versao}`}
            </option>
          ))}
        </select>
        <div className="nov-tipos">
          {(Object.keys(TIPOS) as Tipo[])
            .filter((t) => porTipo(t) || f.tipos.includes(t))
            .map((t) => (
              <button
                key={t}
                type="button"
                className={`nov-tipo t-${t} ${f.tipos.includes(t) ? 'ativo' : ''}`}
                aria-pressed={f.tipos.includes(t)}
                onClick={() => alternarTipo(t)}
              >
                {TIPOS[t]} <span>{porTipo(t)}</span>
              </button>
            ))}
        </div>
        {filtrando ? (
          <button type="button" className="nov-limpar" onClick={() => setF(FILTRO_VAZIO)}>
            <X size={14} /> Limpar filtros
          </button>
        ) : null}
      </div>

      {filtrando ? (
        <p className="nov-conta">
          {total} {total === 1 ? 'item encontrado' : 'itens encontrados'}
        </p>
      ) : null}

      {lista.length === 0 && <p className="nov-vazio">Nada encontrado com esses filtros.</p>}

      {lista.map((v) => (
        <section key={v.versao} className="card nov-versao">
          <header>
            <h2>{v.versao === NAO_LANCADO ? 'Ainda não lançado' : `Versão ${v.versao}`}</h2>
            {v.data && <span className="nov-data">{dataBr(v.data)}</span>}
            {v.versao === VERSAO_ATUAL && <span className="nov-atual">sua versão</span>}
          </header>
          {v.resumo && !filtrando && <p className="nov-resumo">{v.resumo}</p>}
          <ul>
            {v.itens.map((i, n) => (
              <li key={n}>
                <div className="nov-marcas">
                  <span className={`nov-tipo t-${i.tipo}`}>{TIPOS[i.tipo]}</span>
                  <button type="button" className="nov-area" title="Ver só esta área" onClick={() => setF({ ...f, area: i.area })}>
                    {i.area}
                  </button>
                </div>
                <p>
                  {i.titulo && <strong>{i.titulo}: </strong>}
                  <Texto t={i.texto} />
                </p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
