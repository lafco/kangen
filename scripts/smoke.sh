#!/usr/bin/env bash
#
# Smoke test de ponta a ponta da API do kanb.
# Sobe o servidor (usando o .env), exercita os endpoints e derruba no fim.
#
# Uso: bash scripts/smoke.sh
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

BASE="${BASE:-http://127.0.0.1:8787}"
BIN="$ROOT/target/debug/kanb-server"
LOG="$(mktemp)"

if [[ ! -x "$BIN" ]]; then
  echo "binário não encontrado em $BIN; rode: cargo build -p kanb-server" >&2
  exit 1
fi

"$BIN" >"$LOG" 2>&1 &
SERVER_PID=$!
cleanup() {
  kill "$SERVER_PID" 2>/dev/null || true
  rm -f "$LOG"
}
trap cleanup EXIT

# Espera o servidor responder no /health.
for _ in $(seq 1 50); do
  curl -sf "$BASE/health" >/dev/null 2>&1 && break
  sleep 0.2
done
if ! curl -sf "$BASE/health" >/dev/null 2>&1; then
  echo "servidor não subiu. log:" >&2
  cat "$LOG" >&2
  exit 1
fi

api() { curl -sf -H 'content-type: application/json' "$@"; }
status() { curl -s -o /tmp/kanb_smoke_body.json -w '%{http_code}' -H 'content-type: application/json' "$@"; }

echo "== health =="
curl -s "$BASE/health" | jq -c .

echo "== cria projeto =="
PROJECT="$(api -X POST "$BASE/api/v1/projects" -d '{"name":"Projeto teste","description":"smoke"}')"
PID="$(jq -r .id <<<"$PROJECT")"
jq -c '{id,name,position}' <<<"$PROJECT"

echo "== cria seções =="
S1="$(api -X POST "$BASE/api/v1/projects/$PID/sections" -d '{"name":"A fazer"}' | jq -r .id)"
S2="$(api -X POST "$BASE/api/v1/projects/$PID/sections" -d '{"name":"Fazendo"}' | jq -r .id)"
echo "sections: $S1 $S2"

echo "== cria tarefas =="
T1="$(api -X POST "$BASE/api/v1/projects/$PID/tasks" -d "{\"title\":\"Tarefa 1\",\"section_id\":\"$S1\"}" | jq -r .id)"
T2="$(api -X POST "$BASE/api/v1/projects/$PID/tasks" -d "{\"title\":\"Tarefa 2\",\"section_id\":\"$S1\"}" | jq -r .id)"
T3="$(api -X POST "$BASE/api/v1/projects/$PID/tasks" -d "{\"title\":\"Tarefa 3\",\"section_id\":\"$S2\"}" | jq -r .id)"
echo "tasks: $T1 $T2 $T3"

echo "== lista tarefas (ordem por seção e posição) =="
api "$BASE/api/v1/projects/$PID/tasks" | jq -c '.[] | {title, position}'

echo "== move 'Tarefa 2' para 'Fazendo' como primeira =="
MIN="$(api "$BASE/api/v1/projects/$PID/tasks" | jq --arg s "$S2" '[.[] | select(.section_id==$s) | .position] | min')"
NEWPOS="$(jq -n --argjson m "$MIN" '$m - 1')"
api -X PATCH "$BASE/api/v1/tasks/$T2" -d "{\"section_id\":\"$S2\",\"position\":$NEWPOS}" | jq -c '{title,position}'
api "$BASE/api/v1/projects/$PID/tasks" | jq -c '.[] | {title}'

echo "== conclui 'Tarefa 1' =="
api -X PATCH "$BASE/api/v1/tasks/$T1" -d '{"completed":true}' | jq -c '{title,completed}'

echo "== cria subtarefa de 'Tarefa 3' =="
api -X POST "$BASE/api/v1/projects/$PID/tasks" -d "{\"title\":\"Sub 3\",\"section_id\":\"$S2\",\"parent_id\":\"$T3\"}" | jq -c '{title,parent_id}'

echo "== define due_date e depois limpa (null) =="
api -X PATCH "$BASE/api/v1/tasks/$T3" -d '{"due_date":"2026-12-31"}' | jq -c '{title,due_date}'
api -X PATCH "$BASE/api/v1/tasks/$T3" -d '{"due_date":null}' | jq -c '{title,due_date}'

echo "== renomeia e arquiva o projeto =="
api -X PATCH "$BASE/api/v1/projects/$PID" -d '{"name":"Projeto renomeado"}' | jq -c '{name,archived}'
api -X PATCH "$BASE/api/v1/projects/$PID" -d '{"archived":true}' >/dev/null
echo "ativos após arquivar: $(api "$BASE/api/v1/projects" | jq -c '[.[].name]')"
api -X PATCH "$BASE/api/v1/projects/$PID" -d '{"archived":false}' >/dev/null

echo "== erro esperado: seção de outro projeto (400) =="
OPID="$(api -X POST "$BASE/api/v1/projects" -d '{"name":"Outro"}' | jq -r .id)"
OSEC="$(api -X POST "$BASE/api/v1/projects/$OPID/sections" -d '{"name":"X"}' | jq -r .id)"
CODE="$(status -X POST "$BASE/api/v1/projects/$PID/tasks" -d "{\"title\":\"ruim\",\"section_id\":\"$OSEC\"}")"
echo "status=$CODE body=$(jq -c . /tmp/kanb_smoke_body.json)"

echo "== erro esperado: tarefa inexistente (404) =="
CODE="$(status "$BASE/api/v1/tasks/00000000-0000-0000-0000-000000000000")"
echo "status=$CODE body=$(jq -c . /tmp/kanb_smoke_body.json)"

echo "== remove seção S1 (tarefas ficam sem seção) =="
echo "delete seção: $(status -X DELETE "$BASE/api/v1/sections/$S1")"
api "$BASE/api/v1/projects/$PID/tasks" | jq -c '.[] | {title, section_id}'

echo "== FASE 4: etiquetas =="
L1="$(api -X POST "$BASE/api/v1/projects/$PID/labels" -d '{"name":"bug","color":"#ff5c5c"}' | jq -r .id)"
L2="$(api -X POST "$BASE/api/v1/projects/$PID/labels" -d '{"name":"melhoria"}' | jq -r .id)"
api "$BASE/api/v1/projects/$PID/labels" | jq -c '.[] | {name,color}'

echo "== aplica etiquetas na 'Tarefa 3' e filtra =="
status -X PUT "$BASE/api/v1/tasks/$T3/labels/$L1" >/dev/null
api -X PUT "$BASE/api/v1/tasks/$T3/labels/$L2" >/dev/null
api "$BASE/api/v1/projects/$PID/task-labels" | jq -c --arg t "$T3" '[.[] | select(.task_id==$t) | .label_id]'
api "$BASE/api/v1/projects/$PID/tasks?label_id=$L1" | jq -c '[.[].title]'

echo "== comentários na 'Tarefa 3' =="
C1="$(api -X POST "$BASE/api/v1/tasks/$T3/comments" -d '{"body":"primeiro comentário"}' | jq -r .id)"
api -X POST "$BASE/api/v1/tasks/$T3/comments" -d '{"body":"segundo comentário"}' >/dev/null
api "$BASE/api/v1/tasks/$T3/comments" | jq -c '[.[].body]'
echo "delete comentário: $(status -X DELETE "$BASE/api/v1/comments/$C1")"
api "$BASE/api/v1/tasks/$T3/comments" | jq -c '[.[].body]'

echo "== checklist na 'Tarefa 3' =="
api -X POST "$BASE/api/v1/tasks/$T3/checklist" -d '{"content":"passo 1"}' >/dev/null
CI="$(api -X POST "$BASE/api/v1/tasks/$T3/checklist" -d '{"content":"passo 2"}' | jq -r .id)"
api -X PATCH "$BASE/api/v1/checklist/$CI" -d '{"done":true}' | jq -c '{content,done}'
api "$BASE/api/v1/tasks/$T3/checklist" | jq -c '.[] | {content,done,position}'

echo "== busca e filtros =="
api "$BASE/api/v1/projects/$PID/tasks?q=Tarefa" | jq -c '[.[].title]'
api "$BASE/api/v1/projects/$PID/tasks?q=inexistente" | jq -c '[.[].title]'
api "$BASE/api/v1/projects/$PID/tasks?completed=true" | jq -c '[.[].title]'
api "$BASE/api/v1/projects/$PID/tasks?priority=0" | jq -c 'length'

echo "== histórico da 'Tarefa 3' =="
api "$BASE/api/v1/tasks/$T3/activities" | jq -c '.[] | {kind,detail}'

echo "== FASE 6: recorrência =="
RID="$(api -X POST "$BASE/api/v1/projects/$PID/tasks" -d '{"title":"Semanal","due_date":"2026-01-05","recurrence_freq":"weekly"}' | jq -r .id)"
api "$BASE/api/v1/tasks/$RID" | jq -c '{title,due_date,recurrence_freq,recurrence_interval,completed}'
echo "concluir avança 7 dias e mantém aberta:"
api -X PATCH "$BASE/api/v1/tasks/$RID" -d '{"completed":true}' | jq -c '{due_date,completed}'
echo "concluir de novo avança mais 7 dias:"
api -X PATCH "$BASE/api/v1/tasks/$RID" -d '{"completed":true}' | jq -c '{due_date,completed}'

echo "mensal a cada 2 meses (10/01 -> 10/03):"
MID="$(api -X POST "$BASE/api/v1/projects/$PID/tasks" -d '{"title":"Bimestral","due_date":"2026-01-10","recurrence_freq":"monthly","recurrence_interval":2}' | jq -r .id)"
api -X PATCH "$BASE/api/v1/tasks/$MID" -d '{"completed":true}' | jq -c '{due_date,completed}'

echo "mensal em 31/01 (limita a 28/02):"
EID="$(api -X POST "$BASE/api/v1/projects/$PID/tasks" -d '{"title":"Fim de mês","due_date":"2026-01-31","recurrence_freq":"monthly"}' | jq -r .id)"
api -X PATCH "$BASE/api/v1/tasks/$EID" -d '{"completed":true}' | jq -c '{due_date,completed}'

echo "frequência inválida (espera 400): status=$(status -X POST "$BASE/api/v1/projects/$PID/tasks" -d '{"title":"x","recurrence_freq":"hourly"}')"

echo "histórico da tarefa semanal:"
api "$BASE/api/v1/tasks/$RID/activities" | jq -c '.[] | {kind,detail}'

echo "== limpeza =="
echo "delete projeto: $(status -X DELETE "$BASE/api/v1/projects/$PID")"
echo "delete outro:   $(status -X DELETE "$BASE/api/v1/projects/$OPID")"

echo "OK"
