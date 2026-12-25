-- Qarvon CRM · passo 3 de 4. Rodar DEPOIS do baseline, como dono do banco.
-- Grava no banco as chaves de cifra que as funções SQL leem (private.app_secrets).
-- Os valores são os MESMOS do .env dos serviços; nunca escreva chaves neste arquivo:
--   psql "$SUPABASE_DB_ADMIN_URL" -v ON_ERROR_STOP=1 \
--     -v cpf_key="$CPF_ENCRYPTION_KEY" -v oauth_key="$NUVEMSHOP_OAUTH_ENCRYPTION_KEY" \
--     -f 10-segredos.sql
-- Sem a chave do CPF o contato é salvo sem CPF. Trocar uma chave depois torna
-- ilegível o que já foi cifrado com a anterior.
insert into private.app_secrets (name, value)
values ('cpf_key', :'cpf_key'), ('nuvemshop_oauth_key', :'oauth_key')
on conflict (name) do update set value = excluded.value, updated_at = now();
