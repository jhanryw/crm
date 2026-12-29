import { randomUUID } from "node:crypto";
import { type NextRequest } from "next/server";
import { z } from "zod";

import { ok, fail } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Perguntas que o agente comercial não soube responder (QCRM-05).
 * Toda consulta filtra a organização da SESSÃO.
 */
const NOME_DO_MATERIAL = "Respostas aprovadas";

const corpo = z.discriminatedUnion("acao", [
  z.object({ acao: z.literal("responder"), id: z.string().uuid(), resposta: z.string().trim().min(2).max(4000) }),
  z.object({ acao: z.literal("ignorar"), id: z.string().uuid() }),
]);

export async function GET(): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "ai_knowledge" });
  if (!authz.ok) return authz.response;
  const { data, error } = await createAdminClient()
    .from("knowledge_gaps" as never)
    .select("id, question, occurrences, last_seen_at")
    .eq("organization_id", authz.org.orgId)
    .eq("status", "pendente")
    .order("occurrences", { ascending: false })
    .order("last_seen_at", { ascending: false })
    .limit(100);
  if (error) return fail("internal_error", "Erro ao listar as perguntas.", 500, { requestId });
  return ok(data ?? [], { requestId });
}

export async function PATCH(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "ai_knowledge" });
  if (!authz.ok) return authz.response;
  const parsed = corpo.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("validation_failed", "Campos inválidos.", 422, { requestId });

  const orgId = authz.org.orgId;
  const admin = createAdminClient();
  const { data: lacuna } = await admin
    .from("knowledge_gaps" as never)
    .select("id, question")
    .eq("organization_id", orgId)
    .eq("id", parsed.data.id)
    .eq("status", "pendente")
    .maybeSingle();
  if (!lacuna) return fail("not_found", "Pergunta não encontrada.", 404, { requestId });

  let sourceId: string | null = null;
  if (parsed.data.acao === "responder") {
    const { data: existente } = await admin
      .from("ai_knowledge_sources")
      .select("id")
      .eq("organization_id", orgId)
      .eq("name", NOME_DO_MATERIAL)
      .eq("is_active", true)
      .maybeSingle();
    sourceId = (existente as { id: string } | null)?.id ?? null;
    if (sourceId === null) {
      const { data: nova, error } = await admin
        .from("ai_knowledge_sources")
        .insert({
          organization_id: orgId,
          source_type: "faq",
          name: NOME_DO_MATERIAL,
          status: "ready",
          is_active: true,
          source_metadata: {},
          ingested_at: new Date().toISOString(),
        })
        .select("id")
        .single();
      if (error || !nova) return fail("internal_error", "Erro ao criar o material.", 500, { requestId });
      sourceId = (nova as { id: string }).id;
    }
    const { error: itemErro } = await admin.from("ai_faq_items").insert({
      organization_id: orgId,
      knowledge_source_id: sourceId,
      question: (lacuna as { question: string }).question,
      answer: parsed.data.resposta,
      tags: [],
      locale: "pt-BR",
      position: 0,
    });
    if (itemErro) return fail("internal_error", "Erro ao gravar a resposta.", 500, { requestId });
    const { error: emitErr } = await admin.rpc("emit_event" as never, {
      p_event_type: "knowledge_source.updated",
      p_entity_kind: "ai_knowledge_source",
      p_entity_id: sourceId,
      p_payload: { knowledge_source_id: sourceId, agent_id: null, source_type: "faq" },
      p_organization_id: orgId,
    } as never);
    if (emitErr) console.warn("[knowledge-gaps] emit_event falhou (não bloqueia):", emitErr.message);
  }

  const { error: updErr } = await admin
    .from("knowledge_gaps" as never)
    .update({
      status: parsed.data.acao === "responder" ? "respondida" : "ignorada",
      answer: parsed.data.acao === "responder" ? parsed.data.resposta : null,
      knowledge_source_id: sourceId,
      answered_by: authz.user.id,
      answered_at: new Date().toISOString(),
    } as never)
    .eq("organization_id", orgId)
    .eq("id", parsed.data.id);
  if (updErr) return fail("internal_error", "Erro ao atualizar a pergunta.", 500, { requestId });

  // Só ids: o texto nunca entra na trilha.
  void audit({
    action: "ai.knowledge_gap_resolved",
    actorUserId: authz.user.id,
    organizationId: orgId,
    resourceType: "knowledge_gap",
    resourceId: parsed.data.id,
    requestId,
    metadata: { acao: parsed.data.acao, knowledge_source_id: sourceId },
  });
  return ok({ id: parsed.data.id }, { requestId });
}
