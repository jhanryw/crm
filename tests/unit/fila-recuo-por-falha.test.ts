import { describe, expect, it } from "vitest";

import { RECUO_MAXIMO_POR_FALHA_MS, recuoPorFalha } from "@/lib/agent-engine/queue/loop";

describe("recuo do claim com o banco fora", () => {
  it("não atrasa sem falha e dobra até o teto", () => {
    expect([0, 1, 2, 3].map((n) => recuoPorFalha(250, n))).toEqual([0, 500, 1_000, 2_000]);
    expect(recuoPorFalha(250, 500)).toBe(RECUO_MAXIMO_POR_FALHA_MS);
  });
});
