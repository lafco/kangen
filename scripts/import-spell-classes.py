#!/usr/bin/env python3
"""Preenche no banco a lista de classes e subclasses de cada magia do catálogo.

Fonte: `data/generated/gendata-spell-source-lookup.json`, do 5e.tools — a
tabela que o site usa para montar as listas por classe e por subclasse. Cada
magia aparece uma vez por livro em que foi impressa, com a lista de `class` e
a de `subclass` daquele livro.

Regra: a magia do PHB 2024 (`XPHB`) usa a lista `XPHB`; as duas que só existem
em 2014 (`branding smite`, `feeblemind`) usam a lista `PHB`. Só entram
subclasses definidas no mesmo livro da magia — as de outros livros não têm
ficha no catálogo de classes.

Uso:

    scripts/import-spell-classes.py                  # escreve o SQL em stdout
    scripts/import-spell-classes.py --out /tmp/classes.sql
    scripts/import-spell-classes.py --preview        # confere antes de carregar
    scripts/import-spell-classes.py --preview Fireball "Find Familiar"

O SQL é de atualização, não de criação: ele só mexe em `classes`,
`subclasses` e `updated_at` do catálogo global (`project_id IS NULL`), por
nome, e preserva o resto — texto, tradução, notas, cor, posição. Para carregar:

    psql "$DATABASE_URL" -f /tmp/classes.sql

Rodar de novo não muda nada (o resultado é o mesmo conjunto). Depois de rodar
o `import-spells.py` não é preciso rodar este: o de magias não toca em
`classes`/`subclasses`.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from dnd5e import download, quote, warn

# Livros na ordem de prioridade: a magia de 2024 vence.
BOOKS = ["XPHB", "PHB"]


def class_lists(info: dict) -> tuple[list[str], list[str]]:
    """Classes e subclasses de uma magia, no livro de maior prioridade."""
    return pick_lists([("", info)])


def subclass_labels(by_class: dict, book: str) -> list[str]:
    """`{"Fighter": {"XPHB": {"Eldritch Knight": {...}}}}` -> "Fighter (Eldritch Knight)"."""
    labels: list[str] = []
    for class_name, by_source in by_class.items():
        if not isinstance(by_source, dict):
            continue
        for source, by_key in by_source.items():
            # Só a subclasse definida no livro da magia.
            if source != book or not isinstance(by_key, dict):
                continue
            for key, value in by_key.items():
                name = ""
                if isinstance(value, dict):
                    name = (value.get("name") or "").strip()
                labels.append(f"{class_name} ({name or key})")
    return labels


def index_spells(data: dict) -> dict[str, tuple[list[str], list[str]]]:
    """Nome da magia (minúsculo) -> (classes, subclasses).

    A mesma magia aparece uma vez por livro em que foi impressa. A ocorrência
    do próprio livro da lista vence (`xphb` para a lista `XPHB`): é a que traz
    a subclasse de 2024 (Fiend Patron) em vez da de 2014 (The Fiend).
    """
    occurrences: dict[str, list[tuple[str, dict]]] = {}
    for book, spells in data.items():
        if not isinstance(spells, dict):
            continue
        for name, info in spells.items():
            if not isinstance(info, dict):
                warn(f"entrada de magia inesperada: {name}")
                continue
            occurrences.setdefault(name, []).append((str(book), info))

    index: dict[str, tuple[list[str], list[str]]] = {}
    for name, entries in occurrences.items():
        classes, subclasses = pick_lists(entries)
        if classes or subclasses:
            index[name] = (classes, subclasses)
    return index


def pick_lists(entries: list[tuple[str, dict]]) -> tuple[list[str], list[str]]:
    """Listas da magia, no livro de maior prioridade que as tiver."""
    for same_book in (True, False):
        for book in BOOKS:
            for outer, info in entries:
                if same_book and outer.upper() != book:
                    continue
                classes = (info.get("class") or {}).get(book) or {}
                if not classes:
                    continue
                subclasses = (info.get("subclass") or {}).get(book) or {}
                return sorted(classes), sorted(subclass_labels(subclasses, book))
    return [], []


def array(values: list[str]) -> str:
    if not values:
        return "'{}'::text[]"
    return "ARRAY[" + ", ".join(quote(value) for value in values) + "]::text[]"


def sql_update(name: str, classes: list[str], subclasses: list[str]) -> str:
    return (
        "UPDATE spells SET "
        f"classes = {array(classes)}, subclasses = {array(subclasses)}, updated_at = now() "
        f"WHERE project_id IS NULL AND lower(name) = {quote(name)};"
    )


def preview(index: dict[str, tuple[list[str], list[str]]], wanted: set[str]) -> None:
    """Lista o que será gravado, para conferir antes de carregar."""
    rows = [
        (name, classes, subclasses)
        for name, (classes, subclasses) in sorted(index.items())
        if not wanted or name in wanted
    ]
    for name, classes, subclasses in rows:
        print(f"{name.title()}: {', '.join(classes) or '—'}")
        if subclasses:
            for label in subclasses:
                print(f"  · {label}")
    print(f"\n{len(rows)} magias com lista de classe ou subclasse", file=sys.stderr)


def main() -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--out", default="", help="arquivo .sql de saída (padrão: stdout)")
    parser.add_argument(
        "--cache-dir", default="/tmp/kangen-spell-classes", help="cache do JSON do 5e.tools"
    )
    parser.add_argument("--fetch", action="store_true", help="baixa de novo, ignorando o cache")
    parser.add_argument(
        "--preview",
        nargs="*",
        default=None,
        help="magias para imprimir em texto (sem nomes: todas)",
    )
    parser.add_argument(
        "--names",
        default="",
        help="arquivo com nomes de magia do catálogo (um por linha) para comparar",
    )
    args = parser.parse_args()

    cache = Path(args.cache_dir)
    lookup = download(cache, "gendata-spell-source-lookup.json", args.fetch, "generated")
    index = index_spells(lookup)

    if args.names:
        catalog = [
            line.strip()
            for line in Path(args.names).read_text(encoding="utf-8").splitlines()
            if line.strip()
        ]
        missing = [name for name in catalog if name.lower() not in index]
        print(
            f"{len(catalog) - len(missing)} de {len(catalog)} magias do catálogo com lista; "
            f"{len(missing)} sem",
            file=sys.stderr,
        )
        for name in missing:
            print(f"sem lista: {name}", file=sys.stderr)

    if args.preview is not None:
        preview(index, {name.lower() for name in args.preview})
        return 0

    statements = [
        "-- Classes e subclasses de cada magia do catálogo (PHB 2024), gerado por",
        "-- scripts/import-spell-classes.py. Atualiza só as duas listas do",
        "-- catálogo global; texto, tradução e notas ficam como estão.",
        "BEGIN;",
    ]
    statements += [sql_update(name, classes, subclasses) for name, (classes, subclasses) in sorted(index.items())]
    statements.append("COMMIT;")

    sql = "\n".join(statements) + "\n"
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(sql, encoding="utf-8")
        print(f"{len(index)} magias em {args.out} ({len(sql)} bytes)", file=sys.stderr)
    else:
        sys.stdout.write(sql)
    return 0


if __name__ == "__main__":
    sys.exit(main())
