# Portal do cliente

[← Documentação](README.md)

Página para o **cliente** acompanhar a própria situação de SST: visão geral, ASOs e exames, treinamentos e visitas, programas legais (PGR, PCMSO, LTCAT, LI, LP) e calendário. Só leitura.
Veio da POC do IpaPlus (visão do cliente, testada com dois clientes reais). **Não tem** as partes internas da diretoria: custos/preços, lista de grupos, explicação das regras e turmas.

- Endereço: **`/portal`** (o cliente entra com e-mail e senha; não usa o login da equipe).
- Código: `src/portal-cliente/` (tela), `api/portal.js` (cliente), `api/portal-acessos.js` (equipe), `supabase/portal_cliente.sql` (tabelas).

## Quem entra e o que vê
| Acesso criado em | O cliente vê |
|---|---|
| **Grupo** (Empresas → editar grupo → "Acesso ao portal") | todas as empresas do grupo, podendo filtrar por empresa |
| **Algumas empresas do grupo** (editar grupo → "Vê: Escolher empresas") | só as empresas marcadas (uma só vira acesso da empresa) |
| **Empresa** (editar empresa → "Acesso ao portal") | só aquela empresa |

- Acesso de **grupo todo** passa a ver sozinho as empresas que entrarem no grupo depois. Acesso com **empresas escolhidas** não: vê só as marcadas que ainda estiverem no grupo. Se todas forem apagadas ou saírem do grupo, ele **não vê nada** (nunca vira "grupo todo"; coluna `restrito`).

- Um e-mail = um acesso. O mesmo grupo ou empresa pode ter vários acessos (um por pessoa do cliente).
- **Na edição do grupo** aparecem o grupo, as empresas dele e **todos** os acessos: os do grupo ("Vê: grupo todo") e os de cada empresa ("Vê: só …"). Ao criar, escolhe-se em "Vê" o grupo todo ou, com mais de uma empresa no grupo, "Escolher empresas" e marca-se quais.
- **Editar** (lápis): muda o e-mail e, na edição do grupo, o que o acesso vê (grupo todo, algumas empresas ou uma só). Vale na hora, até para quem já está logado. O acesso não sai do grupo em que está (não dá para passá-lo para outro cliente) e, durante a troca, nunca vê mais do que o escolhido.
- **Na edição da empresa** aparecem os acessos dela, o grupo e quantos acessos do grupo também veem a empresa (esses ficam na edição do grupo).
- **Quem cria, reseta e desativa:** quem tem a aba Integração/Totalsafety (vínculo aprovado em SST, Diretoria ou Admin, papel Admin ou setor IPA). Mesma regra de `conferirAcesso` (`api/sgg.js`).

## Senha
- O sistema **gera** a senha ao criar o acesso e ao **resetar**, e mostra **uma vez** para copiar e mandar ao cliente.
- A senha **não fica guardada de forma legível**: no banco só fica o resumo (`scrypt` com sal). Ninguém consegue ver a senha depois, nem a equipe. Esqueceu: reseta.
- Resetar ou desativar derruba as sessões abertas daquele acesso.
- 5 senhas erradas seguidas bloqueiam o acesso por 15 minutos.

## Por que não usa o login do Supabase
As tabelas do sistema (empresas, grupos, entregáveis, treinamentos, contratos, chat…) liberam tudo para **qualquer usuário logado** no Supabase (`USING (true)` para `authenticated`). Um cliente com login do Supabase leria e alteraria os dados de todos os clientes pelo console do navegador.
Por isso o cliente **nunca recebe sessão do Supabase**:
- o login é conferido em `api/portal.js`, que devolve um **cookie de sessão** (`HttpOnly`, `Secure`, `SameSite=Strict`, só para `/api/portal`, 12 h), assinado com `PORTAL_SESSAO_SEGREDO`;
- todos os dados passam pela função, que usa a service role e **filtra pelo grupo/empresa do acesso**;
- as tabelas novas têm RLS ligado e nenhum privilégio para `anon`/`authenticated`: só as funções da Vercel leem e gravam.

## De onde vem cada coisa
| Parte | Fonte |
|---|---|
| Grupo, empresas, CNPJs | nosso banco (`groups`, `companies`) |
| Programas e laudos | nosso banco (`deliverables`: PGR, PGRTR, PCMSO, LTCAT, LI, LP, LTIP) |
| Palestras, DDS, visitas, treinamentos | nosso banco (`trainings`) |
| Cadastro no SGG | SGG `GET /empresa/` pelo CNPJ (confere o CNPJ devolvido) |
| ASOs e exames, exames a fazer | SGG `GET /exames-realizados/`, por empresa e mês |
| Exames marcados | SGG `GET /agendamento/`, por empresa e mês (deduplica pelo id) |
| Funcionários ativos | SGG `GET /funcionario/` |

- **Só GET no SGG.** A função monta a consulta (o navegador escolhe só tipo, empresa e mês) e **confere que cada registro é da empresa do acesso** (filtro errado no SGG devolve todas as empresas). Cadastro ou registro do SGG sem `id_empresa` é descartado.
- **CNPJ repetido em outro cliente:** o SGG é achado pelo CNPJ. Se o CNPJ da empresa também estiver numa empresa de outro grupo (cadastro repetido ou digitado errado), o portal **não consulta** o SGG para ela e mostra "O CNPJ desta empresa também está no cadastro de outro cliente" (erro `P409`). Corrigir o cadastro resolve em até 1 minuto.
- O navegador recebe só os campos que a tela usa. Resultado de exame não vai (sigilo médico): só se tem ASO e o link do ASO.
- Regras dos números (em dia, vencido, exames a fazer…): `src/portal-cliente/regras.ts`, as mesmas da POC.

## Cache e limite do SGG
O SGG aceita **60 consultas por minuto** (páginas de 100). Um grupo com 3 empresas precisa de umas 60 consultas para abrir tudo.
- Cada consulta ao SGG fica guardada em `portal_cache`: **6 h** para o mês atual e o anterior, **7 dias** para meses mais antigos.
- O primeiro acesso do dia demora (barra "Buscando ASOs e exames: x de y"); os seguintes abrem rápido.
- A tela faz as consultas uma por vez, com 1 s de intervalo só quando a resposta não veio do cache. Se o SGG responder "limite excedido", espera e tenta de novo.

## Configuração
1. Rodar `supabase/portal_cliente.sql` no SQL Editor do Supabase (só cria tabelas novas: `portal_acessos`, `portal_acesso_empresas`, `portal_cache`; pode rodar de novo).
2. Vercel: variável **`PORTAL_SESSAO_SEGREDO`** (texto aleatório longo, ex.: `openssl rand -base64 48`), em Production e Preview. Já usa `SGG_API_KEY` e `SUPABASE_SERVICE_ROLE_KEY`.

Sem o SQL ou sem a variável, só o portal mostra erro; o resto do sistema não muda.

## API
`api/portal.js` (cliente; sessão pelo cookie):
| Chamada | O que faz |
|---|---|
| `POST ?acao=entrar` `{email, senha}` | confere e grava o cookie |
| `POST ?acao=sair` | apaga o cookie |
| `GET ?acao=dados` | grupo, empresas, programas e eventos do acesso |
| `GET ?acao=sgg&tipo=empresa\|exames\|proximos\|agenda\|funcionarios&empresa=<id>&mes=AAAA-MM` | consulta ao SGG (com cache) de uma empresa do acesso |

`api/portal-acessos.js` (equipe; `Authorization: Bearer <token do Supabase>`):
| Chamada | O que faz |
|---|---|
| `GET ?grupo=<id>` | grupo, empresas dele e acessos do grupo e das empresas (sem senha) |
| `GET ?empresa=<id>` | empresa, grupo, quantos acessos do grupo a veem e os acessos dela (sem senha) |
| `POST {acao:'criar', grupo\|empresa, email}` | cria e devolve a senha gerada (uma vez) |
| `POST {acao:'criar', grupo, empresas:[ids], email}` | acesso só a essas empresas do grupo (todas conferidas como do grupo) |
| `POST {acao:'editar', id, email?, grupo?, empresas?}` | muda o e-mail e/ou o que vê, só dentro do mesmo grupo (sem `empresas` = grupo todo) |
| `POST {acao:'resetar', id}` | gera senha nova e devolve (uma vez) |
| `POST {acao:'ativo', id, ativo}` | ativa ou desativa |

## Testes
`npm test` (Vitest, `tests/portal/`, 59 testes): senha e sessão, bloqueio por tentativas, filtro por grupo/empresa, registros de outra empresa descartados, campos sigilosos fora da resposta, cache, regras de acesso da equipe. Supabase e SGG simulados, dados fictícios.

**Isolamento entre clientes** (bloco `isolamento entre clientes`, crítico): dois clientes logados ao mesmo tempo só veem o seu; acesso de empresa não vê a empresa irmã; empresa de outro cliente → 404 em todos os tipos de consulta e formas de escrever o id, sem chamar o SGG; o cache de um cliente nunca aparece para outro; `?previa=` sem login da equipe é ignorada e com token falso é recusada; cookie forjado, trocado ou de acesso apagado → 401; empresa que muda de grupo sai na hora; CNPJ repetido em outro cliente bloqueia a consulta; respostas com `Cache-Control: no-store`. Os filtros do servidor foram removidos de propósito para conferir que os testes falham sem eles.

Conferido no banco local + SGG real (só GET), com acesso de teste de um grupo cliente (2026-12-07):
- entrar com senha errada → "E-mail ou senha incorretos"; certa → portal do grupo, 4 empresas;
- primeiro acesso ~90 s (68 consultas ao SGG); recarregando, menos de 6 s (cache);
- números iguais ao portal em arquivo do mesmo cliente (funcionários ativos, exames clínicos, ASOs e vencidos; empresas sem cadastro no SGG pelo CNPJ aparecem sem exames);
- empresa de outro grupo pela API → 404; cookie invisível para o JavaScript da página; "Sair" volta para "Entrar" sem dados na tela;
- `anon` no REST do Supabase → 401 (`42501`) em `portal_acessos` e `portal_cache`.

Isolamento conferido ao vivo (2026-12-07, banco local + SGG real, só GET), com dois acessos temporários (dois grupos clientes diferentes, apagados no fim): cada um recebe exatamente as empresas do seu grupo e nenhum id, nome ou CNPJ do outro; programas e eventos só das próprias empresas; 35 consultas ao SGG cruzadas (um pedindo as empresas do outro, todos os tipos) → todas 404; prévia sem login da equipe ignorada e com token falso → 401; cookie trocado ou sem assinatura → 401; funcionários do SGG todos do cadastro da própria empresa; resetar derruba a sessão. Banco local: nenhum CNPJ repetido entre grupos (131 empresas).

Conferido na cópia da **produção de 2026-12-07** (backup do dia, 54 grupos, 198 empresas): nenhum CNPJ repetido entre grupos nem no mesmo grupo, nenhuma empresa sem grupo, nenhum programa/treinamento apontando para empresa inexistente, todas as colunas que o portal lê existem. 3 empresas sem CNPJ de 14 dígitos (2 CPFs de produtor rural e 1 CAEPF): no portal ficam sem dados do SGG, sem erro. `supabase/portal_cliente.sql` rodado duas vezes seguidas na estrutura de produção, dentro de uma transação desfeita no fim: criou as 3 tabelas com RLS e sem acesso para `anon`, sem conflito com nada existente.
Antes de publicar, rodar a mesma conferência de CNPJ no banco de produção:
```sql
with c as (select id, name, group_id, regexp_replace(coalesce(cnpj,''),'\D','','g') d from companies)
select a.d as cnpj, a.name, a.group_id, b.name, b.group_id from c a join c b on a.d = b.d and a.id < b.id
where length(a.d) = 14 and a.group_id is distinct from b.group_id;
```
Acesso com empresas escolhidas conferido ao vivo também (grupo com 3 empresas, 2 escolhidas): vê só as duas, a terceira dá 404 nos 5 tipos de consulta, e sem nenhuma escolhida não vê nada.

Resultado vazio = nenhum risco. Linha devolvida = corrigir o cadastro (até lá o portal bloqueia o SGG dessas empresas).

A tela da equipe ("Acesso ao portal" nos modais) foi testada pela API; falta olhar a tela logado na equipe.
