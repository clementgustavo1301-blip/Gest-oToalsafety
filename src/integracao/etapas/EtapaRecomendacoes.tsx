import { useMemo, useState } from "react";
import { useCadastro, useSggEstado } from "../api/queries";
import { DataTable } from "../components/DataTable";
import { helper } from "../lib/tabela";
import {
  AcaoCadastro,
  Badge,
  Card,
  Carregando,
  ErroBox,
  ResultadoCel,
  Resumo,
  SimNao,
} from "../components/ui";
import type { Config } from "../lib/config";
import { baixarCsv } from "../lib/csv";
import {
  PERIODICIDADE_MAX_API,
  planoRecomendacoes,
  type LinhaRecomendacao,
} from "../lib/plano";
import type { Dados } from "../types";

const h = helper<LinhaRecomendacao>();

export function EtapaRecomendacoes({
  dados,
  config,
}: {
  dados: Dados;
  config: Config;
}) {
  const { setores, cargos, recomendacoes } = useSggEstado(dados);
  const cad = useCadastro("recomendacao_de_exames");
  const [sel, setSel] = useState<LinhaRecomendacao[]>([]);
  const linhas = useMemo(
    () =>
      planoRecomendacoes(
        dados,
        config,
        setores.data ?? [],
        cargos.data ?? [],
        recomendacoes.data ?? [],
      ),
    [dados, config, setores.data, cargos.data, recomendacoes.data],
  );

  const colunas = useMemo(
    () =>
      h.columns([
        h.accessor("status", {
          header: "Status",
          cell: (i) => (
            <Badge status={i.getValue()} titulo={i.row.original.motivo} />
          ),
        }),
        h.accessor("setor", { header: "Setor" }),
        h.accessor((r) => r.cargo.cargo, { id: "cargo", header: "Cargo" }),
        h.accessor((r) => r.exame.exame, {
          id: "exame",
          header: "Exame (PCMSO)",
        }),
        h.accessor("exameSgg", { header: "Exame SGG" }),
        h.accessor((r) => r.exame.admissional, {
          id: "adm",
          header: () => <abbr title="Admissional">Adm</abbr>,
          cell: (i) => <SimNao v={i.getValue()} titulo="Admissional" />,
        }),
        h.accessor(
          (r) => (r.exame.periodico ? (r.exame.periodicidade_meses ?? 0) : -1),
          {
            id: "per",
            header: () => (
              <abbr title="Periódico (a cada N meses)">Periódico</abbr>
            ),
            cell: (i) =>
              i.getValue() > PERIODICIDADE_MAX_API ? (
                <span
                  className="sn sn-sim"
                  title={`PCMSO: ${i.getValue()} meses. Vai ${PERIODICIDADE_MAX_API} pela API; ajuste no SGG (lista no fim).`}
                >
                  {PERIODICIDADE_MAX_API} meses*
                </span>
              ) : i.getValue() >= 0 ? (
                <span className="sn sn-sim">
                  {i.getValue() ? `${i.getValue()} meses` : "✓"}
                </span>
              ) : (
                <SimNao v={false} />
              ),
          },
        ),
        h.accessor((r) => r.exame.mudanca_risco, {
          id: "mud",
          header: () => <abbr title="Mudança de riscos ocupacionais">Mud</abbr>,
          cell: (i) => <SimNao v={i.getValue()} titulo="Mudança de risco" />,
        }),
        h.accessor((r) => r.exame.retorno, {
          id: "ret",
          header: () => <abbr title="Retorno ao trabalho">Ret</abbr>,
          cell: (i) => <SimNao v={i.getValue()} titulo="Retorno ao trabalho" />,
        }),
        h.accessor((r) => r.exame.demissional, {
          id: "dem",
          header: () => <abbr title="Demissional">Dem</abbr>,
          cell: (i) => <SimNao v={i.getValue()} titulo="Demissional" />,
        }),
        h.accessor(
          (r) =>
            r.motivo ??
            (r.ajustarPara
              ? `Vai ${PERIODICIDADE_MAX_API} meses; no PCMSO é ${r.ajustarPara}. Ajustar no SGG.`
              : ""),
          {
            id: "obs",
            header: "Obs.",
            cell: (i) => <span className="aviso">{i.getValue()}</span>,
          },
        ),
        h.display({
          id: "res",
          header: "Resultado",
          cell: (i) => <ResultadoCel r={cad.resultados[i.row.original.key]} />,
        }),
      ]),
    [cad.resultados],
  );

  const ajustar = linhas.filter(
    (l) => l.ajustarPara && l.status !== "bloqueado",
  );

  const pend = setores.isPending || cargos.isPending || recomendacoes.isPending;
  const erro = setores.error ?? cargos.error ?? recomendacoes.error;

  return (
    <>
      <Card
        titulo="7. Recomendação de exames (PCMSO)"
        extra={!pend && !erro ? <Resumo itens={linhas} /> : undefined}
      >
        <p className="muted">
          Um cadastro por setor × cargo × exame. Nomes de exame do SGG: etapa 6
          (Exames). Periodicidade enviada em meses; a API aceita de 1 a{" "}
          {PERIODICIDADE_MAX_API}, então o que passa disso vai com{" "}
          {PERIODICIDADE_MAX_API} (*) e entra na lista de ajuste no fim.
        </p>
        {pend ? (
          <Carregando texto="Consultando recomendações no SGG…" />
        ) : erro ? (
          <ErroBox erro={erro} />
        ) : (
          <>
            <DataTable
              data={linhas}
              ocultar={Object.keys(cad.resultados).length ? [] : ["res"]}
              columns={colunas}
              getRowId={(r) => r.key}
              podeSelecionar={(r) => r.status === "falta"}
              onSelecao={setSel}
            />
            <AcaoCadastro
              disponiveis={linhas.filter((l) => l.status === "falta").length}
              selecionados={sel}
              recurso="recomendacao_de_exames"
              executando={cad.isPending}
              onConfirmar={(i) => cad.mutate(i)}
            />
          </>
        )}
      </Card>

      {!pend && !erro && ajustar.length > 0 && (
        <Card
          titulo={`Ajustar no SGG: periodicidade acima de ${PERIODICIDADE_MAX_API} meses (${ajustar.length})`}
        >
          <p className="muted">
            A API grava no máximo {PERIODICIDADE_MAX_API} meses. Depois do
            envio, abra cada recomendação abaixo no SGG e troque a periodicidade
            para o valor do PCMSO. A linha some daqui quando o SGG já estiver
            com o valor certo (recarregue a página).
          </p>
          <table className="tabela-ajuda">
            <thead>
              <tr>
                <th>Setor</th>
                <th>Cargo</th>
                <th>Exame no SGG</th>
                <th>Enviado</th>
                <th>Mudar para</th>
              </tr>
            </thead>
            <tbody>
              {ajustar.map((l) => (
                <tr key={l.key}>
                  <td>{l.setor}</td>
                  <td>{l.cargo.cargo}</td>
                  <td>{l.exameSgg}</td>
                  <td>{PERIODICIDADE_MAX_API} meses</td>
                  <td>
                    <b>{l.ajustarPara} meses</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="acao">
            <button
              className="btn"
              onClick={() =>
                baixarCsv("ajustar_periodicidade_sgg.csv", [
                  [
                    "Setor",
                    "Cargo",
                    "Exame no SGG",
                    "Enviado (meses)",
                    "Mudar para (meses)",
                  ],
                  ...ajustar.map((l) => [
                    l.setor,
                    l.cargo.cargo,
                    l.exameSgg,
                    PERIODICIDADE_MAX_API,
                    l.ajustarPara ?? "",
                  ]),
                ])
              }
            >
              Baixar lista (.csv)
            </button>
          </div>
        </Card>
      )}
    </>
  );
}
