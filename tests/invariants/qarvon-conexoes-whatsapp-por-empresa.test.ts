import { beforeAll, describe, expect, it } from "vitest";

import { countAs, lastLine, sql, writeCountAs } from "./gov-helpers";

/**
 * Qarvon (migration 9901): limite de números por empresa, bloqueio pela
 * plataforma e separação das sessões WAHA entre duas empresas.
 */
const ORG_A = "0a9901aa-0000-4000-8000-00000000000a";
const ORG_B = "0a9901aa-0000-4000-8000-00000000000b";
const ADMIN_A = "0a9901aa-1111-4000-8000-00000000000a";
const ADMIN_B = "0a9901aa-1111-4000-8000-00000000000b";
const SESSAO_A = "0a9901aa-2222-4000-8000-00000000000a";
const SESSAO_B = "0a9901aa-2222-4000-8000-00000000000b";

const inserir = (org: string, nome: string, id = "gen_random_uuid()") =>
  `insert into public.channel_sessions (id, organization_id, waha_session_name, engine, webhook_path_token,
     webhook_secret_encrypted, status, metadata)
   values (${id === "gen_random_uuid()" ? id : `'${id}'`}, '${org}', '${nome}', 'NOWEB', '${nome}_token', '\\x00', 'STOPPED', '{}'::jsonb)`;
const como = (quem: string, comando: string) => () =>
  sql(`set role authenticated;
    select set_config('request.jwt.claims', '{"sub":"${quem}"}', false);
    ${comando};`);

beforeAll(() => {
  sql(`
    insert into auth.users (id, email) values ('${ADMIN_A}', 'wa@invariant.test'), ('${ADMIN_B}', 'wb@invariant.test');
    insert into public.organizations (id, display_name, slug, legal_name) values
      ('${ORG_A}', 'Zap A', 'qarvon-zap-a', 'Zap A'), ('${ORG_B}', 'Zap B', 'qarvon-zap-b', 'Zap B');
    insert into public.user_organizations (user_id, organization_id, role, accepted_at) values
      ('${ADMIN_A}', '${ORG_A}', 'admin', now()), ('${ADMIN_B}', '${ORG_B}', 'admin', now());
    ${inserir(ORG_A, "qarvon_a_1", SESSAO_A)};
    ${inserir(ORG_B, "qarvon_b_1", SESSAO_B)};
  `);
});

describe("isolamento das sessões", () => {
  it("uma empresa não vê, não altera nem apaga a sessão da outra", () => {
    expect(countAs(ADMIN_A, `select count(*) from (select id from public.channel_sessions) s;`)).toBe(1);
    expect(writeCountAs(ADMIN_A, `update public.channel_sessions set status = 'FAILED' where id = '${SESSAO_B}'`)).toBe(0);
    expect(writeCountAs(ADMIN_A, `delete from public.channel_sessions where id = '${SESSAO_B}'`)).toBe(0);
  });

  it("o nome de sessão é único na instalação inteira", () => {
    expect(() => sql(inserir(ORG_B, "qarvon_a_1") + ";")).toThrow(/channel_sessions_waha_session_name_unique/);
  });
});

describe("limite por empresa", () => {
  it("o padrão é um número, mesmo pelo PostgREST", () => {
    expect(como(ADMIN_A, inserir(ORG_A, "qarvon_a_2"))).toThrow(/limite_do_plano:canais:1/);
  });

  it("só o servidor muda o limite", () => {
    expect(writeCountAs(ADMIN_A, `update public.organizations set limite_conexoes_whatsapp = 9 where id = '${ORG_A}'`)).toBe(0);
  });

  it("liberado pelo servidor, o segundo número entra", () => {
    sql(`update public.organizations set limite_conexoes_whatsapp = 2 where id = '${ORG_A}';`);
    expect(como(ADMIN_A, inserir(ORG_A, "qarvon_a_2"))).not.toThrow();
    expect(como(ADMIN_A, inserir(ORG_A, "qarvon_a_3"))).toThrow(/limite_do_plano:canais:2/);
  });
});

describe("bloqueio pela plataforma", () => {
  beforeAll(() => {
    sql(`update public.channel_sessions set bloqueada_pela_plataforma_em = now(), metadata = '{"disabled":true}'
          where id = '${SESSAO_A}';`);
  });

  it("a empresa não desfaz o bloqueio, não religa e não reconecta", () => {
    const alvo = `update public.channel_sessions set`;
    const onde = `where id = '${SESSAO_A}'`;
    expect(como(ADMIN_A, `${alvo} bloqueada_pela_plataforma_em = null ${onde}`)).toThrow();
    expect(como(ADMIN_A, `${alvo} metadata = '{"disabled":false}' ${onde}`)).toThrow(/conexao_bloqueada_pela_plataforma/);
    expect(como(ADMIN_A, `${alvo} status = 'STARTING' ${onde}`)).toThrow(/conexao_bloqueada_pela_plataforma/);
  });

  it("o servidor segue gravando o estado real que o WAHA avisa", () => {
    sql(`update public.channel_sessions set status = 'STARTING' where id = '${SESSAO_A}';`);
    expect(lastLine(sql(`select status from public.channel_sessions where id = '${SESSAO_A}';`))).toBe("STARTING");
  });
});
