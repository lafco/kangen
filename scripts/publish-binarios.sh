#!/usr/bin/env bash
#
# Publica os binários do kangen na própria instalação, para distribuir por link
# (ou pendrive) sem dar acesso ao repositório privado.
#
# Baixa os assets da release, confere o SHA-256 e deixa o diretório que o
# servidor serve em `/baixar`. O arquivo é lido a cada request: trocar a versão
# não exige reiniciar nada.
#
#   bash scripts/publish-binarios.sh              # última release publicada
#   TAG=v0.2.0 bash scripts/publish-binarios.sh   # release específica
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

# Mesmo padrão do install.sh: junto dos dados, não dentro do repo. O
# servidor serve esse diretório em /baixar.
DEST="${DOWNLOADS_DIR:-${XDG_DATA_HOME:-$HOME/.local/share}/kangen/downloads}"
REPO="${GITHUB_REPOSITORY:-lafco/kangen}"
TAG="${TAG:-}"

mkdir -p "$DEST"

# A release mais recente nem sempre é a do binário (a do Android também começa
# com "kangen"): a tag do app é a `v*` mais nova.
if [[ -z "$TAG" ]]; then
  TAG="$(gh release list -R "$REPO" --limit 40 --json tagName \
    -q '[.[] | select(.tagName | startswith("v"))][0].tagName')"
fi
if [[ -z "$TAG" ]]; then
  echo "nenhuma release v* publicada em $REPO" >&2
  exit 1
fi

echo "== baixando binários de $REPO $TAG =="
rm -f "$DEST"/kangen-*
gh release download "$TAG" -R "$REPO" --pattern 'kangen-*' --dir "$DEST" --clobber

echo "== checksums =="
( cd "$DEST" && sha256sum kangen-* > SHA256SUMS.txt && cat SHA256SUMS.txt )

# Uma cópia estável do binário desta máquina, para o link "linux-x86_64".
echo
echo "pronto: $DEST"
echo "o servidor serve em /baixar (DOWNLOADS_DIR=$DEST)"
