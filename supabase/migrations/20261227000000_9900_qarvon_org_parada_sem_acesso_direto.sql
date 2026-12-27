-- manifest: Qarvon — organização suspensa (ou redigida/arquivada) deixa de alcançar os próprios dados por PostgREST, RPC, Realtime e Storage; platform admin e reativação não mudam.
-- Rollback: deploy/easypanel/sql/rollback-9900-org-parada.sql


-- ---- Qarvon: organização parada não alcança os próprios dados direto no banco (migration 9900) ----
-- Espelho de supabase/migrations/20261227000000_9900_qarvon_org_parada_sem_acesso_direto.sql.
-- Antes, suspender só barrava as telas, as rotas e os workers: com o token da
-- sessão, PostgREST, RPC, Realtime e Storage continuavam abertos ao membro.
-- Platform admin não é afetado; reativar devolve o acesso na hora (nada é apagado).

-- Organizações em que a pessoa tem vínculo vivo, operando ou não. Só serve para
-- ela enxergar o PRÓPRIO cadastro da empresa (a tela de conta suspensa depende disso).
create or replace function public.fn_orgs_do_vinculo_da_sessao()
returns setof uuid language sql stable security definer set search_path = public as $f$
 select organization_id from public.user_organizations where user_id=auth.uid() and revoked_at is null;
$f$;

-- As paradas entre elas. Vazio para platform admin e para quem não tem sessão.
create or replace function public.fn_orgs_paradas_da_sessao()
returns uuid[] language sql stable security definer set search_path = public as $f$
 select coalesce(array_agg(o.id), '{}'::uuid[])
   from public.user_organizations u
   join public.organizations o on o.id = u.organization_id
  where u.user_id = auth.uid() and u.revoked_at is null
    and o.status is distinct from 'active'
    and not public.fn_is_platform_admin();
$f$;

create or replace function public.fn_user_org_ids()
returns setof uuid language sql stable security definer set search_path = public as $f$
 select u.organization_id from public.user_organizations u
  where u.user_id=auth.uid() and u.revoked_at is null
    and not (u.organization_id = any (public.fn_orgs_paradas_da_sessao()))
 union select (s->>'organization_id')::uuid from (select public.fn_support_context() s) c where s->>'status'='active';
$f$;

create or replace function public.fn_user_role_in_org(p_org uuid)
returns text language sql stable security definer set search_path = public as $f$
 with context as materialized (select public.fn_support_context() s)
 select case when s->>'status'='active' and (s->>'organization_id')::uuid=p_org
 then case when s->>'access_mode'='full' then 'admin' else 'viewer' end
 else (select role from public.user_organizations
        where user_id=auth.uid() and organization_id=p_org and revoked_at is null
          and not (organization_id = any (public.fn_orgs_paradas_da_sessao()))
        limit 1) end
 from context;
$f$;

revoke all on function public.fn_orgs_do_vinculo_da_sessao(), public.fn_orgs_paradas_da_sessao() from public, anon;
grant execute on function public.fn_orgs_do_vinculo_da_sessao(), public.fn_orgs_paradas_da_sessao() to authenticated, service_role;

-- LGPD não para com a suspensão: o admin da empresa parada segue podendo anonimizar.
create or replace function public.fn_admin_de_org_parada(p_org uuid)
returns boolean language sql stable security definer set search_path = public as $f$
 select p_org = any (public.fn_orgs_paradas_da_sessao()) and exists(
   select 1 from public.user_organizations
    where user_id=auth.uid() and organization_id=p_org and revoked_at is null and role='admin');
$f$;
revoke all on function public.fn_admin_de_org_parada(uuid) from public, anon;
grant execute on function public.fn_admin_de_org_parada(uuid) to authenticated, service_role;

create or replace function public.fn_lgpd_anonymize_contact(p_organization_id uuid,p_contact_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare c public.contacts; support jsonb; v_quando timestamptz;
begin
 support:=public.fn_support_context();
 if auth.uid() is null or not public.fn_support_write_allowed(p_organization_id)
  or not ((public.fn_role_at_least(p_organization_id,'admin') or public.fn_admin_de_org_parada(p_organization_id)) or (support is null and exists(
   select 1 from public.platform_admins pa where pa.user_id=auth.uid() and pa.revoked_at is null and pa.scope='full'))) then
  raise exception 'contact_anonymize_forbidden' using errcode='42501';
 end if;
 if not public.fn_session_mfa_proven() then raise exception 'contact_anonymize_mfa_required' using errcode='42501';end if;
 if not (public.fn_role_at_least(p_organization_id,'admin') or public.fn_admin_de_org_parada(p_organization_id))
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

drop policy if exists "orgs_select" on public.organizations;
create policy "orgs_select" on public.organizations for select using (
  id in (select public.fn_user_org_ids())
  or id in (select public.fn_orgs_do_vinculo_da_sessao())
  or public.fn_is_platform_admin()
);

-- Toda policy de tabela da empresa passa por fn_user_org_ids/fn_user_role_in_org
-- (ou por um escopo que as chama); policy nova deve fazer o mesmo. Cobrado em
-- tests/invariants/qarvon-org-suspensa-sem-acesso-direto.test.ts.

-- Storage: o primeiro trecho do caminho é o id da organização em todos os buckets privados.
drop policy if exists org_parada_sem_acesso on storage.objects;
create policy org_parada_sem_acesso on storage.objects as restrictive for all to authenticated
  using (not coalesce(split_part(name, '/', 1) = any (((select public.fn_orgs_paradas_da_sessao())::uuid[])::text[]), false))
  with check (not coalesce(split_part(name, '/', 1) = any (((select public.fn_orgs_paradas_da_sessao())::uuid[])::text[]), false));


notify pgrst, 'reload schema';
