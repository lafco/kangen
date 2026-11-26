#!/usr/bin/env bash
#
# Build completo do kangen: SPA (frontend) + servidor (backend), numa tacada só.
#
# Uso:
#   scripts/build.sh            # build de desenvolvimento (cargo build)
#   scripts/build.sh --release  # build de produção (cargo build --release)
#
# O frontend precisa ser recompilado sempre que algo em `frontend/src` mudar:
# o backend apenas serve o que estiver em `frontend/dist`.
#
# Variáveis (via ambiente ou .env):
#   VITE_APP_TOKEN   token enviado pelo SPA (se vazio, usa APP_TOKEN do .env)
#   VITE_API_BASE    base da API (padrão: /api/v1)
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

# O Vite só enxerga variáveis com prefixo VITE_; espelha APP_TOKEN se preciso.
export VITE_APP_TOKEN="${VITE_APP_TOKEN:-${APP_TOKEN:-}}"

# O vertical do RPG vive no submodule vendor/kangen-rpg (repo próprio).
# Sem ele, o crate kangen-rpg e o pacote @kangen/rpg não existem.
if [[ -f .gitmodules ]]; then
  echo "==> submodules: git submodule update --init --recursive"
  git submodule update --init --recursive
fi

CARGO_FLAGS=()
if [[ "${1:-}" == "--release" || "${1:-}" == "release" ]]; then
  CARGO_FLAGS+=(--release)
fi

if [[ ! -d frontend/node_modules ]]; then
  echo "==> frontend: npm install (dependências ausentes)"
  npm --prefix frontend install
fi

echo "==> frontend: npm run build"
npm --prefix frontend run build

echo "==> backend: cargo build -p kangen-server ${CARGO_FLAGS[*]:-}"
cargo build -p kangen-server "${CARGO_FLAGS[@]}"

profile="debug"
[[ "${CARGO_FLAGS[*]:-}" == *release* ]] && profile="release"
echo "OK: SPA em frontend/dist e binário em target/$profile/kangen-server"
