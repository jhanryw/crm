-- manifest: Qarvon — limite de números WhatsApp (WAHA) por empresa, configurável pelo superadministrador, e bloqueio administrativo de uma conexão que a empresa não consegue desfazer.
-- Rollback: deploy/easypanel/sql/rollback-9901-limite-whatsapp.sql


-- ---- Qarvon: limite de números WhatsApp por empresa e bloqueio pela plataforma (migration 9901) ----
-- Espelho de supabase/migrations/20261227010000_9901_qarvon_limite_e_bloqueio_de_conexao.sql.
do $f$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='organizations' and column_name='limite_conexoes_whatsapp') then
    alter table public.organizations add column limite_conexoes_whatsapp integer not null default 1
      constraint organizations_limite_conexoes_whatsapp_check check (limite_conexoes_whatsapp between 0 and 100);
    -- Quem já tem mais de um número continua com o que tem.
    update public.organizations o set limite_conexoes_whatsapp = least(100, c.n)
      from (select organization_id, count(*)::int n from public.channel_sessions
             where provider = 'waha' and archived_at is null group by organization_id) c
     where c.organization_id = o.id and c.n > 1;
  end if;
end $f$;

comment on column public.organizations.limite_conexoes_whatsapp is
  'Quantos números WhatsApp por QR Code (WAHA) a empresa pode ter. Só o superadministrador muda.';

alter table public.channel_sessions add column if not exists bloqueada_pela_plataforma_em timestamptz;
comment on column public.channel_sessions.bloqueada_pela_plataforma_em is
  'Pausa ou desativação administrativa: enquanto preenchida, a empresa não religa nem reconecta.';

-- O limite e o bloqueio são só do servidor, mesmo para quem escreve na tabela pela sessão.
create or replace function public.fn_guarda_da_empresa_whatsapp()
returns trigger language plpgsql security invoker set search_path = public as $f$
begin
  if current_user in ('authenticated','anon')
     and new.limite_conexoes_whatsapp is distinct from old.limite_conexoes_whatsapp then
    raise exception 'limite_de_conexoes_so_pelo_servidor' using errcode='42501';
  end if;
  return new;
end $f$;
revoke execute on function public.fn_guarda_da_empresa_whatsapp() from public, anon;

drop trigger if exists trg_guarda_da_empresa_whatsapp on public.organizations;
create trigger trg_guarda_da_empresa_whatsapp before update on public.organizations
  for each row execute function public.fn_guarda_da_empresa_whatsapp();

create or replace function public.fn_guarda_da_conexao_whatsapp()
returns trigger language plpgsql security definer set search_path = public as $f$
declare v_limite integer;
begin
  -- Pedido de usuário logado (tela, API ou PostgREST), inclusive dentro de RPC.
  if auth.uid() is not null and (
       (tg_op = 'INSERT' and new.bloqueada_pela_plataforma_em is not null)
    or (tg_op = 'UPDATE' and new.bloqueada_pela_plataforma_em is distinct from old.bloqueada_pela_plataforma_em)
  ) then
    raise exception 'conexao_bloqueada_pela_plataforma' using errcode='42501';
  end if;

  if tg_op = 'UPDATE' and old.bloqueada_pela_plataforma_em is not null
     and new.bloqueada_pela_plataforma_em is not null
     and (coalesce(new.metadata->>'disabled','false') <> 'true'
          -- Só pedido de usuário: webhook e cron precisam poder gravar o estado real.
          or (auth.uid() is not null and new.status = 'STARTING' and old.status is distinct from 'STARTING')
          or (old.archived_at is not null and new.archived_at is null)) then
    raise exception 'conexao_bloqueada_pela_plataforma' using errcode='42501';
  end if;

  if auth.uid() is not null and new.provider = 'waha' and new.archived_at is null
     and (tg_op = 'INSERT' or old.archived_at is not null or old.provider is distinct from 'waha'
          or old.organization_id is distinct from new.organization_id) then
    perform pg_advisory_xact_lock(hashtextextended(new.organization_id::text, 2281));
    select limite_conexoes_whatsapp into v_limite from public.organizations where id = new.organization_id;
    if (select count(*) from public.channel_sessions
          where organization_id = new.organization_id and provider = 'waha'
            and archived_at is null and id is distinct from new.id) >= v_limite then
      raise exception 'limite_do_plano:canais:%', v_limite using errcode='PT402';
    end if;
  end if;
  return new;
end $f$;
revoke execute on function public.fn_guarda_da_conexao_whatsapp() from public, anon, authenticated;

drop trigger if exists trg_guarda_da_conexao_whatsapp on public.channel_sessions;
create trigger trg_guarda_da_conexao_whatsapp before insert or update on public.channel_sessions
  for each row execute function public.fn_guarda_da_conexao_whatsapp();


notify pgrst, 'reload schema';
