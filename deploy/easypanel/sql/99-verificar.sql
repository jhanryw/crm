-- Qarvon CRM · verificação da instalação. Só lê; termina em erro se algo faltar.
-- Pode ser rodada a qualquer momento (./deploy/easypanel/install.sh --verificar).
do $verificar$
declare
  v_falta text;
  v_n bigint;
begin
  select string_agg(t, ', ') into v_falta
    from unnest(array['organizations','user_organizations','platform_admins','platform_settings',
                      'contacts','conversations','messages','crm_leads','event_log',
                      'job_queue','lead_checkpoints','agent_inbox_items','send_ledger']) t
   where to_regclass('public.' || t) is null;
  if v_falta is not null then raise exception 'Faltam tabelas: %', v_falta; end if;

  select string_agg(c.relname, ', ') into v_falta
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r','p') and not c.relrowsecurity
     and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e');
  if v_falta is not null then raise exception 'Tabelas sem RLS: %', v_falta; end if;

  select string_agg(e, ', ') into v_falta
    from unnest(array['vector','citext','pg_trgm','pgcrypto','unaccent']) e
   where not exists (select 1 from pg_extension where extname = e);
  if v_falta is not null then raise exception 'Faltam extensões: %', v_falta; end if;

  select string_agg(b, ', ') into v_falta
    from unnest(array['ai-policy','lgpd-exports','skill-assets','whatsapp-media']) b
   where not exists (select 1 from storage.buckets where id = b);
  if v_falta is not null then raise exception 'Faltam buckets: %', v_falta; end if;

  select count(*) into v_n from pg_publication_tables
   where pubname = 'supabase_realtime' and schemaname = 'public';
  if v_n = 0 then raise exception 'Realtime sem nenhuma tabela publicada.'; end if;

  select count(*) into v_n from private.app_secrets
   where name in ('cpf_key','nuvemshop_oauth_key') and length(value) >= 32;
  if v_n <> 2 then raise exception 'Chaves de cifra ausentes em private.app_secrets.'; end if;

  if public.fn_decrypt_oauth(public.fn_encrypt_oauth('ok')) <> 'ok' then
    raise exception 'A cifra de segredos não funciona.';
  end if;
end
$verificar$;

select
  (select count(*) from pg_tables where schemaname = 'public')                              as tabelas,
  (select count(*) from pg_policies where schemaname = 'public')                            as politicas_rls,
  (select count(*) from pg_indexes where schemaname = 'public')                             as indices,
  (select count(*) from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public')                          as realtime,
  (select count(*) from storage.buckets)                                                    as buckets,
  (select signup_mode from public.platform_settings where id = 1)                           as cadastro,
  (select ultima_migration from private.qarvon_instalacao)                                  as ultima_migration;
