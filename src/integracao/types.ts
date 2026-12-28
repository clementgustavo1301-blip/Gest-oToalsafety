// Formato de integrador/out/dados.json (gerado por parse_documentos.py)

export interface Empresa {
  razao_social: string
  /** unidade/filial descrita no documento (Vida Care) */
  unidade?: string
  /** código da empresa no SGG escolhido pelo usuário (vários cadastros podem ter o mesmo CNPJ) */
  id_sgg?: string
  /** empresas contratantes citadas no PGR (onde a contratada presta serviço) */
  contratantes?: Contratante[]
  grau_risco: string
  cnpj: string
  cnae: string
  atividade: string
  pgr_inicio: string // dd/mm/aaaa
  pgr_validade: string
  pcmso_inicio?: string
  pcmso_validade?: string
}

export interface Contratante {
  razao_social: string
  cnpj: string
}

export interface Ambiente {
  nome: string
  descricao: string
}

export interface Risco {
  tipo: string // Acidente | Ergonômico | Físico | Químico | Biológico
  agente: string
  exposicao: string | null
  perigos: string | null
  metodologia: string | null
  tipo_avaliacao: 'Qualitativa' | 'Quantitativa'
  tolerancia: string | null
  encontrado: string | null
  medidas: string | null
  danos: string | null
  probabilidade: string | null
  probabilidade_n: number | null
  severidade: string | null
  severidade_n: number | null
  nivel_risco: string | null
  estimativa: string | null
  observacoes: string | null
}

export interface Exame {
  exame: string
  codigo_esocial: string
  admissional: boolean
  demissional: boolean
  retorno: boolean
  mudanca_risco: boolean
  periodico: boolean
  periodicidade_meses: number | null
  observacoes: string | null
}

export interface Cargo {
  cargo: string
  cbo: string
  /** GHE/GHER de origem (formatos Vida Care e GHER) */
  ghe?: string
  ambientes: string[]
  ambiente_principal: string | null
  atividades: string | null
  jornada: string | null
  iqct?: string | null
  metodologia_erg?: string | null
  recomendacoes: string | null
  riscos: Risco[]
  epis: string[]
  exames: Exame[]
  /** cargo só no PCMSO (Sistema ESO) */
  so_no_pcmso?: boolean
  divergencia_riscos_pgr_pcmso?: { so_pgr: string[]; so_pcmso: string[] }
}

export interface Dados {
  /** fornecedor/formato detectado do PDF: "Sistema ESO" | "Vida Care" | "GHER" */
  formato?: string
  /** PGR emitido pela própria Ecosafety (CNPJ/e-mail no cabeçalho); undefined = lido antes desta checagem */
  emissor_ecosafety?: boolean
  empresa: Empresa
  ambientes: Ambiente[]
  cargos: Cargo[]
  /** avisos da leitura (inconsistências entre PGR e PCMSO etc.) */
  avisos?: string[]
}

// ---- SGG (respostas GET) ----
export interface SggSetor {
  id_setor: string
  id_empresa: string
  setor: string
  situacao: string
  descricao_ambiente?: string
}

export interface SggCargo {
  id_cargo: string
  id_empresa: string
  CBO: string
  cargo: string
  funcao: string
  descricao_atividades?: string
  id_setor: string // "2995, 3069"
  setor: string // "COMERCIAL, EXPEDIÇÃO"
}

export interface SggAvaliacao {
  id_avaliacao_de_riscos: string
  setor: string
  cargos: string[]
  data: string
  data_validade: string
}

export interface SggRecomendacao {
  id_recomendacao_de_exame: string
  id_setor: string
  setor: string
  id_cargo: string
  cargo: string
  exame: string
  /** meses (1 a 12; maior quando ajustado pela tela do SGG) */
  periodicidade?: string
}

export interface SggFuncionario {
  id_funcionario: string
  id_empresa: string
  CPF: string
  nome: string
  sexo?: string
  id_cargo?: string
  cargo?: string
  CBO?: string
  id_setor?: string | number
  setor?: string
  situacao?: string
}

/** GET /exames-realizados/ (aba ASO) */
export interface SggExame {
  id_exames_lancados: string
  id_empresa: string
  id_funcionario: string
  nome_funcionario: string
  data_exames_lancados: string
  tipo_exame: string
  exame: string
  /** '0' = exame clínico */
  codigo_exame?: string
  /** CRM no formato 00000-UF */
  medico?: string
  procRealizado?: string
  resultado_atestado?: string
  data_atestado?: string
}

/** GET /solicitacoes-exames/ (aba ASO) */
export interface SggSolicitacao {
  id_solicitacao: string
  id_empresa: string
  id_funcionario: string
  data_solicitacao_de_exame: string
  tipo_exame: string
  situacao: string
  exames_detalhados?: { nome: string; codigo: string }[]
}

/** Uma página da "Ficha de registro dos empregados" (pdf/ficha.ts). Datas em dd/mm/aaaa. */
export interface FichaFuncionario {
  pagina: number
  numero_ficha?: string
  empresa: string
  empresa_cnpj: string
  nome: string
  /** só dígitos */
  cpf: string
  ctps?: string
  /** PIS/NIT, só dígitos */
  nit?: string
  /** matrícula eSocial */
  matricula?: string
  data_admissao?: string
  data_nascimento?: string
  naturalidade?: string
  funcao: string
  cbo: string
  nome_mae?: string
  nome_pai?: string
  estado_civil?: string
  logradouro?: string
  numero?: string
  bairro?: string
  cidade?: string
  cep?: string
  data_rescisao?: string
  /** só no modelo "REGISTRO DE EMPREGADO" (a ficha antiga não traz) */
  sexo?: 'M' | 'F'
  /** setor do sistema de RH da empresa (ex.: "001 - Matriz") — só referência; o setor do SGG vem do cargo */
  setor_ficha?: string
  /** problemas de leitura (OCR): CPF/datas que não conferem — a linha fica bloqueada para conferir */
  alertas?: string[]
  /** como o texto foi obtido */
  origem?: 'texto' | 'ocr'
}

export interface SggEmpresa {
  id_empresa: string
  nome: string
  fantasia?: string
  CNPJ: string
  cidade?: string
  estado?: string
  /** código da matriz quando o cadastro é filial */
  id_matriz?: number | string | null
  situacao?: string
}
