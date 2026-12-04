#!/usr/bin/env bash
#
# Instala o kangen a partir do pacote (tar.gz): binário em ~/.local/bin, unit do
# systemd --user e atalho no menu de aplicativos. Sem sudo, sem root.
#
#   ./install.sh                # instala e sobe o serviço
#   ./install.sh --no-service   # só o binário e o atalho
#   ./install.sh --uninstall    # remove o que este script instalou
#
# O banco e as imagens ficam em ${XDG_DATA_HOME:-~/.local/share}/kangen e não
# são tocados pela desinstalação.
set -euo pipefail

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BIN_DIR="${HOME}/.local/bin"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
APPS_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
UNIT=kangen-server.service
ATALHO=kangen.desktop

servico=1
acao=instalar
for arg in "$@"; do
  case "$arg" in
    --no-service) servico=0 ;;
    --uninstall) acao=remover ;;
    -h|--help)
      sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "opção desconhecida: $arg" >&2
      exit 2
      ;;
  esac
done

tem_systemctl() {
  command -v systemctl >/dev/null 2>&1 && [[ -d "$UNIT_DIR" || -n "${XDG_RUNTIME_DIR:-}" ]]
}

if [[ "$acao" == remover ]]; then
  if tem_systemctl && [[ -f "$UNIT_DIR/$UNIT" ]]; then
    systemctl --user disable --now "$UNIT" 2>/dev/null || true
  fi
  rm -f "$UNIT_DIR/$UNIT" "$BIN_DIR/kangen" "$APPS_DIR/$ATALHO"
  rm -f "${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor/scalable/apps/kangen.svg"
  if tem_systemctl; then systemctl --user daemon-reload 2>/dev/null || true; fi
  echo "kangen removido. Banco e imagens continuam em ${XDG_DATA_HOME:-$HOME/.local/share}/kangen"
  exit 0
fi

BINARIO=""
for candidato in "$AQUI/kangen-linux-x86_64" "$AQUI/kangen-server" "$AQUI/kangen"; do
  [[ -f "$candidato" ]] && { BINARIO="$candidato"; break; }
done
if [[ -z "$BINARIO" ]]; then
  echo "binário não encontrado ao lado deste script; descompacte o pacote inteiro" >&2
  exit 1
fi

mkdir -p "$BIN_DIR" "$APPS_DIR"
install -m 0755 "$BINARIO" "$BIN_DIR/kangen"
echo "binário: $BIN_DIR/kangen"

# Ícone do menu: o .desktop aponta para `kangen`, então o SVG precisa existir
# em hicolor/scalable/apps (nome sem extensão e sem tamanho).
if [[ -f "$AQUI/kangen.svg" ]]; then
  ICON_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor/scalable/apps"
  mkdir -p "$ICON_DIR"
  cp "$AQUI/kangen.svg" "$ICON_DIR/kangen.svg"
  command -v gtk-update-icon-cache >/dev/null 2>&1 &&
    gtk-update-icon-cache -q -t "${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor" 2>/dev/null || true
  echo "ícone: $ICON_DIR/kangen.svg"
fi

# Atalho no menu: caminho absoluto, porque o .desktop não expande ~. O @ARGS@
# vira `--janela` quando o build tem a janela (o pacote já resolveu isso) e
# fica vazio quando o atalho deve abrir o navegador.
if [[ -f "$AQUI/kangen.desktop" ]]; then
  sed -e "s|@BIN@|$BIN_DIR/kangen|g" -e 's| *@ARGS@||g' \
    "$AQUI/kangen.desktop" > "$APPS_DIR/$ATALHO"
  chmod 0644 "$APPS_DIR/$ATALHO"
  command -v update-desktop-database >/dev/null 2>&1 &&
    update-desktop-database "$APPS_DIR" 2>/dev/null || true
  echo "atalho: $APPS_DIR/$ATALHO"
fi

if [[ "$servico" == 1 && -f "$AQUI/$UNIT" ]]; then
  if tem_systemctl; then
    mkdir -p "$UNIT_DIR"
    # Pacotes de /baixar: ficam com os dados (banco, imagens, backups), não
    # dentro do repo. A unit leva o caminho porque o serviço roda no HOME e
    # não vê o .env do projeto.
    DOWNLOADS="${DOWNLOADS_DIR:-${XDG_DATA_HOME:-$HOME/.local/share}/kangen/downloads}"
    mkdir -p "$DOWNLOADS"
    # A unit do pacote usa @BIN@ e @DOWNLOADS@; o banco fica no diretório de
    # dados padrão.
    sed -e "s|@BIN@|$BIN_DIR/kangen|g" -e "s|@DOWNLOADS@|$DOWNLOADS|g" \
      "$AQUI/$UNIT" > "$UNIT_DIR/$UNIT"
    systemctl --user daemon-reload
    systemctl --user enable "$UNIT"
    # `restart` (e não `--now`) para a atualização valer na hora: numa
    # instalação nova o serviço estava parado, numa atualização está rodando
    # com o binário antigo — `enable --now` não reinicia o que já subiu.
    systemctl --user restart "$UNIT"
    echo "serviço: $UNIT (systemctl --user status $UNIT)"
    echo "abra http://127.0.0.1:8787"
  else
    echo "systemd --user não disponível: rode '$BIN_DIR/kangen' quando quiser o app"
  fi
fi
