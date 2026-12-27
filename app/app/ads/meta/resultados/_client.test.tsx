// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

import { indicadoresDeMarketing, type ResumoDoBanco } from "@/lib/marketing/indicadores";

const resumo: ResumoDoBanco = {
  moeda: "BRL",
  meta: { spend_cents: 10000, impressions: 1000, clicks: 50, link_clicks: 40, results: 3, conversations: 2, moedas: ["BRL"] },
  crm: { leads: 3, leads_meta: 2, leads_meta_compraram: 1, leads_sem_origem: 1, vendas: 1, vendas_meta: 1, vendas_sem_origem: 0, receita_cents: 30000, receita_meta_cents: 30000, receita_sem_origem_cents: 0 },
};
vi.mock("@/lib/api/client", () => ({
  apiClient: {
    get: async () => ({
      data: {
        ...resumo,
        indicadores: indicadoresDeMarketing(resumo),
        confianca: { confirmada: 1, inferida: 1, manual: 0, desconhecida: 1 },
        campanhas: [{ campaign_id: "c1", campanha: "Natal", spend_cents: 10000, impressions: 1000, clicks: 50, leads: 2, vendas: 1, receita_cents: 30000 }],
        vendedores: [], contas: ["act_1"], opcoes_de_campanha: [{ id: "c1", nome: "Natal" }],
        sem_origem: [{ contact_id: "99990000-0000-4000-8000-000000000000", nome: "Fulano" }],
        sincronizacoes: [],
      },
    }),
  },
}));

import { ResultadosDeMarketing } from "./_client";

afterEach(cleanup);

describe("resultados de marketing", () => {
  it("separa o que é da Meta do que é do CRM e lista quem está sem origem", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ResultadosDeMarketing periodoInicial={{ de: "2026-03-01", ate: "2026-03-31" }} vendedores={[]} />
      </QueryClientProvider>,
    );
    expect(await screen.findByText("Informado pela Meta")).toBeDefined();
    expect(screen.getByText("Medido no CRM")).toBeDefined();
    expect(screen.getByText("3.00x", { selector: "div" })).toBeDefined();
    expect(screen.getByText("informe a margem")).toBeDefined();
    expect(screen.getByText("Fulano")).toBeDefined();
  });
});
