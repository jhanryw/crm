import { redirect } from "next/navigation";

import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { ROLE_RANK } from "@/lib/auth/types";
import { traduzir } from "@/lib/i18n/dicionario";
import { createAdminClient } from "@/lib/supabase/admin";
import { LacunasClient, type Lacuna } from "./_client";

export const dynamic = "force-dynamic";

/** Perguntas que o agente não soube responder com fonte (QCRM-05). */
export default async function LacunasPage() {
  const user = await requireAuth();
  const t = (texto: string) => traduzir(texto, user.idioma);
  const activeOrg = await resolveActiveOrg(user);
  if (!activeOrg) redirect("/app");
  if (!(user.is_platform_admin && !user.support) && ROLE_RANK[activeOrg.role] < ROLE_RANK.manager) {
    redirect("/403");
  }

  // Admin client: a tabela não tem acesso direto; o filtro é a organização da sessão.
  const { data } = await createAdminClient()
    .from("knowledge_gaps" as never)
    .select("id, question, occurrences")
    .eq("organization_id", activeOrg.orgId)
    .eq("status", "pendente")
    .order("occurrences", { ascending: false })
    .limit(100);

  return (
    <div className="flex h-full flex-col gap-6 p-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t("Perguntas sem resposta")}</h1>
        <p className="text-sm text-text-muted">
          {t(
            "O que os clientes perguntaram e o agente não soube responder com fonte. A resposta aprovada entra no material \"Respostas aprovadas\": marque esse material no agente.",
          )}
        </p>
      </header>
      <LacunasClient iniciais={(data ?? []) as unknown as Lacuna[]} />
    </div>
  );
}
