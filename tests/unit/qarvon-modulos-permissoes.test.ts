/** Quem liga/desliga módulo, e a recusa 403 na API da área desligada. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth/requirePlatformAdmin", () => ({
  requirePlatformAdmin: vi.fn(),
  requirePlatformAdminEscrita: vi.fn(),
  falhaDaEscritaDePlatformAdmin: vi.fn(() => new Response(null, { status: 403 })),
}));
vi.mock("@/lib/impersonate/support", () => ({ requireSupportWrite: vi.fn(async () => null) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/audit", () => ({ audit: vi.fn(async () => undefined) }));
vi.mock("next/headers", () => ({ headers: vi.fn() }));

import { headers } from "next/headers";
import { PATCH } from "@/app/api/v1/admin/tenants/[id]/areas/route";
import { areasDasLinhas } from "@/lib/areas/catalogo";
import { recusaPorArea } from "@/lib/areas/guarda";
import { requirePlatformAdminEscrita } from "@/lib/auth/requirePlatformAdmin";
import { createAdminClient } from "@/lib/supabase/admin";

const ORG = "11111111-1111-4111-8111-111111111111";
const gravado = vi.fn(async (..._: unknown[]) => ({ error: null }));
const pedir = (corpo: unknown) =>
  PATCH(new NextRequest("http://localhost/x", { method: "PATCH", body: JSON.stringify(corpo) }), {
    params: Promise.resolve({ id: ORG }),
  });

function banco(modulos: Array<{ modulo: string; estado: string }> = []) {
  vi.mocked(createAdminClient).mockReturnValue({
    from: (tabela: string) => ({
      select: () => ({
        eq: () =>
          tabela === "organizations"
            ? { maybeSingle: async () => ({ data: { id: ORG }, error: null }) }
            : Promise.resolve({ data: modulos, error: null }),
      }),
      upsert: gravado,
    }),
  } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  banco();
});

describe("PATCH de módulos da empresa", () => {
  it("quem não é superadministrador não grava nada", async () => {
    vi.mocked(requirePlatformAdminEscrita).mockRejectedValue(new Error("nao"));
    expect((await pedir({ area: "vendas", ligada: false })).status).toBe(403);
    expect(gravado).not.toHaveBeenCalled();
  });
  it("superadministrador desliga só a empresa da URL", async () => {
    vi.mocked(requirePlatformAdminEscrita).mockResolvedValue({ user: { id: "u" } } as never);
    expect((await pedir({ area: "vendas", ligada: false })).status).toBe(200);
    expect(gravado.mock.calls[0]![0]).toMatchObject({ organization_id: ORG, modulo: "area_vendas", estado: "desligado" });
  });
  it("área desconhecida: 422", async () => {
    vi.mocked(requirePlatformAdminEscrita).mockResolvedValue({ user: { id: "u" } } as never);
    expect((await pedir({ area: "tudo", ligada: false })).status).toBe(422);
  });
});

describe("recusa na API", () => {
  const rota = (caminho: string) =>
    vi.mocked(headers).mockResolvedValue(new Headers({ "x-pathname": caminho, "x-method": "POST" }) as never);

  it("403 na API da área desligada; as outras seguem", async () => {
    banco([{ modulo: "area_vendas", estado: "desligado" }]);
    rota("/api/v1/vendas");
    expect((await recusaPorArea(ORG))?.status).toBe(403);
    rota("/api/v1/leads");
    expect(await recusaPorArea(ORG)).toBeNull();
  });
});

describe("token: módulos lidos junto com o token", () => {
  it("só `area_*` desligada conta; resposta sem o embed não bloqueia nada", () => {
    expect(areasDasLinhas([{ modulo: "area_ia", estado: "desligado" }, { modulo: "propostas", estado: "desligado" }])).toEqual(["ia"]);
    expect(areasDasLinhas(undefined)).toEqual([]);
  });
});
