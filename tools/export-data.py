#!/usr/bin/env python3
"""Exporta os dados do Postgres (kangen atual) para um banco SQLite.

Uso:
    python3 tools/export-data.py --pg "postgres://lafco@localhost/lafco?host=/run/postgresql" \\
        --db /tmp/kangen.db

O script:
1. cria o banco SQLite aplicando `crates/server/migrations-sqlite/0001_init.sql`;
2. lê cada tabela do Postgres com `\\copy ... csv` (só leitura);
3. converte cada valor pelo tipo da coluna (ver `converter`);
4. aplica os `INSERT`s numa transação, sem checagem de FK, e confere no fim
   com `PRAGMA foreign_key_check` e a contagem por tabela.

Nada é escrito no Postgres. O banco SQLite de destino é recriado do zero.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import re
import subprocess
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
SCHEMA = RAIZ / "crates/server/migrations-sqlite/0001_init.sql"

# Tipos que viram BLOB (X'...').
BLOB = {"uuid", "bytea"}
# Tipos que viram JSON em TEXT.
JSON = {"jsonb", "json"}
# Texto que precisa de conversão de formato.
TS = {"timestamp with time zone", "timestamp without time zone"}


def rodar(cmd: list[str], entrada: str | None = None) -> str:
    res = subprocess.run(cmd, input=entrada, capture_output=True, text=True)
    if res.returncode != 0:
        sys.exit(f"falhou: {' '.join(cmd)}\n{res.stderr}")
    return res.stdout


def colunas_pg(dsn: str) -> dict[str, tuple[str, list[tuple[str, str, str]]]]:
    """{tabela do Postgres: (tabela do SQLite, [(coluna, tipo, udt)])}.

    A chave é qualificada com o schema (`rpg.meta`) porque o SQLite não tem
    schema; no destino a tabela usa só o nome.
    """
    sql = """
        select table_schema, table_name, column_name, data_type, udt_name
        from information_schema.columns
        where table_schema in ('public','rpg')
          and table_name not like '\\_sqlx%'
        order by table_schema, table_name, ordinal_position
    """
    saida = rodar(["psql", dsn, "-tA", "-F", "\x1f", "-c", sql])
    tabelas: dict[str, tuple[str, list[tuple[str, str, str]]]] = {}
    for linha in saida.splitlines():
        if not linha.strip():
            continue
        schema, tabela, coluna, tipo, udt = linha.split("\x1f")
        chave = f"{schema}.{tabela}"
        if chave not in tabelas:
            tabelas[chave] = (tabela, [])
        tabelas[chave][1].append((coluna, tipo, udt))
    return tabelas


def q(texto: str) -> str:
    """Literal de texto do SQLite."""
    return "'" + texto.replace("'", "''") + "'"


def blob(hexadecimal: str) -> str:
    return "X'" + re.sub(r"[^0-9a-fA-F]", "", hexadecimal) + "'"


def array_para_json(literal: str, udt: str) -> str:
    """`{a,b,NULL}` (texto do Postgres) -> `["a","b",null]`."""
    if literal in ("{}", ""):
        return "[]"
    corpo = literal[1:-1]
    itens = next(csv.reader([corpo], quotechar='"')) if '"' in corpo else corpo.split(",")
    numerico = udt.startswith("_int") or udt.startswith("_float") or udt.startswith("_numeric")
    convertidos: list[str] = []
    for item in itens:
        item = item.replace("%2C", ",") if "%2C" in item else item
        if item == "NULL":
            convertidos.append("null")
        elif numerico:
            convertidos.append(item)
        else:
            convertidos.append(json.dumps(item, ensure_ascii=False))
    return "[" + ",".join(convertidos) + "]"


def timestamp(valor: str) -> str:
    """`2026-11-26 20:00:12.379+00` -> `2026-11-26T20:00:12.379+00:00`.

    O sqlx espera RFC3339 com o offset completo; o Postgres escreve `+00`.
    """
    valor = valor.strip()
    if " " not in valor:
        return valor
    data, hora = valor.split(" ", 1)
    if m := re.search(r"([+-])(\d\d)(?::?(\d\d))?$", hora):
        sinal, hh, mm = m.group(1), m.group(2), m.group(3) or "00"
        hora = hora[: m.start()] + f"{sinal}{hh}:{mm}"
    else:
        hora = f"{hora}+00:00"
    return f"{data}T{hora}"


# Sentinela de NULL no CSV: campo vazio é texto vazio de verdade, então NULL
# precisa de uma marca que não apareça em dado nenhum.
NULO = "\x01NULL"


def converter(valor: str, tipo: str, udt: str) -> str:
    """Um valor do CSV do Postgres -> literal do SQLite."""
    if valor == NULO:
        return "NULL"
    if tipo == "ARRAY" or udt.startswith("_"):
        return q(array_para_json(valor, udt))
    if udt in BLOB:
        if udt == "uuid":
            return blob(valor)
        # bytea sai como `\x1234`.
        return blob(valor.removeprefix("\\x"))
    if tipo in JSON or udt in JSON:
        return q(valor)
    if tipo in TS or udt in ("timestamptz", "timestamp"):
        return q(timestamp(valor))
    if udt == "bool" or tipo == "boolean":
        return "1" if valor in ("t", "true", "1") else "0"
    if tipo in ("integer", "bigint", "smallint", "numeric", "double precision", "real"):
        return valor
    return q(valor)


def csv_com_nulos(dsn: str, tabela: str, colunas: list[tuple[str, str, str]]) -> list[list[str]]:
    """Lê a tabela marcando NULL como a string `NULL` no CSV.

    O `\\copy ... csv` grava NULL como campo vazio, o que confunde com texto
    vazio; por isso o select troca NULL por 'NULL' antes de sair (o texto
    'NULL' virando NULL é aceitável aqui: nenhum campo do app usa essa string).
    """
    nomes = ", ".join(
        f"coalesce(\"{c}\"::text, '{NULO}')" for c, _t, _u in colunas
    )
    saida = rodar(["psql", dsn, "-c", f"\\copy (select {nomes} from {tabela}) to stdout with (format csv, header false)"])
    return [linha for linha in csv.reader(io.StringIO(saida))]


def colunas_sqlite(db: Path, tabela: str) -> list[str]:
    saida = rodar(
        ["sqlite3", str(db), f'select name from pragma_table_info(\'{tabela}\');']
    )
    return [linha for linha in saida.splitlines() if linha.strip()]


# Tabelas do catálogo de RPG: é o que uma instalação nova precisa ter para a
# ficha, o bestiário e o acervo não nascerem vazios.
CATALOGO = (
    "dnd_classes",
    "dnd_species",
    "dnd_backgrounds",
    "dnd_feats",
    "dnd_items",
    "spells",
    "monsters",
)


def gerar_seed(pg: str, destino: Path) -> None:
    """Grava só os `INSERT`s do catálogo, para embutir no binário."""
    tabelas = colunas_pg(pg)
    partes = [
        "-- Catalogo de RPG para o primeiro run (gerado por tools/export-data.py).",
        "-- Aplicado por `seed::aplicar_se_preciso` quando `dnd_classes` esta vazia.",
        "",
    ]
    total = 0
    for origem, (tabela, colunas) in sorted(tabelas.items()):
        if tabela not in CATALOGO:
            continue
        linhas = csv_com_nulos(pg, origem, colunas)
        if not linhas:
            continue
        nomes = ", ".join(f'"{c}"' for c, _t, _u in colunas)
        valores = [
            "(" + ", ".join(converter(v, t, u) for v, (_c, t, u) in zip(linha, colunas)) + ")"
            for linha in linhas
        ]
        partes.append(f'INSERT INTO "{tabela}" ({nomes}) VALUES\n' + ",\n".join(valores) + ";")
        total += len(linhas)
        print(f"  {tabela:20} {len(linhas):5} linhas")
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_text("\n".join(partes) + "\n")
    print(f"seed: {total} linhas -> {destino} ({destino.stat().st_size // 1024} kB)")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--pg", required=True, help="DSN do Postgres de origem")
    parser.add_argument("--db", required=True, help="arquivo .db do SQLite de destino")
    parser.add_argument(
        "--so-schema", action="store_true", help="só cria o banco, sem exportar dados"
    )
    parser.add_argument(
        "--seed",
        metavar="ARQUIVO",
        help="em vez de criar o banco, grava os INSERTs do catálogo (classes, espécies, "
        "antecedentes, talentos, itens, magias e monstros) no arquivo indicado — é o "
        "conteúdo que o binário embute para o primeiro run",
    )
    args = parser.parse_args()

    if args.seed:
        gerar_seed(args.pg, Path(args.seed))
        return

    db = Path(args.db)
    for sufixo in ("", "-wal", "-shm"):
        Path(f"{db}{sufixo}").unlink(missing_ok=True)

    print(f"==> schema: {SCHEMA.relative_to(RAIZ)}")
    rodar(["sqlite3", str(db)], SCHEMA.read_text())

    if args.so_schema:
        print(f"banco criado em {db}")
        return

    tabelas = colunas_pg(args.pg)
    if not tabelas:
        sys.exit("nenhuma tabela encontrada no Postgres")

    inserts: list[str] = []
    contagem: dict[str, int] = {}
    for origem, (tabela, colunas) in sorted(tabelas.items()):
        # Colunas que só existem no Postgres (ex.: `tasks.search`, gerada)
        # saem fora: o destino manda.
        existentes = set(colunas_sqlite(db, tabela))
        colunas = [c for c in colunas if c[0] in existentes]
        if not colunas:
            contagem[tabela] = 0
            continue
        linhas = csv_com_nulos(args.pg, origem, colunas)
        if not linhas:
            contagem[tabela] = 0
            continue
        nomes = ", ".join(f'"{c}"' for c, _t, _u in colunas)
        valores = [
            "(" + ", ".join(converter(v, t, u) for v, (_c, t, u) in zip(linha, colunas)) + ")"
            for linha in linhas
        ]
        inserts.append(f'INSERT INTO "{tabela}" ({nomes}) VALUES\n' + ",\n".join(valores) + ";")
        contagem[tabela] = len(linhas)
        print(f"  {tabela:24} {len(linhas):6} linhas")

    corpo = "PRAGMA foreign_keys = OFF;\nBEGIN;\n" + "\n".join(inserts) + "\nCOMMIT;\n"
    rodar(["sqlite3", str(db)], corpo)

    # O sqlx recusa rodar as migrações num banco que já tem as tabelas mas não
    # tem o registro em `_sqlx_migrations`: grava o registro da 0001_init.
    checksum = hashlib.sha384(SCHEMA.read_bytes()).hexdigest()
    rodar(
        ["sqlite3", str(db)],
        """
        CREATE TABLE IF NOT EXISTS _sqlx_migrations (
            version BIGINT PRIMARY KEY,
            description TEXT NOT NULL,
            installed_on TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            success BOOLEAN NOT NULL,
            checksum BLOB NOT NULL,
            execution_time BIGINT NOT NULL
        );
        INSERT INTO _sqlx_migrations (version, description, success, checksum, execution_time)
        VALUES (1, 'init', 1, X'%s', 0);
        """ % checksum,
    )

    print("==> conferência")
    problemas = 0
    for tabela, esperado in sorted(contagem.items()):
        obtido = rodar(["sqlite3", str(db), f'select count(*) from "{tabela}";']).strip()
        if int(obtido) != esperado:
            print(f"  DIVERGE {tabela}: postgres={esperado} sqlite={obtido}")
            problemas += 1
    fk = rodar(["sqlite3", str(db), "pragma foreign_key_check;"]).strip()
    if fk:
        print("  foreign_key_check encontrou problemas:")
        print("   ", fk.replace("\n", "\n    "))
        problemas += 1
    if problemas:
        sys.exit(f"{problemas} problema(s) na conferência")
    print(f"OK: {sum(contagem.values())} linhas em {len(contagem)} tabelas -> {db}")


if __name__ == "__main__":
    main()
