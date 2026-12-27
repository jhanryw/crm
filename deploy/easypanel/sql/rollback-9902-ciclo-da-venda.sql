-- Rollback da 9902. NÃO remove colunas nem histórico (dados do cliente).
-- A versão anterior do app ignora `status`: depois de voltar a imagem, venda
-- cancelada ou pendente voltaria a aparecer como receita nas telas antigas.
-- Confira antes quantas são; se não for aceitável, não volte a imagem sem tratar.
select organization_id, status, count(*), sum(valor_cents)
  from public.vendas_registradas where status <> 'confirmada' group by 1, 2;
drop function if exists public.fn_qarvon_indicadores(uuid,timestamptz,timestamptz,date,date,uuid);
delete from public.qarvon_migracoes where nome like '%\_9902\_%';
