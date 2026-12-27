-- manifest: Qarvon — resultados de marketing: métricas diárias por anúncio da Meta (cache da sincronização), estado da sincronização, histórico append-only de atribuição (automática e manual) e `fn_qarvon_marketing`, que cruza investimento, lead e venda confirmada. Atribuição tem grau (confirmada, inferida, manual, desconhecida); sem evidência, nada é atribuído.

create table if not exists public.ads_metricas_diarias (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  platform text not null default 'meta_ads' check (platform in ('meta_ads')),
  account_id text not null,
  ad_id text not null,
  data date not null,
  ad_name text,
  adset_id text,
  adset_name text,
  campaign_id text,
  campaign_name text,
  currency text not null,
  spend_cents bigint not null default 0,
  impressions bigint not null default 0,
  clicks bigint not null default 0,
  link_clicks bigint not null default 0,
  results numeric not null default 0,
  conversations numeric not null default 0,
  synced_at timestamptz not null default now(),
  primary key (organization_id, platform, ad_id, data)
);
create index if not exists idx_ads_metricas_periodo on public.ads_metricas_diarias (organization_id, data);

create table if not exists public.ads_sincronizacoes (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  account_id text not null,
  sincronizado_ate date,
  ultima_tentativa_em timestamptz,
  ultimo_sucesso_em timestamptz,
  proxima_tentativa_em timestamptz,
  ultimo_erro text,
  primary key (organization_id, account_id)
);

create table if not exists public.atribuicoes_de_marketing (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  canal text not null check (canal in ('meta_ads','google_ads','site','indicacao','organico','outro')),
  confianca text not null check (confianca in ('confirmada','inferida','manual')),
  ad_id text,
  campanha_ref text,
  campanha_nome text,
  observacao text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists idx_atribuicoes_contato on public.atribuicoes_de_marketing (organization_id, contact_id, id desc);

alter table public.ads_metricas_diarias enable row level security;
alter table public.ads_sincronizacoes enable row level security;
alter table public.atribuicoes_de_marketing enable row level security;
revoke all on public.ads_metricas_diarias, public.ads_sincronizacoes, public.atribuicoes_de_marketing from anon, authenticated;
grant select, insert, update, delete on public.ads_metricas_diarias, public.ads_sincronizacoes to service_role;
revoke update, delete, truncate on public.atribuicoes_de_marketing from service_role;
grant select, insert on public.atribuicoes_de_marketing to service_role;

-- Uma regra só para o que o carimbo do contato prova.
create or replace function public.fn_qarvon_classificar_origem(m jsonb)
returns table (canal text, confianca text, ad_id text, campanha_ref text, campanha_nome text)
language sql immutable set search_path = public, pg_temp as $$
  with base as (
    select coalesce(m->>'ad_platform', '') as plataforma,
           lower(coalesce(m->>'utm_source', '')) as fonte,
           coalesce(nullif(m->>'ad_id', ''), nullif(m->>'google_ad_id', ''), nullif(m->>'ad_source_id', '')) as anuncio,
           coalesce(nullif(m->>'campaign_id', ''), nullif(m->>'google_campaign_id', '')) as camp_id,
           coalesce(nullif(m->>'utm_campaign', ''), nullif(m->>'campaign_name', '')) as camp_nome
  )
  select case
           when plataforma in ('meta_ads','google_ads') then plataforma
           when fonte in ('facebook','fb','instagram','ig','meta') then 'meta_ads'
           when fonte = 'google' then 'google_ads'
           else 'site'
         end,
         case
           when m->>'origem_inferida_por' = 'horario' then 'inferida'
           when plataforma in ('meta_ads','google_ads') then 'confirmada'
           else 'inferida'
         end,
         anuncio, coalesce(camp_id, camp_nome), camp_nome
    from base
   where plataforma <> '' or fonte <> '' or camp_nome is not null
$$;

create or replace function public.fn_qarvon_historico_de_atribuicao()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.atribuicoes_de_marketing (organization_id, contact_id, canal, confianca, ad_id, campanha_ref, campanha_nome)
  select new.organization_id, new.id, c.canal, c.confianca, c.ad_id, c.campanha_ref, c.campanha_nome
    from public.fn_qarvon_classificar_origem(new.source_metadata) c
   where not exists (
     select 1 from (
       select h.* from public.atribuicoes_de_marketing h
        where h.organization_id = new.organization_id and h.contact_id = new.id and h.confianca <> 'manual'
        order by h.id desc limit 1) u
      where u.canal = c.canal and u.confianca = c.confianca
        and u.ad_id is not distinct from c.ad_id and u.campanha_ref is not distinct from c.campanha_ref);
  return null;
end $$;
drop trigger if exists trg_qarvon_historico_de_atribuicao on public.contacts;
create trigger trg_qarvon_historico_de_atribuicao after insert or update of source_metadata on public.contacts
  for each row execute function public.fn_qarvon_historico_de_atribuicao();

-- LGPD: anonimizar o contato apaga o texto livre da atribuição.
create or replace function public.fn_qarvon_redigir_atribuicao()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.atribuicoes_de_marketing set observacao = null
   where organization_id = new.organization_id and contact_id = new.id and observacao is not null;
  return null;
end $$;
revoke execute on function public.fn_qarvon_redigir_atribuicao() from public, anon, authenticated;
drop trigger if exists trg_qarvon_redigir_atribuicao on public.contacts;
create trigger trg_qarvon_redigir_atribuicao after update of is_anonymized on public.contacts
  for each row when (new.is_anonymized) execute function public.fn_qarvon_redigir_atribuicao();

-- Contatos que já existiam.
insert into public.atribuicoes_de_marketing (organization_id, contact_id, canal, confianca, ad_id, campanha_ref, campanha_nome)
select k.organization_id, k.id, c.canal, c.confianca, c.ad_id, c.campanha_ref, c.campanha_nome
  from public.contacts k, lateral public.fn_qarvon_classificar_origem(k.source_metadata) c
 where not exists (select 1 from public.atribuicoes_de_marketing h where h.contact_id = k.id);

create or replace function public.fn_qarvon_marketing(
  p_org uuid, p_from timestamptz, p_to timestamptz, p_de date, p_ate date,
  p_conta text default null, p_campanha text default null, p_vendedor uuid default null)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
with org as (
  select upper(coalesce(currency, 'BRL')) as moeda from organizations where id = p_org
), anuncios as (
  select distinct on (ad_id) ad_id, account_id, campaign_id, campaign_name
    from ads_metricas_diarias where organization_id = p_org order by ad_id, data desc
), campanhas as (
  select distinct on (campaign_id) campaign_id, campaign_name, account_id
    from ads_metricas_diarias where organization_id = p_org and campaign_id is not null order by campaign_id, data desc
), manual as (
  select distinct on (contact_id) * from atribuicoes_de_marketing
   where organization_id = p_org and confianca = 'manual' order by contact_id, id desc
), origem as (
  select k.id as contact_id,
         coalesce(mn.canal, c.canal) as canal,
         coalesce(mn.confianca, c.confianca) as confianca,
         case when mn.id is null then c.ad_id end as ad_id,
         case when mn.id is null then c.campanha_ref else mn.campanha_ref end as ref,
         case when mn.id is null then c.campanha_nome else mn.campanha_nome end as nome
    from contacts k
    left join manual mn on mn.contact_id = k.id
    left join lateral fn_qarvon_classificar_origem(k.source_metadata) c on true
   where k.organization_id = p_org and coalesce(mn.canal, c.canal) is not null
), resolvida as (
  select o.contact_id, o.canal, o.confianca,
         coalesce(a.campaign_id, ci.campaign_id, cn.campaign_id) as campaign_id,
         coalesce(a.campaign_name, ci.campaign_name, cn.campaign_name, o.nome) as campaign_name,
         coalesce(a.account_id, ci.account_id, cn.account_id) as account_id
    from origem o
    left join anuncios a on a.ad_id = o.ad_id
    left join campanhas ci on ci.campaign_id = o.ref
    left join lateral (select * from campanhas x where lower(x.campaign_name) = lower(o.nome) limit 1) cn on true
), metricas as (
  select * from ads_metricas_diarias
   where organization_id = p_org and data between p_de and p_ate
     and (p_conta is null or account_id = p_conta) and (p_campanha is null or campaign_id = p_campanha)
), leads as (
  select k.id as contact_id,
         coalesce(
           (select l.owner_user_id from crm_leads l where l.organization_id = p_org and l.contact_id = k.id order by l.created_at limit 1),
           (select cv.assigned_to_user_id from conversations cv where cv.organization_id = p_org and cv.contact_id = k.id
             and cv.assigned_to_user_id is not null order by cv.created_at limit 1)) as vendedor
    from contacts k
   where k.organization_id = p_org and k.created_at >= p_from and k.created_at < p_to
     and not coalesce(k.is_personal, false)
     -- Lead é quem conversou ou virou negócio; contato só importado não conta.
     and (exists (select 1 from conversations cv where cv.organization_id = p_org and cv.contact_id = k.id)
       or exists (select 1 from crm_leads l where l.organization_id = p_org and l.contact_id = k.id))
), vendas as (
  -- Mesma definição de receita dos indicadores (9902): confirmada, ou ganho sem venda registrada.
  select v.id::text as id, v.contact_id, v.valor_cents, v.currency, v.vendedor_user_id as vendedor
    from vendas_registradas v
   where v.organization_id = p_org and v.status = 'confirmada' and v.data between p_de and p_ate
  union all
  select g.id::text, g.contact_id, coalesce(g.value_cents, 0), coalesce(upper(g.currency), (select moeda from org)), g.owner_user_id
    from crm_leads g
   where g.organization_id = p_org and g.status = 'won' and g.nao_comercial_em is null
     and g.closed_at >= p_from and g.closed_at < p_to
     and not exists (select 1 from vendas_registradas x where x.organization_id = p_org and x.lead_id = g.id)
), filtro_ativo as (
  select (p_conta is not null or p_campanha is not null) as sim
), leads_f as (
  select l.contact_id, l.vendedor, r.canal, r.confianca, r.campaign_id, r.campaign_name, r.account_id
    from leads l left join resolvida r on r.contact_id = l.contact_id
   where (p_vendedor is null or l.vendedor = p_vendedor)
     and (not (select sim from filtro_ativo)
          or ((p_conta is null or r.account_id = p_conta) and (p_campanha is null or r.campaign_id = p_campanha)))
), vendas_f as (
  select v.*, r.canal, r.confianca, r.campaign_id, r.campaign_name, r.account_id
    from vendas v left join resolvida r on r.contact_id = v.contact_id
   where (p_vendedor is null or v.vendedor = p_vendedor)
     and (not (select sim from filtro_ativo)
          or ((p_conta is null or r.account_id = p_conta) and (p_campanha is null or r.campaign_id = p_campanha)))
), por_campanha as (
  select campaign_id, max(campaign_name) as campanha, sum(spend) as spend_cents, sum(imp) as impressions,
         sum(cli) as clicks, sum(res) as results, sum(conv) as conversations,
         sum(nl) as leads, sum(nv) as vendas, sum(rec) as receita_cents
    from (
      select campaign_id, campaign_name, spend_cents as spend, impressions as imp, clicks as cli, results as res,
             conversations as conv, 0 as nl, 0 as nv, 0::bigint as rec from metricas
      union all
      select campaign_id, campaign_name, 0,0,0,0,0, 1, 0, 0 from leads_f where canal = 'meta_ads'
      union all
      select campaign_id, campaign_name, 0,0,0,0,0, 0, 1, case when currency = (select moeda from org) then valor_cents else 0 end
        from vendas_f where canal = 'meta_ads'
    ) t group by campaign_id
)
select jsonb_build_object(
  'moeda', (select moeda from org),
  'meta', (select jsonb_build_object(
      'spend_cents', coalesce(sum(spend_cents), 0), 'impressions', coalesce(sum(impressions), 0),
      'clicks', coalesce(sum(clicks), 0), 'link_clicks', coalesce(sum(link_clicks), 0),
      'results', coalesce(sum(results), 0), 'conversations', coalesce(sum(conversations), 0),
      'moedas', coalesce(jsonb_agg(distinct currency) filter (where currency is not null), '[]')) from metricas),
  'crm', jsonb_build_object(
      'leads', (select count(*) from leads_f),
      'leads_meta', (select count(*) from leads_f where canal = 'meta_ads'),
      'leads_meta_compraram', (select count(*) from leads_f l where canal = 'meta_ads'
          and exists (select 1 from vendas v where v.contact_id = l.contact_id)),
      'leads_sem_origem', (select count(*) from leads_f where canal is null),
      'vendas', (select count(*) from vendas_f),
      'vendas_meta', (select count(*) from vendas_f where canal = 'meta_ads'),
      'vendas_sem_origem', (select count(*) from vendas_f where canal is null),
      'receita_cents', (select coalesce(sum(valor_cents), 0) from vendas_f where currency = (select moeda from org)),
      'receita_meta_cents', (select coalesce(sum(valor_cents), 0) from vendas_f
          where canal = 'meta_ads' and currency = (select moeda from org)),
      'receita_sem_origem_cents', (select coalesce(sum(valor_cents), 0) from vendas_f
          where canal is null and currency = (select moeda from org))),
  'confianca', (select jsonb_build_object(
      'confirmada', count(*) filter (where confianca = 'confirmada'),
      'inferida', count(*) filter (where confianca = 'inferida'),
      'manual', count(*) filter (where confianca = 'manual'),
      'desconhecida', count(*) filter (where confianca is null)) from leads_f),
  'canais', (select coalesce(jsonb_agg(jsonb_build_object('canal', canal, 'leads', n) order by n desc), '[]')
      from (select coalesce(canal, 'desconhecido') as canal, count(*) n from leads_f group by 1) c),
  'campanhas', (select coalesce(jsonb_agg(to_jsonb(p) order by p.spend_cents desc, p.leads desc), '[]') from por_campanha p),
  'vendedores', (select coalesce(jsonb_agg(to_jsonb(s) order by s.receita_cents desc), '[]') from (
      select vendedor as user_id, sum(nl) as leads, sum(nm) as leads_meta, sum(nv) as vendas, sum(rec) as receita_cents
        from (
          select vendedor, 1 as nl, (canal = 'meta_ads')::int as nm, 0 as nv, 0::bigint as rec from leads_f
          union all
          select vendedor, 0, 0, 1, case when currency = (select moeda from org) then valor_cents else 0 end from vendas_f
        ) t group by vendedor) s),
  'contas', (select coalesce(jsonb_agg(distinct account_id), '[]') from campanhas),
  'opcoes_de_campanha', (select coalesce(jsonb_agg(jsonb_build_object('id', campaign_id, 'nome', campaign_name) order by campaign_name), '[]') from campanhas),
  'sem_origem', (select coalesce(jsonb_agg(jsonb_build_object('contact_id', k.id, 'nome', coalesce(k.display_name, k.name, k.phone_number))), '[]')
      from (select contact_id from leads_f where canal is null limit 30) s join contacts k on k.id = s.contact_id and k.organization_id = p_org)
)
$$;

revoke execute on function public.fn_qarvon_classificar_origem(jsonb) from public, anon, authenticated;
revoke execute on function public.fn_qarvon_historico_de_atribuicao() from public, anon, authenticated;
revoke execute on function public.fn_qarvon_marketing(uuid,timestamptz,timestamptz,date,date,text,text,uuid) from public, anon, authenticated;
grant execute on function public.fn_qarvon_classificar_origem(jsonb) to service_role;
grant execute on function public.fn_qarvon_marketing(uuid,timestamptz,timestamptz,date,date,text,text,uuid) to service_role;

notify pgrst, 'reload schema';
