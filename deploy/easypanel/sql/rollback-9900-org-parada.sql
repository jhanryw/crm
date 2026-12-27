-- Desfaz a migration 9900 (organização parada volta a alcançar os dados direto no banco).
-- Use só junto com a volta da imagem anterior. Não apaga dado nenhum.
begin;

do $f$
declare r record;
begin
  for r in select schemaname, tablename from pg_policies where policyname = 'org_parada_sem_acesso' loop
    execute format('drop policy org_parada_sem_acesso on %I.%I', r.schemaname, r.tablename);
  end loop;
end $f$;

create or replace function public.fn_user_org_ids()
returns setof uuid language sql stable security definer set search_path = public as $f$
 select organization_id from public.user_organizations where user_id=auth.uid() and revoked_at is null
 union select (s->>'organization_id')::uuid from (select public.fn_support_context() s) c where s->>'status'='active';
$f$;

create or replace function public.fn_user_role_in_org(p_org uuid)
returns text language sql stable security definer set search_path = public as $f$
 with context as materialized (select public.fn_support_context() s)
 select case when s->>'status'='active' and (s->>'organization_id')::uuid=p_org
 then case when s->>'access_mode'='full' then 'admin' else 'viewer' end
 else (select role from public.user_organizations where user_id=auth.uid() and organization_id=p_org and revoked_at is null limit 1) end
 from context;
$f$;

drop policy if exists "orgs_select" on public.organizations;
create policy "orgs_select" on public.organizations for select
  using (id in (select public.fn_user_org_ids()) or public.fn_is_platform_admin());

create or replace function public.fn_lgpd_anonymize_contact(p_organization_id uuid,p_contact_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare c public.contacts; support jsonb; v_quando timestamptz;
begin
 support:=public.fn_support_context();
 if auth.uid() is null or not public.fn_support_write_allowed(p_organization_id)
  or not (public.fn_role_at_least(p_organization_id,'admin') or (support is null and exists(
   select 1 from public.platform_admins pa where pa.user_id=auth.uid() and pa.revoked_at is null and pa.scope='full'))) then
  raise exception 'contact_anonymize_forbidden' using errcode='42501';
 end if;
 if not public.fn_session_mfa_proven() then raise exception 'contact_anonymize_mfa_required' using errcode='42501';end if;
 if not public.fn_role_at_least(p_organization_id,'admin')
  and coalesce(auth.jwt()->>'aal','aal1')<>'aal2'
  and exists(select 1 from auth.mfa_factors where user_id=auth.uid() and factor_type='totp' and status='verified') then
  raise exception 'contact_anonymize_mfa_required' using errcode='42501';
 end if;
 perform public.fn_service_lock(p_organization_id,p_contact_id);
 select * into c from public.contacts where organization_id=p_organization_id and id=p_contact_id for update;
 if not found then raise exception 'contact_not_found' using errcode='P0002';end if;
 if c.is_anonymized then return jsonb_build_object('already_anonymized',true,'anonymized_at',c.anonymized_at);end if;
 -- issue #1504 — a redação em si é da função ÚNICA. Este caminho (o botão) e o
 -- pedido formal passam por aqui; o portão acima é quem decide QUEM pode
 -- anonimizar, e nada é escrito por conta próprio neste corpo.
 perform public.fn_lgpd_cascade_redact_contact(p_organization_id,p_contact_id,null);
 select anonymized_at into v_quando
   from public.contacts where organization_id=p_organization_id and id=p_contact_id;
 return jsonb_build_object('already_anonymized',false,'anonymized_at',v_quando);
end;$$;

drop function if exists public.fn_admin_de_org_parada(uuid);
drop function if exists public.fn_orgs_paradas_da_sessao();
drop function if exists public.fn_orgs_do_vinculo_da_sessao();

commit;
notify pgrst, 'reload schema';

-- Permite reaplicar pelo atualizar-qarvon.sh (a tabela pode não existir).
do $r$ begin if to_regclass('public.qarvon_migracoes') is not null then delete from public.qarvon_migracoes where nome like '%\_9900\_%'; end if; end $r$;
