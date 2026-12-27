/**
 * Análise › Vendas — o painel de vendas.
 *
 * O período inicial ("Este mês") é calculado AQUI, no servidor e no fuso da
 * empresa, e entra como prop: o componente não lê o relógio do navegador no
 * `useState`, para a primeira renderização ser a mesma no servidor e no cliente.
 */
import { redirect } from "next/navigation";

import { PainelDeVendas } from "@/components/relatorios/painel-de-vendas";
import { IndicadoresComerciais } from "@/components/vendas/IndicadoresComerciais";
import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { roleAtLeast } from "@/lib/auth/types";
import { traduzir } from "@/lib/i18n/dicionario";
import { periodoDoAtalho } from "@/lib/relatorios/atalhos-de-periodo";
import { fusoDoRelatorio } from "@/lib/relatorios/janela";
import { createAdminClient } from "@/lib/supabase/admin";
import { nomesDosAtendentes } from "@/lib/users/nome-do-atendente";

export const metadata = { title: "Vendas" };
export const dynamic = "force-dynamic";

export default async function Page() {
  const user = await requireAuth();
  const org = await resolveActiveOrg(user);
  if (!org) redirect("/app");

  const t = (texto: string) => traduzir(texto, user.idioma);
  const tz = fusoDoRelatorio(org.timezone ?? null);

  // Só o gestor escolhe o vendedor; a rota impõe o recorte dos demais.
  let vendedores: Array<{ id: string; nome: string }> = [];
  if (roleAtLeast(org.role, "manager")) {
    const { data } = await createAdminClient()
      .from("user_organizations")
      .select("user_id")
      .eq("organization_id", org.orgId)
      .is("revoked_at", null);
    const ids = (data ?? []).map((m) => (m as { user_id: string }).user_id);
    const nomes = await nomesDosAtendentes(org.orgId, ids);
    vendedores = ids.map((id) => ({ id, nome: nomes.get(id) ?? id.slice(0, 8) }));
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
      <div>
        <h1 className="text-xl font-semibold">{t("Vendas")}</h1>
        <p className="text-sm text-text-muted">
          {t("Quanto você vendeu, quantas vendas, o ticket médio e a conversão — as vendas confirmadas e os negócios ganhos no funil.")}
        </p>
      </div>
      <PainelDeVendas periodoInicial={periodoDoAtalho("mes", new Date(), tz)} tz={tz} />
      <IndicadoresComerciais periodoInicial={periodoDoAtalho("mes", new Date(), tz)} vendedores={vendedores} />
    </div>
  );
}
