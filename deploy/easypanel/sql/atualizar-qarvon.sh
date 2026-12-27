#!/usr/bin/env bash
# Atualização única do banco: aplica, em ordem e uma vez cada, as migrations Qarvon
# pendentes. NÃO reaplica o baseline. Uso (na raiz do repositório):
#
#   DATABASE_URL='postgresql://...' bash deploy/easypanel/sql/atualizar-qarvon.sh          # lista
#   DATABASE_URL='postgresql://...' bash deploy/easypanel/sql/atualizar-qarvon.sh --aplicar
#
# Faça backup antes. Cada migration roda numa transação junto com o registro dela.
set -euo pipefail
: "${DATABASE_URL:?defina DATABASE_URL}"
cd "$(dirname "$0")/../../.."
q() { psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -X -q "$@"; }

q -c "create table if not exists public.qarvon_migracoes (nome text primary key, aplicada_em timestamptz not null default now());
      alter table public.qarvon_migracoes enable row level security;
      revoke all on public.qarvon_migracoes from anon, authenticated, service_role;"

# Instalação nova (install.sh) já traz no baseline tudo até `ultima_migration`:
# na primeira vez, essas entram no registro sem rodar de novo.
if [ "$(q -tA -c "select to_regclass('private.qarvon_instalacao') is not null and not exists (select 1 from public.qarvon_migracoes)")" = "t" ]; then
  base="$(q -tA -c "select ultima_migration from private.qarvon_instalacao limit 1")"
  base="${base%.sql}"
  for arquivo in supabase/migrations/202612270*_99*_qarvon_*.sql; do
    nome="$(basename "$arquivo" .sql)"
    if [[ "$base" =~ ^[0-9]{14}_ ]] && [[ ! "$nome" > "$base" ]]; then
      q -c "insert into public.qarvon_migracoes (nome) values ('$nome')"
    fi
  done
fi

pendentes=0
for arquivo in supabase/migrations/202612270*_99*_qarvon_*.sql; do
  nome="$(basename "$arquivo" .sql)"
  if [ "$(q -tA -c "select count(*) from public.qarvon_migracoes where nome = '$nome'")" != "0" ]; then
    echo "já aplicada  $nome"
    continue
  fi
  pendentes=$((pendentes + 1))
  if [ "${1:-}" != "--aplicar" ]; then
    echo "pendente     $nome"
    continue
  fi
  echo "aplicando    $nome"
  q --single-transaction -f "$arquivo" -c "insert into public.qarvon_migracoes (nome) values ('$nome')"
  q -c "do \$m\$ begin if to_regclass('private.qarvon_instalacao') is not null then update private.qarvon_instalacao set ultima_migration = '$nome' where ultima_migration < '$nome' or ultima_migration !~ '^[0-9]'; end if; end \$m\$;"
done
if [ "$pendentes" -gt 0 ] && [ "${1:-}" != "--aplicar" ]; then
  echo "Nada foi alterado. Rode de novo com --aplicar."
fi
