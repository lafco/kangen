#!/usr/bin/env bash
#
# Backup do banco do kangen com pg_dump (formato custom) e rotação.
#
# Variáveis (via ambiente ou .env):
#   DATABASE_URL     conexão do Postgres (obrigatória)
#   BACKUP_DIR       destino (padrão: <repo>/backups)
#   KEEP             quantos backups manter (padrão: 14)
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if [[ -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

: "${DATABASE_URL:?DATABASE_URL não definido (defina no .env)}"

BACKUP_DIR="${BACKUP_DIR:-$ROOT/backups}"
KEEP="${KEEP:-14}"

mkdir -p "$BACKUP_DIR"

stamp="$(date +%Y%m%d-%H%M%S)"
out="$BACKUP_DIR/kangen-$stamp.dump"

pg_dump --format=custom --no-owner --file="$out" "$DATABASE_URL"

size="$(du -h "$out" | cut -f1)"
echo "backup: $out ($size)"

# Rotação: mantém apenas os KEEP mais recentes.
if [[ "$KEEP" -gt 0 ]]; then
  ls -1t "$BACKUP_DIR"/kangen-*.dump 2>/dev/null \
    | tail -n "+$((KEEP + 1))" \
    | xargs -r rm -f
fi
