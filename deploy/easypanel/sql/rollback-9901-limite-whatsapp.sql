-- Rode por: bash deploy/easypanel/sql/atualizar-qarvon.sh --reverter 9901
-- (uma transação, com o registro e o marcador). Não rode este arquivo direto.
-- Desfaz a migration 9901. As colunas ficam (não atrapalham a imagem anterior e guardam a configuração).
drop trigger if exists trg_guarda_da_conexao_whatsapp on public.channel_sessions;
drop trigger if exists trg_guarda_da_empresa_whatsapp on public.organizations;
drop function if exists public.fn_guarda_da_conexao_whatsapp();
drop function if exists public.fn_guarda_da_empresa_whatsapp();
