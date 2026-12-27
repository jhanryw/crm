-- manifest: Qarvon — ciclo de vida da venda: `vendas_registradas` ganha status (pendente, confirmada, cancelada), vendedor, origem, campanha, produto, recorrência e dados do cancelamento; histórico append-only em `vendas_registradas_historico`; cancelada sai do valor do negócio; `fn_qarvon_indicadores` calcula os indicadores comerciais. Só a venda confirmada é receita. Vendas existentes viram confirmadas. Idempotente; espelho no `supabase/baseline.sql`.

alter table public.vendas_registradas
  add column if not exists status text not null default 'confirmada',
  add column if not exists vendedor_user_id uuid references auth.users(id) on delete set null,
  add column if not exists origem text,
  add column if not exists campanha text,
  add column if not exists produto text,
  add column if not exists recorrencia text,
  add column if not exists updated_by uuid references auth.users(id) on delete set null,
  add column if not exists cancelada_em timestamptz,
  add column if not exists cancelada_por uuid references auth.users(id) on delete set null,
  add column if not exists motivo_cancelamento text;

alter table public.vendas_registradas drop constraint if exists vendas_registradas_status_check;
alter table public.vendas_registradas add constraint vendas_registradas_status_check
  check (status in ('pendente','confirmada','cancelada'));
alter table public.vendas_registradas drop constraint if exists vendas_registradas_recorrencia_check;
alter table public.vendas_registradas add constraint vendas_registradas_recorrencia_check
  check (recorrencia is null or recorrencia in ('mensal','trimestral','semestral','anual'));
alter table public.vendas_registradas drop constraint if exists vendas_registradas_textos_curtos;
alter table public.vendas_registradas add constraint vendas_registradas_textos_curtos check (
  coalesce(char_length(origem),0) <= 120 and coalesce(char_length(campanha),0) <= 200
  and coalesce(char_length(produto),0) <= 200 and coalesce(char_length(motivo_cancelamento),0) <= 500);

update public.vendas_registradas set vendedor_user_id = created_by
 where vendedor_user_id is null and created_by is not null;

create index if not exists idx_vendas_registradas_vendedor
  on public.vendas_registradas (organization_id, vendedor_user_id, data desc);

-- Histórico: só campos financeiros. Texto livre fica fora (LGPD).
create table if not exists public.vendas_registradas_historico (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  venda_id uuid not null references public.vendas_registradas(id) on delete cascade,
  acao text not null,
  status text not null,
  valor_cents bigint not null,
  currency text not null,
  data date not null,
  vendedor_user_id uuid,
  actor_user_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists idx_vendas_historico_venda
  on public.vendas_registradas_historico (organization_id, venda_id, id);
alter table public.vendas_registradas_historico enable row level security;
drop policy if exists tenant_isolation_vendas_historico_select on public.vendas_registradas_historico;
create policy tenant_isolation_vendas_historico_select on public.vendas_registradas_historico
  for select to authenticated using (
    (organization_id in (select public.fn_user_org_ids())) or public.fn_is_platform_admin());
revoke all on public.vendas_registradas_historico from public, anon, authenticated, service_role;
grant select on public.vendas_registradas_historico to authenticated, service_role;

create or replace function public.fn_venda_vendedor_padrao()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.vendedor_user_id := coalesce(new.vendedor_user_id, new.created_by);
  return new;
end;
$$;
revoke execute on function public.fn_venda_vendedor_padrao() from public, anon, authenticated;
drop trigger if exists trg_venda_vendedor_padrao on public.vendas_registradas;
create trigger trg_venda_vendedor_padrao before insert on public.vendas_registradas
  for each row execute function public.fn_venda_vendedor_padrao();

create or replace function public.fn_venda_historico()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (new.status, new.valor_cents, new.currency, new.data, new.vendedor_user_id)
       is not distinct from (old.status, old.valor_cents, old.currency, old.data, old.vendedor_user_id) then
    return null;
  end if;
  insert into public.vendas_registradas_historico
    (organization_id, venda_id, acao, status, valor_cents, currency, data, vendedor_user_id, actor_user_id)
  values (new.organization_id, new.id,
    case when tg_op = 'INSERT' then 'criada'
         when new.status <> old.status then new.status
         else 'editada' end,
    new.status, new.valor_cents, new.currency, new.data, new.vendedor_user_id,
    coalesce(new.updated_by, new.created_by));
  return null;
end;
$$;
revoke execute on function public.fn_venda_historico() from public, anon, authenticated;
drop trigger if exists trg_venda_historico on public.vendas_registradas;
create trigger trg_venda_historico after insert or update on public.vendas_registradas
  for each row execute function public.fn_venda_historico();

create or replace function public.fn_valor_do_negocio_pelas_vendas()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_lead  uuid;
  v_moeda text;
  v_qtd   integer;
  v_total bigint;
begin
  -- Os negócios afetados: o de antes (UPDATE/DELETE) e o de agora (INSERT/UPDATE),
  -- em ordem de id: venda que troca de negócio trava os dois sempre na mesma ordem.
  for v_lead in
    select distinct x
      from unnest(array[
        case when tg_op <> 'INSERT' then old.lead_id end,
        case when tg_op <> 'DELETE' then new.lead_id end
      ]) as x
     where x is not null
     order by x
  loop
    -- A trava vem ANTES da soma: em READ COMMITTED, duas vendas simultâneas no
    -- mesmo negócio somariam cada uma no seu retrato, e a segunda gravaria um
    -- total sem a primeira. Com a linha travada, a soma de quem espera já
    -- enxerga a venda que acabou de entrar.
    select upper(coalesce(l.currency, o.currency, 'BRL'))
      into v_moeda
      from public.crm_leads l
      join public.organizations o on o.id = l.organization_id
     where l.id = v_lead
       for update of l;
    if not found then
      continue;
    end if;

    -- Só a moeda do negócio entra na soma: somar real com dólar seria inventar número.
    select count(*), coalesce(sum(v.valor_cents) filter (where v.currency = v_moeda), 0)
      into v_qtd, v_total
      from public.vendas_registradas v
     where v.lead_id = v_lead and v.status <> 'cancelada';

    if v_qtd > 0 then
      -- Primeira venda: guarda o valor digitado antes de trocá-lo pela soma.
      update public.crm_leads
         set valor_digitado_cents = case when valor_pelas_vendas then valor_digitado_cents else value_cents end,
             valor_pelas_vendas = true,
             value_cents = v_total
       where id = v_lead
         and (not valor_pelas_vendas or value_cents is distinct from v_total);
    else
      -- A última venda saiu: o valor digitado volta (decisão 2B do doc 396).
      update public.crm_leads
         set value_cents = valor_digitado_cents,
             valor_pelas_vendas = false,
             valor_digitado_cents = null
       where id = v_lead
         and valor_pelas_vendas;
    end if;
  end loop;
  return null;
end;
$$;
revoke execute on function public.fn_valor_do_negocio_pelas_vendas() from public, anon, authenticated;

drop trigger if exists trg_valor_do_negocio_pelas_vendas on public.vendas_registradas;
create trigger trg_valor_do_negocio_pelas_vendas
  after insert or update of lead_id, valor_cents, currency, status or delete
  on public.vendas_registradas
  for each row execute function public.fn_valor_do_negocio_pelas_vendas();

-- Auto-cura: a reaplicação do bloco 9449 soma também as canceladas; desfaz.
update public.crm_leads l
   set value_cents = case when s.vivas > 0 then s.total else l.valor_digitado_cents end,
       valor_pelas_vendas = s.vivas > 0,
       valor_digitado_cents = case when s.vivas > 0 then l.valor_digitado_cents else null end
  from (
    select v.lead_id,
           count(*) filter (where v.status <> 'cancelada') as vivas,
           coalesce(sum(v.valor_cents) filter (where v.status <> 'cancelada'
             and v.currency = upper(coalesce(l2.currency, o.currency, 'BRL'))), 0) as total
      from public.vendas_registradas v
      join public.crm_leads l2 on l2.id = v.lead_id
      join public.organizations o on o.id = l2.organization_id
     group by v.lead_id
    having bool_or(v.status = 'cancelada')
  ) s
 where l.id = s.lead_id and l.valor_pelas_vendas;

create or replace function public.fn_vendas_do_contato_anonimizado()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.is_anonymized and not coalesce(old.is_anonymized, false) then
    update public.vendas_registradas
       set observacao = null, tags = '{}', produto = null, motivo_cancelamento = null, updated_at = now()
     where organization_id = new.organization_id and contact_id = new.id;
  end if;
  return null;
end;
$$;
revoke execute on function public.fn_vendas_do_contato_anonimizado() from public, anon, authenticated;

-- Indicadores comerciais. Fonte de verdade da receita: venda CONFIRMADA; negócio
-- ganho sem NENHUM registro de venda entra pelo valor do card (mesma régua do
-- painel). Negócio com venda pendente ou cancelada nunca conta pelo card.
create or replace function public.fn_qarvon_indicadores(
  p_org uuid, p_from timestamptz, p_to timestamptz, p_de date, p_ate date, p_vendedor uuid default null)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
with org as (
  select upper(coalesce(currency, 'BRL')) as moeda from organizations where id = p_org
), negocios as (
  select l.* from crm_leads l
   where l.organization_id = p_org and l.nao_comercial_em is null
     and (p_vendedor is null or l.owner_user_id = p_vendedor)
), ganhos as (
  select * from negocios where status = 'won' and closed_at >= p_from and closed_at < p_to
), perdidos as (
  select * from negocios where status = 'lost' and closed_at >= p_from and closed_at < p_to
     and coalesce(trim(lost_reason), '') <> 'moved_to_another_pipeline'
), vendas as (
  select v.* from vendas_registradas v
   where v.organization_id = p_org and v.data between p_de and p_ate
     and (p_vendedor is null or v.vendedor_user_id = p_vendedor)
), receita as (
  select v.valor_cents, v.currency, v.campanha from vendas v where v.status = 'confirmada'
  union all
  select coalesce(g.value_cents, 0), coalesce(upper(g.currency), (select moeda from org)), null
    from ganhos g
   where not exists (select 1 from vendas_registradas x where x.organization_id = p_org and x.lead_id = g.id)
)
select jsonb_build_object(
  'moeda', (select moeda from org),
  'leads_recebidos', (select count(*) from negocios where created_at >= p_from and created_at < p_to),
  'contatos_atendidos', (select count(distinct m.contact_id) from messages m
      where m.organization_id = p_org and m.direction = 'outbound'
        and not exists (select 1 from contacts c where c.id = m.contact_id and c.is_personal)
        and m.created_at >= p_from and m.created_at < p_to
        and (p_vendedor is null or m.sent_by_user_id = p_vendedor)),
  'oportunidades_abertas', (select count(*) from negocios where status = 'open'),
  'valor_em_oportunidades_cents', (select coalesce(sum(value_cents), 0) from negocios
      where status = 'open' and coalesce(upper(currency), (select moeda from org)) = (select moeda from org)),
  'oportunidades_ganhas', (select count(*) from ganhos),
  'oportunidades_perdidas', (select count(*) from perdidos),
  'taxa_de_conversao', (select case when g + p > 0 then round(g::numeric / (g + p), 4) end
      from (select (select count(*) from ganhos) g, (select count(*) from perdidos) p) t),
  'vendas_confirmadas', (select count(*) from receita),
  'receita_confirmada_cents', (select coalesce(sum(valor_cents), 0) from receita where currency = (select moeda from org)),
  'ticket_medio_cents', (select round(avg(valor_cents)) from receita
      where currency = (select moeda from org) and valor_cents > 0),
  'vendas_pendentes', (select count(*) from vendas where status = 'pendente'),
  'valor_pendente_cents', (select coalesce(sum(valor_cents), 0) from vendas
      where status = 'pendente' and currency = (select moeda from org)),
  'vendas_canceladas', (select count(*) from vendas where status = 'cancelada'),
  'valor_cancelado_cents', (select coalesce(sum(valor_cents), 0) from vendas
      where status = 'cancelada' and currency = (select moeda from org)),
  'tempo_medio_de_atendimento_segundos', (select round(avg(extract(epoch from service_closed_at - service_started_at)))
      from conversations c where c.organization_id = p_org
        and c.service_closed_at >= p_from and c.service_closed_at < p_to
        and c.service_closed_at >= c.service_started_at
        and (p_vendedor is null or c.assigned_to_user_id = p_vendedor)),
  'motivos_de_perda', (select coalesce(jsonb_agg(jsonb_build_object('motivo', motivo, 'total', total)
        order by total desc, motivo), '[]') from (
      select coalesce(nullif(trim(lost_reason), ''), 'sem motivo') motivo, count(*) total from perdidos group by 1) m),
  'receita_por_campanha', (select coalesce(jsonb_agg(jsonb_build_object('campanha', campanha, 'vendas', n, 'receita_cents', total)
        order by total desc, campanha), '[]') from (
      select campanha, count(*) n, sum(valor_cents) total from receita
       where campanha is not null and currency = (select moeda from org) group by 1) c),
  'etapas', (select coalesce(jsonb_agg(jsonb_build_object(
        'pipeline_id', pipeline_id, 'pipeline', pipeline, 'etapa_id', id, 'etapa', name,
        'oportunidades', n, 'valor_cents', valor, 'dias_medios_na_etapa', dias)
        order by pipeline, position), '[]') from (
      select s.id, s.name, s.position, s.pipeline_id, f.name pipeline, count(l.id) n,
             coalesce(sum(l.value_cents) filter (where coalesce(upper(l.currency), (select moeda from org)) = (select moeda from org)), 0) valor,
             round((avg(extract(epoch from now() - coalesce(l.stage_changed_at, l.created_at))) / 86400)::numeric, 1) dias
        from crm_stages s
        join crm_pipelines f on f.id = s.pipeline_id and f.organization_id = p_org
        left join negocios l on l.stage_id = s.id and l.status = 'open'
       where s.organization_id = p_org and not s.is_archived
       group by s.id, f.name) e)
)
$$;
revoke all on function public.fn_qarvon_indicadores(uuid,timestamptz,timestamptz,date,date,uuid) from public, anon, authenticated;
grant execute on function public.fn_qarvon_indicadores(uuid,timestamptz,timestamptz,date,date,uuid) to service_role;

notify pgrst, 'reload schema';
