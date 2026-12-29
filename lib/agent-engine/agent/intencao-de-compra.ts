/**
 * Intenção de compra do agente comercial (QCRM-05).
 *
 * Pega carona no classificador de estágio: a MESMA chamada responde o estágio na
 * primeira linha e este JSON na segunda. Intenção NÃO é venda confirmada: nada
 * aqui move o funil nem marca negócio como ganho.
 *
 * Mora em `lead_state.qualification` (já exportada e apagada pela LGPD).
 */
import type { Queryable } from '../queue/queue';

export type NivelDeIntencao = 'baixa' | 'media' | 'alta';
export interface IntencaoDeCompra {
  nivel: NivelDeIntencao;
  /** Trecho literal do cliente. Sem ele, a avaliação é descartada. */
  evidencia: string;
  objecao: string;
}

export const INSTRUCAO_DE_INTENCAO =
  'Na SEGUNDA linha, escreva um JSON em uma linha: ' +
  '{"intencao":"baixa|media|alta","evidencia":"trecho copiado de uma fala do cliente","objecao":"objeção do cliente ou vazio"}. ' +
  '"alta" só quando o cliente demonstra querer comprar ou contratar agora (pede para fechar, pagar, agendar, ' +
  'reservar ou pergunta como comprar). Perguntar preço, sozinho, é "media". Isso é intenção, não venda confirmada. ' +
  'A evidência tem de ser cópia exata do que o cliente escreveu.';

const normal = (t: string): string =>
  t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

export function lerIntencao(saida: string, falasDoCliente: readonly string[]): IntencaoDeCompra | null {
  const json = saida.match(/\{[^{}]*"intencao"[^{}]*\}/)?.[0];
  if (json === undefined) return null;
  try {
    const o = JSON.parse(json) as Record<string, unknown>;
    const nivel = o.intencao;
    if (nivel !== 'baixa' && nivel !== 'media' && nivel !== 'alta') return null;
    const evidencia = typeof o.evidencia === 'string' ? o.evidencia.trim().slice(0, 240) : '';
    // Evidência inventada pelo classificador não vale.
    if (evidencia.length < 2 || !falasDoCliente.some((f) => normal(f).includes(normal(evidencia)))) return null;
    const objecao = typeof o.objecao === 'string' ? o.objecao.trim().slice(0, 200) : '';
    return { nivel, evidencia, objecao };
  } catch {
    return null;
  }
}

/** Grava a última avaliação. `subiuParaAlta` = passou a ser alta agora. */
export async function registrarIntencao(
  db: Queryable,
  alvo: { tenantId: string; leadId: string },
  i: IntencaoDeCompra,
  agora: Date = new Date(),
): Promise<{ subiuParaAlta: boolean }> {
  const dados: Record<string, string> = {
    intencao_compra: i.nivel,
    intencao_evidencia: i.evidencia,
    intencao_avaliada_em: agora.toISOString(),
    // Sem objeção nova, a anterior fica.
    ...(i.objecao !== '' ? { objecao: i.objecao } : {}),
  };
  const { rows } = await db.query<{ anterior: string | null }>(
    `with antes as (
       select qualification->>'intencao_compra' as nivel from lead_state
        where organization_id = $1 and contact_id = $2
     )
     insert into lead_state (organization_id, contact_id, qualification)
     values ($1, $2, $3::jsonb)
     on conflict (organization_id, contact_id)
       do update set qualification = lead_state.qualification || excluded.qualification
     returning (select nivel from antes) as anterior`,
    [alvo.tenantId, alvo.leadId, JSON.stringify(dados)],
  );
  return { subiuParaAlta: i.nivel === 'alta' && rows[0]?.anterior !== 'alta' };
}
