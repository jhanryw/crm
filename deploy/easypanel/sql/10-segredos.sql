-- Qarvon CRM · chaves de cifra que as funções SQL leem. Incluído pelo install.sql,
-- que as recebe do ambiente. Os valores são os MESMOS do ambiente dos serviços;
-- nunca escreva chaves neste arquivo. Sem sobrescrever: trocar uma chave depois
-- torna ilegível o que já foi cifrado com a anterior.
insert into private.app_secrets (name, value)
values ('cpf_key', :'cpf_key'), ('nuvemshop_oauth_key', :'oauth_key');
