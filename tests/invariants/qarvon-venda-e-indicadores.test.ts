import { beforeAll, describe, expect, it } from "vitest";

import { countAs, sql } from "./gov-helpers";

/**
 * Qarvon (migration 9902): só venda confirmada é receita; ganho + venda não
 * conta duas vezes; cancelada preserva histórico; indicadores isolam empresa
 * e vendedor.
 */
const ORG = "99020000-0000-4000-8000-000000000001";
const OUTRA = "99020000-0000-4000-8000-000000000002";
const ANA = "99020000-1111-4000-8000-000000000001";
const BIA = "99020000-1111-4000-8000-000000000002";
const VIZ = "99020000-1111-4000-8000-000000000003";
const FUNIL = "99020000-2222-4000-8000-000000000001";
const ETAPA = "99020000-3333-4000-8000-000000000001";
const CONTATO = "99020000-4444-4000-8000-000000000001";
const GANHO_COM_VENDA = "99020000-5555-4000-8000-000000000001";
const GANHO_SEM_VENDA = "99020000-5555-4000-8000-000000000002";
const GANHO_SO_PENDENTE = "99020000-5555-4000-8000-000000000003";

const vender = (lead: string, cents: number, quem: string, status = "confirmada") =>
  sql(`insert into vendas_registradas (organization_id, lead_id, contact_id, valor_cents, data, created_by, status, campanha)
       values ('${ORG}', '${lead}', '${CONTATO}', ${cents}, current_date, '${quem}', '${status}', 'natal') returning id`);
const indicadores = (org = ORG, vendedor?: string) =>
  JSON.parse(
    sql(`select fn_qarvon_indicadores('${org}', now() - interval '2 days', now() + interval '2 days',
          current_date - 2, current_date + 2, ${vendedor ? `'${vendedor}'` : "null"})`),
  );
const valor = (lead: string) => sql(`select coalesce(value_cents::text,'null') from crm_leads where id='${lead}'`);

beforeAll(() => {
  sql(`
    insert into auth.users (id, email) values ('${ANA}','a@q.test'),('${BIA}','b@q.test'),('${VIZ}','v@q.test');
    insert into organizations (id, slug, legal_name, display_name, currency) values
      ('${ORG}','q9902','Q','Q','BRL'), ('${OUTRA}','q9902-b','V','V','BRL');
    insert into user_organizations (organization_id, user_id, role, accepted_at) values
      ('${ORG}','${ANA}','agent',now()), ('${ORG}','${BIA}','agent',now()), ('${OUTRA}','${VIZ}','agent',now());
    insert into crm_pipelines (id, organization_id, name, slug) values ('${FUNIL}','${ORG}','Funil','f-9902');
    insert into crm_stages (id, organization_id, pipeline_id, name, slug, position)
      values ('${ETAPA}','${ORG}','${FUNIL}','Entrada','entrada',1);
    insert into contacts (id, organization_id, name) values ('${CONTATO}','${ORG}','Cliente');
    insert into crm_leads (id, organization_id, pipeline_id, stage_id, title, contact_id, value_cents, status, closed_at, owner_user_id) values
      ('${GANHO_COM_VENDA}','${ORG}','${FUNIL}','${ETAPA}','A','${CONTATO}',999900,'won',now(),'${ANA}'),
      ('${GANHO_SEM_VENDA}','${ORG}','${FUNIL}','${ETAPA}','B','${CONTATO}',5000,'won',now(),'${BIA}'),
      ('${GANHO_SO_PENDENTE}','${ORG}','${FUNIL}','${ETAPA}','C','${CONTATO}',7000,'won',now(),'${ANA}');
  `);
});

describe("venda e indicadores", () => {
  it("receita: só confirmada, e o card ganho não soma de novo", () => {
    vender(GANHO_COM_VENDA, 10000, ANA);
    vender(GANHO_SO_PENDENTE, 7000, ANA, "pendente");
    const i = indicadores();
    expect(i.receita_confirmada_cents).toBe(15000);
    expect(i.vendas_confirmadas).toBe(2);
    expect(i.valor_pendente_cents).toBe(7000);
    expect(i.oportunidades_ganhas).toBe(3);
  });

  it("cancelar tira da receita e do card, e o histórico fica", () => {
    const id = vender(GANHO_COM_VENDA, 2000, ANA).split("\n")[0];
    expect(valor(GANHO_COM_VENDA)).toBe("12000");
    sql(`update vendas_registradas set status='cancelada', updated_by='${BIA}' where id='${id}'`);
    expect(valor(GANHO_COM_VENDA)).toBe("10000");
    const i = indicadores();
    expect(i.receita_confirmada_cents).toBe(15000);
    expect(i.valor_cancelado_cents).toBe(2000);
    expect(sql(`select string_agg(acao, ',' order by id) from vendas_registradas_historico where venda_id='${id}'`)).toBe(
      "criada,cancelada",
    );
  });

  it("por vendedor e por empresa não vaza", () => {
    expect(indicadores(ORG, BIA).receita_confirmada_cents).toBe(5000);
    expect(indicadores(ORG, ANA).receita_confirmada_cents).toBe(10000);
    expect(indicadores(OUTRA).receita_confirmada_cents).toBe(0);
    expect(countAs(VIZ, "select count(*) from vendas_registradas_historico")).toBe(0);
    expect(countAs(ANA, "select count(*) from vendas_registradas_historico")).toBeGreaterThan(0);
  });

  it("sessão não chama a função nem escreve no histórico", () => {
    expect(
      sql(`select has_function_privilege('authenticated','public.fn_qarvon_indicadores(uuid,timestamptz,timestamptz,date,date,uuid)','execute')::text
           || has_table_privilege('authenticated','public.vendas_registradas_historico','insert')::text
           || has_table_privilege('service_role','public.vendas_registradas_historico','delete')::text`),
    ).toBe("falsefalsefalse");
  });
});
