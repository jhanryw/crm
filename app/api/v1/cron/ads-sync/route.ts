/**
 * Sincroniza as métricas da Meta de cada empresa conectada (conta padrão e as
 * que já foram sincronizadas). No máximo uma leitura por conta a cada 3 horas.
 * Audita só quando gravou algo.
 */
import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";

import { fail, ok } from "@/lib/api/wrappers";
import { orgsComAreaDesligada } from "@/lib/areas/servidor";
import { audit } from "@/lib/audit";
import { autorizaCron } from "@/lib/auth/cron-auth";
import { sincronizarConta } from "@/lib/marketing/sincronizar";
import { ehOperante, STATUS_OPERANTE, statusDaOrgEmbutida } from "@/lib/organizacao/operante";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function handle(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  if (!autorizaCron(req)) return fail("forbidden", "Cron secret missing or invalid.", 403, { requestId });

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("ad_insights_connections")
    .select("organization_id, default_account_id, organizations:organization_id!inner(status)")
    .eq("platform", "meta_ads")
    .eq("organizations.status", STATUS_OPERANTE);
  if (error) return fail("internal_error", "Não foi possível ler as conexões.", 500, { requestId });

  const semModulo = new Set(await orgsComAreaDesligada(admin, "meta_ads"));
  const resumo = { contas: 0, linhas: 0, falhas: 0 };
  for (const conexao of (data ?? []) as Array<{ organization_id: string; default_account_id: string | null; organizations: unknown }>) {
    if (!ehOperante(statusDaOrgEmbutida(conexao.organizations as never))) continue;
    const org = conexao.organization_id;
    if (semModulo.has(org)) continue;
    const { data: vistas } = await admin.from("ads_sincronizacoes").select("account_id").eq("organization_id", org);
    const contas = new Set([
      ...(conexao.default_account_id ? [conexao.default_account_id] : []),
      ...((vistas ?? []) as Array<{ account_id: string }>).map((v) => v.account_id),
    ]);
    for (const conta of contas) {
      const r = await sincronizarConta(admin, org, conta, { intervaloMinimoMs: 3 * 3_600_000 });
      if (r.ok) {
        resumo.contas++;
        resumo.linhas += r.linhas;
      } else if (r.motivo !== "recente" && r.motivo !== "aguardando") {
        resumo.falhas++;
      }
    }
  }

  if (resumo.linhas > 0) {
    void audit({ action: "ads.metricas_sincronizadas", resourceType: "ads_metricas", metadata: resumo, requestId });
  }
  return ok(resumo, { requestId });
}

export const GET = handle;
export const POST = handle;
