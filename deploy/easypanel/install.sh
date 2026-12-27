#!/usr/bin/env bash
# Qarvon CRM · instala (ou verifica) o banco do Supabase self-hosted, a partir do host Docker.
#
#   ./deploy/easypanel/install.sh --env-file /caminho/do/.env
#   ./deploy/easypanel/install.sh --verificar
#
# Opções:
#   --container NOME      contêiner do Postgres (padrão: qarvon_supabase-crm-db-1)
#   --env-file ARQUIVO    lê CPF_ENCRYPTION_KEY e NUVEMSHOP_OAUTH_ENCRYPTION_KEY dele
#   --permitir-usuarios   aceita um Supabase que já tem usuários no Auth
#   --sim                 não pede confirmação
# Sem --env-file, as chaves vêm do ambiente ou são perguntadas (sem eco).
set -euo pipefail

CONTAINER=qarvon_supabase-crm-db-1
ARQUIVO_ENV=""
VERIFICAR=0
SIM=0
PERMITIR=0
while [ $# -gt 0 ]; do
  case "$1" in
    --container) CONTAINER="${2:?--container pede o nome}"; shift 2 ;;
    --env-file) ARQUIVO_ENV="${2:?--env-file pede o caminho}"; shift 2 ;;
    --verificar) VERIFICAR=1; shift ;;
    --permitir-usuarios) PERMITIR=1; shift ;;
    --sim) SIM=1; shift ;;
    *) echo "opção desconhecida: $1" >&2; exit 2 ;;
  esac
done

RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
falhar() { echo "ERRO: $*" >&2; exit 1; }

command -v docker >/dev/null || falhar "docker não encontrado neste host."
[ "$(docker inspect -f '{{.State.Running}}' "$CONTAINER" 2>/dev/null)" = "true" ] ||
  falhar "o contêiner $CONTAINER não está rodando (veja: docker ps | grep db)."

DESTINO="/tmp/qcrm-install-$$"
limpar() { docker exec -u 0 "$CONTAINER" rm -rf "$DESTINO" >/dev/null 2>&1 || true; }
trap limpar EXIT

docker exec "$CONTAINER" mkdir -p "$DESTINO/deploy/easypanel" "$DESTINO/supabase"
docker cp "$RAIZ/deploy/easypanel/sql" "$CONTAINER:$DESTINO/deploy/easypanel/sql"
docker cp "$RAIZ/supabase/baseline.sql" "$CONTAINER:$DESTINO/supabase/baseline.sql"

# A senha é a do próprio contêiner: nunca passa por este host.
PSQL='PGPASSWORD="$POSTGRES_PASSWORD" exec psql -X -q -h 127.0.0.1 -U postgres -d "${POSTGRES_DB:-postgres}" -v ON_ERROR_STOP=1 -f "$1"'

if [ "$VERIFICAR" = 1 ]; then
  docker exec "$CONTAINER" sh -c "$PSQL" sh "$DESTINO/deploy/easypanel/sql/99-verificar.sql"
  echo "OK: instalação verificada."
  exit 0
fi

# Extrai UMA variável do arquivo, sem executá-lo.
do_arquivo() {
  sed -n "s/^$1=//p" "$ARQUIVO_ENV" | tail -n 1 | tr -d '\r' | sed -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'\$/\1/"
}
obter() {
  local nome="$1" valor="${!1:-}"
  if [ -z "$valor" ] && [ -n "$ARQUIVO_ENV" ]; then valor="$(do_arquivo "$nome")"; fi
  if [ -z "$valor" ] && [ -t 0 ]; then read -r -s -p "$nome: " valor; echo >&2; fi
  [ "${#valor}" -ge 32 ] || falhar "$nome ausente ou com menos de 32 caracteres."
  printf -v "$nome" '%s' "$valor"
  export "${nome?}"
}
[ -z "$ARQUIVO_ENV" ] || [ -r "$ARQUIVO_ENV" ] || falhar "não consigo ler $ARQUIVO_ENV."
obter CPF_ENCRYPTION_KEY
obter NUVEMSHOP_OAUTH_ENCRYPTION_KEY

QCRM_ULTIMA_MIGRATION="$(ls "$RAIZ/supabase/migrations" | grep '\.sql$' | LC_ALL=C sort | tail -n 1)"
QCRM_PERMITIR_USUARIOS="$PERMITIR"
export QCRM_ULTIMA_MIGRATION QCRM_PERMITIR_USUARIOS

if [ "$SIM" != 1 ]; then
  read -r -p "Instalar o Qarvon CRM no banco do contêiner $CONTAINER? Digite 'instalar': " resposta
  [ "$resposta" = "instalar" ] || falhar "cancelado."
fi

# `-e NOME` sem valor: o docker lê do ambiente e nada aparece no `ps`.
docker exec -e CPF_ENCRYPTION_KEY -e NUVEMSHOP_OAUTH_ENCRYPTION_KEY \
  -e QCRM_ULTIMA_MIGRATION -e QCRM_PERMITIR_USUARIOS \
  "$CONTAINER" sh -c "$PSQL" sh "$DESTINO/deploy/easypanel/sql/install.sql"
