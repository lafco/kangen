#!/usr/bin/env bash
#
# Smoke test do vertical de RPG (hrpg) de ponta a ponta.
#
# Sobe o servidor num banco SQLite temporário (o catálogo embutido entra na
# primeira execução), roda `tools/rpg-flow.py` contra ele e derruba. Nunca
# toca no banco real: sem DATABASE_URL, o arquivo vai para o mktemp.
#
#   bash scripts/rpg-smoke.sh            # build debug
#   BINHA=release bash scripts/rpg-smoke.sh
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

BIN="${BIN:-$ROOT/target/debug/kangen-server}"
[ -x "$BIN" ] || cargo build -p kangen-server

PORTA="${PORTA:-8796}"
BASE="http://127.0.0.1:$PORTA"
DIR="$(mktemp -d /tmp/kangen-rpg-XXXXXX)"

cleanup() {
  if [ -n "${PID:-}" ] && kill -0 "$PID" 2>/dev/null; then
    kill "$PID" 2>/dev/null || true
    wait "$PID" 2>/dev/null || true
  fi
  rm -rf "$DIR"
}
trap cleanup EXIT

echo "== subir servidor em $BASE (banco $DIR/kangen.db) =="
KANGEN_NO_OPEN=1 BIND_ADDR="127.0.0.1:$PORTA" \
  DATABASE_URL="$DIR/kangen.db" MEDIA_DIR="$DIR/media" \
  "$BIN" >"$DIR/servidor.log" 2>&1 &
PID=$!

for _ in $(seq 1 60); do
  if curl -fsS "$BASE/health" >/dev/null 2>&1; then break; fi
  sleep 0.5
done
if ! curl -fsS "$BASE/health" >/dev/null 2>&1; then
  echo "servidor não subiu; log:" >&2
  tail -20 "$DIR/servidor.log" >&2
  exit 1
fi

echo "== fluxo do RPG =="
python3 tools/rpg-flow.py --base "$BASE"

echo "== erros no log do servidor =="
if grep -q "ERROR" "$DIR/servidor.log"; then
  grep "ERROR" -A 2 "$DIR/servidor.log" | head -20
  exit 1
fi

echo "OK: vertical de RPG verificado"
