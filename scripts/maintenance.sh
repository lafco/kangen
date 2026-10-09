#!/usr/bin/env bash
#
# Manutenção do banco do kanb: VACUUM ANALYZE e poda de histórico antigo.
#
# Variáveis (via ambiente ou .env):
#   DATABASE_URL      conexão do Postgres (obrigatória)
#   RETENTION_DAYS    poda `activities` mais antigas que N dias (padrão: 180; 0 = não poda)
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

RETENTION_DAYS="${RETENTION_DAYS:-180}"

echo "== VACUUM (ANALYZE) =="
# Só as nossas tabelas: evita avisos em catálogos compartilhados (não-superuser).
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c \
  "VACUUM (ANALYZE) projects, sections, tasks, labels, task_labels, comments, checklist_items, activities;"

if [[ "$RETENTION_DAYS" -gt 0 ]]; then
  echo "== poda de atividades com mais de ${RETENTION_DAYS} dias =="
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c \
    "DELETE FROM activities WHERE created_at < now() - interval '${RETENTION_DAYS} days';"
fi

echo "manutenção concluída"
