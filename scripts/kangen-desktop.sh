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

# --- Schema do GTK 3 no XDG_DATA_DIRS ---------------------------------------
#
# O seletor de arquivos que o WebKitGTK abre para um `<input type="file">` é o
# do GTK 3, e ele monta as próprias GSettings com `g_settings_new
# ("org.gtk.Settings.FileChooser")`. Esse schema mora no pacote da GTK 3, não
# no `gsettings-desktop-schemas`, e a sessão do GNOME só põe o schema do GTK 4
# no XDG_DATA_DIRS. Schema ausente em `g_settings_new` é `g_error`, que aborta
# o processo: clicar em "Imagem" no canvas fechava o app inteiro.
#
# Os schema dirs entram na frente do XDG_DATA_DIRS. O prefixo vem do
# `libgtk-3.so.0` que o binário realmente carrega, então acompanha troca de
# versão no store sem nenhum caminho cravado no script.

# Caminho real da libgtk-3.so.0 carregada pelo binário.
gtk3_lib() {
  local dir
  local -a dirs
  IFS=: read -r -a dirs <<< "${LD_LIBRARY_PATH:-}"
  for dir in "${dirs[@]}"; do
    if [[ -n "$dir" && -e "$dir/libgtk-3.so.0" ]]; then
      readlink -f "$dir/libgtk-3.so.0"
      return 0
    fi
  done
  ldd "$BIN" 2>/dev/null | awk '$1 ~ /^libgtk-3\.so/ { print $3; exit }'
}

# Schema dirs da GTK 3 (`<prefix>/share/gsettings-schemas/<gtk>`), separados por `:`.
gtk3_schema_dirs() {
  local lib prefix dir out=""
  lib="$(gtk3_lib)"
  [[ -n "$lib" && -e "$lib" ]] || return 0
  prefix="$(dirname "$(dirname "$lib")")"
  for dir in "$prefix"/share/gsettings-schemas/*; do
    [[ -d "$dir" ]] && out+="$dir:"
  done
  printf '%s' "${out%:}"
}

schema_dirs="$(gtk3_schema_dirs)"
if [[ -n "$schema_dirs" ]]; then
  export XDG_DATA_DIRS="${schema_dirs}${XDG_DATA_DIRS:+:$XDG_DATA_DIRS}"
fi

export KANGEN_URL="${KANGEN_URL:-http://127.0.0.1:8787}"
exec "$BIN"
