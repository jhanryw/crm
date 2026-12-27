-- Rode por: bash deploy/easypanel/sql/atualizar-qarvon.sh --reverter 9904
-- (uma transação, com o registro e o marcador). Não rode este arquivo direto.
-- Rollback da 9904: tira gatilhos e funções. As tabelas e os dados ficam.
drop trigger if exists trg_qarvon_historico_de_atribuicao on public.contacts;
drop trigger if exists trg_qarvon_redigir_atribuicao on public.contacts;
drop function if exists public.fn_qarvon_historico_de_atribuicao();
drop function if exists public.fn_qarvon_redigir_atribuicao();
drop function if exists public.fn_qarvon_marketing(uuid,timestamptz,timestamptz,date,date,text,text,uuid);
drop function if exists public.fn_qarvon_classificar_origem(jsonb);
notify pgrst, 'reload schema';
