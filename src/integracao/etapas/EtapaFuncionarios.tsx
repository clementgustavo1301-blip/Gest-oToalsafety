import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { limparFichas, processarFicha } from "../api/local";
import {
  useCadastro,
  useFichas,
  useSggEmpresa,
  useSggPessoal,
} from "../api/queries";
import { DataTable } from "../components/DataTable";
import {
  AcaoCadastro,
  Badge,
  Card,
  Carregando,
  ErroBox,
  ResultadoCel,
  Resumo,
} from "../components/ui";
import type { Config } from "../lib/config";
import {
  cpfFormatado,
  planoFuncionarios,
  type LinhaFuncionario,
} from "../lib/funcionarios";
import { helper } from "../lib/tabela";
import type { Dados } from "../types";
import { ArquivoPdf, EscolhaCadastro } from "./EtapaDocumentos";

const h = helper<LinhaFuncionario>();
const CONF = {
  alta: "nome conhecido",
  media: "pela terminação do nome",
  baixa: "sem palpite, ficou M",
};

export function EtapaFuncionarios({
  dados,
  config,
  setConfig,
}: {
  dados?: Dados;
  config: Config;
  setConfig: (f: (c: Config) => Config) => void;
}) {
  const qc = useQueryClient();
  const fichas = useFichas();
  const [arquivo, setArquivo] = useState<File | null>(null);
  // páginas lidas pelo OCR (PDF que é só imagem)
  const [ocr, setOcr] = useState<{ feitas: number; total: number } | null>(
    null,
  );
  const ler = useMutation({
    // leitura no navegador (inclusive o OCR); nada é enviado
    mutationFn: (f: File) =>
      processarFicha(f, (feitas, total) => setOcr({ feitas, total })),
    onSuccess: () => {
      setArquivo(null);
      qc.invalidateQueries({ queryKey: ["local", "fichas"] });
    },
    onSettled: () => setOcr(null),
  });
  const limpar = useMutation({
    mutationFn: limparFichas,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["local", "fichas"] }),
  });

  // empresas presentes na ficha (o PDF pode ter várias); padrão = a do PGR, se estiver na ficha
  const todas = useMemo(() => fichas.data?.fichas ?? [], [fichas.data]);
  const empresas = useMemo(() => {
    const m = new Map<string, { cnpj: string; nome: string; n: number }>();
    for (const f of todas) {
      const e = m.get(f.empresa_cnpj) ?? {
        cnpj: f.empresa_cnpj,
        nome: f.empresa,
        n: 0,
      };
      e.n++;
      m.set(f.empresa_cnpj, e);
    }
    return [...m.values()];
  }, [todas]);
  const [cnpjEscolhido, setCnpj] = useState("");
  const cnpj =
    empresas.find((e) => e.cnpj === cnpjEscolhido)?.cnpj ??
    empresas.find((e) => e.cnpj === dados?.empresa.cnpj)?.cnpj ??
    empresas[0]?.cnpj;

  const cadastros = useSggEmpresa(cnpj);
  const lista = cadastros.data ?? [];
  const salvo = cnpj ? config.empresaVinculada[cnpj] : undefined;
  const idSgg =
    lista.find((e) => e.id_empresa === salvo)?.id_empresa ??
    (lista.length === 1 ? lista[0].id_empresa : undefined);
  const vincular = (id: string) =>
    cnpj &&
    setConfig((c) => ({
      ...c,
      empresaVinculada: { ...c.empresaVinculada, [cnpj]: id },
    }));

  const { setores, cargos, funcionarios } = useSggPessoal(idSgg);
  const cad = useCadastro("funcionario");
  const [sel, setSel] = useState<LinhaFuncionario[]>([]);
  const linhas = useMemo(
    () =>
      idSgg
        ? planoFuncionarios(
            todas.filter((f) => f.empresa_cnpj === cnpj),
            idSgg,
            config,
            setores.data ?? [],
            cargos.data ?? [],
            funcionarios.data ?? [],
          )
        : [],
    [todas, cnpj, idSgg, config, setores.data, cargos.data, funcionarios.data],
  );

  const escolher = (
    campo: "funcSexo" | "funcCargo" | "funcSetor",
    cpf: string,
    v: string,
  ) =>
    setConfig((c) => {
      const m = { ...c[campo] } as Record<string, string>;
      if (v) m[cpf] = v;
      else delete m[cpf];
      // trocou o cargo: o setor escolhido antes pode não valer mais
      const extra =
        campo === "funcCargo"
          ? {
              funcSetor: Object.fromEntries(
                Object.entries(c.funcSetor).filter(([k]) => k !== cpf),
              ),
            }
          : {};
      return { ...c, ...extra, [campo]: m };
    });

  const colunas = useMemo(
    () =>
      h.columns([
        h.accessor("status", {
          header: "Status",
          cell: (i) => (
            <Badge status={i.getValue()} titulo={i.row.original.motivo} />
          ),
        }),
        h.accessor((r) => r.ficha.nome, { id: "nome", header: "Funcionário" }),
        h.accessor((r) => cpfFormatado(r.ficha.cpf), {
          id: "cpf",
          header: "CPF",
        }),
        h.accessor((r) => r.ficha.data_admissao ?? "", {
          id: "adm",
          header: "Admissão",
        }),
        h.accessor((r) => `${r.ficha.funcao} · ${r.ficha.cbo}`, {
          id: "funcao",
          header: "Função (ficha) · CBO",
        }),
        h.accessor((r) => r.cargo?.cargo ?? "", {
          id: "cargo",
          header: "Cargo no SGG",
          cell: (i) => {
            const r = i.row.original;
            if (r.existente)
              return <span className="muted pequeno">{r.existente.cargo}</span>;
            return (
              <select
                className="inp"
                aria-label={`Cargo de ${r.ficha.nome}`}
                value={r.cargo?.id_cargo ?? ""}
                onChange={(e) =>
                  escolher("funcCargo", r.ficha.cpf, e.target.value)
                }
              >
                <option value="">— escolher —</option>
                {r.cargosPossiveis.map((c) => (
                  <option key={c.id_cargo} value={c.id_cargo}>
                    {c.cargo} · {c.CBO}
                  </option>
                ))}
              </select>
            );
          },
        }),
        h.accessor((r) => r.setor?.setor ?? "", {
          id: "setor",
          header: "Setor (do cargo)",
          cell: (i) => {
            const r = i.row.original;
            if (r.existente)
              return <span className="muted pequeno">{r.existente.setor}</span>;
            const naFicha = r.ficha.setor_ficha && (
              <span className="muted pequeno">
                na ficha: {r.ficha.setor_ficha}
              </span>
            );
            if (r.setor && r.setoresPossiveis.length <= 1)
              return (
                <span className="sexo-cel">
                  {r.setor.setor}
                  {naFicha}
                </span>
              );
            return (
              <span className="sexo-cel">
                <select
                  className="inp"
                  aria-label={`Setor de ${r.ficha.nome}`}
                  value={r.setor?.id_setor ?? ""}
                  onChange={(e) =>
                    escolher("funcSetor", r.ficha.cpf, e.target.value)
                  }
                >
                  <option value="">— escolher —</option>
                  {r.setoresPossiveis.map((s) => (
                    <option key={s.id_setor} value={s.id_setor}>
                      {s.setor}
                    </option>
                  ))}
                </select>
                {naFicha}
              </span>
            );
          },
        }),
        h.accessor((r) => r.sexo ?? "", {
          id: "sexo",
          header: "Sexo",
          cell: (i) => {
            const r = i.row.original;
            if (r.existente)
              return <span className="muted pequeno">{r.existente.sexo}</span>;
            return (
              <span className="sexo-cel">
                <select
                  className="inp inp-curto"
                  aria-label={`Sexo de ${r.ficha.nome}`}
                  value={r.sexo ?? ""}
                  onChange={(e) =>
                    escolher("funcSexo", r.ficha.cpf, e.target.value)
                  }
                >
                  <option value="">—</option>
                  <option value="M">M</option>
                  <option value="F">F</option>
                </select>
                {r.sexoDaFicha ? (
                  <span className="muted pequeno">da ficha</span>
                ) : (
                  !r.sexoManual && (
                    <span
                      className={`muted pequeno conf-${r.sugestao.confianca}`}
                      title={`Sugestão pelo primeiro nome (${r.sugestao.primeiroNome})`}
                    >
                      {r.sexo
                        ? `sugerido · ${CONF[r.sugestao.confianca]}`
                        : CONF.baixa}
                    </span>
                  )
                )}
              </span>
            );
          },
        }),
        h.accessor(
          (r) =>
            r.motivo ?? (r.existente ? `#${r.existente.id_funcionario}` : ""),
          {
            id: "obs",
            header: "Obs.",
            cell: (i) => (
              <span className={i.row.original.motivo ? "aviso" : "muted"}>
                {i.getValue()}
              </span>
            ),
          },
        ),
        h.display({
          id: "res",
          header: "Resultado",
          cell: (i) => <ResultadoCel r={cad.resultados[i.row.original.key]} />,
        }),
      ]),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cad.resultados, config.funcSexo, config.funcCargo, config.funcSetor],
  );

  const pend = setores.isPending || cargos.isPending || funcionarios.isPending;
  const erro = setores.error ?? cargos.error ?? funcionarios.error;
  const revisar = linhas.filter(
    (l) =>
      l.status === "falta" &&
      !l.sexoManual &&
      !l.sexoDaFicha &&
      l.sugestao.confianca !== "alta",
  ).length;
  const porOcr = todas.some((f) => f.origem === "ocr");

  return (
    <>
      <Card titulo="Funcionários — ficha de registro dos empregados">
        <p className="muted">
          Depois de <b>Setores</b> e <b>Cargos</b>: cada funcionário da ficha é
          cadastrado no cargo do SGG com a mesma função/CBO, no setor desse
          cargo. Aceita a <i>Ficha de registro dos empregados</i> (sem sexo:
          sugerido pelo primeiro nome — confira) e o{" "}
          <i>Registro de empregado</i> (traz o sexo; se o PDF for só imagem, é
          lido por OCR). Os dados ficam só neste navegador.
        </p>
        {fichas.data ? (
          <div className="linha-campos">
            <span>
              ✓ <b>{fichas.data.arquivo}</b> · {todas.length} funcionários
              {porOcr && " · lido por OCR: confira nomes, CPF e datas"}
            </span>
            <button
              className="btn btn-ghost"
              disabled={limpar.isPending}
              onClick={() => limpar.mutate()}
            >
              Trocar ficha
            </button>
          </div>
        ) : (
          <>
            <ArquivoPdf
              rotulo="Ficha de registro (PDF)"
              arquivo={arquivo}
              onArquivo={setArquivo}
            />
            <div className="acao">
              <button
                className="btn btn-primary"
                disabled={!arquivo || ler.isPending}
                onClick={() => arquivo && ler.mutate(arquivo)}
              >
                {ler.isPending
                  ? ocr
                    ? `OCR: página ${Math.min(ocr.feitas + 1, ocr.total)} de ${ocr.total}…`
                    : "Lendo…"
                  : "Ler ficha"}
              </button>
              {ler.isError && <ErroBox erro={ler.error} />}
            </div>
          </>
        )}
        {empresas.length > 1 && (
          <label className="campo">
            Empresa da ficha
            <select
              value={cnpj ?? ""}
              onChange={(e) => setCnpj(e.target.value)}
            >
              {empresas.map((e) => (
                <option key={e.cnpj} value={e.cnpj}>
                  {e.nome} · {e.cnpj} ({e.n})
                </option>
              ))}
            </select>
          </label>
        )}
        {cnpj &&
          (cadastros.isPending ? (
            <Carregando texto="Procurando a empresa no SGG…" linhas={2} />
          ) : cadastros.isError ? (
            <ErroBox erro={cadastros.error} />
          ) : lista.length ? (
            <EscolhaCadastro
              cadastros={lista}
              idSgg={idSgg}
              onVincular={vincular}
            />
          ) : (
            <p className="aviso-box">
              Nenhuma empresa com o CNPJ {cnpj} no SGG — cadastre a empresa
              primeiro.
            </p>
          ))}
      </Card>

      {idSgg && (
        <Card
          titulo={`Funcionários → SGG #${idSgg}`}
          extra={!pend && !erro ? <Resumo itens={linhas} /> : undefined}
        >
          {pend ? (
            <Carregando texto="Consultando setores, cargos e funcionários no SGG…" />
          ) : erro ? (
            <ErroBox erro={erro} />
          ) : (
            <>
              {revisar > 0 && (
                <p className="aviso-box">
                  {revisar} funcionário{revisar > 1 ? "s" : ""} com sexo
                  sugerido só pela terminação do nome ou sem palpite — confira a
                  coluna Sexo antes de cadastrar.
                </p>
              )}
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
                recurso="funcionario"
                executando={cad.isPending}
                onConfirmar={(i) => cad.mutate(i)}
              />
            </>
          )}
        </Card>
      )}
    </>
  );
}
