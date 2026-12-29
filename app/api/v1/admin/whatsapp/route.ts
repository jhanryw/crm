/**
 * Conexões WhatsApp (WAHA) de todas as empresas, para o superadministrador.
 * GET: estado por empresa. PATCH: limite da empresa e pausa/desativação de uma conexão.
 * Nunca devolve nome de sessão, token de webhook, segredo nem endereço do WAHA.
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import {
  falhaDaEscritaDePlatformAdmin,
  requirePlatformAdmin,
  requirePlatformAdminEscrita,
  type PlatformAdminContext,
} from "@/lib/auth/requirePlatformAdmin";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { lerLimiteDoPlano } from "@/lib/cobranca/limites";
import { createAdminClient } from "@/lib/supabase/admin";
import { getWahaClient } from "@/lib/waha/client";

export const dynamic = "force-dynamic";

const patchSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("set_limit"), organization_id: z.uuid(), limit: z.number().int().min(0).max(100) }),
  z.object({ action: z.enum(["pause", "deactivate", "release"]), channel_session_id: z.uuid() }),
]);

interface Sessao {
  id: string;
  organization_id: string;
  display_name: string | null;
  phone_number: string | null;
  status: string | null;
  status_reason: string | null;
  last_status_change_at: string | null;
  last_health_check_at: string | null;
  bloqueada_pela_plataforma_em: string | null;
  metadata: Record<string, unknown> | null;
}

export async function GET(): Promise<Response> {
  const requestId = randomUUID();
  try {
    await requirePlatformAdmin();
  } catch (err) {
    return falhaDaEscritaDePlatformAdmin(err, requestId);
  }

  const admin = createAdminClient();
  const [empresas, sessoes] = await Promise.all([
    admin.from("organizations").select("id, display_name, status, limite_conexoes_whatsapp").order("display_name").limit(500),
    // tenant-ok: visão da plataforma, atrás de requirePlatformAdmin.
    admin
      .from("channel_sessions")
      .select(
        "id, organization_id, display_name, phone_number, status, status_reason, last_status_change_at, last_health_check_at, bloqueada_pela_plataforma_em, metadata",
      )
      .eq("provider", "waha")
      .is("archived_at", null)
      .limit(1000),
  ]);
  if (empresas.error || sessoes.error) {
    return fail("internal_error", "Não foi possível carregar as conexões. Confira se as migrations foram aplicadas.", 500, { requestId });
  }

  const desde = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const detalhadas = await Promise.all(
    ((sessoes.data ?? []) as Sessao[]).map(async (s) => {
      const [ultima, erros] = await Promise.all([
        admin
          .from("conversations")
          .select("last_message_at")
          .eq("organization_id", s.organization_id)
          .eq("channel_session_id", s.id)
          .not("last_message_at", "is", null)
          .order("last_message_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        admin
          .from("webhook_events_log")
          .select("id", { count: "exact", head: true })
          .eq("organization_id", s.organization_id)
          .eq("channel_session_id", s.id)
          .eq("status", "error")
          .gte("received_at", desde),
      ]);
      return {
        organization_id: s.organization_id,
        id: s.id,
        display_name: s.display_name,
        phone_number: s.phone_number,
        status: s.status,
        status_reason: s.status_reason,
        paused: s.metadata?.disabled === true,
        blocked_at: s.bloqueada_pela_plataforma_em,
        last_status_change_at: s.last_status_change_at,
        last_health_check_at: s.last_health_check_at,
        last_activity_at: (ultima.data as { last_message_at?: string } | null)?.last_message_at ?? null,
        errors_24h: erros.error ? null : (erros.count ?? 0),
      };
    }),
  );

  // O plano de cobrança tem um teto próprio, aplicado por outro gatilho: sem mostrá-lo,
  // aumentar o limite aqui parece não ter efeito. `null` = sem teto (ou cobrança desligada).
  const tetosDoPlano = new Map(
    await Promise.all(
      (empresas.data ?? []).map(async (e) => {
        const id = e.id as string;
        const teto = await lerLimiteDoPlano(admin, id, "canais").catch(() => null);
        return [id, teto] as const;
      }),
    ),
  );

  return ok(
    (empresas.data ?? []).map((e) => ({
      plan_limit: tetosDoPlano.get(e.id as string) ?? null,
      id: e.id as string,
      name: e.display_name as string,
      status: e.status as string,
      limit: e.limite_conexoes_whatsapp as number,
      sessions: detalhadas.filter((s) => s.organization_id === e.id),
    })),
    { requestId },
  );
}

export async function PATCH(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  let ctx: PlatformAdminContext;
  try {
    ctx = await requirePlatformAdminEscrita();
  } catch (err) {
    return falhaDaEscritaDePlatformAdmin(err, requestId);
  }
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("validation_failed", "Pedido inválido.", 422, { requestId });
  const pedido = parsed.data;
  const admin = createAdminClient();
  const falhou = () => fail("internal_error", "Não foi possível salvar.", 500, { requestId });

  if (pedido.action === "set_limit") {
    const negado = await requireSupportWrite(pedido.organization_id);
    if (negado) return negado;
    const { data, error } = await admin
      .from("organizations")
      .update({ limite_conexoes_whatsapp: pedido.limit })
      .eq("id", pedido.organization_id)
      .select("id")
      .maybeSingle();
    if (error) return falhou();
    if (!data) return fail("not_found", "Empresa não encontrada.", 404, { requestId });
    void audit({
      action: "platform.whatsapp_limit_changed", actorUserId: ctx.user.id, organizationId: pedido.organization_id,
      resourceType: "organization", resourceId: pedido.organization_id, requestId,
      actingAsPlatformAdmin: true, metadata: { limit: pedido.limit },
    });
    return ok({ limit: pedido.limit }, { requestId });
  }

  // A empresa sai da própria linha; nada de organização vinda do navegador.
  // tenant-ok: visão da plataforma, atrás de requirePlatformAdminEscrita.
  const { data: linha, error: erroDaLinha } = await admin
    .from("channel_sessions")
    .select("id, organization_id, waha_session_name")
    .eq("id", pedido.channel_session_id)
    .eq("provider", "waha")
    .is("archived_at", null)
    .maybeSingle();
  if (erroDaLinha) return falhou();
  if (!linha) return fail("not_found", "Conexão não encontrada.", 404, { requestId });
  const sessao = linha as { id: string; organization_id: string; waha_session_name: string };
  const negado = await requireSupportWrite(sessao.organization_id);
  if (negado) return negado;

  const atualizar = (patch: Record<string, unknown>) =>
    admin.from("channel_sessions").update(patch).eq("organization_id", sessao.organization_id).eq("id", sessao.id);
  const pausar = (desativado: boolean) =>
    admin.rpc("fn_definir_canal_desativado", { p_org: sessao.organization_id, p_canal: sessao.id, p_desativado: desativado });

  if (pedido.action === "release") {
    if ((await atualizar({ bloqueada_pela_plataforma_em: null })).error) return falhou();
    if ((await pausar(false)).error) return falhou();
  } else {
    if ((await pausar(true)).error) return falhou();
    if ((await atualizar({ bloqueada_pela_plataforma_em: new Date().toISOString() })).error) return falhou();
    if (pedido.action === "deactivate") {
      const waha = getWahaClient();
      try {
        if (!waha) throw new Error("waha_not_configured");
        await waha.stopSession(sessao.waha_session_name);
      } catch {
        return fail("upstream_unavailable", "A conexão foi bloqueada, mas o WhatsApp não respondeu para desligá-la. Tente desativar de novo.", 502, { requestId });
      }
      if ((await atualizar({ status: "STOPPED", last_status_change_at: new Date().toISOString() })).error) return falhou();
    }
  }

  void audit({
    action:
      pedido.action === "pause" ? "platform.whatsapp_session_paused"
      : pedido.action === "deactivate" ? "platform.whatsapp_session_deactivated"
      : "platform.whatsapp_session_released",
    actorUserId: ctx.user.id, organizationId: sessao.organization_id,
    resourceType: "channel_session", resourceId: sessao.id, requestId, actingAsPlatformAdmin: true,
  });
  return ok({ action: pedido.action }, { requestId });
}
