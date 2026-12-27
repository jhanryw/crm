/**
 * GET /api/v1/ads/meta/resultados?de&ate&conta&campanha&vendedor&margem
 *
 * Investimento da Meta (cache sincronizado) cruzado com leads e vendas do CRM.
 */
import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";
import { z } from "zod";

import { fail, ok } from "@/lib/api/wrappers";
import { requireRole } from "@/lib/auth/require-role";
import { indicadoresDeMarketing, type ResumoDoBanco } from "@/lib/marketing/indicadores";
import { janelaDoRelatorio, periodoPadrao, periodoPassaDoTeto } from "@/lib/relatorios/janela";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const query = z.object({
  de: z.iso.date().optional(),
  ate: z.iso.date().optional(),
  conta: z.string().regex(/^act_\d+$/).optional(),
  campanha: z.string().max(64).optional(),
  vendedor: z.uuid().optional(),
  /** Margem de contribuição, em % da receita. Só ela libera o ROI. */
  margem: z.coerce.number().min(0).max(100).optional(),
});

export async function GET(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "ads_insights" });
  if (!authz.ok) return authz.response;
  const parsed = query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) return fail("validation_failed", "Query inválida.", 422, { requestId });
  const orgId = authz.org.orgId;

  const admin = createAdminClient();
  const tz = authz.org.timezone ?? "America/Sao_Paulo";
  const padrao = periodoPadrao(new Date(), tz);
  const de = parsed.data.de ?? padrao.de;
  const ate = parsed.data.ate ?? padrao.ate;
  if (de > ate || periodoPassaDoTeto(de, ate)) return fail("validation_failed", "Período inválido.", 422, { requestId });
  const janela = janelaDoRelatorio(de, ate, tz);

  const [painel, sincronizacoes] = await Promise.all([
    admin.rpc("fn_qarvon_marketing", {
      p_org: orgId,
      p_from: janela.from,
      p_to: janela.to,
      p_de: de,
      p_ate: ate,
      p_conta: parsed.data.conta ?? null,
      p_campanha: parsed.data.campanha ?? null,
      p_vendedor: parsed.data.vendedor ?? null,
    }),
    admin
      .from("ads_sincronizacoes")
      .select("account_id, ultimo_sucesso_em, ultimo_erro")
      .eq("organization_id", orgId),
  ]);
  if (painel.error || sincronizacoes.error) {
    return fail("internal_error", "Não foi possível calcular os resultados.", 500, { requestId });
  }
  const dados = painel.data as ResumoDoBanco;
  const margem = parsed.data.margem === undefined ? undefined : parsed.data.margem / 100;
  return ok(
    { periodo: { de, ate }, ...dados, indicadores: indicadoresDeMarketing(dados, margem), sincronizacoes: sincronizacoes.data ?? [] },
    { requestId },
  );
}
