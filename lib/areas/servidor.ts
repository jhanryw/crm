/**
 * Leitura das áreas desligadas. Sem `next/*`: o worker também importa.
 *
 * Falha ABERTA com aviso no log: estas são áreas do núcleo, e um erro de leitura
 * não pode derrubar o CRM inteiro de quem paga por ele.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { logger } from "@/lib/logger";

import { AREAS, chaveDaArea, type AreaId } from "./catalogo";

const SEM_BLOQUEIO: ReadonlySet<AreaId> = new Set();

export async function areasBloqueadas(db: SupabaseClient, orgId: string): Promise<ReadonlySet<AreaId>> {
  try {
    const { data, error } = await db
      .from("organization_modules")
      .select("modulo, estado")
      .eq("organization_id", orgId);
    if (error) throw new Error(error.message);
    const desligadas = new Set(
      ((data ?? []) as Array<{ modulo: string; estado: string }>)
        .filter((l) => l.estado === "desligado")
        .map((l) => l.modulo),
    );
    return new Set(AREAS.map((a) => a.id).filter((id) => desligadas.has(chaveDaArea(id))));
  } catch (erro) {
    logger.warn("áreas da empresa: leitura falhou", {
      organization_id: orgId,
      detalhe: erro instanceof Error ? erro.message : String(erro),
    });
    return SEM_BLOQUEIO;
  }
}

/** As empresas que desligaram a área, para os trabalhos que varrem várias. */
export async function orgsComAreaDesligada(db: SupabaseClient, area: AreaId): Promise<Set<string>> {
  try {
    const { data, error } = await db
      .from("organization_modules")
      .select("organization_id, estado")
      .eq("modulo", chaveDaArea(area));
    if (error) throw new Error(error.message);
    return new Set(
      ((data ?? []) as Array<{ organization_id: string; estado: string }>)
        .filter((l) => l.estado === "desligado")
        .map((l) => l.organization_id),
    );
  } catch (erro) {
    logger.warn("áreas da empresa: leitura em lote falhou", {
      area,
      detalhe: erro instanceof Error ? erro.message : String(erro),
    });
    return new Set();
  }
}

/** Tira da leva o que é de empresa com alguma das áreas desligada. O item fica como está no banco. */
export async function semAreaDesligada<T>(
  db: SupabaseClient,
  areas: readonly AreaId[],
  linhas: readonly T[],
  orgDe: (linha: T) => string,
): Promise<T[]> {
  if (linhas.length === 0) return [];
  const fora = new Set<string>();
  for (const area of areas) for (const org of await orgsComAreaDesligada(db, area)) fora.add(org);
  return linhas.filter((l) => !fora.has(orgDe(l)));
}
