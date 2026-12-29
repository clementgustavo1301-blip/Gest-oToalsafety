# Changelog

Todas as mudanças que importam para quem usa o sistema ficam aqui. No sistema, a tela **Novidades** (clique na versão
no rodapé do menu) mostra o mesmo conteúdo com busca e filtros.

> Este arquivo é gerado: edite `src/novidades/changelog.json` e rode `npm run changelog`.

O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e a versão segue o
[SemVer](https://semver.org/lang/pt-BR/) (`MAIOR.MENOR.CORREÇÃO`). Como lançar uma versão: [docs/versoes.md](docs/versoes.md).

## [Não lançado]

## [1.2.0] - 2026-12-29

### Novidades
- **Leitura de PGR e PCMSO no formato GHER**: a etapa Documentos passa a ler automaticamente PGR e PCMSO no modelo GHER (fichas numeradas por função e programação de exames por GHER), além de Sistema ESO e Vida Care.
- **Exames realizados no Relatório para Empresa**: o relatório mensal para empresas (PDF e Excel) passa a incluir a quantidade de exames realizados por data consultada diretamente no SGG.
- **Relatório de ações SST nos agendamentos**: os agendamentos do Relatório para Empresa passam a exibir os detalhes do relatório de ações SST registrado na agenda (sem fotos), com dados sempre atualizados.
- **Relatório da Agenda salvo no banco e assinatura por profissão**: o relatório de ações da agenda agora salva automaticamente no banco com compressão de fotos no armazenamento e permite assinatura de profissionais de saúde (enfermeiras e técnicas de enfermagem), além do Técnico de Segurança.
- **Certificado modelo NR-12**: adicionado o modelo de certificado NR-12 (NR-01, NR-06 e NR-12) no módulo de Treinamentos.
- **Anexo de documentos no EcoIA**: o assistente de IA agora permite anexar e ler documentos diretamente na conversa; o cadastro em massa ficou restrito ao vínculo IPA.

### Mudanças
- **Matriz de risco ECOSAFETY (PADRÃO) como padrão**: a etapa Avaliação de riscos passa a usar sempre a matriz ECOSAFETY (PADRÃO), com opção de configurar Probabilidade e Severidade (padrão Possível × Moderado) ou Nível do Risco para documentos que não informam gradação no PDF, valendo na planilha Excel e na API.
- **Novo visual minimalista do PDF para empresas**: o Relatório para Empresa em PDF foi redesenhado com cabeçalho limpo, tabelas mais legíveis e blocos de detalhamento mais compactos.
- **Agenda Geral**: a tela de calendário passou a se chamar Agenda Geral e o formulário de relatório de ações não preenche mais textos genéricos automaticamente.

### Correções
- Avaliação de riscos na Integração SGG exibe orientação clara quando a chave da API não tem permissão (`S006`) e permite continuar o trabalho pela planilha Excel sem travar a tela.

### Desempenho
- **Paginação nas listagens**: adicionada paginação em Entregáveis e nas demais abas de listagem para deixar as telas mais rápidas.

## [1.1.0] - 2026-12-07

### Novidades
- **Portal do cliente**: em `/portal`, o cliente entra com e-mail e senha e vê visão geral, ASOs e exames, treinamentos e visitas, programas legais e calendário do seu grupo ou empresa. O calendário mostra o mês em grade, com o detalhe do dia ao lado. Cada cliente vê só os próprios dados.
- **Acesso ao portal**: criado na edição do grupo ou da empresa ("Acesso ao portal do cliente"). Pode ver o grupo todo, algumas empresas escolhidas ou uma só; a senha é gerada pelo sistema e mostrada uma vez. Dá para editar o e-mail e o que o acesso vê, resetar a senha, desativar e ver como o cliente.
- **Novidades do sistema**: tela própria (`/novidades`), aberta ao clicar na versão no rodapé do menu. Dá para buscar e filtrar por tipo, área e versão.

## [1.0.0] - 2026-12-07

Primeira versão numerada. Reúne o que já estava em produção nesta data.

### Novidades
- **Totalsafety**: aba para os contratos Totalsafety ganhos no ClickUp. Entram por "Importar do ClickUp" (link do card). Organiza grupo e empresas, entregáveis, palestras/treinamentos/visitas, Integração SGG e acompanhamento (renovação, comentários, anexos e auditoria). O valor do contrato só aparece para Admin da Diretoria e IPA.
- **Integração SGG**: leitura do PGR/PCMSO (Sistema ESO e Vida Care) e cadastro no SGG de setores, cargos, avaliação de riscos e recomendação de exames.
- **Integração SGG › Funcionários**: ficha "Registro de empregado" lida por OCR no navegador e cadastrada no SGG.
- **Integração SGG › ASO**: anexa ASOs assinados no SGG, lançando o exame e emitindo o ASO quando faltam. Exame novo só com CNPJ cadastrado no SGG e nome igual ao do SGG.
- **Entregáveis**: "+ Revisão" em PGR/PCMSO; cadastro de entregáveis em lote dentro da empresa; relatório em planilha agrupado por empresa e responsável; PCA/PPR/AET como "não se aplica".
- **Relatórios**: filtro por grupo/empresa e exportação.
- **Treinamentos**: assinaturas oficiais nos certificados; layout frente/verso padronizado.
- **Chat por empresa**: tempo real, @menções com notificação, vários anexos com compressão e tarefas a fazer/feitas.
- **Empresas**: responsáveis (supervisor, técnico e visitas) por empresa, além dos do grupo.
- **Login**: animação de entrada e fundo animado.
- **Versão do sistema**: no rodapé do menu (passe o mouse para ver o commit).

### Correções
- Entregáveis e treinamentos passam a ser lidos em páginas de 1000 (o Supabase cortava em 1000 linhas).
- Relatório para a empresa mostra só os dados dela.
- Lista de grupos em Empresas não corta mais.
- Leitura do PGR/PCMSO Sistema ESO sem cabeçalho e de cargo sem CBO.

### Desempenho
- Carregamento instantâneo com cache (mostra o que já tem e atualiza em seguida).
