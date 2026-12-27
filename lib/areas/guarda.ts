/** Os portões do Next: API (pelo caminho que o proxy anota) e tela. */
import { headers } from "next/headers";
import { notFound } from "next/navigation";

import { fail } from "@/lib/api/wrappers";
import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { createAdminClient } from "@/lib/supabase/admin";

import { AREAS, caminhoBloqueado, type AreaId } from "./catalogo";
import { areasBloqueadas } from "./servidor";

const TODAS = new Set<AreaId>(AREAS.map((a) => a.id));

export const respostaDeAreaDesligada = (requestId?: string) =>
  fail("modulo_desativado", "Este módulo está desativado para a sua empresa.", 403, { requestId });

/** 403 quando a rota atual é de uma área desligada; `null` quando pode seguir. */
export async function recusaPorArea(orgId: string, requestId?: string) {
  let caminho: string | null = null;
  let metodo = "GET";
  try {
    const h = await headers();
    caminho = h.get("x-pathname");
    metodo = h.get("x-method") ?? "GET";
  } catch {
    return null; // fora de uma requisição não há rota a guardar
  }
  // Só vai ao banco se o caminho é de alguma área.
  if (!caminho?.startsWith("/api/") || !caminhoBloqueado(caminho, TODAS, metodo)) return null;
  const bloqueadas = await areasBloqueadas(createAdminClient(), orgId);
  return caminhoBloqueado(caminho, bloqueadas, metodo) ? respostaDeAreaDesligada(requestId) : null;
}

/** No layout da área: desligada, a tela não existe (404). */
export async function exigirArea(area: AreaId): Promise<void> {
  const org = await resolveActiveOrg(await requireAuth());
  if (org && (await areasBloqueadas(createAdminClient(), org.orgId)).has(area)) notFound();
}
