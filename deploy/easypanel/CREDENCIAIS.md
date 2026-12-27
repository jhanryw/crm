# Troca das credenciais padrão (antes de vender)

Procedimento coordenado, numa janela de manutenção (~30 min, com o CRM parado). Faça primeiro
num ensaio se tiver um. Nada aqui é automático e nenhum valor real vai para o Git.

Nomes de contêiner abaixo: `qarvon_supabase-crm-db-1` etc. Confira com `docker ps --format '{{.Names}}'`.

## 0. Antes: o que NÃO trocar

| Variável | Por quê |
|---|---|
| `CPF_ENCRYPTION_KEY`, `NUVEMSHOP_OAUTH_ENCRYPTION_KEY`, `AI_CRED_AES_KEY`, `WAHA_BYO_ENCRYPTION_KEY` (CRM) | cifram dado já gravado; trocar torna o dado ilegível |
| `VAULT_ENC_KEY`, `PG_META_CRYPTO_KEY`, `REALTIME_DB_ENC_KEY`, `SECRET_KEY_BASE` (Supabase) | cifram configuração já gravada; não há procedimento de recifragem |
| `INTERNAL_SECRET` (CRM) | assina convites, códigos de recuperação de MFA e tokens do webchat; trocar invalida todos |

Se alguma delas ainda for o valor de exemplo do Supabase, registre como pendência e trate à parte.

## 1. Backup

```bash
mkdir -p ~/backup-credenciais && chmod 700 ~/backup-credenciais
```
```bash
docker exec qarvon_supabase-crm-db-1 pg_dumpall -U supabase_admin | gzip > ~/backup-credenciais/banco-$(date +%F-%H%M).sql.gz
```

Copie também (pela tela do EasyPanel) o ambiente completo do serviço Supabase e do serviço do
CRM para um gerenciador de senhas. Ele é o rollback.

## 2. Gerar os valores novos

```bash
./deploy/easypanel/gerar-credenciais.sh ~/backup-credenciais/credenciais-novas.env
```

## 3. Parar o CRM

No EasyPanel, **Stop** no serviço Compose do CRM. O Supabase continua ligado.

## 4. Senha do Postgres

Os papéis do Supabase compartilham a senha. O comando lê a senha nova do arquivo, sem passá-la
como argumento, e desliga o log de comandos da sessão:

```bash
( . ~/backup-credenciais/credenciais-novas.env
  { printf "set log_statement = 'none';\n\\\\set senha '%s'\n" "$POSTGRES_PASSWORD"
    cat <<'SQL'
select format('alter user %I with password %L', rolname, :'senha') from pg_roles
 where rolname in ('anon','authenticated','authenticator','dashboard_user','pgbouncer','postgres',
                   'service_role','supabase_admin','supabase_auth_admin','supabase_functions_admin',
                   'supabase_replication_admin','supabase_storage_admin','supabase_read_only_user')
   and rolcanlogin
\gexec
SQL
  } | docker exec -i qarvon_supabase-crm-db-1 psql -q -U supabase_admin -d postgres -v ON_ERROR_STOP=1 >/dev/null )
```

No ambiente do Supabase, troque `POSTGRES_PASSWORD`.

Se algo usa o pooler (Supavisor) ou o Logflare, siga também o `utils/db-passwd.sh` oficial do
Supabase para o schema `_supavisor` e a tabela `_analytics.source_backends`, que guardam a senha
antiga. O CRM conecta direto no `db:5432` e não depende do pooler.

## 5. JWT_SECRET e chaves de API

No ambiente do Supabase troque `JWT_SECRET`, `ANON_KEY` e `SERVICE_ROLE_KEY` (os três juntos) e
`DASHBOARD_PASSWORD`. Se `JWT_KEYS`/`JWT_JWKS` estiverem preenchidos, gere-os de novo com o
`utils/add-new-auth-keys.sh` oficial.

Algumas instalações também guardam o segredo no banco. Veja se existe (mostra só o nome):

```bash
docker exec qarvon_supabase-crm-db-1 psql -U supabase_admin -d postgres -tAc "select split_part(c,'=',1) from pg_db_role_setting, unnest(setconfig) c where c like 'app.settings.jwt%'"
```

Se aparecer `app.settings.jwt_secret`:

```bash
( . ~/backup-credenciais/credenciais-novas.env
  printf "set log_statement='none';\nalter database postgres set \"app.settings.jwt_secret\" to '%s';\n" "$JWT_SECRET" |
  docker exec -i qarvon_supabase-crm-db-1 psql -q -U supabase_admin -d postgres -v ON_ERROR_STOP=1 )
```

**Recrie** todos os serviços do Supabase (Deploy no EasyPanel), não apenas reinicie: auth, rest,
realtime, storage, kong, studio e meta precisam do ambiente novo.

## 6. Cadastro, URLs e redirects (mesmo ambiente do Supabase)

```
DISABLE_SIGNUP=true
ENABLE_EMAIL_SIGNUP=true
ENABLE_ANONYMOUS_USERS=false
SITE_URL=https://crm.qarvon.com
ADDITIONAL_REDIRECT_URLS=https://crm.qarvon.com/auth/confirm,https://crm.qarvon.com/auth/callback
```

`ENABLE_EMAIL_SIGNUP` continua `true` (desligá-lo derruba o login por e-mail); quem fecha o
cadastro é `DISABLE_SIGNUP`. Em `SUPABASE_PUBLIC_URL` e `API_EXTERNAL_URL` use o endereço público
do Supabase, mantendo o sufixo que a sua instalação já usa.

Convites continuam funcionando: o CRM cria a conta pela API de administração.

## 7. Serviços auxiliares e CRM

No ambiente do CRM troque: `SUPABASE_DB_URL` (senha nova), `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`, `WAHA_API_KEY`, `WAHA_API_KEY_SHA512`, `WAHA_HMAC_SECRET`,
`UPSTASH_REDIS_REST_TOKEN`, `SRH_TOKEN`. Confirme `SIGNUP_MODE=so_convite`. Depois, **Deploy**.
Nada é recompilado: a imagem lê tudo ao subir.

Trocar a `WAHA_API_KEY` não derruba o pareamento (ele fica no volume `waha-data`).

## 8. Sessões

Os tokens emitidos com o segredo antigo deixam de valer na hora. Os refresh tokens não são
assinados pelo JWT e renovariam sozinhos; para exigir login de todos (recomendado):

```bash
docker exec qarvon_supabase-crm-db-1 psql -U supabase_admin -d postgres -c "delete from auth.sessions"
```

Quem estiver com a tela aberta cai no login; um F5 resolve telas em estado estranho.

## 9. Conferir

- Login, lista de conversas, chegada de mensagem sem recarregar (Realtime) e envio de uma mídia (Storage).
- A chave antiga recebe 401 na API do Supabase.
- `POST <URL do Supabase>/auth/v1/signup` é recusado (`signup_disabled`).
- Convidar um usuário de teste.

Depois, apague `~/backup-credenciais/credenciais-novas.env`.

## Rollback

Restaure no EasyPanel os dois ambientes guardados no passo 1, repita o passo 4 com a senha
antiga (e o `app.settings.jwt_secret`, se alterou) e faça Deploy dos dois serviços. O dump só é
necessário se algo além de senhas tiver mudado.
