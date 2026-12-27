import { beforeAll, describe, expect, it } from "vitest";

import { countAs, sql } from "./gov-helpers";

/** Qarvon (9904): investimento × lead × venda confirmada, sem inventar origem nem duplicar. */
const A = "99040000-0000-4000-8000-000000000001";
const B = "99040000-0000-4000-8000-000000000002";
const U = "99040000-1111-4000-8000-000000000001";
const FUNIL = "99040000-2222-4000-8000-000000000001";
const ETAPA = "99040000-3333-4000-8000-000000000001";
const ANUNCIO = "99040000-4444-4000-8000-000000000001";
const HORARIO = "99040000-4444-4000-8000-000000000002";
const NADA = "99040000-4444-4000-8000-000000000003";

const painel = (org = A, campanha = "null") =>
  JSON.parse(
    sql(`select fn_qarvon_marketing('${org}', now() - interval '2 days', now() + interval '2 days',
          current_date - 2, current_date + 2, null, ${campanha}, null)`),
  );

beforeAll(() => {
  sql(`
    insert into auth.users (id, email) values ('${U}','a@9904.test');
    insert into organizations (id, slug, legal_name, display_name, currency) values
      ('${A}','q9904-a','A','A','BRL'), ('${B}','q9904-b','B','B','BRL');
    insert into user_organizations (organization_id, user_id, role, accepted_at) values ('${A}','${U}','admin',now());
    insert into crm_pipelines (id, organization_id, name, slug) values ('${FUNIL}','${A}','F','f-9904');
    insert into crm_stages (id, organization_id, pipeline_id, name, slug, position) values ('${ETAPA}','${A}','${FUNIL}','E','entrada',1);
    insert into ads_metricas_diarias (organization_id, account_id, ad_id, data, campaign_id, campaign_name, currency, spend_cents, impressions, clicks)
      values ('${A}','act_1','ad1',current_date,'c1','Natal','BRL',10000,1000,50);
    insert into contacts (id, organization_id, name, source_metadata) values
      ('${ANUNCIO}','${A}','Pelo anúncio','{"ad_platform":"meta_ads","ad_source_id":"clique-ctwa","ad_id":"ad1"}'),
      ('${HORARIO}','${A}','Por horário','{"ad_platform":"meta_ads","origem_inferida_por":"horario","utm_campaign":"natal"}'),
      ('${NADA}','${A}','Sem origem','{}');
    insert into crm_leads (organization_id, pipeline_id, stage_id, title, contact_id, value_cents, status, closed_at) values
      ('${A}','${FUNIL}','${ETAPA}','1','${ANUNCIO}',99999,'won',now()),
      ('${A}','${FUNIL}','${ETAPA}','2','${HORARIO}',1,'open',null),
      ('${A}','${FUNIL}','${ETAPA}','3','${NADA}',1,'open',null);
    insert into vendas_registradas (organization_id, contact_id, valor_cents, data, created_by, status) values
      ('${A}','${ANUNCIO}',30000,current_date,'${U}','confirmada'),
      ('${A}','${ANUNCIO}',5000,current_date,'${U}','pendente');
  `);
});

describe("painel de marketing", () => {
  it("cruza gasto, lead por grau de confiança e receita confirmada", () => {
    const p = painel();
    expect(p.meta.spend_cents).toBe(10000);
    expect(p.confianca).toEqual({ confirmada: 1, inferida: 1, manual: 0, desconhecida: 1 });
    expect(p.crm.leads_meta).toBe(2);
    expect(p.crm.leads_sem_origem).toBe(1);
    // venda pendente não entra; o ganho sem venda registrada entra uma vez (99999) e a confirmada solta (30000)
    expect(p.crm.receita_meta_cents).toBe(129999);
    expect(p.campanhas[0]).toMatchObject({ campaign_id: "c1", spend_cents: 10000, leads: 2 });
  });

  it("origem manual prevalece, fica no histórico e não apaga a automática", () => {
    sql(`insert into atribuicoes_de_marketing (organization_id, contact_id, canal, confianca, created_by)
         values ('${A}','${NADA}','indicacao','manual','${U}')`);
    expect(painel().crm.leads_sem_origem).toBe(0);
    expect(painel().confianca.manual).toBe(1);
    expect(sql(`select count(*) from atribuicoes_de_marketing where contact_id='${ANUNCIO}'`)).toBe("1");
    sql(`update contacts set source_metadata = source_metadata || '{"x":1}' where id='${ANUNCIO}'`);
    expect(sql(`select count(*) from atribuicoes_de_marketing where contact_id='${ANUNCIO}'`)).toBe("1");
  });

  it("filtro de campanha e isolamento entre empresas", () => {
    expect(painel(A, "'c1'").crm.leads).toBe(2);
    expect(painel(B).meta.spend_cents).toBe(0);
    expect(painel(B).crm.leads).toBe(0);
    expect(() => countAs(U, "select count(*) from ads_metricas_diarias")).toThrow();
  });
});
