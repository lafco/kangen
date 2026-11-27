#!/usr/bin/env bash
#
# Exercita a SPA do RPG no navegador (Chrome headless via CDP): cria sessão,
# encontro com monstro, NPC e combate; abre ficha, bestiário, magia e item;
# fotografa cada tela e falha se aparecer erro de console.
#
# Precisa de um Chrome/Chromium. No NixOS: `nix-shell -p chromium`.
#
#   bash scripts/ui-check.sh                       # banco temporário
#   CHROME=chromium bash scripts/ui-check.sh       # binário do Chrome
#   SAIDA=/tmp/kangen-ui bash scripts/ui-check.sh  # prefixo dos PNG
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

BIN="${BIN:-$ROOT/target/debug/kangen-server}"
[ -x "$BIN" ] || cargo build -p kangen-server

PORTA="${PORTA:-8797}"
CDP_PORT="${CDP_PORT:-9334}"
CHROME="${CHROME:-chromium}"
DIR="$(mktemp -d /tmp/kangen-ui-XXXXXX)"
export SAIDA="${SAIDA:-/tmp/kangen-ui}"
export CDP_PORT

limpar() {
  for pid in ${CHROME_PID:-} ${SERVER_PID:-}; do
    kill "$pid" 2>/dev/null || true
  done
  # O Chrome ainda escreve no perfil por um instante depois do SIGTERM.
  wait 2>/dev/null || true
  rm -rf "$DIR" 2>/dev/null || true
}
trap limpar EXIT

# KANGEN_MODE=hrpg roda o servidor só com o vertical de RPG (a SPA abre na Mesa).
export KANGEN_MODE="${KANGEN_MODE:-full}"
export MODO="$KANGEN_MODE"

echo "== servidor em http://127.0.0.1:$PORTA (modo $KANGEN_MODE) =="
KANGEN_NO_OPEN=1 BIND_ADDR="127.0.0.1:$PORTA" \
  DATABASE_URL="$DIR/kangen.db" MEDIA_DIR="$DIR/media" \
  "$BIN" >"$DIR/servidor.log" 2>&1 &
SERVER_PID=$!
for _ in $(seq 1 60); do
  curl -fsS "http://127.0.0.1:$PORTA/health" >/dev/null 2>&1 && break
  sleep 0.5
done

echo "== chrome headless (CDP $CDP_PORT) =="
"$CHROME" --headless=new --disable-gpu --no-sandbox --window-size=1440,900 \
  --remote-debugging-port="$CDP_PORT" --user-data-dir="$DIR/chrome" \
  about:blank >"$DIR/chrome.log" 2>&1 &
CHROME_PID=$!
for _ in $(seq 1 40); do
  curl -fsS "http://127.0.0.1:$CDP_PORT/json/version" >/dev/null 2>&1 && break
  sleep 0.5
done
if ! curl -fsS "http://127.0.0.1:$CDP_PORT/json/version" >/dev/null 2>&1; then
  echo "chrome não subiu; log:" >&2
  tail -20 "$DIR/chrome.log" >&2
  exit 1
fi

echo "== passos da SPA =="
node tools/ui-check.mjs "http://127.0.0.1:$PORTA/"

echo "== erros no log do servidor =="
if grep -q "ERROR" "$DIR/servidor.log"; then
  grep "ERROR" -A 2 "$DIR/servidor.log" | head -20
  exit 1
fi

echo "OK: SPA verificada (telas em $SAIDA-*.png)"
