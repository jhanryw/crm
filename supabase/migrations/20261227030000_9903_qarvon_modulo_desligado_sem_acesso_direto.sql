-- manifest: Qarvon — módulo desligado também fecha o acesso direto (PostgREST/Realtime com o token da sessão): policy RESTRITIVA nas tabelas que são só daquele módulo. Dados preservados; service_role não muda.

create or replace function public.fn_qarvon_orgs_sem_area(p_area text)
returns uuid[] language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(array_agg(m.organization_id), '{}'::uuid[])
    from public.organization_modules m
   where m.modulo = 'area_' || p_area
     and m.estado = 'desligado'
     and m.organization_id in (select public.fn_user_org_ids());
$$;
revoke execute on function public.fn_qarvon_orgs_sem_area(text) from public, anon;
grant execute on function public.fn_qarvon_orgs_sem_area(text) to authenticated, service_role;

do $qarvon$
declare
  r record;
  sem text;
begin
  for r in
    select area, tabela from (values
      ('atendimento', array['conversations','messages']),
      ('pipeline', array['crm_leads','crm_pipelines','crm_stages','crm_lead_links','crm_lead_scores','crm_lead_risk_states','crm_lead_attachments']),
      ('vendas', array['vendas_registradas','vendas_registradas_historico']),
      ('financeiro', array['financial_accounts','financial_entries','recurring_entries']),
      ('agenda', array['calendar_appointments','calendar_event_types','calendar_resources','calendar_locations','calendar_waitlist','calendar_external_events','calendar_availability_exceptions']),
      ('propostas', array['crm_proposals','crm_proposal_items','proposal_templates']),
      ('automacoes', array['automation_rules','automation_rule_runs','webhook_sources']),
      ('google_ads', array['google_ads_purchase_destinations','google_ads_reporting_accounts']),
      ('campanhas', array['campaigns','campaign_recipients','campaign_templates','campaign_channel_sessions','prospecting_campaigns']),
      ('ligacoes', array['voice_calls','org_voice_calls','voip_trunk_settings']),
      ('ia', array['ai_agents','ai_agent_versions','ai_knowledge_sources','ai_knowledge_versions','ai_chunks','ai_faq_items','ai_reply_drafts']),
      ('tarefas', array['crm_tasks'])
    ) as m(area, tabelas), unnest(m.tabelas) as tabela
  loop
    if not exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = r.tabela and column_name = 'organization_id') then
      continue;
    end if;
    execute format('drop policy if exists qarvon_area on public.%I', r.tabela);
    execute format(
      'create policy qarvon_area on public.%I as restrictive for all to authenticated '
      'using (organization_id is null or not (organization_id = any ((select public.fn_qarvon_orgs_sem_area(%L))::uuid[])))',
      r.tabela, r.area);
  end loop;

  -- Contatos e empresas: outras áreas LEEM; só a escrita fecha.
  sem := 'not (organization_id = any ((select public.fn_qarvon_orgs_sem_area(''contatos''))::uuid[]))';
  for r in select t as tabela from unnest(array['contacts','companies']) as t loop
    if to_regclass('public.' || r.tabela) is null then continue; end if;
    execute format('drop policy if exists qarvon_area_ins on public.%I', r.tabela);
    execute format('drop policy if exists qarvon_area_upd on public.%I', r.tabela);
    execute format('drop policy if exists qarvon_area_del on public.%I', r.tabela);
    execute format('create policy qarvon_area_ins on public.%I as restrictive for insert to authenticated with check (%s)', r.tabela, sem);
    execute format('create policy qarvon_area_upd on public.%I as restrictive for update to authenticated using (%s)', r.tabela, sem);
    execute format('create policy qarvon_area_del on public.%I as restrictive for delete to authenticated using (%s)', r.tabela, sem);
  end loop;
end
$qarvon$;

notify pgrst, 'reload schema';
