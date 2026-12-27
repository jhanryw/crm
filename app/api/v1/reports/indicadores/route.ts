/**
 * GET /api/v1/reports/indicadores?de=AAAA-MM-DD&ate=AAAA-MM-DD&vendedor=<uuid>
 *
 * Indicadores comerciais por empresa, período e vendedor. É também o contrato
 * de LEITURA para integrações (Qarvon OS, Santtorini ERP): Bearer `dsk_…` com
 * `mcp:read` e papel `manager`. Ver `docs/integracoes/qarvon-api-comercial.md`.
 *
 * A conta é `fn_qarvon_indicadores` (migration 9902). Abaixo de gestor, a
 * pessoa vê só os próprios números — o filtro é imposto aqui, não pela query.
 */
import { randomUUID } from "node:crypto";

import { type NextRequest } from "next/server";
import { z } from "zod";

import { resolveAuthDual, tetoDeEscritaDoToken } from "@/lib/api/auth-dual";
import { fail, ok } from "@/lib/api/wrappers";
import { roleAtLeast } from "@/lib/auth/types";
import { janelaDoRelatorio, periodoPadrao, periodoPassaDoTeto } from "@/lib/relatorios/janela";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  de: z.iso.date().optional(),
  ate: z.iso.date().optional(),
  vendedor: z.uuid().optional(),
});

export async function GET(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  const authz = await resolveAuthDual(req, {
    requestId,
    resource: "reports",
    role: "agent",
    scope: "mcp:read",
    tokenRole: "manager",
  });
  if (!authz.ok) return authz.response;
  const teto = await tetoDeEscritaDoToken(authz, "indicadores", requestId);
  if (teto) return teto;

  const parsed = querySchema.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) return fail("validation_failed", "Query inválida.", 422, { requestId });

  // Sessão abaixo de gestor: sempre os próprios números.
  let vendedor = parsed.data.vendedor ?? null;
  if (authz.via === "session" && !roleAtLeast(authz.papelDaSessao ?? "viewer", "manager")) {
    if (vendedor && vendedor !== authz.actor.id) {
      return fail("forbidden", "Só um gestor vê os números de outra pessoa.", 403, { requestId });
    }
    vendedor = authz.actor.id;
  }

  const admin = createAdminClient();
  const { data: org, error: erroDaOrg } = await admin
    .from("organizations")
    .select("timezone")
    .eq("id", authz.organizationId)
    .maybeSingle();
  if (erroDaOrg || !org) return fail("internal_error", "Não foi possível ler a empresa.", 500, { requestId });
  const tz = (org as { timezone: string | null }).timezone ?? "UTC";
  const padrao = periodoPadrao(new Date(), tz);
  const de = parsed.data.de ?? padrao.de;
  const ate = parsed.data.ate ?? padrao.ate;
  if (de > ate || periodoPassaDoTeto(de, ate)) {
    return fail("validation_failed", "Período inválido.", 422, { requestId });
  }
  const janela = janelaDoRelatorio(de, ate, tz);

  const { data, error } = await admin.rpc("fn_qarvon_indicadores", {
    p_org: authz.organizationId,
    p_from: janela.from,
    p_to: janela.to,
    p_de: de,
    p_ate: ate,
    p_vendedor: vendedor,
  });
  if (error) return fail("internal_error", "Não foi possível calcular os indicadores.", 500, { requestId });

  return ok({ periodo: { de, ate, fuso: tz }, vendedor_user_id: vendedor, ...(data as object) }, { requestId });
}
