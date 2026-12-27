/** POST — "Sincronizar agora". Intervalo mínimo de 10 minutos por conta (cota da plataforma). */
import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";
import { z } from "zod";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { sincronizarConta } from "@/lib/marketing/sincronizar";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const corpo = z.strictObject({ account_id: z.string().regex(/^act_\d+$/) });

export async function POST(req: NextRequest): Promise<Response> {
  const denied = await requireSupportWrite();
  if (denied) return denied;
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "ads_insights" });
  if (!authz.ok) return authz.response;
  const parsed = corpo.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("validation_failed", "Informe a conta no formato act_<id>.", 422, { requestId });

  const r = await sincronizarConta(createAdminClient(), authz.org.orgId, parsed.data.account_id, {
    intervaloMinimoMs: 10 * 60_000,
  });
  if (r.ok) {
    void audit({
      action: "ads.metricas_sincronizadas",
      organizationId: authz.org.orgId,
      actorUserId: authz.user.id,
      resourceType: "ads_metricas",
      metadata: { account_id: parsed.data.account_id, linhas: r.linhas },
      requestId,
    });
  }
  return ok(r, { requestId });
}
