#!/usr/bin/env bash
#
# Manutenção do banco do kanb: VACUUM ANALYZE.
#
# Variáveis (via ambiente ou .env):
#   DATABASE_URL      conexão do Postgres (obrigatória)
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

echo "== VACUUM (ANALYZE) =="
# Só as nossas tabelas: evita avisos em catálogos compartilhados (não-superuser).
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c \
  "VACUUM (ANALYZE) projects, sections, tasks, labels, task_labels, comments, checklist_items;"

echo "manutenção concluída"
