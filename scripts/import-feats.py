#!/usr/bin/env python3
"""Gera o SQL do catálogo de talentos do kangen a partir dos dados do 5e.tools.

Fonte: `data/feats.json`, com os 77 talentos do Player's Handbook 2024
(`XPHB`). O livro os divide em quatro categorias: origem (`O`), geral (`G`),
estilo de luta (`FS`) e dádiva épica (`EB`); o nome de cada benefício vem nos
`entries`, em Markdown.

Uso:

    scripts/import-feats.py                     # baixa/usa cache e escreve o SQL
    scripts/import-feats.py --preview Alert "Boon of Fate"
    scripts/import-feats.py --out /tmp/feats.sql

O SQL gerado é idempotente: conflito por `source` + `name` atualiza os textos
do livro e preserva o que é seu (`notes`, `color`, `position`, `archived`).
Para carregar:

    psql "$DATABASE_URL" -f /tmp/feats.sql

O pré-requisito fica em texto, como o livro imprime ("Level 4, Charisma 13"):
as formas mudam a cada talento, de nível a proficiência de armadura.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from dnd5e import download, quote, render, render_entries, render_entry, warn

SOURCE = "XPHB"
SOURCE_LABEL = "PHB 2024 (XPHB)"

# Colunas do INSERT, na ordem da tabela (sem id/created_at/updated_at).
COLUMNS = [
    "name",
    "source",
    "source_page",
    "category",
    "prerequisite",
    "repeatable",
    "body",
]

# Colunas que o reimport não pode sobrescrever: são suas, não do livro.
PRESERVED = {"notes", "color", "position", "archived"}

# Categorias do livro, no código do 5e.tools.
CATEGORIES = {"O", "G", "FS", "EB"}

ABILITY_NAMES = {
    "str": "Strength",
    "dex": "Dexterity",
    "con": "Constitution",
    "int": "Intelligence",
    "wis": "Wisdom",
    "cha": "Charisma",
}

ARMOR_NAMES = {
    "light": "Light armor",
    "medium": "Medium armor",
    "heavy": "Heavy armor",
    "shield": "Shield",
}

WEAPON_NAMES = {
    "simple": "Simple weapon",
    "martial": "Martial weapon",
}

# Chaves de pré-requisito que o livro imprime como uma frase.
PREREQ_SIMPLE = {
    "spellcasting2020": "Spellcasting or Pact Magic feature",
    "spellcastingFeature": "Spellcasting feature",
    "psionics": "Psionic Power feature",
    "fightingStyle": "Fighting Style feature",
}


def category_of(feat: dict) -> str:
    """Código da categoria, sem as marcas de subclasse (`FS:P` -> `FS`)."""
    raw = feat.get("category", "")
    if isinstance(raw, list):
        raw = "".join(str(item) for item in raw)
    code = str(raw).split(":")[0].strip()
    if code and code not in CATEGORIES:
        warn(f"categoria de talento desconhecida em {feat.get('name')}: {raw}")
        return ""
    return code


def prerequisite_of(feat: dict) -> str:
    """Pré-requisito como o livro imprime, ou vazio quando não pede nada."""
    parts: list[str] = []
    for block in feat.get("prerequisite") or []:
        if not isinstance(block, dict):
            parts.append(str(block))
            continue
        for key, value in block.items():
            if key == "level":
                parts.append(f"Level {value}")
            elif key == "ability":
                # `[{"cha": 13}]`: um mínimo por atributo.
                for group in value or []:
                    for ability, minimum in group.items():
                        name = ABILITY_NAMES.get(ability, ability.title())
                        parts.append(f"{name} {minimum}")
            elif key == "proficiency":
                for group in value or []:
                    for kind, name in group.items():
                        label = (
                            ARMOR_NAMES.get(name)
                            or WEAPON_NAMES.get(name)
                            or f"{name} proficiency"
                        )
                        parts.append(f"{label} proficiency" if kind == "armor" else label)
            elif key == "feature":
                features = value if isinstance(value, list) else [value]
                parts.append(", ".join(f"{item} feature" for item in features))
            elif key == "otherSummary":
                summary = value.get("entrySummary") or ""
                detail = render(value.get("entry") or "")
                # "Special" sozinho não diz nada: o texto do livro diz.
                parts.append(detail or summary)
            elif key in PREREQ_SIMPLE:
                parts.append(PREREQ_SIMPLE[key])
            elif key == "campaign":
                parts.append(f"{value} campaign")
            else:
                warn(f"pré-requisito não reconhecido em {feat.get('name')}: {key}")
                parts.append(render(str(value)))
    # Repetidos (o livro às vezes repete o nível por subclasse) saem uma vez.
    unique: list[str] = []
    for part in parts:
        if part and part not in unique:
            unique.append(part)
    return ", ".join(unique)


def feat_body(entries) -> str:
    """Benefícios do talento em Markdown, com o nome de cada um em negrito.

    O renderizador comum desce um nível nos blocos `entries` e perde o nome
    ("**Initiative Proficiency.** …"); no talento é justamente o nome de cada
    benefício que o livro imprime.
    """
    return "\n\n".join(part for part in (feat_entry(e) for e in entries or []) if part.strip())


def feat_entry(entry) -> str:
    if isinstance(entry, str):
        return render(entry)
    if isinstance(entry, list):
        return feat_body(entry)
    if not isinstance(entry, dict):
        return str(entry)
    if entry.get("type") == "entries" and entry.get("name"):
        body = feat_body(entry.get("entries"))
        return f"**{render(str(entry['name'])).strip()}.** {body}"
    return render_entry(entry)


def feat_row(feat: dict) -> dict:
    return {
        "name": feat["name"],
        "source": feat["source"],
        "source_page": feat.get("page"),
        "category": category_of(feat),
        "prerequisite": prerequisite_of(feat),
        "repeatable": bool(feat.get("repeatable")),
        "body": feat_body(feat.get("entries", [])),
    }


# ---------------------------------------------------------------------------
# SQL
# ---------------------------------------------------------------------------


def sql_insert(row: dict) -> str:
    columns = ", ".join(COLUMNS)
    values = ", ".join(quote(row[column]) for column in COLUMNS)
    updates = ", ".join(
        f"{column} = EXCLUDED.{column}" for column in COLUMNS if column not in PRESERVED
    )
    return (
        f"INSERT INTO dnd_feats ({columns}) VALUES ({values}) "
        f"ON CONFLICT (source, name) "
        f"DO UPDATE SET {updates}, updated_at = now();"
    )


def preview(row: dict) -> str:
    """Ficha do talento em texto, para conferir o Markdown."""
    tags = [row["category"] or "sem categoria"]
    if row["repeatable"]:
        tags.append("repetível")
    lines = [f"# {row['name']}", "", " · ".join(tags), ""]
    if row["prerequisite"]:
        lines.append(f"**Pré-requisito** {row['prerequisite']}")
        lines.append("")
    lines.append(row["body"])
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--out", default="", help="arquivo .sql de saída (padrão: stdout)")
    parser.add_argument(
        "--cache-dir", default="/tmp/kangen-feats", help="cache dos JSON do 5e.tools"
    )
    parser.add_argument("--fetch", action="store_true", help="baixa de novo, ignorando o cache")
    parser.add_argument("--preview", nargs="*", default=None, help="talentos para imprimir em texto")
    args = parser.parse_args()

    cache = Path(args.cache_dir)
    data = download(cache, "feats.json", args.fetch)

    rows: list[dict] = []
    seen: set[str] = set()
    for feat in data.get("feat", []):
        if feat.get("source") != SOURCE:
            continue
        key = feat["name"].strip().lower()
        if key in seen:
            continue
        seen.add(key)
        rows.append(feat_row(feat))

    rows.sort(key=lambda row: (row["category"], row["name"].lower()))

    if args.preview is not None:
        wanted = {name.lower() for name in args.preview}
        selected = [row for row in rows if row["name"].lower() in wanted] if wanted else rows[:2]
        for row in selected:
            print(preview(row))
            print("\n" + "=" * 72 + "\n")
        return 0

    statements = [
        f"-- Catálogo de talentos do kangen: {SOURCE_LABEL}, gerado por",
        "-- scripts/import-feats.py. Reimportar atualiza os textos do livro e",
        "-- preserva notas, cor, posição e arquivamento.",
        "BEGIN;",
    ]
    statements += [sql_insert(row) for row in rows]
    statements.append("COMMIT;")

    sql = "\n".join(statements) + "\n"
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(sql, encoding="utf-8")
        print(f"{len(rows)} talentos em {args.out} ({len(sql)} bytes)", file=sys.stderr)
    else:
        sys.stdout.write(sql)
    return 0


if __name__ == "__main__":
    sys.exit(main())
