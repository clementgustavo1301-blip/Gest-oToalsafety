/**
 * Códigos de erro do SGG (docs/API SGG/SGG - *.md, seção de erros de cada endpoint) com explicação
 * em português para a tela. Lista dos endpoints usados: empresa, setor, cargo, avaliação, recomendação.
 */

export const DICAS: Record<string, string> = {
  // gerais
  S006: 'A chave da API não tem permissão para esta área no SGG. Peça para liberar o acesso ao usuário da chave.',
  A000: 'Chave da API não enviada ao SGG. Confira a variável SGG_API_KEY do servidor.',
  A001: 'Chave da API não encontrada no SGG. Confira a variável SGG_API_KEY do servidor.',
  D011: 'O SGG não recebeu o JSON. Problema no envio (não nos dados).',
  D012: 'O SGG não conseguiu ler o JSON enviado. O corpo precisa ser JSON puro; se persistir, algum campo tem formato fora do padrão.',
  '429': 'Limite de requisições do SGG atingido. Aguarde um minuto e tente de novo.',
  G502: 'Instabilidade no servidor do SGG (o integrador já repetiu a chamada). Aguarde alguns minutos e envie de novo só as linhas com erro; as que já tinham sido gravadas voltam como "já existe".',
  G503: 'SGG indisponível no momento (o integrador já repetiu a chamada). Aguarde alguns minutos e envie de novo só as linhas com erro.',
  G504: 'O SGG demorou demais para responder (o integrador já repetiu a chamada). Aguarde e envie de novo só as linhas com erro; as que já tinham sido gravadas voltam como "já existe".',
  P502: 'O servidor do sistema não conseguiu falar com o SGG. Tente de novo em instantes.',
  // função da Vercel api/sgg.js
  L401: 'Sua sessão expirou. Saia e entre de novo no sistema.',
  L403: 'Seu acesso não libera a Integração com o SGG (precisa de vínculo aprovado em SST, Diretoria ou Admin).',
  C500: 'A integração com o SGG não está configurada no servidor (variáveis SGG_API_KEY / SUPABASE_SERVICE_ROLE_KEY na Vercel).',
  R400: 'Recurso ou método não permitido na integração com o SGG.',
  // empresa
  D1004: 'Já existe empresa com essa razão social. Diferencie pelo nome fantasia ou ajuste a razão social.',
  D1008: 'A API recusou o CNPJ repetido.',
  D1013: 'E-mail inválido — use a lista entre colchetes: [email@x.com(Geral)].',
  D1020: 'Grau de risco deve ser 1, 2, 3 ou 4.',
  D1022: 'Código da natureza jurídica inválido (padrão 9999-9).',
  D1024: 'CEP inválido (formato 00000-000).',
  D1046: 'Código CNAE 2.0 não existe no SGG.',
  // setor
  D2001: 'Nome do setor obrigatório.',
  D2009: 'Local 1 (próprio empregador) não pode levar CNPJ/razão de terceiro.',
  D2013: 'Local de terceiros (2 ou 3) exige a razão social do estabelecimento.',
  D2015: 'Local de terceiros (2 ou 3) exige tipo (PJ), CNPJ e razão social do estabelecimento.',
  D2020: 'A empresa está com "Bloquear Quadro Funcional" marcado no SGG — desmarque para cadastrar setores.',
  // cargo
  D3001: 'CBO obrigatório.',
  D3009: 'CBO com mais de 7 caracteres (use o formato 0000-00).',
  D3011: 'Cargo inexistente no SGG (atualize a página).',
  D3012: 'Não é possível alterar o vínculo do setor: há funcionários em atividade nesse cargo.',
  // avaliação de riscos
  D0048: 'O usuário da chave não tem permissão para cadastrar Avaliação de Riscos no SGG.',
  D40008: 'O setor não existe ou não pertence a esta empresa no SGG.',
  D40012: 'Cargo inexistente ou sem vínculo com o setor no SGG — vincule o setor ao cargo (etapa Cargos).',
  D40022: 'Nível de risco não existe no SGG (Segurança › Configurações › Nível/Gravidade). Cadastre o nível ou ajuste o nome.',
  D40027: 'Agente (risco) não existe no catálogo do SGG — cadastre-o (etapa 4 Riscos → modelo_riscos.xls).',
  D40028: 'Há mais de um agente com esse nome no SGG — use o código do agente.',
  D40036: 'Tempo de exposição não existe no SGG (ex.: "Eventual/Ocasional"). Cadastre ou ajuste o nome.',
  D40041: 'Avaliação quantitativa exige instrumento, marca e modelo.',
  // recomendação de exames
  D29005: 'Setor não encontrado no SGG para esta empresa.',
  D29007: 'Cargo não encontrado no SGG para esta empresa.',
  D29009: 'Exame não existe no SGG — cadastre-o (etapa 6 Exames → modelo_exames_complementares.xls) ou ajuste o nome.',
  D29025: 'Periodicidade deve ser de 1 a 12.',
  D29031: 'O cargo não está vinculado a esse setor no SGG.',
  // funcionário
  D4005: 'Data de admissão inválida (formato aaaa-mm-dd).',
  D4007: 'Data de nascimento inválida (formato aaaa-mm-dd).',
  D4009: 'Sexo inválido: use M ou F.',
  D4010: 'NIT (PIS) inválido — confira o número na ficha.',
  D4012: 'Matrícula eSocial já usada por outro funcionário da empresa no SGG.',
  D4016: 'Faltou o cargo — escolha o cargo do SGG na linha.',
  D4017: 'Faltou o setor — escolha o setor do SGG na linha.',
  D4018: 'Setor não cadastrado para esta empresa no SGG (etapa Setores).',
  D4019: 'Cargo não cadastrado para esta empresa no SGG (etapa Cargos).',
  D4020: 'Há mais de um setor com esse nome no SGG.',
  // ASO (exame realizado, emissão e anexo)
  D0045: 'O usuário da chave não tem permissão para emitir ASO. Peça ao SGG para liberar.',
  D23000: 'O usuário da chave não tem permissão para anexar ASO. Peça ao SGG para liberar.',
  D23006: 'O SGG só aceita PDF de até 50 MB.',
  D23011: 'O exame escolhido não é o exame clínico.',
  D23012: 'O exame clínico ainda não tem ASO no SGG.',
  D23013: 'O ASO já foi assinado digitalmente ou por biometria no SGG; ele não aceita anexo.',
  D23016: 'O espaço de arquivos do plano do SGG acabou.',
  D30009: 'Algum exame tem data posterior à do exame clínico.',
  D30012: 'Esse exame clínico já está em um ASO.',
  D30018: 'O médico do ASO não é o mesmo do exame clínico no SGG.',
  D30019: 'Algum exame está configurado no SGG para não aparecer no ASO.',
  D9006: 'O SGG não conhece esse exame com esse nome. Lance-o no SGG e consulte de novo.',
  D9008: 'O SGG não encontrou o médico por esse CRM.',
  D9009: 'O SGG não encontrou o fornecedor com esse nome.',
  D9030: 'O SGG não encontrou a unidade de atendimento com esse nome.',
  D9064: 'A solicitação é posterior à data do exame.',
  D9077: 'Informe o fornecedor e a unidade de atendimento.',
  D4031: 'Há mais de um cargo com esses dados no SGG — escolha o cargo na linha.',
}

/** "Já cadastrado": não é falha — o item já existe no SGG.
 *  D4021 = CPF+admissão já cadastrados; D4026 = matrícula, CPF e NIT já de funcionário em atividade. */
export const JA_EXISTE = new Set(['D3006', 'D3024', 'D29029', 'D29032', 'D40017', 'D4021', 'D4026'])

export const dica = (codigo?: string) => (codigo ? DICAS[codigo] : undefined)
