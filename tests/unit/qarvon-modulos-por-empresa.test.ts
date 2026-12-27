import { describe, expect, it, vi } from "vitest";

import { AREAS, caminhoBloqueado, consumidorBloqueado, ferramentaBloqueada, jobBloqueado, type AreaId } from "@/lib/areas/catalogo";
import { areasBloqueadas } from "@/lib/areas/servidor";
import { dispatchEvent, registerHandler } from "@/lib/event-log/dispatcher";
import { homeDaInterface, permitidos } from "@/lib/navigation/interface";

const so = (...a: AreaId[]) => new Set<AreaId>(a);

describe("módulo desligado por empresa", () => {
  it("bloqueia tela e API da área, e nada além dela", () => {
    expect(caminhoBloqueado("/app/kanban/abc", so("pipeline"))).toBe(true);
    expect(caminhoBloqueado("/api/v1/leads", so("pipeline"), "POST")).toBe(true);
    expect(caminhoBloqueado("/api/v1/contacts", so("pipeline"), "POST")).toBe(false);
    // prefixo não casa com nome parecido
    expect(caminhoBloqueado("/app/airplane", so("ia"))).toBe(false);
  });

  it("contatos desligado ainda deixa as outras áreas LEREM", () => {
    expect(caminhoBloqueado("/api/v1/contacts/1", so("contatos"), "GET")).toBe(false);
    expect(caminhoBloqueado("/api/v1/contacts", so("contatos"), "POST")).toBe(true);
    expect(caminhoBloqueado("/app/contacts", so("contatos"))).toBe(true);
  });

  it("nada desligado, nada muda", () => {
    for (const a of AREAS) for (const p of [...a.paginas, ...a.apis]) expect(caminhoBloqueado(p, so(), "POST")).toBe(false);
  });

  it("para ferramentas, consumidores e jobs da área", () => {
    expect(ferramentaBloqueada("crm_create_lead", so("pipeline"))).toBe(true);
    expect(consumidorBloqueado("followup-gatilho-lead.v1", so("followups"))).toBe(true);
    expect(consumidorBloqueado("automation-rules", so("automacoes"))).toBe(true);
    expect(jobBloqueado("inbound_turn", so("ia"))).toBe(true);
    expect(jobBloqueado("inbound_turn", so("vendas"))).toBe(false);
    expect(jobBloqueado("transactional_delivery", so("ia", "followups"))).toBe(false);
  });

  it("o dreno marca o consumidor como pulado, sem rodar", async () => {
    const handle = vi.fn();
    registerHandler({ key: "automation-rules", events: ["qarvon.teste"], naOrgParada: "pula", handle });
    const r = await dispatchEvent(
      { id: "1", organization_id: "o", event_type: "qarvon.teste", entity_kind: "x", entity_id: null, payload: {}, metadata: {}, consumed_by: [], attempts: 0 },
      { orgParada: false, areas: so("automacoes") },
    );
    expect(r).toEqual([{ consumer_key: "automation-rules", status: "skipped", detail: "modulo_desativado" }]);
    expect(handle).not.toHaveBeenCalled();
  });

  it("some do menu e a tela inicial não cai numa área desligada", () => {
    const marcas = ["sem_area:atendimento"] as never[];
    expect(permitidos(false, "admin", undefined, marcas).map((d) => d.href)).not.toContain("/app/inbox");
    expect(homeDaInterface(null, false, "admin", marcas)).not.toBe("/app/inbox");
  });

  it("só `desligado` desliga; erro de leitura não derruba o CRM", async () => {
    const db = (resposta: unknown) => ({ from: () => ({ select: () => ({ eq: async () => resposta }) }) }) as never;
    const lidas = await areasBloqueadas(
      db({ data: [{ modulo: "area_ia", estado: "desligado" }, { modulo: "area_vendas", estado: "ligado" }, { modulo: "propostas", estado: "desligado" }], error: null }),
      "o",
    );
    expect([...lidas]).toEqual(["ia"]);
    expect((await areasBloqueadas(db({ data: null, error: { message: "x" } }), "o")).size).toBe(0);
  });
});
