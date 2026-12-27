/** Contas do painel de marketing. Sem denominador, o indicador é `null` — nunca zero inventado. */
export interface ResumoDoBanco {
  moeda: string;
  meta: { spend_cents: number; impressions: number; clicks: number; link_clicks: number; results: number; conversations: number; moedas: string[] };
  crm: {
    leads: number;
    leads_meta: number;
    leads_meta_compraram: number;
    leads_sem_origem: number;
    vendas: number;
    vendas_meta: number;
    vendas_sem_origem: number;
    receita_cents: number;
    receita_meta_cents: number;
    receita_sem_origem_cents: number;
  };
}

const razao = (a: number, b: number): number | null => (b > 0 ? a / b : null);

export function indicadoresDeMarketing({ moeda, meta, crm }: ResumoDoBanco, margem?: number) {
  // Gasto em moeda diferente da empresa não se compara com a receita.
  const moedaDivergente = meta.moedas.some((m) => m !== moeda);
  const gasto = moedaDivergente ? 0 : meta.spend_cents;
  const cpm = razao(meta.spend_cents * 1000, meta.impressions);
  return {
    moeda_divergente: moedaDivergente,
    // Métricas da Meta
    cpm_cents: cpm,
    cpc_cents: razao(meta.spend_cents, meta.clicks),
    ctr: razao(meta.clicks, meta.impressions),
    // Métricas cruzadas com o CRM
    cpl_cents: gasto > 0 ? razao(gasto, crm.leads_meta) : null,
    cpa_cents: gasto > 0 ? razao(gasto, crm.vendas_meta) : null,
    roas: razao(crm.receita_meta_cents, gasto),
    // ROI exige margem informada: o CRM não conhece o custo do que foi vendido.
    roi: margem === undefined || gasto <= 0 ? null : (crm.receita_meta_cents * margem - gasto) / gasto,
    ticket_medio_cents: razao(crm.receita_meta_cents, crm.vendas_meta),
    taxa_de_conversao: razao(crm.leads_meta_compraram, crm.leads_meta),
    cobertura_de_leads: razao(crm.leads - crm.leads_sem_origem, crm.leads),
    cobertura_de_receita: razao(crm.receita_cents - crm.receita_sem_origem_cents, crm.receita_cents),
  };
}
