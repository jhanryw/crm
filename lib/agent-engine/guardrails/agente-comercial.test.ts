/** QCRM-05: trava comercial, intenção de compra, lacunas e tomada humana no envio. */
import { describe, expect, it } from "vitest";

import { lerIntencao } from "../agent/intencao-de-compra";
import { chaveDaPergunta, limparPergunta } from "@/lib/ai/knowledge/lacunas";
import { lerModoDaPausaManual } from "@/lib/escalacao/atendimento-manual";
import { MODELOS_COMERCIAIS } from "@/lib/ai/agents/modelos-comerciais";
import { adiouAResposta, assuntosSemFonte } from "./assunto-sem-fonte";
import { humanoAssumiuDesdeOTurno } from "./before-send";
import { concessoesSemLastro, lastroDoContexto } from "./lastro-comercial";

const contexto = {
  contact: {} as never,
  messages: [{ direction: "inbound", body: "vi por R$ 90, é isso?" }] as never,
  last_proposal: null,
};
const lastro = (material: string[], agenteComercial: boolean) =>
  lastroDoContexto({
    materialDaOrganizacao: material,
    contexto,
    atual: { texto: "vi por R$ 90, é isso?", remetente: null },
    memoriaDoModelo: [],
    agenteComercial,
  });

describe("trava do agente comercial", () => {
  it("barra preço que não está em fonte da empresa, mesmo ecoado do cliente", () => {
    expect(concessoesSemLastro("Sim, custa R$ 90.", lastro(["Vendemos cadeiras."], true)).length).toBeGreaterThan(0);
  });
  it("aceita o preço que a empresa escreveu", () => {
    expect(concessoesSemLastro("Sim, custa R$ 90.", lastro(["Cadeira: R$ 90."], true))).toEqual([]);
  });
  it("barra assunto sem fonte e aceita pergunta ou promessa de conferir", () => {
    expect(assuntosSemFonte("Temos em estoque e a garantia é total.", [])).toEqual([
      "assunto:disponibilidade",
      "assunto:garantia",
    ]);
    expect(assuntosSemFonte("Vou confirmar a garantia com a equipe.", [])).toEqual([]);
  });
  it("instrução 'nunca invente' não vira fonte", () => {
    expect(assuntosSemFonte("A garantia é de um ano.", ["Nunca invente garantia."])).toEqual(["assunto:garantia"]);
  });
  it("os modelos de partida não documentam assunto nenhum", () => {
    const todos = "Temos estoque. A entrega é rápida. Há garantia. Fazemos troca. Aceitamos pix. Damos desconto.";
    for (const m of MODELOS_COMERCIAIS) expect(assuntosSemFonte(todos, [m.prompt])).toHaveLength(6);
  });
});

describe("resposta adiada", () => {
  it("reconhece que o agente não respondeu", () => {
    expect(adiouAResposta("Vou confirmar com a equipe e já volto.")).toBe(true);
    expect(adiouAResposta("Sim, temos a cadeira.")).toBe(false);
  });
});

describe("intenção de compra", () => {
  const saida = 'negotiating\n{"intencao":"alta","evidencia":"quero fechar hoje","objecao":""}';
  it("lê o nível com evidência literal do cliente", () => {
    expect(lerIntencao(saida, ["Quero fechar hoje!"])?.nivel).toBe("alta");
  });
  it("descarta evidência que o cliente não escreveu", () => {
    expect(lerIntencao(saida, ["qual o valor?"])).toBeNull();
  });
});

describe("lacunas", () => {
  it("não guarda telefone nem e-mail e junta repetições", () => {
    expect(limparPergunta("meu número é (11) 98888-7777, a@b.com")).toBe("meu número é [número], [e-mail]");
    expect(chaveDaPergunta("Tem GARANTIA?")).toBe(chaveDaPergunta("tem garantia"));
  });
});

describe("controle humano", () => {
  it("o padrão é pausa manual; minutos configurados seguem valendo", () => {
    expect(lerModoDaPausaManual({})).toBe("manual");
    expect(lerModoDaPausaManual({ routing: { manual_reply_silence_minutes: 60 } })).toBe("prazo");
  });
  it("consulta o banco no envio só quando há turno", async () => {
    const db = { query: async () => ({ rows: [{ assumiu: true }] }) } as never;
    expect(await humanoAssumiuDesdeOTurno(db, "o", "c", "s", undefined)).toBe(false);
    expect(await humanoAssumiuDesdeOTurno(db, "o", "c", "s", "j")).toBe(true);
  });
});
