import { beforeAll, describe, expect, it } from "vitest";

import { countAs, sql } from "./gov-helpers";

/** Qarvon (migration 9903): módulo desligado fecha o token da sessão, só na empresa dele. */
const A = "99030000-0000-4000-8000-000000000001";
const B = "99030000-0000-4000-8000-000000000002";
const UA = "99030000-1111-4000-8000-000000000001";
const UB = "99030000-1111-4000-8000-000000000002";

const funis = (user: string) => countAs(user, "select count(*) from crm_pipelines where slug like 'q9903%'");
const contatos = (user: string) => countAs(user, "select count(*) from contacts where name = 'q9903'");

beforeAll(() => {
  sql(`
    insert into auth.users (id, email) values ('${UA}','a@9903.test'),('${UB}','b@9903.test');
    insert into organizations (id, slug, legal_name, display_name) values ('${A}','q9903-a','A','A'), ('${B}','q9903-b','B','B');
    insert into user_organizations (organization_id, user_id, role, accepted_at) values
      ('${A}','${UA}','admin',now()), ('${B}','${UB}','admin',now());
    insert into crm_pipelines (organization_id, name, slug) values ('${A}','F','q9903-a'), ('${B}','F','q9903-b');
    insert into contacts (organization_id, name) values ('${A}','q9903'), ('${B}','q9903');
  `);
});

describe("módulo desligado no acesso direto", () => {
  it("ligado, cada empresa lê o seu", () => {
    expect(funis(UA)).toBe(1);
    expect(funis(UB)).toBe(1);
  });

  it("desligado some só para a empresa dele, sem apagar, e religar devolve", () => {
    sql(`insert into organization_modules (organization_id, modulo, estado) values ('${A}','area_pipeline','desligado'), ('${A}','area_contatos','desligado')`);
    expect(funis(UA)).toBe(0);
    expect(funis(UB)).toBe(1);
    expect(sql(`select count(*) from crm_pipelines where organization_id='${A}'`)).not.toBe("0");
    // contatos: leitura segue (outras áreas usam), escrita não casa linha
    expect(contatos(UA)).toBe(1);
    expect(countAs(UA, "with u as (update contacts set name='x' where name='q9903' returning 1) select count(*) from u")).toBe(0);
    sql(`delete from organization_modules where organization_id='${A}'`);
    expect(funis(UA)).toBe(1);
  });
});
