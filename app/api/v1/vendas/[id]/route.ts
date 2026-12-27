/**
 * PATCH  /api/v1/vendas/[id] — edita, confirma ou cancela uma venda.
 * DELETE /api/v1/vendas/[id] — CANCELA (a linha e o histórico ficam).
 *
 * Cancelada é estado final. Quem pode: quem a registrou, ou gestor (`manager`+). A venda é procurada
 * pelo id E pela organização do cookie (admin client, filtro à mão): venda de
 * outra organização responde 404, igual a venda inexistente — sem confirmar
 * que o id existe em outro lugar. Audita `venda.editada` ou `venda.cancelada`.
 */
import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";
import { z } from "zod";

import { ok, fail } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { roleAtLeast } from "@/lib/auth/types";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { createAdminClient } from "@/lib/supabase/admin";
import { editarVendaSchema, podeAlterarVenda } from "@/lib/vendas/registradas";
import { recusaDeVendedor } from "@/lib/vendas/vendedor";

export const dynamic = "force-dynamic";

type Contexto = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, ctx: Contexto): Promise<Response> {
  const denied = await requireSupportWrite();
  if (denied) return denied;
  const requestId = randomUUID();
  const authz = await requireRole("agent", { requestId, resource: "vendas" });
  if (!authz.ok) return authz.response;
  const parsed = editarVendaSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return fail("validation_failed", parsed.error.issues[0]?.message ?? "Confira os dados da venda.", 422, { requestId });
  }
  return alterar(authz, (await ctx.params).id, parsed.data, requestId);
}

export async function DELETE(req: NextRequest, ctx: Contexto): Promise<Response> {
  const denied = await requireSupportWrite();
  if (denied) return denied;
  const requestId = randomUUID();
  const authz = await requireRole("agent", { requestId, resource: "vendas" });
  if (!authz.ok) return authz.response;
  const motivo = new URL(req.url).searchParams.get("motivo")?.slice(0, 500) || undefined;
  return alterar(authz, (await ctx.params).id, { status: "cancelada", motivo_cancelamento: motivo }, requestId);
}

async function alterar(
  authz: Extract<Awaited<ReturnType<typeof requireRole>>, { ok: true }>,
  id: string,
  mudanca: Partial<z.infer<typeof editarVendaSchema>>,
  requestId: string,
): Promise<Response> {
  const orgId = authz.org.orgId;
  if (!z.uuid().safeParse(id).success) return fail("not_found", "Venda não encontrada.", 404, { requestId });

  const admin = createAdminClient();
  const { data: venda, error } = await admin
    .from("vendas_registradas")
    .select("id, lead_id, contact_id, valor_cents, data, status, vendedor_user_id, created_by")
    .eq("organization_id", orgId)
    .eq("id", id)
    .maybeSingle();
  if (error) return fail("internal_error", "Não foi possível carregar a venda.", 500, { requestId });
  if (!venda) return fail("not_found", "Venda não encontrada.", 404, { requestId });
  const antes = venda as { status: string; vendedor_user_id: string | null; created_by: string | null };

  const ehGestor = roleAtLeast(authz.org.role, "manager");
  if (!podeAlterarVenda(antes, authz.user.id, ehGestor)) {
    return fail("forbidden", "Só quem registrou a venda ou um gestor pode alterá-la.", 403, { requestId });
  }
  if (antes.status === "cancelada") {
    return fail("conflict", "Venda cancelada não pode ser alterada.", 409, { requestId });
  }
  if (mudanca.vendedor_user_id && mudanca.vendedor_user_id !== antes.vendedor_user_id) {
    const recusa = await recusaDeVendedor(admin, authz.org, mudanca.vendedor_user_id, requestId);
    if (recusa) return recusa;
  }

  const cancelando = mudanca.status === "cancelada";
  const { data: depois, error: erroAoGravar } = await admin
    .from("vendas_registradas")
    .update({
      ...mudanca,
      ...(cancelando ? { cancelada_em: new Date().toISOString(), cancelada_por: authz.user.id } : {}),
      updated_by: authz.user.id,
      updated_at: new Date().toISOString(),
    })
    .eq("organization_id", orgId)
    .eq("id", id)
    // Corrida com um cancelamento: cancelada não volta.
    .neq("status", "cancelada")
    .select("id, status")
    .maybeSingle();
  if (erroAoGravar) return fail("internal_error", "Não foi possível gravar a venda.", 500, { requestId });
  if (!depois) return fail("conflict", "Venda cancelada não pode ser alterada.", 409, { requestId });

  void audit({
    action: cancelando ? "venda.cancelada" : "venda.editada",
    actorUserId: authz.user.id,
    organizationId: orgId,
    resourceType: "venda_registrada",
    resourceId: id,
    requestId,
    metadata: { antes: venda, campos: Object.keys(mudanca) },
  });
  return ok(depois, { requestId });
}
