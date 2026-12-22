#!/usr/bin/env bash
#
# Smoke test de ponta a ponta da API do kangen.
# Sobe o servidor (usando o .env), exercita os endpoints e derruba no fim.
#
# Uso: bash scripts/smoke.sh
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

BASE_PORT="${PORTA:-$(( 20000 + RANDOM % 20000 ))}"
BASE="${BASE:-http://127.0.0.1:$BASE_PORT}"
# Porta própria e servidor sem abrir navegador: o smoke não pode disputar a 8787
# com o serviço instalado (nem testar contra ele por engano).
export BIND_ADDR="${BIND_ADDR:-127.0.0.1:$BASE_PORT}"
export KANGEN_NO_OPEN=1
BIN="$ROOT/target/debug/kangen-server"
LOG="$(mktemp)"

# Por padrão o smoke roda contra um banco SQLite temporário, nunca contra o
# banco de verdade. Passe `DATABASE_URL` para usar outro arquivo.
if [[ -z "${DATABASE_URL:-}" ]]; then
  export DATABASE_URL="$(mktemp -u /tmp/kangen-smoke-XXXXXX.db)"
  SMOKE_DB="$DATABASE_URL"
fi

# Banco e backup descartáveis: o smoke não pode escrever no diretório de dados
# real do usuário (o servidor faz backup no boot).
export KANGEN_NO_BACKUP=1

if [[ ! -x "$BIN" ]]; then
  echo "binário não encontrado em $BIN; rode: cargo build -p kangen-server" >&2
  exit 1
fi

"$BIN" >"$LOG" 2>&1 &
SERVER_PID=$!
cleanup() {
  kill "$SERVER_PID" 2>/dev/null || true
  rm -f "$LOG"
  if [[ -n "${SMOKE_DB:-}" ]]; then
    rm -f "$SMOKE_DB" "$SMOKE_DB-wal" "$SMOKE_DB-shm"
  fi
}
trap cleanup EXIT

# Espera o servidor responder no /health.
for _ in $(seq 1 50); do
  curl -sf "$BASE/health" >/dev/null 2>&1 && break
  # Bind falhou (porta ocupada): o binário sai com zero de propósito, então
  # checar o PID é o que distingue "subiu" de "testou outro servidor".
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    echo "servidor saiu na subida (porta $BASE_PORT ocupada?)" >&2
    cat "$LOG" >&2
    exit 1
  fi
  sleep 0.2
done
if ! curl -sf "$BASE/health" >/dev/null 2>&1; then
  echo "servidor não subiu. log:" >&2
  cat "$LOG" >&2
  exit 1
fi

api() { curl -sf -H 'content-type: application/json' "$@"; }
status() { curl -s -o /tmp/kangen_smoke_body.json -w '%{http_code}' -H 'content-type: application/json' "$@"; }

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
echo "status=$CODE body=$(jq -c . /tmp/kangen_smoke_body.json)"

echo "== erro esperado: tarefa inexistente (404) =="
CODE="$(status "$BASE/api/v1/tasks/00000000-0000-0000-0000-000000000000")"
echo "status=$CODE body=$(jq -c . /tmp/kangen_smoke_body.json)"

echo "== remove seção S1 (tarefas ficam sem seção) =="
echo "delete seção: $(status -X DELETE "$BASE/api/v1/sections/$S1")"
api "$BASE/api/v1/projects/$PID/tasks" | jq -c '.[] | {title, section_id}'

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
echo "progresso do checklist no projeto (para os cards):"
api "$BASE/api/v1/projects/$PID/checklist-items" | jq -c '.[] | {task_id,content,done}'

echo "== busca e filtros =="
api "$BASE/api/v1/projects/$PID/tasks?q=Tarefa" | jq -c '[.[].title]'
api "$BASE/api/v1/projects/$PID/tasks?q=inexistente" | jq -c '[.[].title]'
api "$BASE/api/v1/projects/$PID/tasks?completed=true" | jq -c '[.[].title]'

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

echo "== vínculos de nota =="
JEID="$(api -X POST "$BASE/api/v1/journal" -d '{"kind":"note","title":"Nota do smoke","content":"nota"}' | jq -r .id)"
api -X POST "$BASE/api/v1/journal/$JEID/links" -d "{\"task_id\":\"$T1\"}" | jq -c '{task_title}'
echo "mesmo vínculo de novo (idempotente):"
api -X POST "$BASE/api/v1/journal/$JEID/links" -d "{\"task_id\":\"$T1\"}" | jq -c '{task_title}'
echo "alvo que saiu do produto (espera 400): status=$(status -X POST "$BASE/api/v1/journal/$JEID/links" -d '{"monster_id":"00000000-0000-0000-0000-000000000000"}')"

echo "== feed ICS da Agenda =="
curl -s "$BASE/agenda.ics?profile=all" > /tmp/kangen_smoke_ics.txt
echo "eventos no feed (profile=all): $(grep -c 'BEGIN:VEVENT' /tmp/kangen_smoke_ics.txt)"
grep -q 'SUMMARY:Semanal' /tmp/kangen_smoke_ics.txt && echo "contém a tarefa recorrente 'Semanal'"
echo "perfil inválido: status=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/agenda.ics?profile=xyz")"
rm -f /tmp/kangen_smoke_ics.txt

echo "== bundle de sincronização do celular =="
BUNDLE="$(api "$BASE/api/v1/sync/bundle")"
echo "schema_version=$(jq -r .schema_version <<<"$BUNDLE") server_time=$(jq -r .server_time <<<"$BUNDLE")"
jq -c '{projetos:(.projects|length),tarefas:(.tasks|length),checklist:(.checklist_items|length),plantas:(.plantas|length),fases:(.planta_fases|length)}' <<<"$BUNDLE"
echo "tamanho: sem gzip=$(curl -s -o /dev/null -w '%{size_download}' "$BASE/api/v1/sync/bundle") bytes, com gzip=$(curl -s -H 'accept-encoding: gzip' -o /dev/null -w '%{size_download}' "$BASE/api/v1/sync/bundle") bytes"

# Escrita offline: o celular gera o uuid e reenvia o mesmo create quando a
# rede volta. O servidor devolve a linha existente (200) em vez de duplicar.
echo "== create com id do cliente (idempotente) =="
CID="11111111-2222-3333-4444-555555555555"
api -X POST "$BASE/api/v1/projects/$PID/tasks" \
  -d "{\"id\":\"$CID\",\"title\":\"Card offline\",\"due_date\":\"2026-03-01\"}" | jq -c '{id,title,due_date}'
CODE="$(status -X POST "$BASE/api/v1/projects/$PID/tasks" \
  -d "{\"id\":\"$CID\",\"title\":\"Card offline\",\"due_date\":\"2026-03-01\"}")"
echo "reenvio: status=$CODE id=$(jq -r .id /tmp/kangen_smoke_body.json)"
echo "linhas com esse id: $(api "$BASE/api/v1/projects/$PID/tasks" | jq --arg id "$CID" '[.[] | select(.id==$id)] | length')"
echo "mesmo id em outro projeto (espera 409): status=$(status -X POST "$BASE/api/v1/projects/$OPID/tasks" -d "{\"id\":\"$CID\",\"title\":\"colisão\"}")"

# Fase 3 do offline: as criações do celular que também mandam id do cliente.
echo "== create com id: checklist e planta =="
CHID="22222222-3333-4444-5555-666666666666"
api -X POST "$BASE/api/v1/tasks/$T3/checklist" -d "{\"id\":\"$CHID\",\"content\":\"offline\"}" | jq -c '{id,content}'
CODE="$(status -X POST "$BASE/api/v1/tasks/$T3/checklist" -d "{\"id\":\"$CHID\",\"content\":\"offline\"}")"
echo "reenvio do checklist: status=$CODE itens com esse id=$(api "$BASE/api/v1/tasks/$T3/checklist" | jq --arg id "$CHID" '[.[] | select(.id==$id)] | length')"

PLID="33333333-4444-5555-6666-777777777777"
api -X POST "$BASE/api/v1/plantas" -d "{\"id\":\"$PLID\",\"name\":\"Alface offline\"}" | jq -c '{id,name}'
CODE="$(status -X POST "$BASE/api/v1/plantas" -d "{\"id\":\"$PLID\",\"name\":\"Alface offline\"}")"
echo "reenvio da planta: status=$CODE plantas=$(api "$BASE/api/v1/plantas" | jq --arg id "$PLID" '[.[] | select(.id==$id)] | length') fases=$(api "$BASE/api/v1/plantas/$PLID/fases" | jq 'length')"

# A fila pode reenviar um DELETE cujo efeito já aconteceu. O servidor responde
# 404 na segunda vez e o `request` do client trata isso como sucesso.
echo "== DELETE repetido (fila reenviando) =="
echo "primeiro: $(status -X DELETE "$BASE/api/v1/tasks/$CID")"
echo "segundo:  $(status -X DELETE "$BASE/api/v1/tasks/$CID") — o client trata 404 como sucesso"

echo "== limpeza =="
echo "delete projeto: $(status -X DELETE "$BASE/api/v1/projects/$PID")"
echo "delete outro:   $(status -X DELETE "$BASE/api/v1/projects/$OPID")"

echo "OK"
