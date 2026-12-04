#!/usr/bin/env bash
#
# Empacota o kangen para distribuir: binário + SPA embutida + o que cada sistema
# precisa para instalar sem compilar nada.
#
#   scripts/package.sh                     # alvo do sistema atual
#   scripts/package.sh linux-x86_64        # alvo explícito (artefato do CI)
#   scripts/package.sh windows-x86_64
#   scripts/package.sh macos-arm64
#
# Saída: dist/kangen-<alvo>.tar.gz (Linux/macOS) ou dist/kangen-<alvo>.zip
# (Windows), mais dist/SHA256SUMS.txt.
#
# O binário precisa existir antes: `cargo build --release -p kangen-server
# --features embed` (a feature embute a SPA, então `npm run build` no front
# também vem antes).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

alvo="${1:-}"
if [[ -z "$alvo" ]]; then
  case "$(uname -s)-$(uname -m)" in
    Linux-x86_64) alvo=linux-x86_64 ;;
    Linux-aarch64) alvo=linux-arm64 ;;
    Darwin-arm64) alvo=macos-arm64 ;;
    Darwin-x86_64) alvo=macos-x86_64 ;;
    MINGW*|MSYS*|CYGWIN*) alvo=windows-x86_64 ;;
    *) echo "sistema não reconhecido; passe o alvo: linux-x86_64, windows-x86_64, macos-arm64" >&2; exit 2 ;;
  esac
fi

case "$alvo" in
  windows-*) binario="target/release/kangen-server.exe" ;;
  *) binario="target/release/kangen-server" ;;
esac

if [[ ! -f "$binario" ]]; then
  echo "binário ausente: $binario" >&2
  echo "rode: npm --prefix frontend run build && cargo build --release -p kangen-server --features embed,janela" >&2
  exit 1
fi

VERSAO="${KANGEN_VERSION:-$(sed -n 's/^version = "\(.*\)"/\1/p' Cargo.toml | head -n1)}"
VERSAO="${VERSAO#v}"
STAGE="dist/kangen-$alvo"
rm -rf "$STAGE"
mkdir -p "$STAGE" dist

# A janela própria é uma feature de compilação: um binário sem ela (build sem
# `--features janela`) só abre no navegador. O próprio `--help` diz se a build
# tem a janela, então é ele que decide como os lançadores e o LEIA-ME saem.
JANELA=""
if "$binario" --help 2>/dev/null | grep -q -- '--janela'; then
  JANELA=1
fi

if [[ "$alvo" == windows-* ]]; then
  cp "$binario" "$STAGE/kangen.exe"
  # Ícone do atalho do Menu Iniciar/Área de Trabalho (o .exe não embute nada).
  cp deploy/kangen.ico "$STAGE/kangen.ico"

  # `start /min` abre o servidor minimizado; com a janela, é ela que aparece e
  # o console fica só de fundo.
  if [[ -n "$JANELA" ]]; then
    cat > "$STAGE/kangen.bat" <<'BAT'
@echo off
rem kangen: sobe o servidor local e abre a janela do app
start "" /min "%~dp0kangen.exe" --janela
BAT
  else
    cat > "$STAGE/kangen.bat" <<'BAT'
@echo off
rem kangen: sobe o servidor local e abre o navegador em http://127.0.0.1:8787
start "" /min "%~dp0kangen.exe"
BAT
  fi

  # Alternativa sem nenhuma janela de console.
  if [[ -n "$JANELA" ]]; then
    cat > "$STAGE/kangen.vbs" <<'VBS'
' kangen sem janela de console: sobe o servidor e abre a janela do app.
Set shell = CreateObject("WScript.Shell")
shell.CurrentDirectory = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
shell.Run """" & shell.CurrentDirectory & "\kangen.exe"" --janela", 0, False
VBS
  else
    cat > "$STAGE/kangen.vbs" <<'VBS'
' kangen sem janela: sobe o servidor local e abre o navegador.
Set shell = CreateObject("WScript.Shell")
shell.CurrentDirectory = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
shell.Run """" & shell.CurrentDirectory & "\kangen.exe""", 0, False
VBS
  fi

  # Instalador offline: o mesmo script que baixa da release, apontado para esta
  # pasta. Serve para o zip que chega por e-mail ou pendrive, onde nao da para
  # contar com a API do GitHub.
  cp scripts/install-windows.ps1 "$STAGE/install-windows.ps1"
  cat > "$STAGE/INSTALAR.cmd" <<'CMD'
@echo off
rem kangen: instala a partir desta pasta, sem baixar nada.
setlocal
set "AQUI=%~dp0."
powershell -NoProfile -ExecutionPolicy Bypass -File "%AQUI%\install-windows.ps1" -Fonte "%AQUI%" -Launch
if errorlevel 1 pause
endlocal
CMD

  # O que o atalho e os lançadores fazem depende de a build ter a janela.
  if [[ -n "$JANELA" ]]; then
    ABRE_APP="abre a janela do app"
    SEM_INSTALAR="Para rodar sem instalar nada: duplo clique em kangen.bat (o console
  fica minimizado e a janela do app abre por cima) ou em kangen.vbs (sem
  janela de console nenhuma)."
  else
    ABRE_APP="abre o app no navegador"
    SEM_INSTALAR="Para rodar sem instalar nada: duplo clique em kangen.bat (uma janela de
  console minimizada fica aberta) ou em kangen.vbs (sem janela nenhuma); a
  interface abre no navegador, em http://127.0.0.1:8787."
  fi

  cat > "$STAGE/LEIA-ME.txt" <<TXT
kangen $VERSAO
============

Servidor local de agenda, projetos, notas e canvas: um executável, um banco
SQLite e a interface embutida. Não precisa instalar Rust, Python, Node nem
banco de dados.

INSTALAR
  1. Descompacte este zip numa pasta qualquer (por exemplo, Downloads).
  2. Duplo clique em INSTALAR.cmd.
     Ele copia o programa para %LOCALAPPDATA%\Programs\kangen, cria os atalhos
     "kangen" no Menu Iniciar e na Área de Trabalho e $ABRE_APP. Nada é
     baixado da internet.
  3. Se o Windows mostrar "O Windows protegeu o seu PC", clique em "Mais
     informações" e depois em "Executar assim mesmo": o executável não tem
     assinatura digital.

  Pela linha de comando:
    powershell -ExecutionPolicy Bypass -File install-windows.ps1 -Fonte . -Launch
  -Autostart também cria o atalho na pasta de inicialização do Windows.
  -Uninstall remove programa e atalhos (os dados continuam).

  $SEM_INSTALAR

ONDE FICAM OS DADOS
  Banco:    %LOCALAPPDATA%\kangen\kangen.db
  Imagens:  %LOCALAPPDATA%\kangen\media
  Backups:  %LOCALAPPDATA%\kangen\backups   (um por dia, os 14 últimos)

  Para guardar em outro lugar, defina antes de abrir:
    set DATABASE_URL=D:\kangen\kangen.db
    set MEDIA_DIR=D:\kangen\media

DUAS INSTALAÇÕES NA MESMA MÁQUINA
  O caminho dos dados não depende da pasta do programa. Uma segunda cópia do
  kangen no mesmo usuário do Windows usa o mesmo banco; e como só um processo
  consegue escutar a porta 8787, a segunda cópia apenas abre o navegador no
  servidor que já está no ar.

  Para ter dois kangens independentes no mesmo PC, dê banco, imagens, backups
  e porta próprios ao segundo:

    set DATABASE_URL=%LOCALAPPDATA%\kangen-trabalho\kangen.db
    set MEDIA_DIR=%LOCALAPPDATA%\kangen-trabalho\media
    set BACKUP_DIR=%LOCALAPPDATA%\kangen-trabalho\backups
    set BIND_ADDR=127.0.0.1:8788
    kangen.exe

  Os atalhos sempre sobem com os valores padrão (porta 8787, dados em
  %LOCALAPPDATA%\kangen).

ACESSAR DO CELULAR NA MESMA REDE
  O servidor escuta só em 127.0.0.1 (nada de fora alcança). Para abrir na rede
  local, defina um token — o app não tem contas de usuário:

    set BIND_ADDR=0.0.0.0:8787
    set APP_TOKEN=uma-senha-longa
    kangen.exe

  Depois abra http://IP-DO-PC:8787 no celular e informe o token. Em rede
  aberta, prefira um túnel (Tailscale, WireGuard) a expor a porta.

REMOVER
  powershell -ExecutionPolicy Bypass -File install-windows.ps1 -Uninstall
  (ou apague a pasta %LOCALAPPDATA%\Programs\kangen e os atalhos na mão).
  Os dados continuam em %LOCALAPPDATA%\kangen; apague essa pasta para
  descartar banco e imagens.
TXT

  # Texto para o Notepad com CRLF: o heredoc acima sai em LF.
  for arquivo in LEIA-ME.txt INSTALAR.cmd; do
    awk '{ printf "%s\r\n", $0 }' "$STAGE/$arquivo" > "$STAGE/$arquivo.tmp" \
      && mv "$STAGE/$arquivo.tmp" "$STAGE/$arquivo"
  done

  # Zip com separador "/" garantido nas entradas e a pasta do pacote na raiz
  # (é o que o instalador do Windows espera ao extrair). Ordem: `zip` do Git
  # Bash/WSL, depois o helper em Python, e só então o PowerShell — porque
  # `Compress-Archive` grava as entradas com "\", o que quebra a extração fora
  # do Windows (foi o caso dos zips até a 0.5.0).
  rm -f "dist/kangen-$alvo.zip"
  if command -v zip >/dev/null 2>&1; then
    ( cd dist && zip -qr "kangen-$alvo.zip" "kangen-$alvo" )
  elif PY="$(command -v python3 || command -v python)"; then
    "$PY" scripts/mkzip.py "dist/kangen-$alvo" "dist/kangen-$alvo.zip"
  else
    powershell.exe -NoProfile -Command \
      "Add-Type -AssemblyName System.IO.Compression.FileSystem; \
       [IO.Compression.ZipFile]::CreateFromDirectory( \
         (Resolve-Path 'dist/kangen-$alvo').Path, \
         (Join-Path (Resolve-Path 'dist').Path 'kangen-$alvo.zip'), \
         [IO.Compression.CompressionLevel]::Optimal, \$true)"
  fi
  pacote="dist/kangen-$alvo.zip"
  rm -rf "$STAGE"
else
  cp "$binario" "$STAGE/kangen-linux-x86_64"
  [[ "$alvo" == macos-* ]] && mv "$STAGE/kangen-linux-x86_64" "$STAGE/kangen"

  cp deploy/install.sh "$STAGE/install.sh"
  # `@ARGS@` do .desktop vira `--janela` quando o binário tem a janela; o
  # `install.sh` só troca o `@BIN@` e limpa o resto.
  sed "s|@ARGS@|$([[ -n "$JANELA" ]] && echo --janela)|g; s| *$||" \
    deploy/kangen.desktop.in > "$STAGE/kangen.desktop"
  cp deploy/kangen-server.service.in "$STAGE/kangen-server.service"
  cp deploy/kangen.svg "$STAGE/kangen.svg"
  chmod +x "$STAGE/install.sh" "$STAGE/kangen-linux-x86_64" 2>/dev/null || true
  chmod +x "$STAGE/kangen" 2>/dev/null || true

  # Como o app aparece quando é aberto à mão, conforme a build.
  if [[ -n "$JANELA" ]]; then
    ABRE_APP="ele cria o banco, sobe em http://127.0.0.1:8787 e abre a janela do app
  (o atalho do menu faz o mesmo; fechar a janela encerra o processo)"
  else
    ABRE_APP="ele cria o banco, sobe em http://127.0.0.1:8787 e abre o navegador"
  fi

  cat > "$STAGE/LEIA-ME.txt" <<TXT
kangen $VERSAO
============

Servidor local de agenda, projetos, notas e canvas: um executável, um banco
SQLite e a interface embutida. Não precisa instalar Rust, Node nem banco.

INSTALAR
  ./install.sh                # binário + serviço do systemd --user
  ./install.sh --no-service   # só o binário (~/.local/bin/kangen)
  ./install.sh --uninstall    # remove o que o script instalou

  Para rodar sem instalar nada:
    ./kangen-linux-x86_64
  $ABRE_APP.

ONDE FICAM OS DADOS
  Banco:    \${XDG_DATA_HOME:-~/.local/share}/kangen/kangen.db
  Imagens:  mesma pasta, em media/
  Backups:  mesma pasta, em backups/   (um por dia, os 14 últimos)

  Para guardar em outro lugar:
    DATABASE_URL=/mnt/disco/kangen.db MEDIA_DIR=/mnt/disco/media ./kangen-linux-x86_64

ACESSAR DE OUTRO APARELHO
  O servidor escuta só em 127.0.0.1. Para abrir na rede local, defina um token:

    BIND_ADDR=0.0.0.0:8787 APP_TOKEN=uma-senha-longa ./kangen-linux-x86_64

  Em rede aberta, prefira um túnel (Tailscale, WireGuard) a expor a porta.
TXT

  pacote="dist/kangen-$alvo.tar.gz"
  tar -C dist -czf "$pacote" "kangen-$alvo"
  rm -rf "$STAGE"
fi

( cd dist && sha256sum "kangen-$alvo".* > /tmp/checksum-"$alvo" \
  && { [[ -f SHA256SUMS.txt ]] && grep -v "kangen-$alvo" SHA256SUMS.txt || true; cat /tmp/checksum-"$alvo"; } \
    | sort -u > SHA256SUMS.txt && rm -f /tmp/checksum-"$alvo" )

ls -lh "$pacote"
echo "checksums: dist/SHA256SUMS.txt"
