/**
 * Sincronização incremental das métricas da Meta para `ads_metricas_diarias`.
 * Relê os últimos 3 dias (a plataforma reprocessa atribuição), em blocos de 7.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { lerCredencialDeLeitura } from "@/lib/plataformas-de-anuncio/credenciais-de-leitura";
import { lerInsightsPorDia, type LinhaDiariaCrua } from "@/lib/plataformas-de-anuncio/meta/insights";

const DIA = 86_400_000;
const data = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const numero = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const inteiro = (v: unknown) => Math.round(numero(v));

export function paraLinha(org: string, conta: string, l: LinhaDiariaCrua, moeda: string) {
  if (!l.ad_id || !l.date_start) return null;
  return {
    organization_id: org,
    platform: "meta_ads",
    account_id: conta,
    ad_id: l.ad_id,
    data: l.date_start,
    ad_name: l.ad_name ?? null,
    adset_id: l.adset_id ?? null,
    adset_name: l.adset_name ?? null,
    campaign_id: l.campaign_id ?? null,
    campaign_name: l.campaign_name ?? null,
    currency: (l.account_currency ?? moeda).toUpperCase(),
    spend_cents: Math.round(numero(l.spend) * 100),
    impressions: inteiro(l.impressions),
    clicks: inteiro(l.clicks),
    link_clicks: inteiro(l.inline_link_clicks),
    results: (l.results ?? []).reduce((s, r) => s + numero(r.values?.[0]?.value), 0),
    conversations: (l.actions ?? [])
      .filter((a) => a.action_type === "onsite_conversion.messaging_conversation_started_7d")
      .reduce((s, a) => s + numero(a.value), 0),
    synced_at: new Date().toISOString(),
  };
}

export type ResultadoDaSincronizacao =
  | { ok: true; linhas: number }
  | { ok: false; motivo: string };

export async function sincronizarConta(
  admin: SupabaseClient,
  org: string,
  conta: string,
  { intervaloMinimoMs, agora = Date.now() }: { intervaloMinimoMs: number; agora?: number },
): Promise<ResultadoDaSincronizacao> {
  const { data: estado, error } = await admin
    .from("ads_sincronizacoes")
    .select("sincronizado_ate, ultima_tentativa_em, proxima_tentativa_em")
    .eq("organization_id", org)
    .eq("account_id", conta)
    .maybeSingle();
  if (error) return { ok: false, motivo: "leitura_falhou" };
  const e = estado as { sincronizado_ate: string | null; ultima_tentativa_em: string | null; proxima_tentativa_em: string | null } | null;
  if (e?.proxima_tentativa_em && Date.parse(e.proxima_tentativa_em) > agora) return { ok: false, motivo: "aguardando" };
  if (e?.ultima_tentativa_em && agora - Date.parse(e.ultima_tentativa_em) < intervaloMinimoMs) {
    return { ok: false, motivo: "recente" };
  }

  const credencial = await lerCredencialDeLeitura(admin, org, "meta_ads");
  if (!credencial.ok) return { ok: false, motivo: credencial.motivo };

  const gravarEstado = (campos: Record<string, unknown>) =>
    admin.from("ads_sincronizacoes").upsert(
      { organization_id: org, account_id: conta, ultima_tentativa_em: new Date(agora).toISOString(), ...campos },
      { onConflict: "organization_id,account_id" },
    );

  let inicio = e?.sincronizado_ate ? Date.parse(e.sincronizado_ate) - 3 * DIA : agora - 30 * DIA;
  let linhas = 0;
  while (inicio <= agora) {
    const fim = Math.min(inicio + 6 * DIA, agora);
    const leitura = await lerInsightsPorDia(credencial.credencial.accessToken, conta, data(inicio), data(fim));
    if (!leitura.ok) {
      const horas = leitura.falha === "limite_de_chamadas" || leitura.falha === "transitorio" ? 1 : 6;
      await gravarEstado({ ultimo_erro: leitura.falha, proxima_tentativa_em: new Date(agora + horas * 3_600_000).toISOString() });
      return { ok: false, motivo: leitura.falha };
    }
    const novas = leitura.dados.map((l) => paraLinha(org, conta, l, "BRL")).filter((l) => l !== null);
    if (novas.length) {
      const { error: erroAoGravar } = await admin
        .from("ads_metricas_diarias")
        .upsert(novas, { onConflict: "organization_id,platform,ad_id,data" });
      if (erroAoGravar) return { ok: false, motivo: "gravacao_falhou" };
      linhas += novas.length;
    }
    // Progresso gravado por bloco: uma falha no meio não repete o que já veio.
    await gravarEstado({ sincronizado_ate: data(fim), ultimo_erro: null, proxima_tentativa_em: null });
    inicio = fim + DIA;
  }
  await gravarEstado({ ultimo_sucesso_em: new Date(agora).toISOString(), sincronizado_ate: data(agora), ultimo_erro: null });
  return { ok: true, linhas };
}
