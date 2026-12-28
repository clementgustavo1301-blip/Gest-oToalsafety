import { useMemo, useState } from 'react'
import { useDados, useSggEmpresa } from './api/queries'
import { AjudaEscopo } from './components/AjudaEscopo'
import { Card, Carregando } from './components/ui'
import { EtapaAso } from './etapas/EtapaAso'
import { EtapaAvaliacoes } from './etapas/EtapaAvaliacoes'
import { EtapaCargos } from './etapas/EtapaCargos'
import { EtapaCatalogos } from './etapas/EtapaCatalogos'
import { EtapaDocumentos } from './etapas/EtapaDocumentos'
import { EtapaFuncionarios } from './etapas/EtapaFuncionarios'
import { EtapaLog } from './etapas/EtapaLog'
import { EtapaRecomendacoes } from './etapas/EtapaRecomendacoes'
import { EtapaSetores } from './etapas/EtapaSetores'
import { CONFIG_PADRAO, useConfig } from './lib/config'

const ETAPAS = [
  { id: 'docs', nome: 'Documentos' },
  { id: 'setores', nome: 'Setores' },
  { id: 'cargos', nome: 'Cargos' },
  { id: 'funcionarios', nome: 'Funcionários' },
  { id: 'riscos', nome: 'Riscos (modelo)' },
  { id: 'avaliacoes', nome: 'Avaliação de riscos' },
  { id: 'exames', nome: 'Exames (modelo)' },
  { id: 'recomendacoes', nome: 'Recomendação de exames' },
  { id: 'aso', nome: 'ASO' },
  { id: 'log', nome: 'Log' },
] as const
type EtapaId = (typeof ETAPAS)[number]['id']

/** Aba Integração: PGR/PCMSO → SGG (porte do IpaPlus). O layout e o menu do sistema ficam em volta. */
export default function IntegracaoApp() {
  const [etapa, setEtapa] = useState<EtapaId>('docs')
  const [config, setConfig] = useConfig()
  const dados = useDados()
  const d0 = dados.data ?? undefined
  const cnpj = d0?.empresa.cnpj
  const empresasSgg = useSggEmpresa(cnpj)
  const lista = empresasSgg.data ?? []
  const salvo = cnpj ? config.empresaVinculada[cnpj] : undefined
  // vínculo: o escolhido pelo usuário; se só existe 1 cadastro com o CNPJ, ele mesmo
  const idSgg = lista.find((e) => e.id_empresa === salvo)?.id_empresa ?? (lista.length === 1 ? lista[0].id_empresa : undefined)
  const d = useMemo(() => (d0 && idSgg ? { ...d0, empresa: { ...d0.empresa, id_sgg: idSgg } } : d0), [d0, idSgg])
  const empSgg = lista.find((e) => e.id_empresa === idSgg)
  const vincular = (id: string) =>
    cnpj && setConfig((c) => ({ ...c, empresaVinculada: { ...c.empresaVinculada, [cnpj]: id } }))
  const [ajudaEscopo, setAjudaEscopo] = useState(false)

  // Funcionários e ASO usam os próprios PDFs, não dependem do PGR carregado
  const precisaDados = etapa !== 'docs' && etapa !== 'log' && etapa !== 'funcionarios' && etapa !== 'aso'
  const precisaSgg = ['setores', 'cargos', 'avaliacoes', 'recomendacoes'].includes(etapa)
  const semVinculo = precisaSgg && !!d && !idSgg

  return (
    <div className="app">
      <header className="topo">
        <div className="marca">
          <div>
            <b>INTEGRAÇÃO</b>
            <span>PGR · PCMSO → SGG</span>
          </div>
        </div>
        {d && (
          <div className="empresa-topo">
            <b>{d.empresa.razao_social}</b>
            <span>
              {d.empresa.cnpj}
              {empSgg && ` · SGG #${empSgg.id_empresa}${empSgg.fantasia ? ` (${empSgg.fantasia})` : ''}`}
            </span>
          </div>
        )}
      </header>

      <div className="corpo">
        <nav className="etapas" aria-label="Etapas">
          <span className="etapas-rotulo">Etapas</span>
          {ETAPAS.map((e, i) => (
            <button
              key={e.id}
              className={`${etapa === e.id ? 'ativa' : ''}${e.id === 'log' ? ' etapa-log' : ''}`}
              aria-current={etapa === e.id ? 'step' : undefined}
              onClick={() => {
                setEtapa(e.id)
                document.querySelector('.integracao')?.scrollIntoView({ block: 'start' })
              }}
            >
              <span className="num">{e.id === 'log' ? '≡' : i + 1}</span>
              {e.nome}
            </button>
          ))}
          <div className="config-lateral">
            <h4 className="titulo-ajuda">
              Setores do cargo
              <button
                type="button"
                className="btn-ajuda"
                aria-label="O que é isso?"
                aria-haspopup="dialog"
                title="O que é isso?"
                onClick={() => setAjudaEscopo(true)}
              >
                ?
              </button>
            </h4>
            <label className="check">
              <input
                type="radio"
                checked={config.escopoSetor === 'principal'}
                onChange={() => setConfig((c) => ({ ...c, escopoSetor: 'principal' }))}
              />
              Só ambiente principal
            </label>
            <label className="check">
              <input
                type="radio"
                checked={config.escopoSetor === 'todos'}
                onChange={() => setConfig((c) => ({ ...c, escopoSetor: 'todos' }))}
              />
              Todos os ambientes do PGR
            </label>
            <AjudaEscopo
              aberto={ajudaEscopo}
              onFechar={() => setAjudaEscopo(false)}
              escopo={config.escopoSetor}
              onEscolher={(e) => setConfig((c) => ({ ...c, escopoSetor: e }))}
              dados={d}
            />
            <p className="muted pequeno">Nada é gravado sem revisão e confirmação.</p>
          </div>
        </nav>

        <main className="conteudo">
          {etapa === 'docs' && <EtapaDocumentos
              dados={d}
              empresas={empresasSgg}
              idSgg={idSgg}
              onVincular={vincular}
              onLimpo={() =>
                setConfig((c) => ({ ...CONFIG_PADRAO, escopoSetor: c.escopoSetor }))
              }
            />}
          {etapa === 'log' && <EtapaLog />}
          {/* sempre montada: trocar de etapa não perde os PDFs nem interrompe o envio */}
          <div className="etapa-viva" hidden={etapa !== 'aso'}>
            <EtapaAso />
          </div>
          {etapa === 'funcionarios' && <EtapaFuncionarios dados={d} config={config} setConfig={setConfig} />}
          {precisaDados && dados.isPending && <Carregando />}
          {precisaDados && (dados.isError || (dados.isSuccess && !d)) && (
            <Card titulo="Nenhum documento carregado">
              <p className="muted">Envie o PGR e o PCMSO na etapa 1 para montar esta tela.</p>
              <div className="acao">
                <button className="btn btn-primary" onClick={() => setEtapa('docs')}>
                  Ir para Documentos
                </button>
              </div>
            </Card>
          )}
          {semVinculo && (
            <Card titulo="Escolha o cadastro da empresa no SGG">
              {empresasSgg.isPending ? (
                <Carregando texto="Procurando cadastros com este CNPJ no SGG…" linhas={2} />
              ) : (
                <>
                  <p className="muted">
                    {lista.length
                      ? `Há ${lista.length} cadastros no SGG com o CNPJ ${cnpj}. Escolha em qual deles cadastrar, na etapa Documentos.`
                      : `Nenhum cadastro no SGG com o CNPJ ${cnpj}. Cadastre a empresa no SGG primeiro.`}
                  </p>
                  <div className="acao">
                    <button className="btn btn-primary" onClick={() => setEtapa('docs')}>
                      Ir para Documentos
                    </button>
                  </div>
                </>
              )}
            </Card>
          )}
          {precisaDados && d && !semVinculo && (
            <>
              {etapa === 'setores' && <EtapaSetores dados={d} config={config} setConfig={setConfig} />}
              {etapa === 'cargos' && <EtapaCargos dados={d} config={config} />}
              {etapa === 'riscos' && <EtapaCatalogos parte="riscos" dados={d} config={config} setConfig={setConfig} />}
              {etapa === 'exames' && <EtapaCatalogos parte="exames" dados={d} config={config} setConfig={setConfig} />}
              {etapa === 'avaliacoes' && <EtapaAvaliacoes dados={d} config={config} setConfig={setConfig} />}
              {etapa === 'recomendacoes' && <EtapaRecomendacoes dados={d} config={config} />}
            </>
          )}
        </main>
      </div>
    </div>
  )
}
