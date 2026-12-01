#!/usr/bin/env python3
"""Cria o zip de distribuição com separador "/" nas entradas, em qualquer sistema.

`Compress-Archive` (Windows PowerShell 5.1) grava as entradas com "\", o que
gera um zip que só o Windows entende: no Linux/macOS o unzip cria um arquivo
literal chamado `pasta\\arquivo`. O `shutil.make_archive` no Windows tem o mesmo
problema, porque usa o separador nativo. Aqui as entradas são escritas com "/"
e a pasta do pacote fica na raiz.

    python3 scripts/mkzip.py <pasta-do-pacote> <zip-de-saida>

Exemplo: `scripts/mkzip.py dist/kangen-windows-x86_64 dist/kangen-windows-x86_64.zip`
gera entradas `kangen-windows-x86_64/kangen.exe`, `kangen-windows-x86_64/...`.
"""
import os
import sys
import zipfile


def main(argv: list[str]) -> int:
    if len(argv) != 3:
        print(__doc__.strip().splitlines()[-1], file=sys.stderr)
        return 2

    origem = os.path.abspath(argv[1])
    saida = os.path.abspath(argv[2])
    if not os.path.isdir(origem):
        print(f"não é um diretório: {origem}", file=sys.stderr)
        return 1

    base = os.path.dirname(origem)
    with zipfile.ZipFile(saida, "w", zipfile.ZIP_DEFLATED) as z:
        for pasta, _, arquivos in os.walk(origem):
            for nome in sorted(arquivos):
                caminho = os.path.join(pasta, nome)
                arcanome = os.path.relpath(caminho, base).replace(os.sep, "/")
                z.write(caminho, arcanome)

    print(f"zip: {saida} ({os.path.getsize(saida)} bytes)")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
