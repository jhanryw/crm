#!/usr/bin/env bash
# Atualização do banco do Qarvon CRM. NÃO reaplica o baseline.
#
#   bash deploy/easypanel/sql/atualizar-qarvon.sh                  # só lê: mostra o que falta
#   bash deploy/easypanel/sql/atualizar-qarvon.sh --aplicar        # aplica o que falta, em ordem
#   bash deploy/easypanel/sql/atualizar-qarvon.sh --reverter 9904  # desfaz uma migration
#
# Roda no host Docker, com `docker exec` no contêiner do Postgres (--container NOME;
# padrão: qarvon_supabase-crm-db-1). Não instala nada no host nem publica porta.
# Com DATABASE_URL definida, usa o psql local contra ela (ensaio em cópia do banco).
#
# Cada migration (ou rollback) roda numa transação junto com o registro em
# `public.qarvon_migracoes` e o marcador `private.qarvon_instalacao.ultima_migration`.
# Faça backup antes.
set -euo pipefail

CONTAINER=qarvon_supabase-crm-db-1
MODO=listar
ALVO=""
while [ $# -gt 0 ]; do
  case "$1" in
    --container) CONTAINER="${2:?--container pede o nome}"; shift 2 ;;
    --aplicar) MODO=aplicar; shift ;;
    --reverter) MODO=reverter; ALVO="${2:?--reverter pede o número, ex.: 9904}"; shift 2 ;;
    *) echo "opção desconhecida: $1" >&2; exit 2 ;;
  esac
done

cd "$(dirname "$0")/../../.."
falhar() { echo "ERRO: $*" >&2; exit 1; }

NOMES=()
ANTERIOR=""
for arquivo in supabase/migrations/*.sql; do
  nome="$(basename "$arquivo" .sql)"
  case "$nome" in
    202612270*_99*_qarvon_*) NOMES+=("$nome") ;;
    *) [ "${#NOMES[@]}" -gt 0 ] || ANTERIOR="$nome" ;;
  esac
done
[ "${#NOMES[@]}" -gt 0 ] && [ -n "$ANTERIOR" ] ||
  falhar "pasta supabase/migrations incompleta (transfira a pasta inteira)."

# Senha e usuário são os do próprio contêiner: nunca passam por este host.
NO_CONTEINER='PGPASSWORD="$POSTGRES_PASSWORD" exec psql -h 127.0.0.1 -U postgres -d "${POSTGRES_DB:-postgres}" "$@"'
if [ -z "${DATABASE_URL:-}" ]; then
  command -v docker >/dev/null || falhar "docker não encontrado neste host."
  [ "$(docker inspect -f '{{.State.Running}}' "$CONTAINER" 2>/dev/null)" = "true" ] ||
    falhar "o contêiner $CONTAINER não está rodando (veja: docker ps | grep db)."
  echo "banco: contêiner $CONTAINER"
else
  echo "banco: DATABASE_URL"
fi

# Leitura: o próprio servidor recusa qualquer escrita nesta sessão.
ler() {
  local opcoes='-c default_transaction_read_only=on'
  if [ -z "${DATABASE_URL:-}" ]; then
    docker exec -e "PGOPTIONS=$opcoes" "$CONTAINER" sh -c "$NO_CONTEINER" sh \
      -X -q -tA -v ON_ERROR_STOP=1 -c "$1"
  else
    PGOPTIONS="$opcoes" psql "$DATABASE_URL" -X -q -tA -v ON_ERROR_STOP=1 -c "$1"
  fi
}
# Escrita: o SQL vem da entrada padrão, com begin/commit explícitos. Se a entrada
# for cortada no meio, o commit não chega e nada fica gravado.
escrever() {
  if [ -z "${DATABASE_URL:-}" ]; then
    docker exec -i "$CONTAINER" sh -c "$NO_CONTEINER" sh -X -q -v ON_ERROR_STOP=1 -f -
  else
    psql "$DATABASE_URL" -X -q -v ON_ERROR_STOP=1 -f -
  fi
}

[ "$(ler "select to_regclass('public.organizations') is not null")" = "t" ] ||
  falhar "este banco não tem o schema do CRM."

# O que já está aplicado. Sem a tabela de registro, vale o marcador deixado pelo
# install.sh (o baseline dele já traz tudo até ali).
TEM_REGISTRO="$(ler "select to_regclass('public.qarvon_migracoes') is not null")"
MARCADOR=""
if [ "$(ler "select to_regclass('private.qarvon_instalacao') is not null")" = "t" ]; then
  MARCADOR="$(ler "select ultima_migration from private.qarvon_instalacao limit 1")"
fi
APLICADAS=" "
if [ "$TEM_REGISTRO" = "t" ]; then
  APLICADAS=" $(ler "select coalesce(string_agg(nome, ' '), '') from public.qarvon_migracoes") "
else
  base="${MARCADOR%.sql}"
  if [[ "$base" =~ ^[0-9]{14}_ ]]; then
    for nome in "${NOMES[@]}"; do
      [[ "$nome" > "$base" ]] || APLICADAS="$APLICADAS$nome "
    done
  fi
fi
aplicada() { case "$APLICADAS" in *" $1 "*) return 0 ;; *) return 1 ;; esac; }

# Cria o registro (uma vez só) já com o que o baseline trouxe.
preparar_registro() {
  cat <<'SQL'
create table if not exists public.qarvon_migracoes (nome text primary key, aplicada_em timestamptz not null default now());
alter table public.qarvon_migracoes enable row level security;
revoke all on public.qarvon_migracoes from public, anon, authenticated, service_role;
SQL
  [ "$TEM_REGISTRO" = "t" ] && return 0
  local nome
  for nome in "${NOMES[@]}"; do
    if aplicada "$nome"; then echo "insert into public.qarvon_migracoes (nome) values ('$nome');"; fi
  done
}
# Marcador = última migration até a qual está TUDO aplicado, sem buraco.
atualizar_marcador() {
  local lista="" nome
  for nome in "${NOMES[@]}"; do lista="$lista${lista:+,}'$nome'"; done
  cat <<SQL
do \$marcador\$
declare v text := '$ANTERIOR'; n text;
begin
  if to_regclass('private.qarvon_instalacao') is null then return; end if;
  foreach n in array array[$lista] loop
    exit when not exists (select 1 from public.qarvon_migracoes where nome = n);
    v := n;
  end loop;
  update private.qarvon_instalacao set ultima_migration = v;
end
\$marcador\$;
notify pgrst, 'reload schema';
SQL
}

if [ "$MODO" = reverter ]; then
  nome=""
  for n in "${NOMES[@]}"; do case "$n" in *"_${ALVO}_qarvon_"*) nome="$n" ;; esac; done
  [ -n "$nome" ] || falhar "migration $ALVO desconhecida."
  aplicada "$nome" || falhar "$nome não está aplicada; nada a reverter."
  rollback=""
  for r in deploy/easypanel/sql/rollback-"$ALVO"-*.sql; do [ -f "$r" ] && rollback="$r"; done
  [ -n "$rollback" ] || falhar "sem arquivo de rollback para $ALVO."
  echo "revertendo   $nome"
  { echo "begin;"; preparar_registro; cat "$rollback"; echo
    echo "delete from public.qarvon_migracoes where nome = '$nome';"
    atualizar_marcador; echo "commit;"; } | escrever
  echo "revertida    $nome"
  exit 0
fi

pendentes=0
for nome in "${NOMES[@]}"; do
  if aplicada "$nome"; then echo "já aplicada  $nome"; continue; fi
  pendentes=$((pendentes + 1))
  if [ "$MODO" != aplicar ]; then echo "pendente     $nome"; continue; fi
  echo "aplicando    $nome"
  # O insert vem primeiro: duas execuções ao mesmo tempo não aplicam em dobro.
  { echo "begin;"; preparar_registro
    echo "insert into public.qarvon_migracoes (nome) values ('$nome');"
    cat "supabase/migrations/$nome.sql"; echo
    atualizar_marcador; echo "commit;"; } | escrever ||
    falhar "$nome falhou e foi desfeita por inteiro. As anteriores continuam aplicadas."
  TEM_REGISTRO=t
  APLICADAS="$APLICADAS$nome "
done

if [ "$MODO" = listar ]; then
  echo "marcador: ${MARCADOR:-ausente}"
  if [ "$pendentes" -gt 0 ]; then echo "Nada foi alterado. Rode de novo com --aplicar."; fi
elif [ "$pendentes" -eq 0 ]; then
  # Nada pendente: ainda assim deixa registro e marcador coerentes.
  { echo "begin;"; preparar_registro; atualizar_marcador; echo "commit;"; } | escrever
fi
