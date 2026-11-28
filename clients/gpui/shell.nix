{ pkgs ? import <nixpkgs> { } }:

# Ambiente do cliente gpui no Linux/NixOS.
#
# Diferente do shell.nix da raiz (WebKitGTK/Tauri), o gpui desenha com Vulkan
# (blade) e lê o teclado pelo xkbcommon; no X11, o `x11rb` linka contra libxcb.
#
# Uso:
#   nix-shell --run 'cargo run'
#   nix-shell --run 'cargo run --release'
#
# Wayland: o backend wayland é compilado junto; o `WAYLAND_DISPLAY` da sessão
# decide qual caminho o gpui usa.
let
  nativeDeps = with pkgs; [
    libxkbcommon
    xorg.libxcb
    xorg.libX11
    xorg.libXcursor
    xorg.libXrandr
    xorg.libXi
    wayland
    wayland-protocols
    vulkan-loader
    vulkan-headers
    fontconfig
    freetype
    openssl
    pkg-config
  ];
in
pkgs.mkShell {
  # Sem `rustc`/`cargo` aqui de propósito: usa o toolchain do perfil do usuário
  # (o mesmo do resto do kangen) e não reconstrói o `target/` a cada shell.
  nativeBuildInputs = with pkgs; [ pkg-config cmake ];
  buildInputs = nativeDeps;

  shellHook = ''
    export LD_LIBRARY_PATH="${pkgs.lib.makeLibraryPath nativeDeps}:$LD_LIBRARY_PATH"
    export VK_ICD_FILENAMES="${pkgs.mesa}/share/vulkan/icd.d/lvp_icd.x86_64.json:$VK_ICD_FILENAMES"
  '';
}
