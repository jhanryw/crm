import { describe, expect, it, vi } from "vitest";

const ler = vi.fn();
vi.mock("@/lib/plataformas-de-anuncio/credenciais-de-leitura", () => ({
  lerCredencialDeLeitura: async () => ({ ok: true, credencial: { accessToken: "t", contaPadrao: "act_1" } }),
}));
vi.mock("@/lib/plataformas-de-anuncio/meta/insights", () => ({ lerInsightsPorDia: (...a: unknown[]) => ler(...a) }));

import { paraLinha, sincronizarConta } from "./sincronizar";

function banco(estado: unknown) {
  const gravados: Array<Record<string, unknown>> = [];
  const admin = {
    from: () => ({
      select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: estado, error: null }) }) }) }),
      upsert: async (v: Record<string, unknown>) => (gravados.push(v), { error: null }),
    }),
  } as never;
  return { admin, gravados };
}

const agora = Date.parse("2026-03-20T12:00:00Z");

describe("sincronização da Meta", () => {
  it("converte a linha em centavos e conta conversas iniciadas", () => {
    expect(
      paraLinha("o", "act_1", {
        ad_id: "1", date_start: "2026-03-01", spend: "12.34", impressions: "100",
        actions: [{ action_type: "onsite_conversion.messaging_conversation_started_7d", value: "3" }],
      }, "brl"),
    ).toMatchObject({ spend_cents: 1234, impressions: 100, conversations: 3, currency: "BRL" });
  });

  it("incremental: relê só 3 dias antes do último", async () => {
    ler.mockReset().mockResolvedValue({ ok: true, dados: [] });
    const { admin } = banco({ sincronizado_ate: "2026-03-19", ultima_tentativa_em: null, proxima_tentativa_em: null });
    await sincronizarConta(admin, "o", "act_1", { intervaloMinimoMs: 0, agora });
    expect(ler).toHaveBeenCalledTimes(1);
    expect(ler.mock.calls[0]!.slice(2)).toEqual(["2026-03-16", "2026-03-20"]);
  });

  it("limite da API marca espera e não insiste", async () => {
    ler.mockReset().mockResolvedValue({ ok: false, falha: "limite_de_chamadas" });
    const { admin, gravados } = banco(null);
    expect(await sincronizarConta(admin, "o", "act_1", { intervaloMinimoMs: 0, agora })).toEqual({ ok: false, motivo: "limite_de_chamadas" });
    expect(ler).toHaveBeenCalledTimes(1);
    expect(gravados[0]).toMatchObject({ ultimo_erro: "limite_de_chamadas" });
    const esperando = banco({ proxima_tentativa_em: new Date(agora + 1000).toISOString() });
    ler.mockClear();
    expect((await sincronizarConta(esperando.admin, "o", "act_1", { intervaloMinimoMs: 0, agora })).ok).toBe(false);
    expect(ler).not.toHaveBeenCalled();
  });
});
