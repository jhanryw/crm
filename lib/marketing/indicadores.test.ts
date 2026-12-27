import { describe, expect, it } from "vitest";

import { indicadoresDeMarketing, type ResumoDoBanco } from "./indicadores";

const base: ResumoDoBanco = {
  moeda: "BRL",
  meta: { spend_cents: 100_000, impressions: 50_000, clicks: 500, link_clicks: 400, results: 80, conversations: 60, moedas: ["BRL"] },
  crm: {
    leads: 50, leads_meta: 40, leads_meta_compraram: 4, leads_sem_origem: 10, vendas: 8, vendas_meta: 5,
    vendas_sem_origem: 3, receita_cents: 500_000, receita_meta_cents: 300_000, receita_sem_origem_cents: 200_000,
  },
};

describe("indicadores de marketing", () => {
  it("calcula CPL, CPA, ROAS, ROI, ticket, conversão e cobertura", () => {
    expect(indicadoresDeMarketing(base, 0.5)).toMatchObject({
      cpl_cents: 2500, cpa_cents: 20_000, roas: 3, roi: 0.5, ticket_medio_cents: 60_000,
      taxa_de_conversao: 0.1, cobertura_de_leads: 0.8, cobertura_de_receita: 0.6,
      cpm_cents: 2000, cpc_cents: 200, ctr: 0.01,
    });
  });
  it("sem margem não há ROI; sem denominador não há número", () => {
    expect(indicadoresDeMarketing(base).roi).toBeNull();
    const vazio = { ...base, meta: { ...base.meta, spend_cents: 0, impressions: 0, clicks: 0, moedas: [] } };
    expect(indicadoresDeMarketing(vazio)).toMatchObject({ cpl_cents: null, roas: null, cpm_cents: null, ctr: null });
  });
  it("gasto em outra moeda não vira ROAS", () => {
    expect(indicadoresDeMarketing({ ...base, meta: { ...base.meta, moedas: ["USD"] } })).toMatchObject({
      moeda_divergente: true, roas: null, cpl_cents: null,
    });
  });
});
