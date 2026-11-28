#!/usr/bin/env bash
#
# Roda o cliente gpui.
#
# No NixOS as libs de sistema (wayland/x11/xkbcommon/vulkan) vêm do shell.nix;
# fora do Nix, `cargo run` direto resolve.
#
# Uso:
#   scripts/run.sh              # debug
#   scripts/run.sh --release    # release
#   KANGEN_URL=https://host scripts/run.sh
#
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

if command -v nix-shell >/dev/null 2>&1 && [[ -f shell.nix ]]; then
  exec nix-shell --run "cargo run $*"
fi

exec cargo run "$@"
