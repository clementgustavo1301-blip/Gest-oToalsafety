import { useEffect, useState } from 'react'

/** Tipo do exame no modelo_exames_complementares.xls (Normal = nenhuma das três colunas marcada). */
export type TipoExame = 'Normal' | 'Audiometria' | 'Acuidade' | 'Laboratório'

/** Configurações editáveis na UI (persistidas no navegador). */
export interface Config {
  /** principal = cargo só no ambiente principal do PGR; todos = todos os ambientes listados */
  escopoSetor: 'principal' | 'todos'
  /** Agente do PGR -> nome/código do agente no SGG (vazio = mesmo nome) */
  mapAgente: Record<string, string>
  /** Exame do PCMSO -> exame no SGG (nome, código, TUSS, CBHPM ou "Clínico") */
  mapExame: Record<string, string>
  /** Exame do PCMSO -> tipo escolhido na etapa 6; sem valor = tipo sugerido pelo nome */
  tipoExame: Record<string, TipoExame>
  /** Agente -> Código eSocial (Tabela 24) para o modelo_riscos.xls */
  esocialAgente: Record<string, string>
  /** CNPJ -> código da empresa no SGG escolhido (o SGG permite vários cadastros com o mesmo CNPJ) */
  empresaVinculada: Record<string, string>
  /** setor (nome do PGR) -> local do ambiente p/ cadastro (localAmb 1/2/3 + estabelecimento terceiro) */
  localSetor: Record<string, LocalSetor>
  /** agente -> textos do catálogo (modelo_riscos.xls) editados na etapa 4 (Riscos); vazio = texto do PGR */
  textoAgente: Record<string, TextoAgente>
  /** agente -> {coluna do modelo_riscos.xls: valor} editado na etapa 4 (Riscos); vazio = valor gerado do PGR */
  modeloAgente: Record<string, Record<string, string>>
  /** etapa Funcionários — escolhas por CPF (só dígitos): sexo, cargo e setor do SGG; vazio = sugestão */
  funcSexo: Record<string, 'M' | 'F'>
  funcCargo: Record<string, string>
  funcSetor: Record<string, string>
  /** padrão aplicado apenas aos riscos que vêm sem Nível nem Probabilidade/Severidade no PDF */
  nivelPadrao: NivelPadraoConfig
}

export interface NivelPadraoConfig {
  /** versão do padrão salvo no localStorage (2 = sempre ECOSAFETY Possível × Moderado) */
  v?: number
  /** 'documento' = só usa o que veio no PDF; 'matriz' = Matriz ECOSAFETY (PADRÃO); 'nivel' = texto em Nível do Risco */
  modo: 'documento' | 'matriz' | 'nivel'
  probabilidade: string
  severidade: string
  nivel: string
}

export interface TextoAgente {
  descricao?: string
  sugestao?: string
  riscos?: string
}

/** localAmb do SGG: 1 próprio empregador; 2 estabelecimento de terceiros; 3 serviço em instalações de terceiros */
export interface LocalSetor {
  local: 1 | 2 | 3
  razao?: string
  cnpj?: string
}

export const CONFIG_PADRAO: Config = {
  escopoSetor: 'principal',
  mapAgente: {},
  mapExame: {
    'Avaliação Clínica Ocupacional': 'Clínico',
    'EXAME CLÍNICO': 'Clínico',
    'EXAME CLÍNICO REALIZADO PELO MÉDICO EXAMINADOR': 'Clínico',
  },
  tipoExame: {},
  esocialAgente: {},
  empresaVinculada: {},
  localSetor: {},
  textoAgente: {},
  modeloAgente: {},
  funcSexo: {},
  funcCargo: {},
  funcSetor: {},
  nivelPadrao: {
    v: 2,
    modo: 'matriz',
    probabilidade: 'Possível',
    severidade: 'Moderado',
    nivel: '',
  },
}

const CHAVE = 'ipaplus.config.v1'

function ler(): Config {
  try {
    const raw = localStorage.getItem(CHAVE)
    if (raw) {
      const salvo = JSON.parse(raw) as Partial<Config>
      const np = salvo.nivelPadrao
      const migrarNivel = !np || (np.v !== 2 && np.modo === 'documento' && !np.nivel?.trim())
      return {
        ...CONFIG_PADRAO,
        ...salvo,
        mapExame: { ...CONFIG_PADRAO.mapExame, ...salvo.mapExame },
        nivelPadrao: migrarNivel ? CONFIG_PADRAO.nivelPadrao : { ...CONFIG_PADRAO.nivelPadrao, ...np, v: 2 },
      }
    }
  } catch {
    /* storage indisponível */
  }
  return CONFIG_PADRAO
}

export function useConfig() {
  const [config, setConfig] = useState<Config>(ler)
  useEffect(() => {
    try {
      localStorage.setItem(CHAVE, JSON.stringify(config))
    } catch {
      /* ignora */
    }
  }, [config])
  return [config, setConfig] as const
}

/** valor mapeado ou o próprio original */
export const mapear = (m: Record<string, string>, k: string | null | undefined) => (k ? m[k]?.trim() || k : '')
