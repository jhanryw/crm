"use client";

/**
 * Indicadores comerciais do período (Qarvon): o que está em oportunidade, o que
 * é receita confirmada e o que foi cancelado, lado a lado. A conta é do banco
 * (`/api/v1/reports/indicadores`); abaixo de gestor, são os números da pessoa.
 */
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import { formatCents } from "@/lib/money";

interface Indicadores {
  moeda: string;
  leads_recebidos: number;
  contatos_atendidos: number;
  oportunidades_abertas: number;
  valor_em_oportunidades_cents: number;
  oportunidades_ganhas: number;
  taxa_de_conversao: number | null;
  vendas_confirmadas: number;
  receita_confirmada_cents: number;
  ticket_medio_cents: number | null;
  valor_pendente_cents: number;
  valor_cancelado_cents: number;
  tempo_medio_de_atendimento_segundos: number | null;
  motivos_de_perda: Array<{ motivo: string; total: number }>;
  etapas: Array<{ pipeline: string; etapa: string; etapa_id: string; oportunidades: number; valor_cents: number; dias_medios_na_etapa: number | null }>;
}

export function IndicadoresComerciais({
  periodoInicial,
  vendedores,
}: {
  periodoInicial: { de: string; ate: string };
  /** Vazio para quem não é gestor: a rota já recorta pela própria pessoa. */
  vendedores: Array<{ id: string; nome: string }>;
}) {
  const t = useT();
  const [de, setDe] = useState(periodoInicial.de);
  const [ate, setAte] = useState(periodoInicial.ate);
  const [vendedor, setVendedor] = useState("");
  const { data, isError } = useQuery({
    queryKey: ["vendas", "indicadores", de, ate, vendedor],
    queryFn: async () => {
      const q = new URLSearchParams({ de, ate, ...(vendedor ? { vendedor } : {}) });
      return (await apiClient.get<{ data: Indicadores }>(`/api/v1/reports/indicadores?${q}`)).data;
    },
  });

  const dinheiro = (c: number | null) => (c === null || !data ? "—" : formatCents(c, data.moeda));
  const cartoes: Array<[string, string]> = data
    ? [
        [t("Leads recebidos"), String(data.leads_recebidos)],
        [t("Contatos atendidos"), String(data.contatos_atendidos)],
        [t("Oportunidades abertas"), `${data.oportunidades_abertas} · ${dinheiro(data.valor_em_oportunidades_cents)}`],
        [t("Oportunidades ganhas"), String(data.oportunidades_ganhas)],
        [t("Vendas confirmadas"), String(data.vendas_confirmadas)],
        [t("Receita confirmada"), dinheiro(data.receita_confirmada_cents)],
        [t("Ticket médio"), dinheiro(data.ticket_medio_cents)],
        [t("Conversão"), data.taxa_de_conversao === null ? "—" : `${Math.round(data.taxa_de_conversao * 100)}%`],
        [t("Pendente"), dinheiro(data.valor_pendente_cents)],
        [t("Cancelado"), dinheiro(data.valor_cancelado_cents)],
        [
          t("Tempo médio de atendimento (min)"),
          data.tempo_medio_de_atendimento_segundos === null
            ? "—"
            : String(Math.round(data.tempo_medio_de_atendimento_segundos / 60)),
        ],
      ]
    : [];

  return (
    <section className="flex flex-col gap-3" data-testid="indicadores-comerciais">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-base font-semibold">{t("Indicadores comerciais")}</h2>
        <input type="date" aria-label={t("De")} value={de} onChange={(e) => setDe(e.target.value)} className="h-9 rounded-md border border-border bg-transparent px-2 text-sm" />
        <input type="date" aria-label={t("Até")} value={ate} onChange={(e) => setAte(e.target.value)} className="h-9 rounded-md border border-border bg-transparent px-2 text-sm" />
        {vendedores.length > 0 && (
          <select aria-label={t("Vendedor")} value={vendedor} onChange={(e) => setVendedor(e.target.value)} className="h-9 rounded-md border border-border bg-transparent px-2 text-sm">
            <option value="">{t("Todos os vendedores")}</option>
            {vendedores.map((v) => (
              <option key={v.id} value={v.id}>
                {v.nome}
              </option>
            ))}
          </select>
        )}
      </div>
      {isError && <p className="text-sm text-destructive">{t("Não foi possível carregar os indicadores.")}</p>}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {cartoes.map(([rotulo, valor]) => (
          <div key={rotulo} className="rounded-md border border-border p-3">
            <p className="text-xs text-text-muted">{rotulo}</p>
            <p className="text-lg font-semibold tabular-nums">{valor}</p>
          </div>
        ))}
      </div>
      {data && data.etapas.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-text-muted">
              <tr>
                <th>{t("Funil / etapa")}</th>
                <th>{t("Abertas")}</th>
                <th>{t("Valor")}</th>
                <th>{t("Dias médios na etapa")}</th>
              </tr>
            </thead>
            <tbody>
              {data.etapas.map((e) => (
                <tr key={e.etapa_id} className="border-t border-border">
                  <td>{`${e.pipeline} · ${e.etapa}`}</td>
                  <td>{e.oportunidades}</td>
                  <td>{dinheiro(e.valor_cents)}</td>
                  <td>{e.dias_medios_na_etapa ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && data.motivos_de_perda.length > 0 && (
        <p className="text-sm text-text-muted">
          {t("Motivos de perda")}: {data.motivos_de_perda.map((m) => `${m.motivo} (${m.total})`).join(", ")}
        </p>
      )}
    </section>
  );
}
