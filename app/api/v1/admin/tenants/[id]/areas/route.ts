/**
 * Módulos de UMA empresa, pelo superadministrador, e o andamento da ativação.
 * Desligar não apaga dado. Desligar o WhatsApp bloqueia também as conexões dela.
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { fail, ok } from "@/lib/api/wrappers";
import { AREAS, IDS_DE_AREA, chaveDaArea } from "@/lib/areas/catalogo";
import { areasBloqueadas } from "@/lib/areas/servidor";
import { audit } from "@/lib/audit";
import {
  falhaDaEscritaDePlatformAdmin,
  requirePlatformAdmin,
  requirePlatformAdminEscrita,
  type PlatformAdminContext,
} from "@/lib/auth/requirePlatformAdmin";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

const patchSchema = z.object({ area: z.enum(IDS_DE_AREA), ligada: z.boolean() }).strict();

export async function GET(_req: NextRequest, { params }: Context): Promise<Response> {
  const requestId = randomUUID();
  try {
    await requirePlatformAdmin();
  } catch (err) {
    return falhaDaEscritaDePlatformAdmin(err, requestId);
  }
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return fail("validation_failed", "Empresa inválida.", 422, { requestId });
  const admin = createAdminClient();
  const [empresa, membros, conexoes, bloqueadas] = await Promise.all([
    admin.from("organizations").select("id, onboarded_at, limite_conexoes_whatsapp").eq("id", id).maybeSingle(),
    admin.from("user_organizations").select("role, accepted_at").eq("organization_id", id).is("revoked_at", null),
    admin.from("channel_sessions").select("status").eq("organization_id", id).eq("provider", "waha").is("archived_at", null),
    areasBloqueadas(admin, id),
  ]);
  if (empresa.error || membros.error || conexoes.error) {
    return fail("internal_error", "Não foi possível carregar a empresa.", 500, { requestId });
  }
  if (!empresa.data) return fail("not_found", "Empresa não encontrada.", 404, { requestId });
  const equipe = (membros.data ?? []) as Array<{ role: string; accepted_at: string | null }>;
  return ok(
    {
      areas: AREAS.map((a) => ({ id: a.id, nome: a.nome, ligada: !bloqueadas.has(a.id) })),
      limite_whatsapp: (empresa.data as { limite_conexoes_whatsapp: number }).limite_conexoes_whatsapp,
      ativacao: {
        administrador_aceitou: equipe.some((m) => m.role === "admin" && m.accepted_at),
        configuracao_inicial: Boolean((empresa.data as { onboarded_at: string | null }).onboarded_at),
        pessoas_na_equipe: equipe.filter((m) => m.accepted_at).length,
        whatsapp_conectado: (conexoes.data ?? []).some((c) => (c as { status: string }).status === "WORKING"),
      },
    },
    { requestId },
  );
}

export async function PATCH(req: NextRequest, { params }: Context): Promise<Response> {
  const requestId = randomUUID();
  let ctx: PlatformAdminContext;
  try {
    ctx = await requirePlatformAdminEscrita();
  } catch (err) {
    return falhaDaEscritaDePlatformAdmin(err, requestId);
  }
  const { id } = await params;
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!z.uuid().safeParse(id).success || !parsed.success) {
    return fail("validation_failed", "Pedido inválido.", 422, { requestId });
  }
  const negado = await requireSupportWrite(id);
  if (negado) return negado;

  const { area, ligada } = parsed.data;
  const admin = createAdminClient();
  const falhou = () => fail("internal_error", "Não foi possível salvar.", 500, { requestId });

  const empresa = await admin.from("organizations").select("id").eq("id", id).maybeSingle();
  if (empresa.error) return falhou();
  if (!empresa.data) return fail("not_found", "Empresa não encontrada.", 404, { requestId });

  const gravacao = ligada
    ? await admin.from("organization_modules").delete().eq("organization_id", id).eq("modulo", chaveDaArea(area))
    : await admin.from("organization_modules").upsert(
        { organization_id: id, modulo: chaveDaArea(area), estado: "desligado", updated_by: ctx.user.id },
        { onConflict: "organization_id,modulo" },
      );
  if (gravacao.error) return falhou();

  if (area === "whatsapp" && !(await alternarConexoes(admin, id, ligada))) {
    return fail("internal_error", "O módulo mudou, mas nem todas as conexões acompanharam. Repita.", 500, { requestId });
  }

  void audit({
    action: "platform.tenant_modules_changed", actorUserId: ctx.user.id, organizationId: id,
    resourceType: "organization", resourceId: id, requestId, actingAsPlatformAdmin: true,
    metadata: { area, ligada },
  });
  return ok({ area, ligada }, { requestId });
}

/**
 * Desligar o WhatsApp bloqueia os envios pelas conexões da empresa. Religar só
 * libera o que ESTE módulo bloqueou: pausa feita à mão continua.
 */
async function alternarConexoes(
  admin: ReturnType<typeof createAdminClient>,
  organizationId: string,
  ligada: boolean,
): Promise<boolean> {
  const { data, error } = await admin
    .from("channel_sessions")
    .select("id, metadata, bloqueada_pela_plataforma_em")
    .eq("organization_id", organizationId)
    .eq("provider", "waha")
    .is("archived_at", null);
  if (error) return false;
  type Linha = { id: string; metadata: Record<string, unknown> | null; bloqueada_pela_plataforma_em: string | null };
  for (const s of (data ?? []) as Linha[]) {
    const { bloqueio_origem, ...resto } = s.metadata ?? {};
    let patch: Record<string, unknown>;
    if (!ligada && !s.bloqueada_pela_plataforma_em) {
      patch = {
        metadata: { ...resto, disabled: true, bloqueio_origem: "modulo" },
        bloqueada_pela_plataforma_em: new Date().toISOString(),
      };
    } else if (ligada && bloqueio_origem === "modulo") {
      patch = { metadata: { ...resto, disabled: false }, bloqueada_pela_plataforma_em: null };
    } else continue;
    const r = await admin.from("channel_sessions").update(patch).eq("organization_id", organizationId).eq("id", s.id);
    if (r.error) return false;
  }
  return true;
}
