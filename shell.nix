{ pkgs ? import <nixpkgs> { } }:

# Ambiente de build do app desktop (Tauri) no Linux/NixOS.
#
# Uso:
#   nix-shell                                   # entra no ambiente
#   nix-shell --run 'cd frontend/src-tauri && cargo build'
#
# O `kangen-server` roda fora do shell (usa o cargo do perfil do usuário).
pkgs.mkShell {
  nativeBuildInputs = with pkgs; [
    pkg-config
    rustc
    cargo
    nodejs
  ];

  buildInputs = with pkgs; [
    # dependências de sistema do Tauri (WebKitGTK)
    webkitgtk_4_1
    gtk3
    libsoup_3
    librsvg
    glib
    cairo
    pango
    gdk-pixbuf
    atk
    openssl
    dbus
  ];

  shellHook = ''
    # Evita problemas de composição do WebKit em alguns ambientes.
    export WEBKIT_DISABLE_COMPOSITING_MODE=1
  '';
}
