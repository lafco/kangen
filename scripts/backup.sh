#!/usr/bin/env bash
#
# Backup do banco SQLite do kangen, com rotação.
#
# Variáveis (via ambiente ou .env):
#   DATABASE_URL   caminho do arquivo .db (ou o diretório de dados)
#   BACKUP_DIR     destino (padrão: <repo>/backups)
#   KEEP           quantos backups manter (padrão: 14)
#
# O banco roda em WAL, então copiar o arquivo com o servidor no ar pode pegar
# um estado parcial: o backup usa `VACUUM INTO`, que é uma cópia consistente
# feita pelo próprio SQLite.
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

# Sem DATABASE_URL o app usa o banco do usuário (mesma regra do servidor).
DB="${DATABASE_URL:-${XDG_DATA_HOME:-$HOME/.local/share}/kangen/kangen.db}"
DB="${DB#sqlite:}"

if [[ ! -f "$DB" ]]; then
  echo "banco não encontrado: $DB" >&2
  exit 1
fi

BACKUP_DIR="${BACKUP_DIR:-$ROOT/backups}"
KEEP="${KEEP:-14}"

mkdir -p "$BACKUP_DIR"

stamp="$(date +%Y%m%d-%H%M%S)"
out="$BACKUP_DIR/kangen-$stamp.db"

sqlite3 "$DB" "VACUUM INTO '$out'"

size="$(du -h "$out" | cut -f1)"
echo "backup: $out ($size)"

# Rotação: mantém apenas os KEEP mais recentes.
if [[ "$KEEP" -gt 0 ]]; then
  ls -1t "$BACKUP_DIR"/kangen-*.db 2>/dev/null \
    | tail -n "+$((KEEP + 1))" \
    | xargs -r rm -f
fi
