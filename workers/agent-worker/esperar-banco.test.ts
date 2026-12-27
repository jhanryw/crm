import { describe, expect, it, vi } from "vitest";

import { ESPERA_MAXIMA_MS, esperarBanco } from "./esperar-banco";

const log = { info: vi.fn(), warn: vi.fn() };

describe("esperarBanco", () => {
  it("recua exponencialmente até o teto e segue quando o banco fica pronto", async () => {
    const respostas = [...Array<string>(6).fill("sem conexão"), null];
    const esperas: number[] = [];
    await esperarBanco({
      motivo: async () => respostas.shift() ?? null,
      dormir: async (ms) => void esperas.push(ms),
      log,
    });
    expect(esperas).toEqual([5_000, 10_000, 20_000, 40_000, ESPERA_MAXIMA_MS, ESPERA_MAXIMA_MS]);
  });

  it("não espera quando o banco já está pronto", async () => {
    const dormir = vi.fn(async () => {});
    await esperarBanco({ motivo: async () => null, dormir, log });
    expect(dormir).not.toHaveBeenCalled();
  });
});
