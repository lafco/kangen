#!/usr/bin/env bash
#
# Smoke test focado na API de canvas (mapa mental). Sobe o servidor, exercita os
# endpoints de canvas e derruba no fim. Não faz parte do build.
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

BASE="${BASE:-http://127.0.0.1:8799}"
export BIND_ADDR="127.0.0.1:8799"
export KANGEN_NO_OPEN=1
BIN="$ROOT/target/debug/kangen-server"
LOG="$(mktemp)"

# Banco, imagens e backup descartáveis: o smoke jamais toca no diretório de
# dados real (o servidor escreve o banco e faz backup no boot).
DIR="$(mktemp -d /tmp/kangen-canvas-XXXXXX)"
export DATABASE_URL="$DIR/kangen.db" MEDIA_DIR="$DIR/media" KANGEN_NO_BACKUP=1

"$BIN" >"$LOG" 2>&1 &
SERVER_PID=$!
cleanup() {
  kill "$SERVER_PID" 2>/dev/null || true
  rm -f "$LOG"
  rm -rf "$DIR"
}
trap cleanup EXIT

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
status() { curl -s -o /tmp/kangen_canvas_body.json -w '%{http_code}' -H 'content-type: application/json' "$@"; }

PID="$(api -X POST "$BASE/api/v1/projects" -d '{"name":"Canvas smoke"}' | jq -r .id)"
T1="$(api -X POST "$BASE/api/v1/projects/$PID/tasks" -d '{"title":"Raiz"}' | jq -r .id)"
T2="$(api -X POST "$BASE/api/v1/projects/$PID/tasks" -d '{"title":"Ramo"}' | jq -r .id)"
echo "projeto=$PID tasks=$T1,$T2"

echo "== cria canvas =="
CANVAS="$(api -X POST "$BASE/api/v1/canvases" -d '{"name":"Mapa teste"}')"
CID="$(jq -r .id <<<"$CANVAS")"
jq -c '{id,name,position}' <<<"$CANVAS"

echo "== lista canvas =="
api "$BASE/api/v1/canvases" | jq -c '[.[].name]'

echo "== cria nós (card + nota) =="
N1="$(api -X POST "$BASE/api/v1/canvases/$CID/nodes" -d "{\"kind\":\"card\",\"task_id\":\"$T1\",\"x\":100,\"y\":80}" | jq -r .id)"
N2="$(api -X POST "$BASE/api/v1/canvases/$CID/nodes" -d "{\"kind\":\"card\",\"task_id\":\"$T2\",\"x\":420,\"y\":80}" | jq -r .id)"
N3="$(api -X POST "$BASE/api/v1/canvases/$CID/nodes" -d '{"kind":"note","text":"ideia central","x":100,"y":260}' | jq -r .id)"
echo "nós: $N1 $N2 $N3"

echo "== validações de nó (espera 400/404) =="
echo "card sem task:      status=$(status -X POST "$BASE/api/v1/canvases/$CID/nodes" -d '{"kind":"card"}')"
echo "nota com task:      status=$(status -X POST "$BASE/api/v1/canvases/$CID/nodes" -d "{\"kind\":\"note\",\"task_id\":\"$T1\"}")"
echo "kind inválido:      status=$(status -X POST "$BASE/api/v1/canvases/$CID/nodes" -d '{"kind":"quadro"}')"
echo "canvas inexistente: status=$(status -X POST "$BASE/api/v1/canvases/00000000-0000-0000-0000-000000000000/nodes" -d '{"kind":"note"}')"

echo "== move/texto/cor do nó =="
api -X PATCH "$BASE/api/v1/canvas-nodes/$N1" -d '{"x":160,"y":120}' | jq -c '{x,y}'
api -X PATCH "$BASE/api/v1/canvas-nodes/$N3" -d '{"text":"ideia revisada","color":"#ffcc66"}' | jq -c '{text,color}'

echo "== conexões =="
E1="$(api -X POST "$BASE/api/v1/canvases/$CID/edges" -d "{\"from_node_id\":\"$N1\",\"to_node_id\":\"$N2\",\"label\":\"leva a\"}" | jq -r .id)"
echo "edge: $E1"
echo "duplicada é idempotente (mesmo id): $(api -X POST "$BASE/api/v1/canvases/$CID/edges" -d "{\"from_node_id\":\"$N1\",\"to_node_id\":\"$N2\"}" | jq -r .id)"
echo "nó para si mesmo (espera 400): status=$(status -X POST "$BASE/api/v1/canvases/$CID/edges" -d "{\"from_node_id\":\"$N1\",\"to_node_id\":\"$N1\"}")"
echo "nó de outra origem (espera 400): status=$(status -X POST "$BASE/api/v1/canvases/$CID/edges" -d "{\"from_node_id\":\"99999999-0000-0000-0000-000000000000\",\"to_node_id\":\"$N2\"}")"

echo "== traços (lápis) =="
S1="$(api -X POST "$BASE/api/v1/canvases/$CID/strokes" -d '{"points":[0,0,10,10,20,5],"color":"#4f8cff","width":3}' | jq -r .id)"
echo "stroke: $S1"
echo "points ímpar (espera 400): status=$(status -X POST "$BASE/api/v1/canvases/$CID/strokes" -d '{"points":[0,0,10]}')"
echo "width inválida (espera 400): status=$(status -X POST "$BASE/api/v1/canvases/$CID/strokes" -d '{"points":[0,0,10,10],"width":0}')"

echo "== graph =="
api "$BASE/api/v1/canvases/$CID/graph" | jq -c '{nodes: [.nodes[].kind], edges: [.edges[].label], strokes: (.strokes|length)}'

echo "== remove traço =="
echo "delete traço: $(status -X DELETE "$BASE/api/v1/canvas-strokes/$S1")"

echo "== remove nó N2 (cascata na conexão) =="
echo "delete nó: $(status -X DELETE "$BASE/api/v1/canvas-nodes/$N2")"
api "$BASE/api/v1/canvases/$CID/graph" | jq -c '{"nos": (.nodes|length), "conexoes": (.edges|length)}'

echo "== renomeia e remove canvas =="
api -X PATCH "$BASE/api/v1/canvases/$CID" -d '{"name":"Mapa renomeado"}' | jq -c '{name}'
echo "delete canvas: $(status -X DELETE "$BASE/api/v1/canvases/$CID")"
echo "canvas restantes: $(api "$BASE/api/v1/canvases" | jq -c 'length')"

echo "== remove projeto (cascata) =="
echo "delete projeto: $(status -X DELETE "$BASE/api/v1/projects/$PID")"

echo "OK"
