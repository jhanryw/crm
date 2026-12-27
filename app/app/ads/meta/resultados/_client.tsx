"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import { showApiError } from "@/components/feedback/ApiErrorToast";
import type { indicadoresDeMarketing, ResumoDoBanco } from "@/lib/marketing/indicadores";
import { formatCents } from "@/lib/money";

interface Painel extends ResumoDoBanco {
  indicadores: ReturnType<typeof indicadoresDeMarketing>;
  confianca: Record<"confirmada" | "inferida" | "manual" | "desconhecida", number>;
  campanhas: Array<{ campaign_id: string | null; campanha: string | null; spend_cents: number; impressions: number; clicks: number; leads: number; vendas: number; receita_cents: number }>;
  vendedores: Array<{ user_id: string | null; leads: number; leads_meta: number; vendas: number; receita_cents: number }>;
  contas: string[];
  opcoes_de_campanha: Array<{ id: string; nome: string | null }>;
  sem_origem: Array<{ contact_id: string; nome: string | null }>;
  sincronizacoes: Array<{ account_id: string; ultimo_sucesso_em: string | null; ultimo_erro: string | null }>;
}

const campoCss = "h-9 rounded-md border border-border bg-transparent px-2 text-sm";

export function ResultadosDeMarketing({
  periodoInicial,
  vendedores,
}: {
  periodoInicial: { de: string; ate: string };
  vendedores: Array<{ id: string; nome: string }>;
}) {
  const t = useT();
  const qc = useQueryClient();
  const [filtro, setFiltro] = useState({ de: periodoInicial.de, ate: periodoInicial.ate, conta: "", campanha: "", vendedor: "", margem: "" });
  const [contaNova, setContaNova] = useState("");
  const [sincronizando, setSincronizando] = useState(false);
  const mudar = (k: keyof typeof filtro) => (e: { target: { value: string } }) => setFiltro((f) => ({ ...f, [k]: e.target.value }));

  const { data, isError, isLoading } = useQuery({
    queryKey: ["marketing", "resultados", filtro],
    queryFn: async () => {
      const q = new URLSearchParams(Object.entries(filtro).filter(([, v]) => v !== ""));
      return (await apiClient.get<{ data: Painel }>(`/api/v1/ads/meta/resultados?${q}`)).data;
    },
  });
  const atualizar = () => qc.invalidateQueries({ queryKey: ["marketing"] });

  const conta = contaNova.trim() || filtro.conta || data?.sincronizacoes[0]?.account_id || "";
  async function sincronizar() {
    setSincronizando(true);
    try {
      const account_id = conta.startsWith("act_") ? conta : `act_${conta}`;
      const { data: r } = await apiClient.post<{ data: { ok: boolean; motivo?: string } }>("/api/v1/ads/meta/sincronizar", { account_id });
      if (r.ok) toast.success(t("Métricas sincronizadas."));
      else toast.error(`${t("Não foi possível sincronizar agora.")} (${r.motivo})`);
      atualizar();
    } catch (e) {
      showApiError(e);
    } finally {
      setSincronizando(false);
    }
  }

  async function informarOrigem(contactId: string, canal: string) {
    try {
      await apiClient.post(`/api/v1/contacts/${contactId}/atribuicao`, { canal });
      toast.success(t("Origem registrada."));
      atualizar();
    } catch (e) {
      showApiError(e);
    }
  }

  const dinheiro = (c: number | null) => (c === null || !data ? "—" : formatCents(Math.round(c), data.moeda));
  const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(1)}%`);
  const nomeDe = (id: string | null) => vendedores.find((v) => v.id === id)?.nome ?? t("Sem vendedor");
  const i = data?.indicadores;

  const grupo = (titulo: string, cartoes: Array<[string, string]>) => (
    <section>
      <h2 className="mb-2 text-sm font-semibold">{titulo}</h2>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {cartoes.map(([rotulo, valor]) => (
          <div key={rotulo} className="rounded-md border border-border p-3">
            <div className="text-xs text-text-muted">{rotulo}</div>
            <div className="text-lg font-semibold">{valor}</div>
          </div>
        ))}
      </div>
    </section>
  );
  const tabela = (titulo: string, cabecalho: string[], linhas: Array<Array<string | number>>) => (
    <section className="overflow-x-auto">
      <h2 className="mb-2 text-sm font-semibold">{titulo}</h2>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-text-muted">{cabecalho.map((c) => <th key={c} className="p-2">{c}</th>)}</tr>
        </thead>
        <tbody>
          {linhas.map((l, n) => (
            <tr key={n} className="border-t border-border">{l.map((v, k) => <td key={k} className="p-2">{v}</td>)}</tr>
          ))}
          {linhas.length === 0 && <tr><td className="p-2 text-text-muted" colSpan={cabecalho.length}>{t("Nada no período.")}</td></tr>}
        </tbody>
      </table>
    </section>
  );

  return (
    <div className="flex flex-col gap-5" data-testid="resultados-de-marketing">
      <div className="flex flex-wrap items-end gap-2">
        <input aria-label={t("De")} type="date" className={campoCss} value={filtro.de} onChange={mudar("de")} />
        <input aria-label={t("Até")} type="date" className={campoCss} value={filtro.ate} onChange={mudar("ate")} />
        <select aria-label={t("Conta de anúncios")} className={campoCss} value={filtro.conta} onChange={mudar("conta")}>
          <option value="">{t("Todas as contas")}</option>
          {data?.contas.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select aria-label={t("Campanha")} className={campoCss} value={filtro.campanha} onChange={mudar("campanha")}>
          <option value="">{t("Todas as campanhas")}</option>
          {data?.opcoes_de_campanha.map((c) => <option key={c.id} value={c.id}>{c.nome ?? c.id}</option>)}
        </select>
        <select aria-label={t("Vendedor")} className={campoCss} value={filtro.vendedor} onChange={mudar("vendedor")}>
          <option value="">{t("Todos os vendedores")}</option>
          {vendedores.map((v) => <option key={v.id} value={v.id}>{v.nome}</option>)}
        </select>
        <input aria-label={t("Margem (%)")} placeholder={t("Margem (%)")} type="number" min={0} max={100} className={`${campoCss} w-28`} value={filtro.margem} onChange={mudar("margem")} />
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <input aria-label={t("Conta para sincronizar")} placeholder="act_1234567890" className={campoCss} value={contaNova} onChange={(e) => setContaNova(e.target.value)} />
        <Button onClick={sincronizar} disabled={sincronizando || !conta}>{t("Sincronizar agora")}</Button>
        {data?.sincronizacoes.map((s) => (
          <span key={s.account_id} className="text-xs text-text-muted">
            {s.account_id}: {s.ultimo_sucesso_em ? new Date(s.ultimo_sucesso_em).toLocaleString() : t("nunca")}
            {s.ultimo_erro ? ` · ${s.ultimo_erro}` : ""}
          </span>
        ))}
      </div>

      {isError && <p className="text-sm text-destructive">{t("Não foi possível calcular os resultados.")}</p>}
      {isLoading && <p className="text-sm text-text-muted">{t("Carregando…")}</p>}

      {data && i && (
        <>
          {i.moeda_divergente && <p className="text-sm text-destructive">{t("A conta de anúncios usa outra moeda: custos e retorno não são comparados.")}</p>}
          {grupo(t("Informado pela Meta"), [
            [t("Investimento"), data.meta.moedas.length === 1 ? formatCents(data.meta.spend_cents, data.meta.moedas[0]!) : "—"],
            [t("Impressões"), String(data.meta.impressions)],
            [t("Cliques"), String(data.meta.clicks)],
            ["CTR", pct(i.ctr)],
            ["CPC", dinheiro(i.cpc_cents)],
            ["CPM", dinheiro(i.cpm_cents)],
            [t("Conversas iniciadas"), String(data.meta.conversations)],
            [t("Resultados"), String(data.meta.results)],
          ])}
          {grupo(t("Medido no CRM"), [
            [t("Leads atribuídos à Meta"), String(data.crm.leads_meta)],
            [t("Vendas atribuídas"), String(data.crm.vendas_meta)],
            [t("Faturamento atribuído"), dinheiro(data.crm.receita_meta_cents)],
            ["ROAS", i.roas === null ? "—" : `${i.roas.toFixed(2)}x`],
            ["ROI", i.roi === null ? t("informe a margem") : pct(i.roi)],
            [t("Custo por lead"), dinheiro(i.cpl_cents)],
            [t("Custo por venda"), dinheiro(i.cpa_cents)],
            [t("Conversão"), pct(i.taxa_de_conversao)],
            [t("Ticket médio"), dinheiro(i.ticket_medio_cents)],
          ])}
          {grupo(t("Cobertura da atribuição"), [
            [t("Leads com origem"), pct(i.cobertura_de_leads)],
            [t("Confirmada"), String(data.confianca.confirmada)],
            [t("Inferida"), String(data.confianca.inferida)],
            [t("Manual"), String(data.confianca.manual)],
            [t("Sem origem (leads)"), String(data.crm.leads_sem_origem)],
            [t("Sem origem (vendas)"), `${data.crm.vendas_sem_origem} · ${dinheiro(data.crm.receita_sem_origem_cents)}`],
          ])}
          {tabela(
            t("Por campanha"),
            [t("Campanha"), t("Investimento"), t("Impressões"), t("Cliques"), t("Leads"), t("Vendas"), t("Faturamento"), "ROAS"],
            data.campanhas.map((c) => [
              c.campanha ?? t("Campanha não identificada"), dinheiro(c.spend_cents), c.impressions, c.clicks, c.leads, c.vendas,
              dinheiro(c.receita_cents), c.spend_cents > 0 && !i.moeda_divergente ? `${(c.receita_cents / c.spend_cents).toFixed(2)}x` : "—",
            ]),
          )}
          {tabela(
            t("Por vendedor"),
            [t("Vendedor"), t("Leads"), t("Leads atribuídos à Meta"), t("Vendas"), t("Faturamento")],
            data.vendedores.map((v) => [nomeDe(v.user_id), v.leads, v.leads_meta, v.vendas, dinheiro(v.receita_cents)]),
          )}
          {data.sem_origem.length > 0 && (
            <section>
              <h2 className="mb-2 text-sm font-semibold">{t("Leads sem origem identificada")}</h2>
              <ul className="flex flex-col gap-1">
                {data.sem_origem.map((c) => (
                  <li key={c.contact_id} className="flex items-center justify-between gap-2 text-sm">
                    <a className="underline" href={`/app/contacts/${c.contact_id}`}>{c.nome ?? c.contact_id.slice(0, 8)}</a>
                    <select aria-label={t("Informar origem")} className={campoCss} value="" onChange={(e) => e.target.value && informarOrigem(c.contact_id, e.target.value)}>
                      <option value="">{t("Informar origem")}</option>
                      <option value="meta_ads">Meta Ads</option>
                      <option value="google_ads">Google Ads</option>
                      <option value="indicacao">{t("Indicação")}</option>
                      <option value="organico">{t("Orgânico")}</option>
                      <option value="outro">{t("Outro")}</option>
                    </select>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
