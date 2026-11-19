#!/usr/bin/env python3
"""Gera o SQL do catálogo de magias do kangen a partir dos dados do 5e.tools.

Fonte: os JSON publicados em https://5e.tools/data/spells/, dois catálogos:

- `spells-xphb.json` — Player's Handbook 2024 (391 magias);
- `spells-phb.json` — Player's Handbook 2014 (361), que entra **só** para o
  nome que não existe em 2024 (hoje `branding smite` e `feeblemind`).

A regra é uma ficha por nome, com a versão de 2024 vencendo: o livro de 2024
reimprime quase tudo que o de 2014 imprimiu, e guardar as duas versões daria
duas "fireball" no catálogo — o problema que a tabela existe para evitar.

Uso:

    scripts/import-spells.py                # baixa/usa cache e escreve o SQL
    scripts/import-spells.py --out /tmp/spells.sql
    scripts/import-spells.py --preview "Fireball" "Shield"
    scripts/import-spells.py --source xphb  # só o PHB 2024

O SQL é idempotente (conflito por `source` + `name` no catálogo global) e não
sobrescreve o que é seu: `notes`, `translation`, `translated_at`, `color`,
`position` e `archived` ficam de fora do `ON CONFLICT`. Para carregar:

    psql "$DATABASE_URL" -f /tmp/spells.sql

Os alcances e as distâncias no texto ficam em pés, como no livro; a UI converte
para metros. Textos ficam em inglês: a tradução pt-BR é sob demanda (campo
`translation`).
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from dnd5e import download, render, render_entries, warn

# Catálogo na ordem de prioridade: o primeiro que tiver o nome vence.
SOURCES = ["xphb", "phb"]

SOURCE_LABELS = {
    "xphb": "PHB 2024 (XPHB)",
    "phb": "PHB 2014 (PHB)",
}

# Colunas do INSERT, na ordem da tabela (sem id/created_at/updated_at).
COLUMNS = [
    "name",
    "source",
    "source_page",
    "level",
    "school",
    "casting_time",
    "range",
    "components",
    "material",
    "duration",
    "concentration",
    "ritual",
    "attack",
    "saving_throw",
    "damage_types",
    "conditions",
    "body",
    "higher_level",
]

# Colunas que o reimport não pode sobrescrever: são suas, não do livro.
PRESERVED = {"notes", "translation", "translated_at", "color", "position", "archived"}

# Unidades de tempo de conjuração como o livro imprime.
TIME_UNITS = {"action": "action", "bonus": "bonus action", "reaction": "reaction"}

# Unidades como o livro imprime.
UNITS = {"minute": "minute", "hour": "hour", "day": "day", "round": "round"}


def plural(amount, unit: str) -> str:
    """"1 minute", "10 minutes": o livro pluraliza a unidade."""
    if amount is None:
        return unit
    return f"{amount} {unit}" if str(amount) == "1" else f"{amount} {unit}s"


def time_text(entries) -> str:
    """Tempo de conjuração: "1 action", "1 reaction, which you take when…"."""
    parts: list[str] = []
    for entry in entries or []:
        unit = TIME_UNITS.get(entry.get("unit", ""), entry.get("unit", ""))
        text = plural(entry.get("number"), unit)
        if entry.get("note"):
            # "1 action (Overgrowth)" — Plant Growth tem dois modos.
            text += f" ({render(entry['note'])})"
        if entry.get("condition"):
            # "which you take immediately after hitting … an {@variantrule
            # Unarmed Strike|XPHB}": a condição vem com a marcação do livro,
            # que sem `render` vaza crua para o card da magia.
            text += f", {render(entry['condition'])}"
        parts.append(text.strip())
    return " or ".join(part for part in parts if part)


def range_text(value: dict) -> str:
    """Alcance como o livro imprime: "Self", "Touch", "150 feet", "Self (30-foot Cone)"."""
    kind = value.get("type", "")
    distance = value.get("distance") or {}
    distance_kind = distance.get("type", "")
    amount = distance.get("amount")

    if kind == "special":
        return "Special"
    if distance_kind == "touch":
        return "Touch"
    if distance_kind == "self" and kind in ("point", "self"):
        return "Self"
    if distance_kind == "unlimited":
        return "Unlimited"
    if distance_kind == "sight":
        return "Sight"
    if kind in ("point", "self"):
        if distance_kind == "miles":
            return plural(amount, "mile")
        return f"{amount} {distance_kind}".strip()
    # Área com origem em você: "Self (30-foot Emanation)", "Self (15-foot Cone)".
    adjective = "mile" if distance_kind == "miles" else "foot"
    if kind == "sphere":
        return f"Self ({amount}-{adjective} radius)"
    return f"Self ({amount}-{adjective} {kind.title()})"


def components_text(value: dict) -> tuple[str, str]:
    """Componentes impressos e, separado, só o texto do material."""
    parts: list[str] = []
    if value.get("v"):
        parts.append("V")
    if value.get("s"):
        parts.append("S")
    material = value.get("m")
    material_text = ""
    if material:
        # O material às vezes vem como objeto ({text, cost}) em homebrew.
        material_text = material if isinstance(material, str) else str(material.get("text", ""))
        parts.append(f"M ({material_text})")
    return ", ".join(parts), material_text


def duration_text(entries) -> tuple[str, bool]:
    """Duração e se é concentração ("Concentration, up to 1 minute")."""
    concentration = any(entry.get("concentration") for entry in entries or [])
    parts: list[str] = []
    for entry in entries or []:
        kind = entry.get("type", "")
        if kind == "instant":
            parts.append("Instantaneous")
        elif kind == "permanent":
            ends = entry.get("ends") or []
            if "trigger" in ends:
                parts.append("Until dispelled or triggered")
            elif "dispel" in ends:
                parts.append("Until dispelled")
            else:
                parts.append("Permanent")
        elif kind == "special":
            parts.append("Special")
        elif kind == "timed":
            inner = entry.get("duration") or {}
            amount = inner.get("amount")
            unit = UNITS.get(inner.get("type", ""), inner.get("type", ""))
            parts.append(plural(amount, unit))
        elif kind:
            warn(f"duração não reconhecida: {kind}")
    text = " or ".join(part for part in parts if part)
    if concentration:
        text = f"Concentration, up to {text.lower()}" if text else "Concentration"
    return text, concentration


def higher_level_text(entries) -> str:
    """Parágrafo de nível superior ("Cantrip Upgrade" nos truques)."""
    parts: list[str] = []
    for entry in entries or []:
        if isinstance(entry, str):
            parts.append(render(entry))
            continue
        name = (entry.get("name") or "").strip()
        body = render_entries(entry.get("entries", []))
        parts.append(f"**{name}.** {body}" if name else body)
    return "\n\n".join(part for part in parts if part)


def spell_row(spell: dict) -> dict:
    components, material = components_text(spell.get("components") or {})
    duration, concentration = duration_text(spell.get("duration"))
    return {
        "name": spell["name"],
        "source": spell["source"],
        "source_page": spell.get("page"),
        "level": int(spell.get("level", 0)),
        "school": spell.get("school", ""),
        "casting_time": time_text(spell.get("time")),
        "range": range_text(spell.get("range") or {}),
        "components": components,
        "material": material,
        "duration": duration,
        "concentration": concentration,
        "ritual": bool(spell.get("ritual") or (spell.get("meta") or {}).get("ritual")),
        "attack": [str(item).strip().lower() for item in spell.get("spellAttack") or []],
        "saving_throw": [str(item).strip().lower() for item in spell.get("savingThrow") or []],
        "damage_types": [str(item).strip().lower() for item in spell.get("damageInflict") or []],
        "conditions": [str(item).strip().lower() for item in spell.get("conditionInflict") or []],
        "body": render_entries(spell.get("entries", [])),
        "higher_level": higher_level_text(spell.get("entriesHigherLevel")),
    }


# ---------------------------------------------------------------------------
# SQL
# ---------------------------------------------------------------------------


def quote(value) -> str:
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, (int, float)):
        return str(value)
    if isinstance(value, (dict, list)):
        text = json.dumps(value, ensure_ascii=False)
    else:
        text = str(value)
    return "'" + text.replace("'", "''") + "'"


def array(values: list) -> str:
    if not values:
        return "'{}'"
    return "ARRAY[" + ", ".join(quote(value) for value in values) + "]::text[]"


def sql_value(column: str, value) -> str:
    if column in ("attack", "saving_throw", "damage_types", "conditions"):
        return array(list(value or []))
    return quote(value)


def sql_insert(row: dict) -> str:
    columns = ", ".join(COLUMNS)
    values = ", ".join(sql_value(column, row[column]) for column in COLUMNS)
    updates = ", ".join(
        f"{column} = EXCLUDED.{column}" for column in COLUMNS if column not in PRESERVED
    )
    return (
        f"INSERT INTO spells ({columns}) VALUES ({values}) "
        f"ON CONFLICT (source, name) WHERE project_id IS NULL "
        f"DO UPDATE SET {updates}, updated_at = now();"
    )


def preview(row: dict) -> str:
    """Ficha da magia em texto, para conferir o Markdown antes de carregar."""
    level = "Truque" if row["level"] == 0 else f"{row['level']}º nível"
    tags = [level, row["school"]]
    if row["ritual"]:
        tags.append("ritual")
    if row["concentration"]:
        tags.append("concentração")
    lines = [f"# {row['name']}", "", " · ".join(tags), ""]
    lines.append(
        f"**Tempo** {row['casting_time']} · **Alcance** {row['range']} · "
        f"**Duração** {row['duration']}"
    )
    lines.append(f"**Componentes** {row['components']}")
    if row["attack"]:
        lines.append("**Ataque** " + ", ".join(row["attack"]))
    if row["saving_throw"]:
        lines.append("**Resistência** " + ", ".join(row["saving_throw"]))
    if row["damage_types"]:
        lines.append("**Dano** " + ", ".join(row["damage_types"]))
    lines += ["", row["body"]]
    if row["higher_level"]:
        lines += ["", row["higher_level"]]
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--out", default="", help="arquivo .sql de saída (padrão: stdout)")
    parser.add_argument(
        "--cache-dir", default="/tmp/kangen-spells", help="cache dos JSON do 5e.tools"
    )
    parser.add_argument("--fetch", action="store_true", help="baixa de novo, ignorando o cache")
    parser.add_argument("--preview", nargs="*", default=None, help="magias para imprimir em texto")
    parser.add_argument(
        "--source",
        action="append",
        choices=SOURCES,
        help="fonte a importar; repetível (padrão: todas, na ordem de prioridade)",
    )
    args = parser.parse_args()

    chosen = args.source or SOURCES
    cache = Path(args.cache_dir)

    rows: list[dict] = []
    seen: set[str] = set()
    for source in chosen:
        data = download(cache, f"spells-{source}.json", args.fetch, "spells")
        for spell in data.get("spell", []):
            key = spell["name"].strip().lower()
            # Uma ficha por nome: a fonte de maior prioridade vence.
            if key in seen:
                continue
            seen.add(key)
            rows.append(spell_row(spell))

    rows.sort(key=lambda row: (row["level"], row["name"].lower()))

    if args.preview is not None:
        wanted = {name.lower() for name in args.preview}
        selected = [row for row in rows if row["name"].lower() in wanted] if wanted else rows[:2]
        for row in selected:
            print(preview(row))
            print("\n" + "=" * 72 + "\n")
        return 0

    statements = [
        "-- Catálogo de magias do kangen: "
        + " + ".join(SOURCE_LABELS[source] for source in chosen)
        + ", gerado por",
        "-- scripts/import-spells.py. Reimportar atualiza os textos do livro e",
        "-- preserva notas, tradução, cor, posição e arquivamento.",
        "BEGIN;",
    ]
    statements += [sql_insert(row) for row in rows]
    statements.append("COMMIT;")

    sql = "\n".join(statements) + "\n"
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(sql, encoding="utf-8")
        print(f"{len(rows)} magias em {args.out} ({len(sql)} bytes)", file=sys.stderr)
    else:
        sys.stdout.write(sql)
    return 0


if __name__ == "__main__":
    sys.exit(main())
