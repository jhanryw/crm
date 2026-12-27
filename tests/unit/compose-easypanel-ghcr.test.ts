import fs from "node:fs";

import { describe, expect, it } from "vitest";

/** O corpo (a partir do primeiro bloco), sem as linhas que dizem de onde vem a imagem. */
function corpo(arquivo: string): string {
  const texto = fs.readFileSync(arquivo, "utf8");
  return texto
    .slice(texto.indexOf("x-logging:"))
    .split("\n")
    .filter((linha) => !/^ {4}(build|image: ghcr\.io\/\$\{GHCR_OWNER|pull_policy)\b/.test(linha))
    .join("\n");
}

const DO_BUILD = "docker-compose.easypanel.yml";
const DO_REGISTRO = "docker-compose.easypanel-ghcr.yml";

describe("compose do EasyPanel: build e registro", () => {
  it("só diferem em build × image", () => {
    expect(corpo(DO_REGISTRO)).toBe(corpo(DO_BUILD));
  });

  it("não publica porta; app fica nas três redes e worker nas duas", () => {
    for (const arquivo of [DO_BUILD, DO_REGISTRO]) {
      const texto = corpo(arquivo);
      expect(texto).not.toMatch(/^\s+ports:/m);
      expect(texto).toContain(
        [
          "    networks:",
          "      default: {}",
          "      supabase: {}",
          "      easypanel:",
          "        aliases:",
          "          - ${EASYPANEL_APP_ALIAS:-qarvon_crm_app}",
        ].join("\n"),
      );
      expect(texto.match(/^ {4}networks: \[default, supabase\]$/gm)).toHaveLength(1);
      expect(texto).toContain("    name: ${EASYPANEL_DOCKER_NETWORK:-easypanel}");
    }
  });
});
