-- Desfaz a migration 9901. As colunas ficam (não atrapalham a imagem anterior e guardam a configuração).
begin;
drop trigger if exists trg_guarda_da_conexao_whatsapp on public.channel_sessions;
drop trigger if exists trg_guarda_da_empresa_whatsapp on public.organizations;
drop function if exists public.fn_guarda_da_conexao_whatsapp();
drop function if exists public.fn_guarda_da_empresa_whatsapp();
commit;

-- Permite reaplicar pelo atualizar-qarvon.sh (a tabela pode não existir).
do $r$ begin if to_regclass('public.qarvon_migracoes') is not null then delete from public.qarvon_migracoes where nome like '%\_9901\_%'; end if; end $r$;
