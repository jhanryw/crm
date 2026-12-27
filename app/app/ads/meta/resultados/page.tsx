/** Meta Ads › Resultados: investimento cruzado com leads e vendas. Só gestor. */
import { redirect } from "next/navigation";

import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { roleAtLeast } from "@/lib/auth/types";
import { traduzir } from "@/lib/i18n/dicionario";
import { periodoDoAtalho } from "@/lib/relatorios/atalhos-de-periodo";
import { fusoDoRelatorio } from "@/lib/relatorios/janela";
import { createAdminClient } from "@/lib/supabase/admin";
import { nomesDosAtendentes } from "@/lib/users/nome-do-atendente";

import { ResultadosDeMarketing } from "./_client";

export const metadata = { title: "Resultados de marketing" };
export const dynamic = "force-dynamic";

export default async function Page() {
  const user = await requireAuth();
  const org = await resolveActiveOrg(user);
  if (!org) redirect("/app");
  if (!(user.is_platform_admin && !user.support) && !roleAtLeast(org.role, "manager")) redirect("/403");

  const t = (texto: string) => traduzir(texto, user.idioma);
  const { data } = await createAdminClient()
    .from("user_organizations")
    .select("user_id")
    .eq("organization_id", org.orgId)
    .is("revoked_at", null);
  const ids = (data ?? []).map((m) => (m as { user_id: string }).user_id);
  const nomes = await nomesDosAtendentes(org.orgId, ids);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
      <div>
        <h1 className="text-xl font-semibold">{t("Resultados de marketing")}</h1>
        <p className="max-w-3xl text-sm text-text-muted">
          {t("O que foi investido na Meta e o que virou lead e venda no CRM. Venda sem origem comprovada não é atribuída a anúncio.")}
        </p>
      </div>
      <ResultadosDeMarketing
        periodoInicial={periodoDoAtalho("mes", new Date(), fusoDoRelatorio(org.timezone ?? null))}
        vendedores={ids.map((id) => ({ id, nome: nomes.get(id) ?? id.slice(0, 8) }))}
      />
    </div>
  );
}
