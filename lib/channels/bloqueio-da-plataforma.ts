import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * O superadministrador pausou ou desativou esta conexão? O banco também recusa
 * (migration 9901); isto evita mexer no WhatsApp antes da recusa e dá o motivo
 * certo a quem tentou. Banco sem a migration responde "não".
 */
export async function conexaoBloqueadaPelaPlataforma(
  admin: SupabaseClient,
  organizationId: string,
  channelSessionId: string,
): Promise<boolean> {
  const { data, error } = await admin
    .from("channel_sessions")
    .select("bloqueada_pela_plataforma_em")
    .eq("organization_id", organizationId)
    .eq("id", channelSessionId)
    .maybeSingle();
  if (error) {
    if (error.code === "42703") return false;
    throw new Error(`conexaoBloqueadaPelaPlataforma: ${error.message}`);
  }
  return Boolean((data as { bloqueada_pela_plataforma_em?: string | null } | null)?.bloqueada_pela_plataforma_em);
}
