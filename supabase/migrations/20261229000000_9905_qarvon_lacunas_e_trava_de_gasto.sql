-- manifest: Qarvon (QCRM-05) — `knowledge_gaps`: perguntas que o agente comercial não soube responder com fonte, com contagem de repetições e a resposta aprovada; e gatilho que impede desligar a parada por limite de gasto da IA enquanto houver canal aberto ao público.

create table if not exists public.knowledge_gaps (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  question text not null,
  question_key text not null,
  occurrences integer not null default 1,
  status text not null default 'pendente' check (status in ('pendente','respondida','ignorada')),
  answer text,
  knowledge_source_id uuid references public.ai_knowledge_sources(id) on delete set null,
  answered_by uuid references auth.users(id) on delete set null,
  answered_at timestamptz,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create unique index if not exists knowledge_gaps_pendente_unica
  on public.knowledge_gaps (organization_id, question_key) where status = 'pendente';
alter table public.knowledge_gaps enable row level security;
-- Só o servidor lê e escreve (a API filtra a organização da sessão).
revoke all on public.knowledge_gaps from anon, authenticated;
grant select, insert, update, delete on public.knowledge_gaps to service_role;

-- Com canal aberto ao público, a parada por gasto não pode ser desligada nem adiada.
create or replace function public.fn_qarvon_trava_de_gasto_com_canal_aberto()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.enforcement_mode = 'bloquear' and old.monthly_limit_cents > 0
     and (new.enforcement_mode is distinct from 'bloquear'
          or new.monthly_limit_cents <= 0
          or (old.enforcement_effective_at <= now()
              and (new.enforcement_effective_at is null or new.enforcement_effective_at > now())))
     and exists (
       select 1 from public.channel_sessions c
        where c.organization_id = new.organization_id
          and c.archived_at is null
          and c.metadata->>'ai_gate' = 'open'
     )
  then
    raise exception 'ai_limit_required: coloque os números em modo de teste antes de desligar o limite de gasto'
      using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.fn_qarvon_trava_de_gasto_com_canal_aberto() from public, anon, authenticated;
drop trigger if exists trg_qarvon_trava_de_gasto on public.ai_budgets;
create trigger trg_qarvon_trava_de_gasto before update on public.ai_budgets
  for each row execute function public.fn_qarvon_trava_de_gasto_com_canal_aberto();

notify pgrst, 'reload schema';
