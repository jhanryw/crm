/**
 * Prontidão do banco no boot do worker.
 *
 * Banco vazio ou fora do ar fazia o processo sair com erro e o `restart:
 * unless-stopped` recomeçar o ciclo (subir o tsx custa CPU). Aqui o processo
 * fica de pé e pergunta de novo com recuo exponencial, até o schema existir.
 */
import pg from "pg";

import type { Logger } from "@/lib/agent-engine/obs/logger";

export const TABELAS_EXIGIDAS = [
  "organizations",
  "job_queue",
  "lead_checkpoints",
  "agent_inbox_items",
  "send_ledger",
];

export const ESPERA_INICIAL_MS = 5_000;
export const ESPERA_MAXIMA_MS = 60_000;

/** `null` = pronto; texto = por que ainda não está. */
export async function motivoDoBancoNaoPronto(databaseUrl: string): Promise<string | null> {
  let cliente: pg.Client | undefined;
  try {
    cliente = new pg.Client({
      connectionString: databaseUrl,
      connectionTimeoutMillis: 5_000,
      query_timeout: 5_000,
    });
    cliente.on("error", () => {});
    await cliente.connect();
    const { rows } = await cliente.query<{ nome: string }>(
      `select t.nome from unnest($1::text[]) as t(nome)
        where to_regclass('public.' || t.nome) is null`,
      [TABELAS_EXIGIDAS],
    );
    if (rows.length === 0) return null;
    return `schema incompleto (faltam: ${rows.map((r) => r.nome).join(", ")}) — rode deploy/easypanel/install.sh`;
  } catch (err) {
    const texto = err instanceof Error ? err.message : String(err);
    return `sem conexão com o banco: ${(texto.split("\n", 1)[0] ?? "").slice(0, 300)}`;
  } finally {
    await cliente?.end().catch(() => {});
  }
}

export interface DepsDaEspera {
  motivo: () => Promise<string | null>;
  dormir: (ms: number) => Promise<void>;
  log: Pick<Logger, "info" | "warn">;
}

export async function esperarBanco({ motivo, dormir, log }: DepsDaEspera): Promise<void> {
  let espera = ESPERA_INICIAL_MS;
  for (let tentativa = 1; ; tentativa++) {
    const porque = await motivo();
    if (porque === null) {
      if (tentativa > 1) log.info("banco pronto", { tentativas: tentativa });
      return;
    }
    log.warn("banco ainda não está pronto — nova tentativa depois", {
      motivo: porque,
      proxima_em_s: espera / 1000,
    });
    await dormir(espera);
    espera = Math.min(espera * 2, ESPERA_MAXIMA_MS);
  }
}
