#!/usr/bin/env bash
#
# Lançador do app desktop (Tauri).
#
# Garante que o backend esteja no ar e abre a janela apontando para o SPA.
# Usado pelo atalho `deploy/dev.lafco.kangen.desktop`.
#
# Uso:
#   scripts/kangen-desktop.sh
#   KANGEN_URL=https://daily.taildfed10.ts.net scripts/kangen-desktop.sh
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BIN="$ROOT/frontend/src-tauri/target/debug/kangen-desktop"

if [[ ! -x "$BIN" ]]; then
  echo "binário não encontrado: $BIN" >&2
  echo "compile com:" >&2
  echo "  nix-shell --run 'cargo build --manifest-path frontend/src-tauri/Cargo.toml'" >&2
  exit 1
fi

# Sobe o backend se o serviço de usuário existir e estiver parado.
if command -v systemctl >/dev/null 2>&1 \
   && systemctl --user cat kangen-server.service >/dev/null 2>&1; then
  systemctl --user start kangen-server >/dev/null 2>&1 || true
fi

export KANGEN_URL="${KANGEN_URL:-http://127.0.0.1:8787}"
exec "$BIN"
