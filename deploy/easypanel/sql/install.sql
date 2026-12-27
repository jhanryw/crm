-- =============================================================================
-- Qarvon CRM · instalação completa de um Supabase self-hosted NOVO e dedicado.
-- =============================================================================
-- Uma transação só: ou o banco termina instalado e verificado, ou fica como estava.
-- Não apaga objetos existentes, não mexe no schema auth e recusa banco já populado.
-- NÃO aplica supabase/migrations/: o baseline.sql já as contém.
--
-- Uso normal: deploy/easypanel/install.sh. Uso direto (psql 15+, repositório inteiro):
--   CPF_ENCRYPTION_KEY=... NUVEMSHOP_OAUTH_ENCRYPTION_KEY=... \
--     psql "$SUPABASE_DB_ADMIN_URL" -X -f deploy/easypanel/sql/install.sql
-- =============================================================================
\set ON_ERROR_STOP on

-- Chaves pelo ambiente: não aparecem na linha de comando nem em arquivo do repositório.
\getenv cpf_key CPF_ENCRYPTION_KEY
\getenv oauth_key NUVEMSHOP_OAUTH_ENCRYPTION_KEY
\getenv ultima_migration QCRM_ULTIMA_MIGRATION
\getenv permitir_usuarios QCRM_PERMITIR_USUARIOS
\if :{?permitir_usuarios}
\else
  \set permitir_usuarios 0
\endif
\if :{?ultima_migration}
\else
  \set ultima_migration 'nao-informada'
\endif
\set versao_base 'v1.177.0'

-- Variável ausente vira texto vazio e é recusada pela conferência abaixo.
\if :{?cpf_key}
\else
  \set cpf_key ''
\endif
\if :{?oauth_key}
\else
  \set oauth_key ''
\endif

begin;

select length(:'cpf_key') >= 32 and length(:'oauth_key') >= 32 as chaves_ok \gset
\if :chaves_ok
\else
  do $$ begin raise exception 'Defina CPF_ENCRYPTION_KEY e NUVEMSHOP_OAUTH_ENCRYPTION_KEY (mínimo 32 caracteres, os mesmos do serviço).'; end $$;
\endif

select pg_advisory_xact_lock(hashtext('qarvon-crm:install')) \g /dev/null

\echo '==> conferindo o destino'
\ir 01-preflight.sql
\echo '==> extensões'
\ir 00-extensoes.sql
\echo '==> schema (baseline): leva alguns minutos'
\ir ../../../supabase/baseline.sql
reset search_path;
reset row_security;
reset check_function_bodies;
reset client_min_messages;
set local search_path = public, extensions;
\echo '==> chaves de cifra, cadastro por convite e registro'
\ir 10-segredos.sql
\ir 20-cadastro-por-convite.sql
\ir 30-registro.sql
\echo '==> verificando'
\ir 99-verificar.sql

commit;
notify pgrst, 'reload schema';
\echo '==> instalação concluída'
