-- Rode por: bash deploy/easypanel/sql/atualizar-qarvon.sh --reverter 9903
-- (uma transação, com o registro e o marcador). Não rode este arquivo direto.
-- Rollback da 9903: remove as políticas restritivas. Nenhum dado muda.
do $$
declare r record;
begin
  for r in select schemaname, tablename, policyname from pg_policies
            where schemaname = 'public' and policyname like 'qarvon\_area%'
  loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;
drop function if exists public.fn_qarvon_orgs_sem_area(text);
notify pgrst, 'reload schema';
