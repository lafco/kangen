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
  echo "==> submodule: vendor/kangen-rpg"
  git submodule update --init --recursive
fi

echo "==> cargo check (workspace)"
cargo check --workspace

echo "==> cargo test (núcleo)"
cargo test --workspace

echo "==> cargo test (vertical do RPG)"
cargo test --manifest-path vendor/kangen-rpg/Cargo.toml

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

echo "OK: núcleo + RPG + SPA verificados"
