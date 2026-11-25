/**
 * Plano de cadastro de funcionários (POST /funcionario/) a partir da ficha de registro.
 * Doc: docs/API SGG/SGG - Funcionário.md. Obrigatórios: id_empresa, CPF (000.000.000-00), nome,
 * data_admissao e data_nascimento (aaaa-mm-dd), sexo (M/F), possui_vinculo (S/N) + cargo + setor.
 *
 * A ficha não traz sexo nem setor:
 * - sexo: sugerido pelo primeiro nome (lib/sexo.ts) ou escolhido na tela;
 * - cargo: o do SGG com o mesmo nome e/ou CBO da função da ficha (cadastrado na etapa Cargos);
 * - setor: o setor ao qual esse cargo está vinculado no SGG (se houver mais de um, escolhe na tela).
 * Funcionário já cadastrado (mesmo CPF na empresa) aparece como "existe" e não é enviado.
 */
import type { Config } from './config'
import { isoDe, norm, type Status } from './plano'
import { sugerirSexo, type SugestaoSexo } from './sexo'
import type { FichaFuncionario, SggCargo, SggFuncionario, SggSetor } from '../types'

export interface LinhaFuncionario {
  key: string
  ficha: FichaFuncionario
  sexo?: 'M' | 'F'
  sugestao: SugestaoSexo
  /** sexo escolhido na tela (não é sugestão) */
  sexoManual: boolean
  /** sexo veio escrito na própria ficha (modelo "Registro de empregado") */
  sexoDaFicha: boolean
  cargo?: SggCargo
  /** cargos do SGG possíveis (mesmo CBO ou nome) quando não deu para decidir sozinho */
  cargosPossiveis: SggCargo[]
  setor?: SggSetor
  /** setores do cargo (para escolher quando há mais de um) */
  setoresPossiveis: SggSetor[]
  existente?: SggFuncionario
  status: Status
  motivo?: string
  payload: Record<string, unknown>
}

const digitos = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '')
export const cpfFormatado = (d: string) => d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4')
const nitFormatado = (d: string) => d.replace(/^(\d{3})(\d{5})(\d{2})(\d)$/, '$1.$2.$3-$4')

/** Estado civil (texto da ficha) → código do SGG. */
export function estadoCivil(t: string | undefined): number {
  const n = norm(t)
  if (!n) return 0
  if (n.startsWith('SOLTEIR')) return 1
  if (n.startsWith('CASAD')) return 2
  if (n.startsWith('VIUV')) return 3
  if (n.startsWith('SEPARAD')) return 4
  if (n.startsWith('DIVORCIAD')) return 6
  return 5 // outros (ex.: união estável)
}

/** Abreviações comuns nas fichas ("AUX. PRODUCAO", "ASSIST ADMINISTRATIVO", "TEC EM…"). */
const ABREVIACOES: Record<string, string> = {
  AUX: 'AUXILIAR', AUXIL: 'AUXILIAR', AJUD: 'AJUDANTE', ASSIST: 'ASSISTENTE', ASS: 'ASSISTENTE', TEC: 'TECNICO',
  ADM: 'ADMINISTRATIVO', ADMIN: 'ADMINISTRATIVO', OP: 'OPERADOR', OPER: 'OPERADOR', ENC: 'ENCARREGADO', SUP: 'SUPERVISOR',
  ENG: 'ENGENHEIRO', MOT: 'MOTORISTA', MANUT: 'MANUTENCAO', PROD: 'PRODUCAO', SERV: 'SERVICOS', GER: 'GERENTE',
}
/** Nome de cargo comparável: sem acento/preposição, abreviações expandidas, sem "(A)" de gênero. */
export function nomeCargo(s: string | null | undefined): string {
  return norm((s ?? '').replace(/\(A\)/gi, ' '))
    .split(' ')
    .map((p) => ABREVIACOES[p] ?? p)
    .join(' ')
}

/** Cargo do SGG para a função da ficha: nome + CBO > só nome > só CBO (único). */
export function cargosDaFuncao(f: FichaFuncionario, cargos: SggCargo[]): { cargo?: SggCargo; possiveis: SggCargo[] } {
  const nome = nomeCargo(f.funcao)
  const cbo = digitos(f.cbo)
  const mesmoNome = cargos.filter((c) => nomeCargo(c.cargo) === nome || nomeCargo(c.funcao) === nome)
  const mesmoCbo = cbo ? cargos.filter((c) => digitos(c.CBO) === cbo) : []
  const ambos = mesmoNome.filter((c) => mesmoCbo.includes(c))
  if (ambos.length === 1) return { cargo: ambos[0], possiveis: ambos }
  if (mesmoNome.length === 1) return { cargo: mesmoNome[0], possiveis: mesmoNome }
  if (mesmoCbo.length === 1) return { cargo: mesmoCbo[0], possiveis: mesmoCbo }
  return { possiveis: [...new Set([...ambos, ...mesmoNome, ...mesmoCbo])] }
}

/** Setores do SGG aos quais o cargo está vinculado (id_setor "2995, 3069"). */
export function setoresDoCargoSgg(c: SggCargo | undefined, setores: SggSetor[]): SggSetor[] {
  if (!c) return []
  const ids = String(c.id_setor ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  return ids.map((id) => setores.find((s) => s.id_setor === id)).filter((s): s is SggSetor => !!s)
}

export function planoFuncionarios(
  fichas: FichaFuncionario[],
  idEmpresa: string,
  cfg: Config,
  setores: SggSetor[],
  cargos: SggCargo[],
  existentes: SggFuncionario[],
): LinhaFuncionario[] {
  const porCpf = new Map(existentes.map((e) => [digitos(e.CPF), e]))
  return fichas.map((f) => {
    const sugestao = sugerirSexo(f.nome)
    const sexoManual = !!cfg.funcSexo[f.cpf]
    // ordem: escolhido na tela > escrito na ficha > sugerido pelo nome
    const sexoDaFicha = !sexoManual && !!f.sexo
    const sexo = cfg.funcSexo[f.cpf] ?? f.sexo ?? sugestao.sexo

    const auto = cargosDaFuncao(f, cargos)
    const cargoEscolhido = cargos.find((c) => c.id_cargo === cfg.funcCargo[f.cpf])
    const cargo = cargoEscolhido ?? auto.cargo
    const setoresPossiveis = setoresDoCargoSgg(cargo, setores)
    const setor =
      setores.find((s) => s.id_setor === cfg.funcSetor[f.cpf]) ?? (setoresPossiveis.length === 1 ? setoresPossiveis[0] : undefined)

    const existente = porCpf.get(f.cpf)
    let status: Status = existente ? 'existe' : 'falta'
    let motivo: string | undefined
    if (!existente) {
      if (f.alertas?.length) motivo = f.alertas.join('; ')
      else if (f.data_rescisao) motivo = `Rescisão em ${f.data_rescisao} — não é cadastrado como ativo`
      else if (!isoDe(f.data_admissao) || !isoDe(f.data_nascimento)) motivo = 'Data de admissão ou de nascimento não lida na ficha'
      else if (!cargo)
        motivo = auto.possiveis.length
          ? `${auto.possiveis.length} cargos no SGG com esse CBO/nome — escolha o cargo`
          : `Cargo "${f.funcao}" (CBO ${f.cbo}) não existe no SGG — cadastre na etapa Cargos ou escolha outro`
      else if (!setor)
        motivo = setoresPossiveis.length
          ? `O cargo está em ${setoresPossiveis.length} setores — escolha o setor`
          : 'O cargo não está vinculado a nenhum setor no SGG — vincule na etapa Cargos ou escolha o setor'
      else if (!sexo) motivo = `Sem palpite de sexo para "${sugestao.primeiroNome}" — escolha M ou F`
      if (motivo) status = 'bloqueado'
    }

    const payload: Record<string, unknown> = {
      id_empresa: idEmpresa,
      CPF: cpfFormatado(f.cpf),
      nome: f.nome,
      data_admissao: isoDe(f.data_admissao),
      data_nascimento: isoDe(f.data_nascimento),
      sexo: sexo ?? '',
      possui_vinculo: 'S',
      situacao: 'Ativo',
      id_cargo: cargo?.id_cargo ?? '',
      id_setor: setor ? Number(setor.id_setor) : 0,
      estado_civil: estadoCivil(f.estado_civil),
    }
    const opcional: [string, string | undefined][] = [
      ['CTPS', f.ctps],
      ['NIT', f.nit && f.nit.length === 11 ? nitFormatado(f.nit) : undefined],
      ['matricula', f.matricula],
      ['nome_mae', f.nome_mae],
      ['CEP', f.cep],
      ['logradouro', f.logradouro],
      ['numero', f.numero],
      ['bairro', f.bairro],
      ['cidade', f.cidade],
    ]
    for (const [k, v] of opcional) if (v) payload[k] = v

    return {
      key: f.cpf,
      ficha: f,
      sexo,
      sugestao,
      sexoManual,
      sexoDaFicha,
      cargo,
      cargosPossiveis: auto.possiveis.length ? auto.possiveis : cargos,
      setor,
      setoresPossiveis: setoresPossiveis.length ? setoresPossiveis : setores,
      existente,
      status,
      motivo,
      payload,
    }
  })
}
