/**
 * Quem recusou marketing não tem NADA enviado à plataforma de anúncios: nem
 * clique, nem telefone em hash, nem valor. O registro fica no Histórico.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));

import { conversaoDeVendaHandler } from "@/lib/conversoes/envio.handler";
import { lerAtribuicao } from "@/lib/conversoes/leitura-da-atribuicao";
import type { EventRow } from "@/lib/event-log/dispatcher";
import { createAdminClient } from "@/lib/supabase/admin";

const ORG = "11111111-1111-1111-1111-111111111111";
const LEAD = "22222222-2222-2222-2222-222222222222";
const CONTATO = "33333333-3333-3333-3333-333333333333";

const gravados: Record<string, unknown>[] = [];

function fakeAdmin(tabelas: Record<string, unknown>) {
  return {
    from(tabela: string) {
      const q = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => ({ data: tabelas[tabela] ?? null, error: null }),
        upsert: async (valores: Record<string, unknown>) => {
          gravados.push(valores);
          return { error: null };
        },
      };
      return q;
    },
  };
}

const contato = (source_metadata: unknown, consent: unknown) => ({
  phone_number: "+5511988887777",
  source_metadata,
  consent,
});

const anuncio = { ad_platform: "meta_ads", ad_source_id: "clid-1" };

const evento: EventRow = {
  id: "evt",
  organization_id: ORG,
  event_type: "lead.won",
  entity_kind: "crm_lead",
  entity_id: LEAD,
  payload: {},
  metadata: {},
  consumed_by: [],
  attempts: 0,
  created_at: "2026-12-20T12:00:00.000Z",
};

beforeEach(() => {
  gravados.length = 0;
  vi.restoreAllMocks();
});

describe("contato que recusou marketing", () => {
  it.each([
    ["recusa da captação", { marketing: { declined_at: "2026-12-01T00:00:00.000Z" } }],
    ["recusa da ficha", { marketing: { granted: false } }],
  ])("%s: a venda não sai, e o Histórico diz por quê", async (_caso, consent) => {
    vi.mocked(createAdminClient).mockReturnValue(
      fakeAdmin({
        crm_leads: {
          id: LEAD,
          status: "won",
          value_cents: 420_00,
          currency: "BRL",
          closed_at: "2026-12-20T12:00:00.000Z",
          contact_id: CONTATO,
        },
        contacts: contato(anuncio, consent),
      }) as never,
    );
    const rede = vi.spyOn(globalThis, "fetch");

    const r = await conversaoDeVendaHandler.handle(evento);

    expect(r).toMatchObject({ status: "skipped", detail: "contato_recusou_marketing" });
    expect(rede).not.toHaveBeenCalled();
    expect(gravados).toEqual([
      expect.objectContaining({
        platform: "meta_ads",
        status: "skipped",
        reason: "contato_recusou_marketing",
      }),
    ]);
  });

  it("anonimizado: nem o clique nem o telefone saem", async () => {
    const leitura = await lerAtribuicao(
      fakeAdmin({ contacts: { ...contato(anuncio, null), is_anonymized: true } }) as never,
      ORG,
      CONTATO,
    );
    expect(leitura).toEqual({
      temAtribuicao: false,
      motivo: "contato_anonimizado",
      plataforma: "meta_ads",
    });
  });

  it("lead orgânico continua sem origem, sem virar linha no Histórico", async () => {
    const leitura = await lerAtribuicao(
      fakeAdmin({ contacts: contato({}, { marketing: { granted: false } }) }) as never,
      ORG,
      CONTATO,
    );
    expect(leitura).toEqual({ temAtribuicao: false, motivo: "sem_atribuicao" });
  });
});
