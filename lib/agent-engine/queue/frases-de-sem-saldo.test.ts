import { describe, expect, it } from "vitest";

import { provedorSemSaldo } from "./espera-de-saldo";

describe("sem saldo na OpenRouter", () => {
  it.each([
    "Insufficient credits. Add more using https://openrouter.ai/settings/credits",
    "This request requires more credits, or fewer max_tokens.",
  ])("reconhece %s", (frase) => {
    expect(provedorSemSaldo(new Error(frase))).toBe("openrouter");
  });

  it("não confunde provedor fora do ar com falta de saldo", () => {
    expect(provedorSemSaldo(new Error("Service unavailable"))).toBeNull();
  });
});
