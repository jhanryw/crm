#!/usr/bin/env bash
# Impressão do que entra numa imagem: se ela não mudou desde um build anterior,
# o workflow qarvon-images só repõe as tags, sem reconstruir.
# Uso: scripts/qarvon-hash-da-imagem.sh app|worker|scheduler
# Só conta arquivo versionado. As exclusões são um SUBCONJUNTO do .dockerignore
# (mais .github e READMEs): excluir de menos apenas reconstrói à toa.
set -euo pipefail
cd "$(dirname "$0")/.."

case "${1:-}" in
  scheduler) caminhos=(Dockerfile.scheduler docker/scheduler .dockerignore) ;;
  app | worker)
    caminhos=(.
      ':(exclude)tests' ':(exclude)docs' ':(exclude)tasks' ':(exclude)evidence'
      ':(exclude)deploy' ':(exclude).github' ':(exclude).claude' ':(exclude).agents'
      ':(exclude).codex' ':(exclude).cursor' ':(exclude).specs' ':(exclude).changes'
      ':(exclude,glob)docker-compose*.yml' ':(exclude,glob)README*.md'
      ':(exclude)CHANGELOG.md') ;;
  *) echo "uso: $0 app|worker|scheduler" >&2; exit 2 ;;
esac

git ls-files -s -- "${caminhos[@]}" | { sha256sum 2>/dev/null || shasum -a 256; } | cut -c1-32
