#!/usr/bin/env bash
#
# Manutenção do banco do kangen: `VACUUM` no SQLite.
#
# Variáveis (via ambiente ou .env):
#   DATABASE_URL   caminho do arquivo .db (opcional)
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

DB="${DATABASE_URL:-${XDG_DATA_HOME:-$HOME/.local/share}/kangen/kangen.db}"
DB="${DB#sqlite:}"

if [[ ! -f "$DB" ]]; then
  echo "banco não encontrado: $DB" >&2
  exit 1
fi

echo "== VACUUM =="
# Reorganiza o arquivo e devolve espaço depois de muitos deletes.
sqlite3 "$DB" "VACUUM; PRAGMA optimize;"

echo "manutenção concluída"
