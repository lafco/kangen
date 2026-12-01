#!/usr/bin/env bash
#
# Build completo do kangen: SPA (frontend) + servidor (backend), numa tacada só.
#
# Uso:
#   scripts/build.sh            # build de desenvolvimento (cargo build)
#   scripts/build.sh --release  # build de produção (cargo build --release)
#   scripts/build.sh --release --embed  # SPA embutida no binário (o que a
#                                       # release publica e o `install.sh`
#                                       # instala em ~/.local/bin)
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

CARGO_FLAGS=()
EMBED=false
for arg in "$@"; do
  case "$arg" in
    --release|release) CARGO_FLAGS+=(--release) ;;
    --embed) EMBED=true ;;
    -h|--help)
      sed -n '2,14p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "argumento desconhecido: $arg" >&2
      exit 2
      ;;
  esac
done
if [[ "$EMBED" == true ]]; then
  CARGO_FLAGS+=(--features embed)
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
[[ " ${CARGO_FLAGS[*]:-} " == *" --release "* ]] && profile="release"
echo "OK: SPA em frontend/dist e binário em target/$profile/kangen-server"
