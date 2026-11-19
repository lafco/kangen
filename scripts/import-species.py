#!/usr/bin/env python3
"""Gera o SQL do catálogo de espécies do kangen a partir do 5e.tools.

Fonte: `data/races.json`, que traz as 10 espécies do Player's Handbook 2024
(`XPHB`), com tipo de criatura, tamanho, deslocamento, visão no escuro,
resistências e traços; e `data/fluff-races.json`, com o texto de apresentação.

Uso:

    scripts/import-species.py                     # baixa/usa cache e escreve o SQL
    scripts/import-species.py --preview Elf Human
    scripts/import-species.py --out /tmp/species.sql

O SQL gerado é idempotente: conflito por `source` + `name` atualiza os textos
do livro e preserva o que é seu (`notes`, `color`, `position`, `archived`).
Para carregar:

    psql "$DATABASE_URL" -f /tmp/species.sql

As linhagens (Drow, Alto Elfo, Legado Infernal…) são tabelas dentro dos traços
da própria espécie no PHB 2024, não fichas separadas: ficam no Markdown de
`traits` e a interface as renderiza.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from dnd5e import array, download, quote, render_entries, warn

SOURCE = "XPHB"
SOURCE_LABEL = "PHB 2024 (XPHB)"

# Colunas do import, na ordem do INSERT.
COLUMNS = [
    "name",
    "source",
    "source_page",
    "creature_types",
    "size",
    "speed",
    "darkvision",
    "resist",
    "resist_choices",
    "skill_count",
    "skill_options",
    "description",
    "traits",
    "position",
]

# Colunas que o reimport não pode sobrescrever: são suas, não do livro.
PRESERVED = {"notes", "color", "position", "archived"}

# Colunas de lista e o tipo de cada uma.
ARRAY_COLUMNS = {
    "creature_types": "text",
    "resist": "text",
    "resist_choices": "text",
    "skill_options": "text",
}

# Perícias no formato chave da ficha (`animal handling` -> `animal_handling`).
SKILL_KEYS = {
    "sleight of hand": "sleight_of_hand",
    "animal handling": "animal_handling",
}


# ---------------------------------------------------------------------------
# Extração
# ---------------------------------------------------------------------------


def xphb(items: list[dict]) -> list[dict]:
    return [item for item in items if item.get("source") == SOURCE]


def skill_key(name: str) -> str:
    name = name.strip().lower()
    return SKILL_KEYS.get(name, name.replace(" ", "_"))


def skill_choice(race: dict) -> tuple[int, list[str]]:
    """Perícias que a espécie deixa escolher (Elfo, Humano)."""
    for choice in race.get("skillProficiencies") or []:
        if "choose" in choice:
            choose = choice["choose"]
            options = [skill_key(name) for name in choose.get("from", [])]
            return int(choose.get("count", 1)), options
        if "any" in choice:
            return int(choice["any"]), []
    return 0, []


def resistance_parts(race: dict) -> tuple[list[str], list[str]]:
    """Resistências fixas e as que a espécie deixa escolher."""
    fixed: list[str] = []
    choices: list[str] = []
    for item in race.get("resist") or []:
        if isinstance(item, str):
            fixed.append(item.lower())
        elif isinstance(item, dict) and "choose" in item:
            choices.extend(str(name).lower() for name in item["choose"].get("from", []))
    return fixed, choices


def traits_of(race: dict) -> list[dict]:
    """Traços nomeados da espécie, em Markdown, na ordem do livro."""
    out = []
    for entry in race.get("entries") or []:
        if isinstance(entry, str):
            name, body = "", render_entries([entry]).strip()
        elif isinstance(entry, dict):
            name = entry.get("name", "").strip()
            body = render_entries(entry.get("entries", [])).strip()
        else:
            continue
        if name or body:
            out.append({"name": name, "body": body})
    return out


def race_description(fluff: dict, name: str) -> str:
    for entry in xphb(fluff.get("raceFluff") or []):
        if entry.get("name") == name:
            return render_entries(entry.get("entries", [])).strip()
    return ""


def race_row(race: dict, fluff: dict, position: float) -> dict:
    fixed, choices = resistance_parts(race)
    skill_count, skill_options = skill_choice(race)
    size = "/".join(race.get("size") or [])

    return {
        "name": race["name"],
        "source": race["source"],
        "source_page": race.get("page"),
        "creature_types": list(race.get("creatureTypes") or []),
        "size": size,
        "speed": int(race.get("speed") or 30),
        "darkvision": int(race.get("darkvision") or 0),
        "resist": fixed,
        "resist_choices": choices,
        "skill_count": skill_count,
        "skill_options": skill_options,
        "description": race_description(fluff, race["name"]),
        "traits": traits_of(race),
        "position": position,
    }


# ---------------------------------------------------------------------------
# SQL
# ---------------------------------------------------------------------------


def sql_value(column: str, value) -> str:
    if column in ARRAY_COLUMNS:
        return array(list(value or []), ARRAY_COLUMNS[column])
    return quote(value)


def sql_insert(row: dict) -> str:
    columns = ", ".join(COLUMNS)
    values = ", ".join(sql_value(column, row[column]) for column in COLUMNS)
    updates = ", ".join(
        f"{column} = EXCLUDED.{column}" for column in COLUMNS if column not in PRESERVED
    )
    return (
        f"INSERT INTO dnd_species ({columns}) VALUES ({values}) "
        f"ON CONFLICT (source, name) DO UPDATE SET {updates}, updated_at = now();"
    )


def preview(row: dict) -> str:
    lines = [f"# {row['name']} ({row['source']}, p. {row['source_page']})", ""]
    lines.append(f"Tipo {', '.join(row['creature_types']) or '—'} · tamanho {row['size'] or '—'}")
    lines.append(f"Deslocamento {row['speed']} ft. · visão no escuro {row['darkvision']} ft.")
    lines.append(f"Resistências {', '.join(row['resist']) or '—'}")
    if row["resist_choices"]:
        lines.append(f"Resistência à escolha: {', '.join(row['resist_choices'])}")
    skills = ", ".join(row["skill_options"]) or "qualquer"
    lines.append(f"Perícias {row['skill_count']}: {skills}")
    lines += ["", f"Apresentação ({len(row['description'])} caracteres):", row["description"][:400], ""]
    lines.append(f"Traços: {len(row['traits'])}")
    for trait in row["traits"]:
        lines.append(f"  {trait['name'] or '(sem nome)'}: {trait['body'][:80]}")
    return "\n".join(lines)


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", default="", help="arquivo .sql de saída (padrão: stdout)")
    parser.add_argument("--cache-dir", default="/tmp/kangen-species", help="cache dos JSON do 5e.tools")
    parser.add_argument("--fetch", action="store_true", help="baixa de novo, ignorando o cache")
    parser.add_argument("--preview", nargs="*", default=None, help="espécies para imprimir em texto")
    args = parser.parse_args()

    cache = Path(args.cache_dir)
    data = download(cache, "races.json", args.fetch)
    try:
        fluff = download(cache, "fluff-races.json", args.fetch)
    except OSError as error:
        warn(f"sem o texto de apresentação ({error})")
        fluff = {}

    races = xphb(data.get("race") or [])
    rows = [race_row(race, fluff, 0) for race in races]
    rows.sort(key=lambda row: row["name"])
    for position, row in enumerate(rows, start=1):
        row["position"] = float(position)

    if args.preview is not None:
        wanted = {name.lower() for name in args.preview}
        selected = [row for row in rows if row["name"].lower() in wanted] if wanted else rows[:2]
        for row in selected:
            print(preview(row))
            print("\n" + "=" * 72 + "\n")
        return 0

    statements = [
        f"-- Catálogo de espécies do kangen: {SOURCE_LABEL}, gerado por",
        "-- scripts/import-species.py. Reimportar atualiza os textos do livro e",
        "-- preserva notas, cor, posição e arquivamento.",
        "BEGIN;",
    ]
    statements += [sql_insert(row) for row in rows]
    statements.append("COMMIT;")

    sql = "\n".join(statements) + "\n"
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(sql, encoding="utf-8")
        print(f"{len(rows)} espécies em {args.out} ({len(sql)} bytes)", file=sys.stderr)
    else:
        sys.stdout.write(sql)
    return 0


if __name__ == "__main__":
    sys.exit(main())
