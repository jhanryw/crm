import { beforeEach, describe, expect, it, vi } from "vitest";

import { PATCH } from "./route";

const h = vi.hoisted(() => ({
  escrita: vi.fn(),
  stop: vi.fn(),
  rpc: vi.fn(),
  updates: [] as Array<{ patch: Record<string, unknown>; filtros: string[] }>,
  linha: null as null | { id: string; organization_id: string; waha_session_name: string },
}));

vi.mock("@/lib/auth/requirePlatformAdmin", () => ({
  requirePlatformAdmin: vi.fn(),
  requirePlatformAdminEscrita: h.escrita,
  falhaDaEscritaDePlatformAdmin: () => new Response(null, { status: 403 }),
}));
vi.mock("@/lib/impersonate/support", () => ({ requireSupportWrite: async () => null }));
vi.mock("@/lib/audit", () => ({ audit: vi.fn() }));
vi.mock("@/lib/waha/client", () => ({ getWahaClient: () => ({ stopSession: h.stop }) }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: h.rpc,
    from: () => ({
      select: () => {
        const q = { eq: () => q, is: () => q, maybeSingle: async () => ({ data: h.linha, error: null }) };
        return q;
      },
      update: (patch: Record<string, unknown>) => {
        const registro = { patch, filtros: [] as string[] };
        h.updates.push(registro);
        const q = {
          eq: (coluna: string, valor: string) => (registro.filtros.push(`${coluna}=${valor}`), q),
          then: (ok: (v: unknown) => unknown) => Promise.resolve({ error: null }).then(ok),
        };
        return q;
      },
    }),
  }),
}));

const SESSAO = "11111111-1111-4111-8111-111111111111";
const pedir = (corpo: unknown) =>
  PATCH(new Request("http://x/api/v1/admin/whatsapp", { method: "PATCH", body: JSON.stringify(corpo) }) as never);

beforeEach(() => {
  h.updates.length = 0;
  h.escrita.mockReset().mockResolvedValue({ user: { id: "dono" }, platformAdmin: { scope: "full" } });
  h.stop.mockReset().mockResolvedValue(undefined);
  h.rpc.mockReset().mockResolvedValue({ data: 1, error: null });
  h.linha = { id: SESSAO, organization_id: "org-a", waha_session_name: "org_a_x" };
});

describe("PATCH /api/v1/admin/whatsapp", () => {
  it("quem não é superadministrador com escrita não muda nada", async () => {
    h.escrita.mockRejectedValue(new Error("nope"));
    expect((await pedir({ action: "pause", channel_session_id: SESSAO })).status).toBe(403);
    expect(h.updates).toHaveLength(0);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("a empresa vem da linha da conexão, nunca do corpo", async () => {
    const res = await pedir({ action: "deactivate", channel_session_id: SESSAO, organization_id: "org-b" });
    expect(res.status).toBe(200);
    expect(h.rpc).toHaveBeenCalledWith("fn_definir_canal_desativado", { p_org: "org-a", p_canal: SESSAO, p_desativado: true });
    expect(h.stop).toHaveBeenCalledWith("org_a_x");
    for (const u of h.updates) expect(u.filtros).toContain("organization_id=org-a");
  });

  it("conexão inexistente responde 404", async () => {
    h.linha = null;
    expect((await pedir({ action: "pause", channel_session_id: SESSAO })).status).toBe(404);
  });

  it("WAHA fora do ar: fica bloqueada e avisa que não desligou", async () => {
    h.stop.mockRejectedValue(new Error("timeout"));
    expect((await pedir({ action: "deactivate", channel_session_id: SESSAO })).status).toBe(502);
    expect(h.updates.some((u) => u.patch.bloqueada_pela_plataforma_em)).toBe(true);
    expect(h.updates.some((u) => u.patch.status === "STOPPED")).toBe(false);
  });
});
