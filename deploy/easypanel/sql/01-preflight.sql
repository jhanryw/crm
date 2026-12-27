-- Qarvon CRM · recusa qualquer destino que não seja um Supabase self-hosted NOVO.
-- Só lê. Incluído pelo install.sql, dentro da mesma transação da instalação.
-- O DO não enxerga variáveis do psql: a permissão viaja por uma GUC da transação.
select set_config('qcrm.permitir_usuarios', :'permitir_usuarios', true) \g /dev/null

do $preflight$
declare
  v_falta text;
  v_n bigint;
begin
  if current_setting('server_version_num')::int < 150000 then
    raise exception 'PostgreSQL 15 ou superior é obrigatório (aqui: %).', current_setting('server_version');
  end if;

  -- Objetos criados por outro papel não recebem os privilégios padrão que o baseline supõe.
  if current_user <> 'postgres' then
    raise exception 'Rode como o papel "postgres" (atual: %).', current_user;
  end if;

  select string_agg(r, ', ') into v_falta
    from unnest(array['anon','authenticated','service_role']) r
   where not exists (select 1 from pg_roles where rolname = r);
  if v_falta is not null then
    raise exception 'Não é um Supabase: faltam os papéis %.', v_falta;
  end if;

  select string_agg(t, ', ') into v_falta
    from unnest(array['auth.users','auth.sessions','auth.mfa_factors','storage.buckets','storage.objects']) t
   where to_regclass(t) is null;
  if v_falta is not null then
    raise exception 'Faltam % — espere os serviços auth e storage do Supabase subirem e tente de novo.', v_falta;
  end if;

  select string_agg(c, ', ') into v_falta
    from unnest(array['public','file_size_limit','allowed_mime_types']) c
   where not exists (select 1 from information_schema.columns
                      where table_schema = 'storage' and table_name = 'buckets' and column_name = c);
  if v_falta is not null then
    raise exception 'storage.buckets sem as colunas % — o serviço storage ainda não migrou o próprio schema.', v_falta;
  end if;

  select count(*) into v_n
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r','p','v','m','f')
     and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e');
  if v_n > 0 then
    raise exception 'O schema public já tem % tabelas/views. Este instalador é só para banco NOVO; nada foi alterado.', v_n;
  end if;
  if to_regclass('private.app_secrets') is not null then
    raise exception 'private.app_secrets já existe: há restos de outra instalação. Nada foi alterado.';
  end if;

  select string_agg(e.extname || ' em ' || n.nspname, ', ') into v_falta
    from pg_extension e join pg_namespace n on n.oid = e.extnamespace
   where e.extname in ('vector','citext','pg_trgm') and n.nspname <> 'public';
  if v_falta is not null then
    raise exception 'Extensões no schema errado (%): o baseline espera public. Desative-as no Studio e rode de novo.', v_falta;
  end if;

  execute 'select count(*) from auth.users' into v_n;
  if v_n > 0 and current_setting('qcrm.permitir_usuarios', true) is distinct from '1' then
    raise exception 'auth.users já tem % usuário(s): confira se este Supabase é dedicado ao CRM. Se for, rode com --permitir-usuarios.', v_n;
  end if;
end
$preflight$;
