#!/usr/bin/env bash
#
# Monta o pacote do kangen para mandar por e-mail e instalar em outro Windows.
#
# O zip da release já serve para isso; este script acrescenta o que um anexo
# precisa: uma folha de instruções na raiz, o instalador offline garantido na
# pasta do programa e o SHA-256 ao lado do arquivo. Nada no pacote baixa da
# internet na hora de instalar.
#
#   scripts/package-email.sh                 # pacote da última release v*
#   scripts/package-email.sh --zip <arq.zip> # pacote já baixado (ou do CI)
#   scripts/package-email.sh --limite 18     # aborta acima de 18 MB
#
# Saída: dist/kangen-<versao>-windows-e-mail.zip (+ .sha256).
#
# Gmail e alguns provedores recusam anexo com .exe dentro de zip. O script
# avisa quando o pacote passa do limite típico de anexo; nesse caso, mande por
# link (release do GitHub ou /baixar do servidor) em vez de anexo.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

command -v python3 >/dev/null 2>&1 || { echo "python3 é necessário" >&2; exit 1; }

PACOTE=""
LIMITE="${LIMITE_MB:-20}"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --zip) PACOTE="${2:?--zip exige um caminho}"; shift 2 ;;
    --limite) LIMITE="${2:?--limite exige um número em MB}"; shift 2 ;;
    -h|--help)
      sed -n '2,18p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *) echo "opção desconhecida: $1" >&2; exit 2 ;;
  esac
done

mkdir -p dist
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# Pacote de entrada: o argumento ou o asset da release v* mais nova.
if [[ -z "$PACOTE" ]]; then
  command -v gh >/dev/null 2>&1 || { echo "gh é necessário para baixar a release" >&2; exit 1; }
  REPO="${GITHUB_REPOSITORY:-lafco/kangen}"
  TAG="$(gh release list -R "$REPO" --limit 40 --json tagName \
    -q '[.[] | select(.tagName | startswith("v"))][0].tagName')"
  [[ -n "$TAG" ]] || { echo "nenhuma release v* em $REPO" >&2; exit 1; }
  echo "== baixando $TAG ($REPO) =="
  gh release download "$TAG" -R "$REPO" --pattern 'kangen-windows-*.zip' --dir "$TMP" --clobber
  PACOTE="$(find "$TMP" -maxdepth 1 -name 'kangen-windows-*.zip' | head -n1)"
fi
[[ -f "$PACOTE" ]] || { echo "pacote não encontrado: $PACOTE" >&2; exit 1; }

# A versão sai do LEIA-ME dentro do zip ("kangen 0.4.0"); o pacote procura.
VERSAO="$(python3 - "$PACOTE" <<'PY'
import re, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
    for nome in z.namelist():
        if nome.endswith("LEIA-ME.txt"):
            texto = z.read(nome).decode("utf-8", "replace")
            achado = re.search(r"^kangen\s+(\d+\.\d+\.\d+)", texto, re.M)
            if achado:
                print(achado.group(1))
                break
PY
)"
[[ -n "$VERSAO" ]] || { echo "não achei a versão no LEIA-ME de $PACOTE" >&2; exit 1; }

NOME="kangen-$VERSAO-windows-e-mail"
STAGE="dist/$NOME"
rm -rf "$STAGE"
mkdir -p "$STAGE"

# Extrai o pacote preservando a pasta que ele traz na raiz. O PowerShell 5.1
# grava as entradas com "\" (zip fora do padrão, como no zips das releases até
# a 0.4.0), então a barra é normalizada aqui: no Linux/macOS o "\" viraria
# parte do nome do arquivo.
python3 - "$PACOTE" "$STAGE" <<'PY'
import os, shutil, sys, zipfile
pacote, destino = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(pacote) as z:
    for info in z.infolist():
        nome = info.filename.replace("\\", "/")
        if nome.endswith("/"):
            continue
        caminho = os.path.join(destino, nome)
        os.makedirs(os.path.dirname(caminho), exist_ok=True)
        with z.open(info) as origem, open(caminho, "wb") as saida:
            shutil.copyfileobj(origem, saida)
PY

# A pasta do programa é onde está o kangen.exe. Zips antigos (antes de
# 2026-12) vinham sem pasta: normaliza para a mesma estrutura do pacote atual.
if [[ -f "$STAGE/kangen.exe" ]]; then
  PROGRAMA="$STAGE/kangen-windows-x86_64"
  mkdir -p "$PROGRAMA"
  for arquivo in "$STAGE"/*; do
    [[ "$arquivo" == "$PROGRAMA" ]] || mv "$arquivo" "$PROGRAMA/"
  done
else
  PROGRAMA="$(dirname "$(find "$STAGE" -name kangen.exe | head -n1)")"
fi
[[ -f "$PROGRAMA/kangen.exe" ]] || { echo "pacote sem kangen.exe" >&2; exit 1; }

# Instalador offline: o do repositório manda, para o anexo não depender de a
# release ter sido empacotada com ele.
if [[ ! -f "$PROGRAMA/install-windows.ps1" ]]; then
  echo "aviso: o pacote de origem não tem o instalador offline." >&2
  echo "       Vai o do repositório; o LEIA-ME.txt dele pode descrever a" >&2
  echo "       instalação manual antiga (o COMECE-AQUI.txt é que vale)." >&2
fi
cp scripts/install-windows.ps1 "$PROGRAMA/install-windows.ps1"
awk '{ printf "%s\r\n", $0 }' > "$PROGRAMA/INSTALAR.cmd" <<'CMD'
@echo off
rem kangen: instala a partir desta pasta, sem baixar nada.
setlocal
set "AQUI=%~dp0."
powershell -NoProfile -ExecutionPolicy Bypass -File "%AQUI%\install-windows.ps1" -Fonte "%AQUI%" -Launch
if errorlevel 1 pause
endlocal
CMD

SUBP=$(basename "$PROGRAMA")
awk '{ printf "%s\r\n", $0 }' > "$STAGE/COMECE-AQUI.txt" <<TXT
kangen $VERSAO — pacote para instalar em outro computador
=========================================================

O QUE É
  Agenda, projetos, notas e canvas num executável só: servidor, banco SQLite e
  interface embutidos. Não precisa de Rust, Node, Python, Docker nem banco de
  dados. A instalação não baixa nada da internet.

COMO INSTALAR NO WINDOWS 10/11 (64 bits)
  1. Descompacte este zip inteiro (botão direito > Extrair tudo).
  2. Abra a pasta $SUBP e dê duplo clique em INSTALAR.cmd.
     Ele copia o programa para %LOCALAPPDATA%\Programs\kangen, cria os atalhos
     "kangen" no Menu Iniciar e na Área de Trabalho e abre o app.
  3. Se aparecer "O Windows protegeu o seu PC", clique em "Mais informações" e
     depois em "Executar assim mesmo": o executável não tem assinatura digital.

  O app abre em http://127.0.0.1:8787. Opções (abrir junto com o Windows,
  desinstalar, acessar do celular) estão no LEIA-ME.txt da mesma pasta.

BANCO DE DADOS: COMEÇA VAZIO E É SEPARADO
  Cada computador e cada usuário do Windows têm o seu banco, em
  %LOCALAPPDATA%\kangen\kangen.db. Este pacote não carrega dados: nada do
  kangen de onde ele saiu vem junto. Para levar os dados de uma máquina para
  outra, copie kangen.db e a pasta media para %LOCALAPPDATA%\kangen na máquina
  nova, antes de abrir o app pela primeira vez.

SE O E-MAIL FOR RECUSADO
  Vários provedores bloqueiam anexo com .exe dentro de zip — o Gmail recusa o
  envio nesse caso. Se o anexo não passar, use o link em vez do arquivo:
  https://github.com/lafco/kangen/releases (asset kangen-windows-x86_64.zip).

CONFERIR O ARQUIVO (OPCIONAL)
  O SHA-256 deste zip está no arquivo .sha256, ao lado dele. No PowerShell:
    Get-FileHash .\\$NOME.zip -Algorithm SHA256
TXT

# Zip com deflate no nível máximo: é um anexo, cada MB conta.
python3 - "$STAGE" "dist/$NOME.zip" <<'PY'
import os, sys, zipfile
origem, saida = sys.argv[1], sys.argv[2]
raiz = os.path.dirname(origem)
with zipfile.ZipFile(saida, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for pasta, _, arquivos in os.walk(origem):
        for arquivo in sorted(arquivos):
            caminho = os.path.join(pasta, arquivo)
            z.write(caminho, os.path.relpath(caminho, raiz))
PY

rm -rf "$STAGE"
( cd dist && sha256sum "$NOME.zip" > "$NOME.zip.sha256" )

TAMANHO_MB="$(du -m "dist/$NOME.zip" | cut -f1)"
echo
ls -lh "dist/$NOME.zip"
cat "dist/$NOME.zip.sha256"
echo
if (( TAMANHO_MB > LIMITE )); then
  echo "AVISO: ${TAMANHO_MB} MB passa do limite de ${LIMITE} MB que você definiu." >&2
  echo "Mande por link (release do GitHub ou /baixar do servidor) em vez de anexo." >&2
  exit 3
fi
echo "pronto: dist/$NOME.zip (${TAMANHO_MB} MB)"
echo "conteúdo: COMECE-AQUI.txt + $SUBP/ (kangen.exe, INSTALAR.cmd, LEIA-ME.txt, ...)"
