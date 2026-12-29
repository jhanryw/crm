/**
 * Perguntas comerciais que o agente não pôde responder com fonte (QCRM-05).
 * Repetição é texto igual depois de normalizado; agrupamento semântico fica fora.
 */
export interface ConsultaSql {
  query(sql: string, params: unknown[]): Promise<unknown>;
}

/** Tira e-mail e número longo (telefone, documento, cartão) antes de guardar. */
export function limparPergunta(texto: string): string {
  return texto
    .replace(/\S+@\S+\.\S+/g, "[e-mail]")
    .replace(/(?:\+|\()?\d[\d\s().-]{6,}\d/g, "[número]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

export function chaveDaPergunta(pergunta: string): string {
  return pergunta
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export async function registrarLacuna(db: ConsultaSql, organizationId: string, texto: string): Promise<void> {
  const pergunta = limparPergunta(texto);
  const chave = chaveDaPergunta(pergunta);
  if (chave.length < 6) return;
  await db.query(
    `insert into knowledge_gaps (organization_id, question, question_key)
     values ($1, $2, $3)
     on conflict (organization_id, question_key) where status = 'pendente'
       do update set occurrences = knowledge_gaps.occurrences + 1, last_seen_at = now()`,
    [organizationId, pergunta, chave],
  );
}
