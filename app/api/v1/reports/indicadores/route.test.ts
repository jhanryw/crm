/** Quem pode ver o quê em /api/v1/reports/indicadores: o recorte é imposto pela rota. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/auth-dual", () => ({ resolveAuthDual: vi.fn(), tetoDeEscritaDoToken: vi.fn(async () => null) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));

import { resolveAuthDual } from "@/lib/api/auth-dual";
import { createAdminClient } from "@/lib/supabase/admin";

import { GET } from "./route";

const EU = "55555555-5555-4555-8555-555555555555";
const OUTRO = "88888888-8888-4888-8888-888888888888";
const ORG = "11111111-1111-4111-8111-111111111111";
const rpc = vi.fn(async (..._: unknown[]) => ({ data: { moeda: "BRL" }, error: null }));

function entrar(papel: string) {
  vi.mocked(resolveAuthDual).mockResolvedValue({
    ok: true,
    via: "session",
    organizationId: ORG,
    actor: { type: "user", id: EU },
    papelDaSessao: papel,
  } as never);
}
const pedir = (q = "") => GET(new NextRequest(`http://localhost/api/v1/reports/indicadores${q}`));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(createAdminClient).mockReturnValue({
    rpc,
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { timezone: "UTC" }, error: null }) }) }) }),
  } as never);
});

describe("indicadores", () => {
  it("atendente recebe só os próprios números, e a empresa vem da autenticação", async () => {
    entrar("agent");
    expect((await pedir()).status).toBe(200);
    expect(rpc.mock.calls[0]![1]).toMatchObject({ p_org: ORG, p_vendedor: EU });
  });
  it("atendente não pede os números de outra pessoa", async () => {
    entrar("agent");
    expect((await pedir(`?vendedor=${OUTRO}`)).status).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("gestor escolhe o vendedor", async () => {
    entrar("manager");
    await pedir(`?vendedor=${OUTRO}`);
    expect(rpc.mock.calls[0]![1]).toMatchObject({ p_vendedor: OUTRO });
  });
});
