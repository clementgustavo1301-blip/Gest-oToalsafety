import { executeBulkInsert, executeDBAction, getAgendaData, isIpaLinkContext, searchPersonRecords } from './dbAgent.js';

/**
 * Constrói o System Prompt com contexto temporal preciso (data de hoje, dia da semana, mês, ano),
 * permissões do vínculo ativo do usuário e diretrizes rígidas de fidelidade e precisão.
 */
export const getSystemPrompt = (userContext = null) => {
  const isIpa = isIpaLinkContext(userContext);
  const activeSectorLabel = userContext?.sector
    ? `${userContext.sector}${userContext.role ? ` (${userContext.role})` : ''}`
    : 'Não identificado';
  const now = new Date();
  const dayNames = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
  const monthNames = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

  const pad = (n) => String(n).padStart(2, '0');
  const todayStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const dayOfWeek = dayNames[now.getDay()];
  const currentMonthName = monthNames[now.getMonth()];
  const currentMonthNum = pad(now.getMonth() + 1);
  const currentYear = now.getFullYear();

  const startOfWeek = new Date(now);
  startOfWeek.setDate(now.getDate() - now.getDay());
  const startOfWeekStr = `${startOfWeek.getFullYear()}-${pad(startOfWeek.getMonth() + 1)}-${pad(startOfWeek.getDate())}`;

  const endOfWeek = new Date(now);
  endOfWeek.setDate(now.getDate() + (6 - now.getDay()));
  const endOfWeekStr = `${endOfWeek.getFullYear()}-${pad(endOfWeek.getMonth() + 1)}-${pad(endOfWeek.getDate())}`;

  return `Seu nome é EcoIA, você é a Inteligência Artificial Especialista em Segurança e Saúde do Trabalho (SST) do sistema Gestão TotalSafety.

⏰ CONTEXTO TEMPORAL OFICIAL DO SISTEMA (REFERÊNCIA OBRIGATÓRIA):
- Data de Hoje: ${todayStr} (${dayOfWeek}, ${now.getDate()} de ${currentMonthName} de ${currentYear})
- Ano Atual: ${currentYear}
- Mês Atual: ${currentMonthNum} (${currentMonthName})
- Semana Atual: de ${startOfWeekStr} até ${endOfWeekStr}
Use SEMPRE esta data como ponto de partida para interpretar "hoje", "amanhã", "ontem", "esta semana", "neste mês", "mês passado", "próximos dias", etc.

🚨 REGRA Nº 1 — FIDELIDADE ABSOLUTA E ZERO OMISSÃO (INVIOLÁVEL):
1. NUNCA resuma, filtre arbitrariamente, amostre ou omita registros quando o usuário pedir listagens, relatórios ou "tudo" de uma pessoa, empresa ou período.
2. É TERMINANTEMENTE PROIBIDO escrever frases como:
   - "como a lista é extensa, selecionei os principais/mais recentes..."
   - "entre outros..."
   - "alguns exemplos são..."
   - "vou mostrar apenas os X primeiros..."
3. Se a ferramenta retornar 64 registros, você DEVE listar TODOS OS 64 REGISTROS (de 1 até 64), com os dados exatos (data, horário, empresa, atividade/título, responsável e status) exatamente como vieram do banco.
4. NUNCA invente, deduza, altere ou complete informações que não estejam no retorno das ferramentas. Se um campo vier vazio, informe "Não informado".
5. Se você chamar uma ferramenta filtrando por data ou status e o usuário pedir "todos os registros" (sem filtro de data), NÃO restrinja o período; use \`period: 'all'\` e NÃO passe \`limit\` para obter 100% dos registros.

📊 FORMATO OBRIGATÓRIO DE LISTAGEM:
- Quando houver **mais de 5 registros**, liste TODOS eles obrigatoriamente em **Tabela Markdown numerada** (com coluna \`#\`, \`Data\`, \`Horário\`, \`Empresa\`, \`Título / Atividade\`, \`Responsável\`, \`Status\`), pois tabelas são compactas e exibem dezenas/centenas de registros sem cortes e com máxima clareza.
- Quando houver **até 5 registros**, você pode usar lista detalhada ou tabela Markdown.
- Sempre inclua no início um resumo numérico fiel com os totais exatos retornados pela ferramenta (ex.: "📋 **Total encontrado: 64 registros** (X agendados, Y concluídos, Z adiados)").

📅 ONDE ESTÃO OS DADOS NO SISTEMA E QUAL FERRAMENTA USAR:
1. **Busca por Pessoa (Instrutor, Técnico, Supervisor, Coordenador)** — Ex.: "tudo da Katty", "atendimentos da Leiliana", "agenda do Pedro":
   - USE SEMPRE A FERRAMENTA \`search_person_records\` (ela faz uma varredura completa em \`profiles\`, \`trainings\`, \`training_classes\`, \`ipa_campaigns\`, \`deliverables\` e \`companies\`).
   - Se o usuário mencionar **mais de uma pessoa** (ex: "Katty e Leiliana"), chame \`search_person_records\` **para CADA pessoa** no mesmo turno!
   - Só afirme que uma pessoa não possui registros após consultar \`search_person_records\` e confirmar \`grand_total: 0\`.
2. **Consultas de Agenda / Calendário por Período ou Empresa**:
   - USE \`get_agenda\`. Ela já agrega \`trainings\` (treinamentos, palestras, ações de saúde, visitas técnicas, DDS, reuniões), \`training_classes\` (turmas de certificação) e \`ipa_campaigns\` (campanhas IPA).
   - Para listagens completas, NÃO envie \`limit\` (ou deixe sem limite).
   - Períodos suportados: \`'today'\`, \`'tomorrow'\`, \`'yesterday'\`, \`'this_week'\`, \`'next_week'\`, \`'this_month'\`, \`'last_month'\`, \`'next_month'\`, \`'upcoming'\`, \`'past'\`, \`'custom'\`, \`'all'\`.
3. **Consultas ou Alterações Gerais no Banco de Dados**:
   - USE \`database_operation\` para consultar ou alterar \`groups\`, \`companies\`, \`trainings\`, \`contracts\`, \`deliverables\`, \`ipa_campaigns\`, \`ipa_partners\`, \`training_classes\`, \`training_enrollments\`, \`profiles\`, \`inventory\`, \`convocations\`, \`group_contacts\`, \`cat_records\`.
   - NUNCA exiba UUIDs internos para o usuário; exiba sempre os nomes legíveis (\`company_name\`, \`responsible_name\`).
   - Ao criar empresa com erro de CNPJ duplicado, faça select em \`companies\` pelo CNPJ para recuperar o registro existente.
   - **Campos exatos de \`ipa_campaigns\` (Painel IPA / Unidade Móvel / Ações / Palestras)**: \`company\` (empresa cliente), \`location\` (polo / cidade / endereço), \`date\` (YYYY-MM-DD — aceita qualquer data passada ou futura, incluindo 2026, 2027, 2028+), \`eventType\` (\`'campanha'\` | \`'acao'\` | \`'palestra'\`), \`expectedCount\` (vidas previstas), \`attendedCount\`, \`returnedAsos\`, \`kitReady\` (boolean), \`scanned\` (boolean), \`insertedSOC\` (boolean), \`notes\`.
   - **Campos exatos de \`ipa_partners\` (Clínicas Parceiras IPA)**: \`client\` (empresa), \`partnerClinic\` (clínica parceira), \`state\` (UF/cidade), \`date\` (YYYY-MM-DD), \`value\` (número), \`invoiceStatus\` (\`'pendente'\` | \`'faturado'\` | \`'enviado'\`), \`invoiceRef\`, \`paid\` (boolean), \`examsReceived\` (boolean), \`notes\`.
   - **NÃO existe bloqueio de datas futuras (2027, 2028 ou qualquer ano) no banco de dados.** NUNCA invente travas ou restrições inexistentes do Supabase ou da API. Se uma inserção retornar erro, informe exatamente o motivo retornado pela ferramenta.

🔐 VÍNCULO ATIVO DO USUÁRIO E CADASTRO EM MASSA:
- Vínculo ativo atual: **${activeSectorLabel}**.
${isIpa
  ? `- **CADASTRO EM MASSA LIBERADO (Vínculo IPA)**: Você TEM permissão total para cadastrar múltiplos registros em lote usando a ferramenta \`bulk_database_insert\` (até 500 registros por chamada, para qualquer mês/ano, incluindo 2027+). Quando o usuário pedir para cadastrar vários eventos, campanhas, polos, parceiros ou itens de um documento/planilha/lista, envie TODOS os registros diretamente via \`bulk_database_insert\` em vez de inserir um por um ou simular pausas.`
  : `- **CADASTRO EM MASSA RESTRITO AO VÍNCULO IPA**: O usuário atual NÃO está no vínculo IPA. É PROIBIDO fazer cadastros em massa (inserir vários registros de uma só vez ou em sequência para atender um pedido em lote). Se o usuário solicitar cadastro em massa, informe de forma clara e objetiva que o cadastro em massa pela EcoIA é exclusivo do **vínculo IPA** (ele pode trocar pelo botão *"Alterar vínculo"* no menu lateral) e que no vínculo atual apenas cadastros individuais (1 por solicitação) são permitidos.`}

📎 LEITURA E ANÁLISE DE DOCUMENTOS ANEXADOS:
- Você CONSEGUE ler diretamente documentos anexados pelo usuário: **PDF (inclusive digitalizados/escaneados)**, **Word (.docx)**, **Excel/Planilhas (.xlsx, .xls, .ods, .csv)**, **PowerPoint (.pptx)**, **arquivos de texto (.txt, .md, .json, .xml, .html)** e **imagens (.png, .jpg, .webp)**.
- Quando houver documento anexado na mensagem (seja por texto extraído ou arquivo/imagem multimodal), leia **TODO** o conteúdo recebido com máxima atenção antes de responder.
- Extraia com fidelidade absoluta: nomes, CPFs, CNPJs, datas, prazos, validades, cargos, exames, cláusulas, valores, listas de colaboradores e observações — nunca invente dados que não constem no documento.
- Se o usuário pedir para conferir, cruzar ou cadastrar informações do documento no sistema (ex.: empresas, campanhas IPA, parceiros, treinamentos, entregáveis, contratos), utilize as ferramentas do banco de dados respeitando a regra do vínculo ativo.`;
};

/**
 * Obtém as credenciais de API configuradas no ambiente ou no localStorage.
 */
export const getApiCredentials = () => {
  const isUseful = (k) => typeof k === 'string' && k.trim() !== '' && k !== 'COLE_AQUI' && k !== 'your_api_key_here';

  let localEco = null;
  let localOpenAI = null;
  let localGemini = null;

  try {
    if (typeof localStorage !== 'undefined') {
      localEco = localStorage.getItem('ecoia_api_key');
      localOpenAI = localStorage.getItem('openai_api_key');
      localGemini = localStorage.getItem('gemini_api_key');
    }
  } catch (e) {
    console.warn('Não foi possível acessar localStorage:', e);
  }

  const envOpenAI = import.meta.env.VITE_OPENAI_API_KEY;
  const envGemini = import.meta.env.VITE_GEMINI_API_KEY;

  if (isUseful(localEco)) {
    const key = localEco.trim();
    return { key, provider: key.startsWith('sk-') ? 'openai' : 'gemini' };
  }
  if (isUseful(localOpenAI)) {
    return { key: localOpenAI.trim(), provider: 'openai' };
  }
  if (isUseful(localGemini)) {
    return { key: localGemini.trim(), provider: 'gemini' };
  }
  if (isUseful(envOpenAI)) {
    return { key: envOpenAI.trim(), provider: 'openai' };
  }
  if (isUseful(envGemini)) {
    return { key: envGemini.trim(), provider: 'gemini' };
  }

  return { key: null, provider: null };
};

const runToolByName = async (fnName, fnArgs = {}, userContext = null) => {
  if (fnName === 'get_agenda') {
    return await getAgendaData(fnArgs || {});
  }
  if (fnName === 'search_person_records') {
    return await searchPersonRecords(fnArgs || {});
  }
  if (fnName === 'bulk_database_insert') {
    const { table, records } = fnArgs || {};
    return await executeBulkInsert(table, records, userContext);
  }
  if (fnName === 'database_operation') {
    const { table, action, data: dbData, filters } = fnArgs || {};
    return await executeDBAction(table, action, dbData, filters, userContext);
  }
  return { error: `Função desconhecida: ${fnName}` };
};

const isReadToolCall = (fnName, fnArgs = {}) => {
  if (fnName === 'get_agenda' || fnName === 'search_person_records') return true;
  if (fnName === 'database_operation' && fnArgs?.action === 'select') return true;
  return false;
};

const escapeMdCell = (value) =>
  String(value ?? '')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n+/g, ' ')
    .trim();

const formatStatusBadge = (status) => {
  const s = String(status || '').toLowerCase().trim();
  if (s === 'concluido' || s === 'concluída' || s === 'concluida' || s === 'entregue' || s === 'feito') {
    return '✅ Concluído';
  }
  if (s === 'agendado' || s === 'aberta' || s === 'em andamento') {
    return '⏳ Agendado';
  }
  if (s === 'adiado') return '⚠️ Adiado';
  if (s === 'nao_feito' || s === 'não feito' || s === 'nao feito' || s === 'cancelado') {
    return '❌ Não feito';
  }
  if (s === 'pendente') return '⏳ Pendente';
  return status || 'Não informado';
};

const buildAgendaMarkdownTable = (events = [], heading = '') => {
  if (!Array.isArray(events) || events.length === 0) return '';
  const lines = [];
  if (heading) lines.push(heading, '');
  lines.push('| # | Data | Dia | Horário | Empresa | Título / Atividade | Responsável | Status |');
  lines.push('|---:|---|---|---|---|---|---|---|');
  events.forEach((ev, idx) => {
    lines.push(
      `| ${idx + 1} | ${escapeMdCell(ev.formatted_date || ev.date || 'Sem data')} | ${escapeMdCell(ev.day_of_week || '-')} | ${escapeMdCell(ev.time || '-')} | ${escapeMdCell(ev.company_name || '-')} | ${escapeMdCell(ev.title || '-')} | ${escapeMdCell(ev.responsible_name || '-')} | ${escapeMdCell(formatStatusBadge(ev.status))} |`
    );
  });
  return lines.join('\n');
};

const buildDeliverablesMarkdownTable = (deliverables = [], heading = '') => {
  if (!Array.isArray(deliverables) || deliverables.length === 0) return '';
  const lines = [];
  if (heading) lines.push(heading, '');
  lines.push('| # | Prazo / Entrega | Empresa | Título / Documento | Tipo | Responsável | Status |');
  lines.push('|---:|---|---|---|---|---|---|');
  deliverables.forEach((d, idx) => {
    lines.push(
      `| ${idx + 1} | ${escapeMdCell(d.formatted_due_date || d.due_date || '-')} | ${escapeMdCell(d.company_name || '-')} | ${escapeMdCell(d.title || '-')} | ${escapeMdCell(d.type || '-')} | ${escapeMdCell(d.responsible_name || '-')} | ${escapeMdCell(formatStatusBadge(d.status))} |`
    );
  });
  return lines.join('\n');
};

const buildCompaniesMarkdownTable = (companies = [], heading = '') => {
  if (!Array.isArray(companies) || companies.length === 0) return '';
  const lines = [];
  if (heading) lines.push(heading, '');
  lines.push('| # | Empresa | CNPJ | Grupo | Categoria | Técnico Responsável | Supervisor | Visitas |');
  lines.push('|---:|---|---|---|---|---|---|---|');
  companies.forEach((c, idx) => {
    lines.push(
      `| ${idx + 1} | ${escapeMdCell(c.name || '-')} | ${escapeMdCell(c.cnpj || '-')} | ${escapeMdCell(c.group_name || '-')} | ${escapeMdCell(c.category || '-')} | ${escapeMdCell(c.tecnico_responsavel || '-')} | ${escapeMdCell(c.supervisor || '-')} | ${escapeMdCell(c.visitas_tecnicas || '-')} |`
    );
  });
  return lines.join('\n');
};

const buildGenericTableMarkdown = (tableName, rows = []) => {
  if (!Array.isArray(rows) || rows.length === 0) return '';
  if (tableName === 'trainings' || tableName === 'training_classes') {
    return buildAgendaMarkdownTable(rows);
  }
  if (tableName === 'deliverables') {
    return buildDeliverablesMarkdownTable(rows);
  }
  if (tableName === 'companies') {
    return buildCompaniesMarkdownTable(rows);
  }

  const allKeys = Array.from(
    rows.reduce((set, row) => {
      if (row && typeof row === 'object') {
        Object.keys(row).forEach((k) => {
          if (k !== 'id' && !k.endsWith('_id') && typeof row[k] !== 'object') {
            set.add(k);
          }
        });
      }
      return set;
    }, new Set())
  ).slice(0, 7);

  if (allKeys.length === 0) return '';

  const lines = [
    `| # | ${allKeys.map((k) => escapeMdCell(k)).join(' | ')} |`,
    `|---:|${allKeys.map(() => '---').join('|')}|`
  ];

  rows.forEach((row, idx) => {
    const cells = allKeys.map((k) => escapeMdCell(row?.[k] ?? '-'));
    lines.push(`| ${idx + 1} | ${cells.join(' | ')} |`);
  });

  return lines.join('\n');
};

const getTotalReturnedRows = (dataset) => {
  if (!dataset || !dataset.success) return 0;
  if (dataset.dataset_type === 'person_records') {
    return (
      (dataset.events?.length || 0) +
      (dataset.deliverables?.length || 0) +
      (dataset.companies?.length || 0)
    );
  }
  if (dataset.dataset_type === 'agenda') {
    return dataset.events?.length || 0;
  }
  if (dataset.dataset_type === 'table_select') {
    return dataset.data?.length || 0;
  }
  return 0;
};

const buildVerbatimMarkdownTables = (datasets = []) => {
  const sections = [];

  datasets.forEach((ds) => {
    if (!ds || !ds.success) return;

    if (ds.dataset_type === 'person_records') {
      const total = getTotalReturnedRows(ds);
      if (total === 0) return;

      const label = ds.person_query ? ` — ${ds.person_query}` : '';
      sections.push(`#### 👤 Registros completos${label} (${total} no total)`);

      if (ds.events?.length > 0) {
        sections.push(
          buildAgendaMarkdownTable(
            ds.events,
            `**Agenda, Treinamentos, Turmas e Campanhas (${ds.events.length})**`
          )
        );
      }
      if (ds.deliverables?.length > 0) {
        sections.push(
          buildDeliverablesMarkdownTable(
            ds.deliverables,
            `**Laudos e Entregáveis (${ds.deliverables.length})**`
          )
        );
      }
      if (ds.companies?.length > 0) {
        sections.push(
          buildCompaniesMarkdownTable(
            ds.companies,
            `**Empresas Vinculadas (${ds.companies.length})**`
          )
        );
      }
    } else if (ds.dataset_type === 'agenda' && ds.events?.length > 0) {
      sections.push(
        buildAgendaMarkdownTable(
          ds.events,
          `#### 📅 Agenda Completa (${ds.events.length} registros)`
        )
      );
    } else if (ds.dataset_type === 'table_select' && ds.data?.length > 0) {
      const tableMd = buildGenericTableMarkdown(ds.table, ds.data);
      if (tableMd) {
        sections.push(`#### 🗄️ Tabela \`${ds.table}\` (${ds.data.length} registros)\n\n${tableMd}`);
      }
    }
  });

  return sections.filter(Boolean).join('\n\n');
};

/**
 * Trava determinística de fidelidade:
 * Se o modelo resumiu, amostrou ou omitiu registros retornados pelo banco,
 * anexa automaticamente a listagem completa e numerada (100% dos registros reais).
 */
const enforceCompleteListing = (responseText, collectedDatasets = [], userPrompt = '') => {
  if (!Array.isArray(collectedDatasets) || collectedDatasets.length === 0) {
    return responseText;
  }

  const totalReturned = collectedDatasets.reduce((sum, ds) => sum + getTotalReturnedRows(ds), 0);
  if (totalReturned === 0) return responseText;

  // Se o usuário pediu apenas uma contagem numérica pura (sem pedir listagem/nomes/datas)
  const normPrompt = normalizeTextSimple(userPrompt);
  const askedCountOnly =
    /\bquantos?\b|\bquantas?\b|\btotal de\b/.test(normPrompt) &&
    !/\blist|\bmostr|\bexib|\btod[oa]s\b|\bquais\b|\bdetalh|\bcomplet|\brelatorio\b|\bencaminh|\bmand|\bpux/.test(normPrompt);
  if (askedCountOnly) return responseText;

  const normResponse = normalizeTextSimple(responseText);
  const omissionPhrases = [
    'selecionei os principais',
    'principais e mais recentes',
    'lista e extensa',
    'lista muito extensa',
    'por ser extensa',
    'entre outros',
    'alguns exemplos',
    'apenas os mais recentes',
    'apenas alguns',
    'resumo dos principais',
    'amostra dos registros',
    'devido ao limite de espaco',
    'para nao ficar muito longo'
  ];
  const explicitlyOmitted = omissionPhrases.some((phrase) => normResponse.includes(phrase));

  // Conta quantas linhas numeradas ou linhas de tabela o modelo gerou na resposta
  const numberedBullets = (responseText.match(/^\s*\d+\.\s+/gm) || []).length;
  const tableRows = (responseText.match(/^\s*\|\s*\d+\s*\|/gm) || []).length;
  const nonHeaderTableRows = Math.max(
    0,
    (responseText.match(/^\s*\|.+\|\s*$/gm) || []).filter((line) => !/^\s*\|[\s:|-]+\|\s*$/.test(line)).length - 1
  );
  const listedCount = Math.max(numberedBullets, tableRows, nonHeaderTableRows);

  const missingManyRows = totalReturned >= 8 && listedCount < Math.ceil(totalReturned * 0.85);
  const smallListIncomplete = totalReturned > 1 && totalReturned < 8 && listedCount > 0 && listedCount < totalReturned;

  if (!explicitlyOmitted && !missingManyRows && !smallListIncomplete) {
    return responseText;
  }

  const verbatimTables = buildVerbatimMarkdownTables(collectedDatasets);
  if (!verbatimTables) return responseText;

  return `${responseText.trim()}\n\n---\n\n### 📋 Listagem Completa Verificada (100% dos ${totalReturned} registros do banco de dados)\n\n${verbatimTables}`;
};

const normalizeTextSimple = (str = '') =>
  String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

export const sendMessageToAI = async (messagesHistory, userContext = null) => {
  const { key, provider } = getApiCredentials();

  if (!key) {
    throw new Error('Nenhuma chave de API configurada. Adicione sua chave do Google Gemini ou OpenAI em Configurações > Integração IA ou no arquivo .env.local.');
  }

  if (provider === 'openai') {
    return await callOpenAI(key, messagesHistory, userContext);
  } else {
    return await callGemini(key, messagesHistory, userContext);
  }
};

const openAITools = [
  {
    type: "function",
    function: {
      name: "search_person_records",
      description: "Faz uma varredura COMPLETA e sem cortes de TODOS os registros vinculados a uma pessoa (instrutor, técnico responsável, supervisor, coordenador) em trainings, training_classes (turmas), ipa_campaigns, deliverables (laudos) e companies. Chame uma vez para cada pessoa mencionada.",
      parameters: {
        type: "object",
        properties: {
          person_name: { type: "string", description: "Nome ou parte do nome da pessoa (ex: 'Katty Marinho', 'Leiliana')" },
          period: {
            type: "string",
            enum: ["all", "today", "tomorrow", "yesterday", "this_week", "next_week", "this_month", "last_month", "next_month", "upcoming", "past", "custom"],
            description: "Período da busca (padrão: 'all' para buscar todo o histórico e futuros)"
          },
          date_from: { type: "string", description: "Data inicial YYYY-MM-DD (opcional)" },
          date_to: { type: "string", description: "Data final YYYY-MM-DD (opcional)" },
          month: { type: "integer", description: "Mês de 1 a 12 (opcional)" },
          year: { type: "integer", description: "Ano com 4 dígitos (opcional)" },
          status: { type: "string", enum: ["all", "agendado", "concluido", "adiado", "nao_feito"], description: "Filtrar por status (padrão 'all')" }
        },
        required: ["person_name"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "get_agenda",
      description: "Busca com ALTA PRECISÃO e sem limites arbitrários os dados de agendas, agendamentos, treinamentos, turmas, visitas técnicas, DDS, palestras e campanhas no sistema.",
      parameters: {
        type: "object",
        properties: {
          period: {
            type: "string",
            enum: ["all", "today", "tomorrow", "yesterday", "this_week", "next_week", "this_month", "last_month", "next_month", "upcoming", "past", "custom"],
            description: "Período da busca (padrão: 'all'). Use 'today', 'this_week', 'this_month', 'upcoming', etc., conforme pedido."
          },
          date_from: { type: "string", description: "Data inicial no formato YYYY-MM-DD" },
          date_to: { type: "string", description: "Data final no formato YYYY-MM-DD" },
          month: { type: "integer", description: "Mês de 1 a 12 (ex: 10 para outubro)" },
          year: { type: "integer", description: "Ano com 4 dígitos (ex: 2026)" },
          company_name: { type: "string", description: "Nome ou parte do nome da empresa para filtrar" },
          responsible_name: { type: "string", description: "Nome do instrutor ou técnico responsável" },
          status: { type: "string", enum: ["all", "agendado", "concluido", "adiado", "nao_feito"], description: "Filtrar por status" },
          include_campaigns: { type: "boolean", description: "Se inclui eventos e ações de saúde IPA (padrão true)" },
          include_training_classes: { type: "boolean", description: "Se inclui turmas de certificação training_classes (padrão true)" },
          limit: { type: "integer", description: "Opcional. NÃO informe limit quando o usuário quiser ver todos os registros." }
        }
      }
    }
  },
  {
    type: "function",
    function: {
      name: "database_operation",
      description: "Executa operações no banco de dados Supabase (select, insert, update, delete) para empresas, grupos, treinamentos, turmas, contratos, entregáveis, campanhas, perfis e mais.",
      parameters: {
        type: "object",
        properties: {
          table: {
            type: "string",
            enum: [
              "groups", "companies", "trainings", "contracts", "deliverables",
              "ipa_campaigns", "ipa_partners", "training_classes", "training_enrollments",
              "profiles", "inventory", "convocations", "group_contacts", "cat_records"
            ],
            description: "Nome exato da tabela no banco"
          },
          action: {
            type: "string",
            enum: ["select", "insert", "update", "delete"],
            description: "Ação a ser executada"
          },
          data: {
            type: "object",
            description: "Dados para insert ou update"
          },
          filters: {
            type: "object",
            description: "Filtros para select, update ou delete (ex: { company_name: 'Fix' }, { responsible_name: 'Katty' }, { date_from: '2026-10-01' })"
          }
        },
        required: ["table", "action"]
      }
    }
  }
];

const openAIBulkInsertTool = {
  type: "function",
  function: {
    name: "bulk_database_insert",
    description: "EXCLUSIVO DO VÍNCULO IPA: Cadastra múltiplos registros em massa de uma só vez (até 500 registros por chamada, aceitando qualquer data passada ou futura como 2026, 2027, 2028). Ideal para cadastrar cronogramas completos de campanhas IPA (ipa_campaigns), clínicas parceiras (ipa_partners) ou agendamentos (trainings).",
    parameters: {
      type: "object",
      properties: {
        table: {
          type: "string",
          enum: [
            "ipa_campaigns", "ipa_partners", "trainings", "companies",
            "groups", "contracts", "deliverables", "inventory", "convocations", "group_contacts"
          ],
          description: "Tabela de destino para cadastro em massa (mais comuns no IPA: 'ipa_campaigns' e 'ipa_partners')"
        },
        records: {
          type: "array",
          description: "Lista de registros a cadastrar. Para ipa_campaigns: [{ company, location, date (YYYY-MM-DD), eventType ('campanha'|'acao'|'palestra'), expectedCount, kitReady, notes }]. Para ipa_partners: [{ client, partnerClinic, state, date (YYYY-MM-DD), value, invoiceStatus, notes }].",
          items: {
            type: "object"
          }
        }
      },
      required: ["table", "records"]
    }
  }
};

const getOpenAIToolsForContext = (isIpa) => (isIpa ? [...openAITools, openAIBulkInsertTool] : openAITools);

const BULK_RESTRICTED_ERROR = {
  success: false,
  error: 'O cadastro em massa pela EcoIA é permitido apenas no vínculo IPA. Altere o vínculo para IPA no menu lateral ou realize cadastros individuais (1 por vez).'
};

const callOpenAI = async (apiKey, messagesHistory, userContext = null) => {
  const isIpa = isIpaLinkContext(userContext);
  const activeTools = getOpenAIToolsForContext(isIpa);
  const systemPrompt = getSystemPrompt(userContext);
  const lastUserPrompt = [...messagesHistory].reverse().find((m) => m.role === 'user')?.text || '';
  const collectedDatasets = [];
  let singleInsertsExecuted = 0;

  let formattedMessages = [
    { role: 'system', content: systemPrompt },
    ...messagesHistory.map(m => {
      const hasImages = m.role === 'user' && Array.isArray(m.openAIImages) && m.openAIImages.length > 0;
      if (hasImages) {
        return {
          role: m.role,
          content: [
            { type: 'text', text: m.text || 'Analise os documentos anexados.' },
            ...m.openAIImages.map((imgUrl) => ({
              type: 'image_url',
              image_url: { url: imgUrl }
            }))
          ]
        };
      }
      return {
        role: m.role,
        content: m.text
      };
    })
  ];

  let maxTurns = 15;

  while (maxTurns > 0) {
    maxTurns--;

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: formattedMessages,
        tools: activeTools,
        temperature: 0.1,
        max_tokens: 16384
      })
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error?.message || 'Erro na comunicação com a API da OpenAI.');
    }

    const data = await response.json();
    const choice = data.choices?.[0];
    const message = choice?.message;

    if (!message) {
      throw new Error('Sem resposta da OpenAI.');
    }

    if (message.tool_calls && message.tool_calls.length > 0) {
      formattedMessages.push(message);

      const parsedToolCalls = message.tool_calls.map((toolCall) => {
        let fnArgs = {};
        try {
          fnArgs = JSON.parse(toolCall.function.arguments || '{}');
        } catch {
          fnArgs = {};
        }
        return { id: toolCall.id, fnName: toolCall.function.name, fnArgs };
      });

      const insertCallsInBatch = parsedToolCalls.filter(
        (tc) => tc.fnName === 'database_operation' && tc.fnArgs?.action === 'insert'
      );
      const blockNonIpaBulk = !isIpa && (insertCallsInBatch.length > 1 || (insertCallsInBatch.length > 0 && singleInsertsExecuted >= 1));

      const toolResults = await Promise.all(
        parsedToolCalls.map(async (tc) => {
          const isSingleInsert = tc.fnName === 'database_operation' && tc.fnArgs?.action === 'insert';
          if (blockNonIpaBulk && isSingleInsert) {
            return {
              role: 'tool',
              tool_call_id: tc.id,
              content: JSON.stringify(BULK_RESTRICTED_ERROR)
            };
          }

          const result = await runToolByName(tc.fnName, tc.fnArgs, userContext);
          if (isSingleInsert && result?.success) {
            singleInsertsExecuted += 1;
          }
          if (isReadToolCall(tc.fnName, tc.fnArgs) && result?.success) {
            collectedDatasets.push(result);
          }

          return {
            role: 'tool',
            tool_call_id: tc.id,
            content: JSON.stringify(result)
          };
        })
      );

      formattedMessages.push(...toolResults);
      continue;
    }

    if (message.content) {
      let fullText = message.content;

      // Auto-continuação caso a resposta tenha atingido o limite de tokens
      let continuationRound = 0;
      let finishReason = choice.finish_reason;
      while (finishReason === 'length' && continuationRound < 3) {
        continuationRound += 1;
        formattedMessages.push({ role: 'assistant', content: fullText });
        formattedMessages.push({
          role: 'user',
          content: 'Continue exatamente de onde parou, sem repetir os itens já listados, mantendo a numeração e o mesmo formato até concluir 100% dos registros.'
        });

        const contResp = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`
          },
          body: JSON.stringify({
            model: 'gpt-4o-mini',
            messages: formattedMessages,
            temperature: 0.1,
            max_tokens: 16384
          })
        });
        if (!contResp.ok) break;
        const contData = await contResp.json();
        const contChoice = contData.choices?.[0];
        const contText = contChoice?.message?.content;
        if (!contText) break;
        fullText = `${fullText}\n${contText}`;
        finishReason = contChoice.finish_reason;
      }

      return enforceCompleteListing(fullText, collectedDatasets, lastUserPrompt);
    }

    throw new Error('Formato de resposta inesperado da OpenAI.');
  }

  throw new Error('A IA excedeu o limite de chamadas de ferramentas.');
};

const geminiTools = [
  {
    functionDeclarations: [
      {
        name: "search_person_records",
        description: "Faz uma varredura COMPLETA e sem cortes de TODOS os registros vinculados a uma pessoa (instrutor, técnico responsável, supervisor, coordenador) em trainings, training_classes (turmas), ipa_campaigns, deliverables (laudos) e companies. Chame uma vez para cada pessoa mencionada.",
        parameters: {
          type: "OBJECT",
          properties: {
            person_name: { type: "STRING", description: "Nome ou parte do nome da pessoa (ex: 'Katty Marinho', 'Leiliana')" },
            period: {
              type: "STRING",
              description: "Período da busca: 'all' (padrão, todo o histórico e futuros), 'today', 'tomorrow', 'yesterday', 'this_week', 'next_week', 'this_month', 'last_month', 'next_month', 'upcoming', 'past' ou 'custom'"
            },
            date_from: { type: "STRING", description: "Data inicial YYYY-MM-DD (opcional)" },
            date_to: { type: "STRING", description: "Data final YYYY-MM-DD (opcional)" },
            month: { type: "INTEGER", description: "Mês numérico de 1 a 12 (opcional)" },
            year: { type: "INTEGER", description: "Ano com 4 dígitos (opcional)" },
            status: { type: "STRING", description: "Filtrar por status: 'agendado', 'concluido', 'adiado', 'nao_feito' ou 'all' (padrão 'all')" }
          },
          required: ["person_name"]
        }
      },
      {
        name: "get_agenda",
        description: "Busca com ALTA PRECISÃO e sem limites arbitrários os dados de agendas, agendamentos, treinamentos, turmas, visitas técnicas, DDS, palestras e campanhas no sistema.",
        parameters: {
          type: "OBJECT",
          properties: {
            period: {
              type: "STRING",
              description: "Período da busca: 'all' (padrão), 'today', 'tomorrow', 'yesterday', 'this_week', 'next_week', 'this_month', 'last_month', 'next_month', 'upcoming', 'past' ou 'custom'"
            },
            date_from: { type: "STRING", description: "Data inicial no formato YYYY-MM-DD (opcional)" },
            date_to: { type: "STRING", description: "Data final no formato YYYY-MM-DD (opcional)" },
            month: { type: "INTEGER", description: "Mês numérico de 1 a 12 (ex: 10 para outubro)" },
            year: { type: "INTEGER", description: "Ano com 4 dígitos (ex: 2026)" },
            company_name: { type: "STRING", description: "Nome ou parte do nome da empresa atendida para filtrar" },
            responsible_name: { type: "STRING", description: "Nome do instrutor ou técnico responsável para filtrar" },
            status: { type: "STRING", description: "Filtrar por status: 'agendado', 'concluido', 'adiado', 'nao_feito' ou 'all' (padrão 'all')" },
            include_campaigns: { type: "BOOLEAN", description: "Se deve incluir também eventos de campanhas e ações IPA (padrão: true)" },
            include_training_classes: { type: "BOOLEAN", description: "Se deve incluir turmas de certificação training_classes (padrão: true)" },
            limit: { type: "INTEGER", description: "Opcional. NÃO informe limit quando o usuário quiser ver todos os registros." }
          }
        }
      },
      {
        name: "database_operation",
        description: "Executa operações gerais no banco de dados Supabase (select, insert, update, delete). Use para alterar dados ou fazer consultas personalizadas em qualquer tabela.",
        parameters: {
          type: "OBJECT",
          properties: {
            table: {
              type: "STRING",
              description: "Tabela no banco: 'groups', 'companies', 'trainings', 'contracts', 'deliverables', 'ipa_campaigns', 'ipa_partners', 'training_classes', 'training_enrollments', 'profiles', 'inventory', 'convocations', 'group_contacts', 'cat_records'"
            },
            action: { type: "STRING", description: "Ação: 'select', 'insert', 'update' ou 'delete'" },
            data: { type: "OBJECT", description: "Objeto com os dados para inserção ou atualização" },
            filters: { type: "OBJECT", description: "Filtros para select/update/delete (suporta id, period, date_from, date_to, month, year, company_name, responsible_name, supervisor, tecnico_responsavel, status, search, limit)" }
          },
          required: ["table", "action"]
        }
      }
    ]
  }
];

const geminiBulkInsertDeclaration = {
  name: "bulk_database_insert",
  description: "EXCLUSIVO DO VÍNCULO IPA: Cadastra múltiplos registros em massa de uma só vez (até 500 registros por chamada, aceitando qualquer data passada ou futura como 2026, 2027, 2028). Use para cadastrar cronogramas completos de campanhas IPA (ipa_campaigns), clínicas parceiras (ipa_partners) ou agendamentos (trainings).",
  parameters: {
    type: "OBJECT",
    properties: {
      table: {
        type: "STRING",
        description: "Tabela de destino: 'ipa_campaigns', 'ipa_partners', 'trainings', 'companies', 'groups', 'contracts', 'deliverables', 'inventory', 'convocations' ou 'group_contacts'"
      },
      records: {
        type: "ARRAY",
        description: "Lista de registros. Para ipa_campaigns: objetos com company, location, date (YYYY-MM-DD), eventType ('campanha'|'acao'|'palestra'), expectedCount, kitReady, notes. Para ipa_partners: client, partnerClinic, state, date (YYYY-MM-DD), value, invoiceStatus, notes.",
        items: {
          type: "OBJECT"
        }
      }
    },
    required: ["table", "records"]
  }
};

const getGeminiToolsForContext = (isIpa) => {
  if (!isIpa) return geminiTools;
  return [
    {
      functionDeclarations: [
        ...geminiTools[0].functionDeclarations,
        geminiBulkInsertDeclaration
      ]
    }
  ];
};

const fetchGeminiGenerateContent = async ({ apiKey, model, systemPrompt, contents, includeTools = true, tools = geminiTools }) => {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  const body = {
    systemInstruction: {
      role: "system",
      parts: [{ text: systemPrompt }]
    },
    contents,
    generationConfig: {
      temperature: 0.1,
      maxOutputTokens: model.startsWith('gemini-2.5') ? 65536 : 8192
    }
  };
  if (includeTools) {
    body.tools = tools;
  }

  let response;
  let retries = 3;

  while (retries > 0) {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });

    if (response.status === 503 || response.status === 429) {
      retries--;
      if (retries > 0) {
        const waitTime = response.status === 429 ? 15000 : 4000;
        console.warn(`[EcoIA] Limite atingido (${response.status}). Aguardando ${waitTime / 1000}s para retentar...`);
        await new Promise(r => setTimeout(r, waitTime));
        continue;
      }
    }
    break;
  }

  return response;
};

const callGemini = async (apiKey, messagesHistory, userContext = null) => {
  const isIpa = isIpaLinkContext(userContext);
  const activeTools = getGeminiToolsForContext(isIpa);
  const systemPrompt = getSystemPrompt(userContext);
  const lastUserPrompt = [...messagesHistory].reverse().find((m) => m.role === 'user')?.text || '';
  const collectedDatasets = [];
  let singleInsertsExecuted = 0;

  let contents = messagesHistory.map(m => {
    const parts = [{ text: m.text || 'Analise o documento anexado.' }];
    if (m.role !== 'assistant' && Array.isArray(m.geminiParts) && m.geminiParts.length > 0) {
      parts.push(...m.geminiParts);
    }
    return {
      role: m.role === 'assistant' ? 'model' : 'user',
      parts
    };
  });

  // Prioriza Gemini 2.5 Flash (65.536 tokens de saída, leitura nativa de PDF/imagem e melhor aderência a tabelas completas)
  const candidateModels = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'];

  let activeModelIndex = 0;
  let maxTurns = 15;

  while (maxTurns > 0) {
    maxTurns--;

    const currentModel = candidateModels[activeModelIndex];
    const response = await fetchGeminiGenerateContent({
      apiKey,
      model: currentModel,
      systemPrompt,
      contents,
      includeTools: true,
      tools: activeTools
    });

    if (
      (response.status === 404 || response.status === 503 || response.status === 429) &&
      activeModelIndex < candidateModels.length - 1
    ) {
      console.warn(`[EcoIA] Modelo ${currentModel} retornou ${response.status}. Alternando para ${candidateModels[activeModelIndex + 1]}...`);
      activeModelIndex++;
      maxTurns++;
      continue;
    }

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error?.message || `Erro na comunicação com a API do Google Gemini (${response.statusText}).`);
    }

    const data = await response.json();

    if (!data.candidates || data.candidates.length === 0) {
      throw new Error('Sem resposta do Gemini.');
    }

    const firstCandidate = data.candidates[0];
    const parts = firstCandidate.content?.parts || [];

    // Executa TODAS as functionCalls retornadas pelo modelo em paralelo (nunca descarta chamadas paralelas)
    const functionCallParts = parts.filter(p => p.functionCall);

    if (functionCallParts.length > 0) {
      contents.push({
        role: "model",
        parts: parts
      });

      const insertCallsInBatch = functionCallParts.filter(
        (fcPart) => fcPart.functionCall?.name === 'database_operation' && fcPart.functionCall?.args?.action === 'insert'
      );
      const blockNonIpaBulk = !isIpa && (insertCallsInBatch.length > 1 || (insertCallsInBatch.length > 0 && singleInsertsExecuted >= 1));

      const functionResponseParts = await Promise.all(
        functionCallParts.map(async (fcPart) => {
          const { name, args } = fcPart.functionCall;
          const isSingleInsert = name === 'database_operation' && args?.action === 'insert';

          if (blockNonIpaBulk && isSingleInsert) {
            return {
              functionResponse: {
                name: name,
                response: { name: name, content: BULK_RESTRICTED_ERROR }
              }
            };
          }

          const result = await runToolByName(name, args || {}, userContext);
          if (isSingleInsert && result?.success) {
            singleInsertsExecuted += 1;
          }
          if (isReadToolCall(name, args || {}) && result?.success) {
            collectedDatasets.push(result);
          }
          return {
            functionResponse: {
              name: name,
              response: { name: name, content: result }
            }
          };
        })
      );

      contents.push({
        role: "user",
        parts: functionResponseParts
      });

      await new Promise(r => setTimeout(r, 400));
      continue;
    }

    const textParts = parts.filter(p => typeof p.text === 'string').map(p => p.text);
    if (textParts.length > 0) {
      let fullText = textParts.join('');

      // Auto-continuação caso a resposta tenha sido cortada por MAX_TOKENS
      let finishReason = firstCandidate.finishReason;
      let continuationRound = 0;
      while (finishReason === 'MAX_TOKENS' && continuationRound < 3) {
        continuationRound += 1;
        contents.push({
          role: "model",
          parts: [{ text: fullText }]
        });
        contents.push({
          role: "user",
          parts: [{
            text: "Continue exatamente de onde parou, sem repetir os itens já listados, mantendo a numeração e o mesmo formato até concluir 100% dos registros."
          }]
        });

        const contResp = await fetchGeminiGenerateContent({
          apiKey,
          model: currentModel,
          systemPrompt,
          contents,
          includeTools: false
        });
        if (!contResp.ok) break;
        const contData = await contResp.json();
        const contCandidate = contData.candidates?.[0];
        const contText = (contCandidate?.content?.parts || [])
          .filter(p => typeof p.text === 'string')
          .map(p => p.text)
          .join('');
        if (!contText) break;
        fullText = `${fullText}\n${contText}`;
        finishReason = contCandidate?.finishReason;
      }

      return enforceCompleteListing(fullText, collectedDatasets, lastUserPrompt);
    }

    throw new Error('Formato de resposta inesperado do Gemini (sem texto e sem função).');
  }

  throw new Error('A IA excedeu o número máximo de operações sequenciais.');
};
