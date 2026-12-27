import { beforeAll, describe, expect, it } from "vitest";

import { countAs, lastLine, sql, writeCountAs } from "./gov-helpers";

/**
 * Qarvon (migration 9900): organização suspensa não alcança os próprios dados
 * direto no banco — leitura, escrita, RPC, Storage (e Realtime, que entrega
 * `postgres_changes` pela mesma RLS de SELECT). Duas empresas, usuários
 * diferentes; a vizinha, o platform admin e a reativação não mudam.
 */
const ORG_A = "0a9900aa-0000-4000-8000-00000000000a";
const ORG_B = "0a9900aa-0000-4000-8000-00000000000b";
const ADMIN_A = "0a9900aa-1111-4000-8000-00000000000a";
const ADMIN_B = "0a9900aa-1111-4000-8000-00000000000b";
const DONO = "0a9900aa-1111-4000-8000-00000000000f"; // platform admin
const CONTATO_A = "0a9900aa-3333-4000-8000-00000000000a";
const CONTATO_B = "0a9900aa-3333-4000-8000-00000000000b";

const contatos = (quem: string, org: string) =>
  countAs(quem, `select count(*) from public.contacts where organization_id = '${org}';`);
const arquivos = (quem: string, org: string) =>
  countAs(quem, `select count(*) from storage.objects where name like '${org}/%';`);
const papel = (quem: string, org: string) =>
  lastLine(
    sql(`set role authenticated;
      select set_config('request.jwt.claims', '{"sub":"${quem}"}', false);
      select public.fn_role_at_least('${org}', 'viewer');`),
  );
const emite = (quem: string, org: string) => () =>
  sql(`set role authenticated;
    select set_config('request.jwt.claims', '{"sub":"${quem}"}', false);
    select public.emit_event('lead.created', 'lead', gen_random_uuid(), '{}'::jsonb, '{}'::jsonb, '${org}');`);
const status = (novo: string) =>
  sql(`update public.organizations set status = '${novo}',
         suspended_kind = ${novo === "suspended" ? "'administrativa'" : "null"} where id = '${ORG_A}';`);

beforeAll(() => {
  sql(`
    -- O Supabase real já concede; o Postgres puro dos testes, não.
    grant select, insert, update, delete on storage.objects to authenticated;
    alter table storage.objects enable row level security;
    insert into auth.users (id, email) values
      ('${ADMIN_A}', 'a@invariant.test'), ('${ADMIN_B}', 'b@invariant.test'), ('${DONO}', 'dono@invariant.test');
    insert into public.organizations (id, display_name, slug, legal_name) values
      ('${ORG_A}', 'Empresa A', 'qarvon-inv-a', 'Empresa A'), ('${ORG_B}', 'Empresa B', 'qarvon-inv-b', 'Empresa B');
    insert into public.user_organizations (user_id, organization_id, role, accepted_at) values
      ('${ADMIN_A}', '${ORG_A}', 'admin', now()), ('${ADMIN_B}', '${ORG_B}', 'admin', now());
    insert into public.platform_admins (user_id, scope, granted_by, reason) values ('${DONO}', 'full', '${DONO}', 'teste');
    insert into public.contacts (id, organization_id, display_name) values
      ('${CONTATO_A}', '${ORG_A}', 'Contato A'), ('${CONTATO_B}', '${ORG_B}', 'Contato B');
    insert into storage.objects (bucket_id, name) values
      ('ai-policy', '${ORG_A}/c/a.pdf'), ('ai-policy', '${ORG_B}/c/b.pdf');
  `);
});

describe("organização ativa (controle)", () => {
  it("cada admin lê a própria empresa e nunca a vizinha", () => {
    expect(contatos(ADMIN_A, ORG_A)).toBe(1);
    expect(contatos(ADMIN_A, ORG_B)).toBe(0);
    expect(contatos(ADMIN_B, ORG_A)).toBe(0);
    expect(arquivos(ADMIN_A, ORG_B)).toBe(0);
    expect(papel(ADMIN_A, ORG_A)).toBe("t");
  });
});

describe("organização suspensa", () => {
  beforeAll(() => status("suspended"));

  it("não lê, não grava e não apaga", () => {
    expect(contatos(ADMIN_A, ORG_A)).toBe(0);
    expect(
      writeCountAs(ADMIN_A, `update public.contacts set display_name = 'x' where id = '${CONTATO_A}'`),
    ).toBe(0);
    expect(writeCountAs(ADMIN_A, `delete from public.contacts where id = '${CONTATO_A}'`)).toBe(0);
    expect(
      writeCountAs(
        ADMIN_A,
        `insert into public.contacts (organization_id, display_name) values ('${ORG_A}', 'novo')`,
      ),
    ).toBe(0);
  });

  it("perde o papel, e com ele RPC e Storage", () => {
    expect(papel(ADMIN_A, ORG_A)).toBe("f");
    expect(emite(ADMIN_A, ORG_A)).toThrow();
    expect(arquivos(ADMIN_A, ORG_A)).toBe(0);
  });

  it("ainda enxerga o cadastro da própria empresa (tela de conta suspensa)", () => {
    expect(countAs(ADMIN_A, `select count(*) from public.organizations where id = '${ORG_A}';`)).toBe(1);
    expect(countAs(ADMIN_A, `select count(*) from public.organizations where id = '${ORG_B}';`)).toBe(0);
  });

  it("LGPD não para: o admin ainda anonimiza um contato", () => {
    const saida = sql(`begin; set local role authenticated;
      select set_config('request.jwt.claims', '{"sub":"${ADMIN_A}"}', true);
      select (public.fn_lgpd_anonymize_contact('${ORG_A}', '${CONTATO_A}')->>'already_anonymized');
      rollback;`);
    expect(saida).toContain("false");
  });

  it("não atinge a vizinha nem o platform admin", () => {
    expect(contatos(ADMIN_B, ORG_B)).toBe(1);
    expect(arquivos(ADMIN_B, ORG_B)).toBe(1);
    expect(contatos(DONO, ORG_A)).toBe(1);
  });

  it("reativar devolve tudo, sem perda", () => {
    status("active");
    expect(contatos(ADMIN_A, ORG_A)).toBe(1);
    expect(arquivos(ADMIN_A, ORG_A)).toBe(1);
    expect(papel(ADMIN_A, ORG_A)).toBe("t");
  });
});

describe("cobertura", () => {
  it("toda policy permissiva de tabela da empresa passa pelos helpers que excluem a org parada", () => {
    // Policy nova que confira o vínculo por conta própria (ou só `auth.uid()`)
    // reabre o acesso da empresa suspensa. Passe-a por um destes helpers.
    const fora = sql(`
      select c.relname || '.' || p.polname
        from pg_policy p join pg_class c on c.oid = p.polrelid
        join pg_namespace n on n.oid = c.relnamespace,
        lateral (select coalesce(pg_get_expr(p.polqual, p.polrelid), '') || ' ' ||
                        coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') as e) x
       where n.nspname = 'public' and p.polpermissive
         and exists (select 1 from pg_attribute a where a.attrelid = c.oid
                       and a.attname = 'organization_id' and not a.attisdropped)
         and x.e !~ 'fn_(user_org_ids|user_role_in_org|role_at_least|contact_scope|conversation_scope|lead_scope|is_platform_admin|is_platform_admin_full|agencia_pode_gerir)\\('
         and x.e !~ '^\\s*(false|\\(organization_id IS NULL\\))\\s*$'
         and x.e !~ 'FROM (conversations|crm_leads) '
       order by 1;`);
    expect(fora).toBe("");
  });
});
