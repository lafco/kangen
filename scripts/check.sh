#!/usr/bin/env bash
#
# Verificação completa do kangen: núcleo + vertical do RPG + SPA.
#
# Roda o que o CI roda, na mesma ordem: submodule, cargo, svelte-check,
# vitest e build. Serve para conferir localmente antes de push/PR.
#
# Uso: bash scripts/check.sh
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if [[ -f .gitmodules ]]; then
  echo "==> submodule: vendor/hrpg"
  git submodule update --init --recursive
fi

echo "==> cargo check (workspace)"
cargo check --workspace

echo "==> cargo test (núcleo)"
cargo test --workspace

echo "==> cargo test (vertical do RPG)"
cargo test --manifest-path vendor/hrpg/Cargo.toml

if [[ ! -d frontend/node_modules ]]; then
  echo "==> frontend: npm ci"
  npm --prefix frontend ci
fi

echo "==> frontend: svelte-check"
npm --prefix frontend run check

echo "==> frontend: vitest"
npm --prefix frontend test

echo "==> frontend: build"
npm --prefix frontend run build

# A SPA embutida (feature `embed`) só compila depois do build do front.
echo "==> cargo check (binário único, SPA embutida)"
cargo check -p kangen-server --features embed

# Banco descartável, do schema ao fluxo completo do RPG. O `scripts/ui-check.sh`
# cobre a SPA no navegador e fica de fora: depende de um Chrome.
echo "==> fluxo do RPG (banco temporário)"
bash scripts/rpg-smoke.sh

echo "OK: núcleo + RPG + SPA verificados"
