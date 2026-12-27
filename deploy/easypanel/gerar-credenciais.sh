#!/usr/bin/env bash
# Gera um conjunto novo de segredos da instalação num arquivo só legível por você.
# Nada é impresso na tela nem enviado a lugar nenhum. Só precisa de openssl.
# Uso: ./gerar-credenciais.sh [arquivo]   (padrão: ./credenciais-novas.env)
# NÃO gera chaves de cifra de dados já gravados (ver CREDENCIAIS.md).
set -euo pipefail
saida="${1:-credenciais-novas.env}"
[ ! -e "$saida" ] || { echo "já existe: $saida (não sobrescrevo)" >&2; exit 1; }
umask 077

b64url() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }
jwt() { # $1 = role; assinado com JWT_SECRET; vale 5 anos
  local agora cabecalho corpo
  agora=$(date +%s)
  cabecalho=$(printf '{"alg":"HS256","typ":"JWT"}' | b64url)
  corpo=$(printf '{"role":"%s","iss":"supabase","iat":%s,"exp":%s}' "$1" "$agora" $((agora + 157680000)) | b64url)
  # A chave vai por arquivo descritor, não por argumento (não aparece no `ps`).
  printf '%s.%s.%s' "$cabecalho" "$corpo" "$(printf '%s.%s' "$cabecalho" "$corpo" |
    openssl dgst -sha256 -binary -mac HMAC -macopt "hexkey:$(printf '%s' "$JWT_SECRET" | od -An -tx1 | tr -d ' \n')" | b64url)"
}

JWT_SECRET=$(openssl rand -hex 32)
waha_key=$(openssl rand -hex 32)
redis_token=$(openssl rand -hex 32)
{
  echo "# Supabase"
  echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)"
  echo "JWT_SECRET=$JWT_SECRET"
  echo "ANON_KEY=$(jwt anon)"
  echo "SERVICE_ROLE_KEY=$(jwt service_role)"
  echo "DASHBOARD_PASSWORD=$(openssl rand -hex 24)"
  echo "# CRM (NEXT_PUBLIC_SUPABASE_ANON_KEY = ANON_KEY; SUPABASE_SERVICE_ROLE_KEY = SERVICE_ROLE_KEY)"
  echo "WAHA_API_KEY=$waha_key"
  echo "WAHA_API_KEY_SHA512=$(printf '%s' "$waha_key" | openssl dgst -sha512 -r | cut -d' ' -f1)"
  echo "WAHA_HMAC_SECRET=$(openssl rand -hex 32)"
  echo "UPSTASH_REDIS_REST_TOKEN=$redis_token"
  echo "SRH_TOKEN=$redis_token"
} > "$saida"
echo "Gravado em $saida (permissão 600). Copie para o EasyPanel e apague o arquivo."
