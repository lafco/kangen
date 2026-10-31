#!/usr/bin/env bash
# Publica o APK release mais recente no local servido pelo kangen-server.
#
# O servidor serve o arquivo em /kangen-android.apk (configurado por APK_FILE
# no .env) e o QR code do README aponta para
#   https://daily.taildfed10.ts.net/kangen-android.apk
# então depois de rodar este script, escanear o QR no celular (com Tailscale
# ligado) instala a versão nova.
#
# Sem APK buildado localmente? Rode antes (na pasta frontend/):
#   KANGEN_URL=https://daily.taildfed10.ts.net npx tauri android build --apk
# ou baixe o APK da release privada no GitHub (precisa de login):
#   gh release download android-latest --repo lafco/kangen --pattern 'kangen-android.apk'
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APK_DIR="$REPO_ROOT/frontend/src-tauri/gen/android/app/build/outputs/apk"

APK="$(find "$APK_DIR" -name '*universal-release.apk' 2>/dev/null | head -n 1)"
if [ -z "$APK" ]; then
  # Fallback: qualquer APK assinado (o sem assinatura tem "-unsigned" no nome).
  APK="$(find "$APK_DIR" -name '*.apk' ! -name '*unsigned*' 2>/dev/null | head -n 1)"
fi
if [ -z "$APK" ]; then
  echo "Nenhum APK assinado em $APK_DIR — rode o build antes." >&2
  exit 1
fi

# Mesmo caminho configurado em APK_FILE no .env do servidor.
DEST="${APK_FILE:-$HOME/kangen-apk/kangen-android.apk}"
mkdir -p "$(dirname "$DEST")"
cp "$APK" "$DEST"

echo "APK publicado: $DEST"
echo "QR/URL: https://daily.taildfed10.ts.net/kangen-android.apk"
