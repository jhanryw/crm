/**
 * GET  — histórico de atribuição do contato (automática e manual).
 * POST — registra a origem informada por uma pessoa (`manual`). Nada é apagado:
 *        a última manual passa a valer, a automática continua no histórico.
 */
import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";
import { z } from "zod";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type Contexto = { params: Promise<{ id: string }> };

const corpo = z.strictObject({
  canal: z.enum(["meta_ads", "google_ads", "site", "indicacao", "organico", "outro"]),
  campanha_id: z.string().trim().min(1).max(64).optional(),
  campanha_nome: z.string().trim().min(1).max(200).optional(),
  observacao: z.string().trim().max(500).optional(),
});

async function contatoDaOrg(admin: ReturnType<typeof createAdminClient>, org: string, id: string): Promise<boolean> {
  if (!z.uuid().safeParse(id).success) return false;
  const { data } = await admin.from("contacts").select("id").eq("organization_id", org).eq("id", id).maybeSingle();
  return Boolean(data);
}

export async function GET(_req: NextRequest, ctx: Contexto): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "contacts" });
  if (!authz.ok) return authz.response;
  const { id } = await ctx.params;
  const admin = createAdminClient();
  if (!(await contatoDaOrg(admin, authz.org.orgId, id))) return fail("not_found", "Contato não encontrado.", 404, { requestId });
  const { data, error } = await admin
    .from("atribuicoes_de_marketing")
    .select("id, canal, confianca, ad_id, campanha_ref, campanha_nome, observacao, created_by, created_at")
    .eq("organization_id", authz.org.orgId)
    .eq("contact_id", id)
    .order("id", { ascending: false });
  if (error) return fail("internal_error", "Não foi possível ler o histórico.", 500, { requestId });
  return ok(data ?? [], { requestId });
}

export async function POST(req: NextRequest, ctx: Contexto): Promise<Response> {
  const denied = await requireSupportWrite();
  if (denied) return denied;
  const requestId = randomUUID();
  const authz = await requireRole("agent", { requestId, resource: "contacts" });
  if (!authz.ok) return authz.response;
  const parsed = corpo.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("validation_failed", "Confira a origem informada.", 422, { requestId });
  const { id } = await ctx.params;
  const admin = createAdminClient();
  if (!(await contatoDaOrg(admin, authz.org.orgId, id))) return fail("not_found", "Contato não encontrado.", 404, { requestId });

  const { canal, campanha_id, campanha_nome, observacao } = parsed.data;
  const { error } = await admin.from("atribuicoes_de_marketing").insert({
    organization_id: authz.org.orgId,
    contact_id: id,
    canal,
    confianca: "manual",
    campanha_ref: campanha_id ?? campanha_nome ?? null,
    campanha_nome: campanha_nome ?? null,
    observacao: observacao ?? null,
    created_by: authz.user.id,
  });
  if (error) return fail("internal_error", "Não foi possível registrar a origem.", 500, { requestId });
  void audit({
    action: "contato.origem_informada",
    organizationId: authz.org.orgId,
    actorUserId: authz.user.id,
    resourceType: "contact",
    resourceId: id,
    metadata: { canal },
    requestId,
  });
  return ok({ registrado: true }, { status: 201, requestId });
}
