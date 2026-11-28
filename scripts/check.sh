#!/usr/bin/env bash
#
# Verificação completa do kangen: crates + SPA.
#
# Roda o que o CI roda, na mesma ordem: cargo, svelte-check, vitest, build e o
# smoke da API. Serve para conferir localmente antes de push/PR.
#
# Uso: bash scripts/check.sh
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

echo "==> cargo check (workspace)"
cargo check --workspace

echo "==> cargo test (núcleo)"
cargo test --workspace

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

# A SPA embutida (feature `embed`) só compila depois do build do front. O
# `build` (não `check`) é o que deixa o binário para o smoke abaixo.
echo "==> cargo build (binário único, SPA embutida)"
cargo build -p kangen-server --features embed

# Banco descartável, da criação do projeto ao feed ICS.
echo "==> smoke da API (banco temporário)"
bash scripts/smoke.sh

echo "OK: crates + SPA verificados"
