#!/usr/bin/env bash
#
# Atualiza o kangen em todos os pontos de acesso de uma vez.
#
# A UI (desktop e mobile) e o backend vêm do mesmo servidor, então um único
# deploy atende navegador local, navegador via Tailscale, app desktop (Linux e
# Windows), app Android e PWA do iPhone. Os shells (Tauri) só precisam ser
# recompilados quando algo em frontend/src-tauri mudar — o resto é servido.
#
# O que faz por padrão:
#   1. Compila SPA + backend em release        (scripts/build.sh --release)
#   2. Reinicia o serviço kangen-server         (systemd de usuário)
#   3. Espera o /health voltar e confere /, /mobile e /agenda.ics
#   4. Confere o tailscale serve e imprime as URLs + o que fazer em cada aparelho
#
# Flags:
#   --apk          também recompila e publica o APK Android (publish-apk.sh).
#                  Só quando o shell Tauri (frontend/src-tauri) mudou.
#   --desktop      também recompila o shell desktop (Tauri, via nix-shell).
#                  Só quando frontend/src-tauri mudou.
#   --skip-build   pula a compilação (útil quando só o .env mudou).
#
# O carimbo do build (dd/MM, HH:mm) é impresso no final: é o mesmo número que
# a Agenda mobile mostra no topo, então dá para conferir se o celular pegou a
# versão nova.
#
set -euo pipefail

usage() {
  sed -n '2,24p' "$0" | sed 's/^# \{0,1\}//'
}

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if [[ -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

PUBLIC_URL="${PUBLIC_URL:-https://daily.taildfed10.ts.net}"
LOCAL_URL="${LOCAL_URL:-http://127.0.0.1:8787}"

DO_BUILD=true
DO_APK=false
DO_DESKTOP=false
for arg in "$@"; do
  case "$arg" in
    --apk) DO_APK=true ;;
    --desktop) DO_DESKTOP=true ;;
    --skip-build) DO_BUILD=false ;;
    -h|--help) usage; exit 0 ;;
    *)
      echo "argumento desconhecido: $arg (veja --help)" >&2
      exit 2
      ;;
  esac
done

# ---- 1. Build (SPA + backend) ----------------------------------------------
if [[ "$DO_BUILD" == true ]]; then
  scripts/build.sh --release
fi

# Carimbo do build embutido nos bundles pelo Vite (dd/MM, HH:mm). Se houver
# mais de um, todos aparecem — o normal é um único.
STAMP="$(grep -rhoE '[0-9]{2}/[0-9]{2}, [0-9]{2}:[0-9]{2}' frontend/dist/assets/*.js 2>/dev/null | sort -u | tr '\n' ' ' | sed 's/ $//' || true)"
if [[ -z "$STAMP" ]]; then
  echo "aviso: carimbo do build não encontrado em frontend/dist/assets — rode scripts/build.sh antes." >&2
fi

# ---- 2. Serviço ---------------------------------------------------------------
if systemctl --user cat kangen-server.service >/dev/null 2>&1; then
  echo "==> reiniciando kangen-server"
  systemctl --user restart kangen-server

  ok=""
  for _ in $(seq 1 30); do
    if curl -sf --max-time 2 "$LOCAL_URL/health" >/dev/null 2>&1; then
      ok=1
      break
    fi
    sleep 1
  done
  if [[ -z "$ok" ]]; then
    echo "erro: /health não respondeu em 30 s — veja: journalctl --user -u kangen-server -n 50" >&2
    exit 1
  fi

  echo "OK: kangen-server $(systemctl --user is-active kangen-server), /health respondendo"
else
  echo "aviso: unidade kangen-server.service não instalada (veja deploy/README.md)." >&2
  echo "suba manualmente com: target/release/kangen-server" >&2
fi

# ---- 3. Confere os endpoints --------------------------------------------------
check() { # $1 = caminho
  local code
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "$LOCAL_URL$1" || true)"
  printf '  %-16s -> HTTP %s\n' "$1" "$code"
}
echo "==> conferindo endpoints locais"
check "/"
check "/mobile"
check "/agenda.ics"

# ---- 4. Tailscale -------------------------------------------------------------
TS_URL=""
if command -v tailscale >/dev/null 2>&1; then
  TS_URL="$(tailscale serve status 2>/dev/null | grep -oE 'https://[a-zA-Z0-9.-]+\.ts\.net' | head -1 || true)"
fi
if [[ -n "$TS_URL" ]]; then
  echo "OK: tailscale serve ativo → $TS_URL"
else
  echo "aviso: tailscale serve não detectado — confira com: tailscale serve status" >&2
  echo "para reativar: tailscale serve --bg https / http://127.0.0.1:8787" >&2
fi

# ---- 5. Shells (opcional) -----------------------------------------------------
if [[ "$DO_APK" == true ]]; then
  echo "==> recompilando o APK Android (KANGEN_URL=$PUBLIC_URL)"
  echo "    se o shell mudou, aumente version em frontend/src-tauri/tauri.conf.json"
  (
    cd frontend
    npx tauri android init --ci
    KANGEN_URL="$PUBLIC_URL" npx tauri android build --apk
  )
  scripts/publish-apk.sh
fi

if [[ "$DO_DESKTOP" == true ]]; then
  echo "==> recompilando o shell desktop (Tauri)"
  nix-shell --run 'cargo build --manifest-path frontend/src-tauri/Cargo.toml'
fi

# ---- 6. Resumo ----------------------------------------------------------------
echo
echo "======== kangen atualizado ========"
if [[ -n "$STAMP" ]]; then
  echo "Carimbo deste build: $STAMP"
fi
echo
echo "Endereços de acesso:"
echo "  local:            $LOCAL_URL"
if [[ -n "$TS_URL" ]]; then
  echo "  Tailscale:        $TS_URL"
fi
echo
echo "O que cada lugar precisa para pegar a versão nova:"
cat <<'EOF'
  • Navegador (esta máquina) : abra http://127.0.0.1:8787 (hard refresh: Ctrl+Shift+R)
  • Navegador via Tailscale  : recarregue a página
  • App desktop (Linux)      : feche e reabra a janela
  • App Windows              : feche e reabra (reinstalar só quando o shell mudar)
  • Android (app nativo)     : feche e reabra o app — a Agenda vem do servidor
  • iPhone (PWA)             : mate o app (deslizar para cima) e abra de novo; a UI
                               também recarrega sozinha após ~10 s fora do app
EOF
if [[ -n "$STAMP" ]]; then
  echo
  echo "No celular, confira o carimbo no topo da Agenda. Se mostrar um número"
  echo "diferente de $STAMP, o aparelho ainda está com a UI antiga em cache:"
  echo "feche e reabra o app com o Tailscale ligado."
fi
