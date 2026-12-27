import { fail } from "@/lib/api/wrappers";
import { roleAtLeast, type Role } from "@/lib/auth/types";
import type { createAdminClient } from "@/lib/supabase/admin";

/** Atribuir venda a OUTRA pessoa: só gestor, e só a quem é da mesma organização. */
export async function recusaDeVendedor(
  admin: ReturnType<typeof createAdminClient>,
  org: { orgId: string; role: Role },
  vendedorId: string,
  requestId: string,
): Promise<Response | null> {
  if (!roleAtLeast(org.role, "manager")) {
    return fail("forbidden", "Só um gestor atribui a venda a outra pessoa.", 403, { requestId });
  }
  const { data, error } = await admin
    .from("user_organizations")
    .select("user_id")
    .eq("organization_id", org.orgId)
    .eq("user_id", vendedorId)
    .is("revoked_at", null)
    .maybeSingle();
  if (error) return fail("internal_error", "Não foi possível conferir o vendedor.", 500, { requestId });
  if (!data) return fail("validation_failed", "O vendedor não faz parte desta empresa.", 422, { requestId });
  return null;
}
