#!/usr/bin/env python3
"""Gera o SQL do catálogo de itens do kangen a partir dos dados do 5e.tools.

Fonte: dois catálogos do 5e.tools, na ordem de prioridade em que entram:

- `data/items-base.json` — o equipamento do Player's Handbook 2024 (`XPHB`):
  94 armas, armaduras e escudos, com dano, propriedades e maestria;
- `data/items.json` — os outros 123 itens do PHB 2024 (focos, pacotes,
  montarias, veículos, ferramentas, bens) e os 584 itens mágicos do Dungeon
  Master's Guide 2024 (`XDMG`).

A regra é uma ficha por nome, com o equipamento do PHB vencendo: os dois
livros reimprimem a mesma lista de equipamento, e guardar as duas daria dois
"acid" no catálogo. O item entra como `gear` (raridade vazia) ou `magic`
(raridade do livro); a coluna do board continua sendo o acervo da campanha.

Uso:

    scripts/import-items.py                       # baixa/usa cache e escreve o SQL
    scripts/import-items.py --kind gear           # só o equipamento
    scripts/import-items.py --preview "Longsword" "Bag of Holding"
    scripts/import-items.py --out /tmp/items.sql

O SQL gerado é idempotente (conflito por `source` + `name`) e não sobrescreve
o que é seu: `notes`, `color`, `position` e `archived` ficam de fora do
`ON CONFLICT`. Para carregar:

    psql "$DATABASE_URL" -f /tmp/items.sql

O preço fica em moedas de cobre, como o 5e.tools publica (1500 = 15 PO), e o
peso em libras; a interface converte. Textos ficam em inglês, como no resto
dos catálogos.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from dnd5e import download, quote, render, render_entries, warn

SOURCES = ["xphb", "xdmg"]

# Livro de cada fonte e o que ela cobre no catálogo.
SOURCE_LABELS = {
    "xphb": "PHB 2024 (XPHB)",
    "xdmg": "DMG 2024 (XDMG)",
}

# Código do 5e.tools -> livro. O `|XPHB` etc. no fim do código é a fonte.
SOURCE_CODES = {"XPHB": "xphb", "XDMG": "xdmg"}

# Colunas do INSERT, na ordem da tabela (sem id/created_at/updated_at).
COLUMNS = [
    "name",
    "source",
    "source_page",
    "kind",
    "type_code",
    "item_type",
    "rarity",
    "attunement",
    "weight",
    "value_cp",
    "damage",
    "range",
    "properties",
    "mastery",
    "armor_class",
    "strength_req",
    "stealth_disadvantage",
    "body",
]

# Colunas que o reimport não pode sobrescrever: são suas, não do livro.
PRESERVED = {"notes", "color", "position", "archived"}

LIST_COLUMNS = {"properties", "mastery"}

# Tipo de dano como o livro abrevia.
DAMAGE_TYPES = {"B": "bludgeoning", "P": "piercing", "S": "slashing"}

# Tipos de armadura cuja CA soma o modificador de Destreza.
ARMOR_DEX = {"LA", "MA"}

# Tesouro do DMG (arte, gema, moeda, barra, bem de troca): fica fora do
# catálogo de itens, que é equipamento e item mágico. Sem isso, "Diamond" e
# "Gold Bar" viram equipamento ao lado do "Longsword".
TREASURE_TYPES = {"$A", "$C", "$G", "TB", "TG"}


def split_code(value) -> tuple[str, str]:
    """`"M|XPHB"` -> `("M", "xphb")`; sem fonte, a fonte fica vazia."""
    text = str(value or "").strip()
    code, _, source = text.partition("|")
    return code.strip(), SOURCE_CODES.get(source.strip().upper(), "")


def type_labels(base: dict) -> dict[tuple[str, str], str]:
    """Código do tipo -> nome por extenso ("MA" -> "Medium Armor")."""
    labels: dict[tuple[str, str], str] = {}
    for item_type in base.get("itemType", []):
        code = str(item_type.get("abbreviation") or "").strip()
        source = SOURCE_CODES.get(str(item_type.get("source") or "").upper(), "")
        if code and source:
            labels[(code, source)] = item_type.get("name") or code
    return labels


def property_labels(base: dict) -> dict[tuple[str, str], str]:
    """Código da propriedade -> nome ("2H" -> "Two-Handed")."""
    labels: dict[tuple[str, str], str] = {}
    for prop in base.get("itemProperty", []):
        code = str(prop.get("abbreviation") or "").strip()
        source = SOURCE_CODES.get(str(prop.get("source") or "").upper(), "")
        if not code or not source:
            continue
        entries = prop.get("entries") or []
        name = ""
        if entries and isinstance(entries[0], dict):
            name = (entries[0].get("name") or "").strip()
        labels[(code, source)] = name or code
    return labels


def lookup(labels: dict[tuple[str, str], str], code: str, source: str) -> str:
    """Nome do código na fonte do item; sem ele, cai em qualquer livro."""
    if (code, source) in labels:
        return labels[(code, source)]
    for (candidate, _), name in labels.items():
        if candidate == code:
            return name
    return code


def damage_text(item: dict) -> str:
    """Dano da arma: "1d8 slashing" (com a versátil: "1d10 versatile")."""
    base = item.get("dmg1") or ""
    if not base:
        return ""
    kind = DAMAGE_TYPES.get(item.get("dmgType") or "", item.get("dmgType") or "")
    text = f"{base} {kind}".strip()
    if item.get("dmg2"):
        text += f" ({item['dmg2']} versatile)"
    return text


def armor_text(item: dict, type_code: str) -> str:
    """CA como o livro imprime: "11 + Dex modifier", "16", "+2"."""
    ac = item.get("ac")
    if ac is None:
        return ""
    if type_code == "S":
        return f"+{ac}"
    if type_code in ARMOR_DEX:
        text = f"{ac} + Dex modifier"
        if type_code == "MA":
            text += " (max 2)"
        return text
    return str(ac)


def attunement_text(item: dict) -> str:
    """Sintonização impressa ("Requires Attunement by a Spellcaster")."""
    value = item.get("reqAttune")
    if not value:
        return ""
    if value is True:
        return "Requires Attunement"
    return "Requires Attunement " + render(str(value)).strip()


def text_field(value, default: str = "") -> str:
    """Texto do livro pode vir como string ou lista de entradas."""
    if not value:
        return default
    if isinstance(value, str):
        return render(value)
    return render_entries(value)


def item_row(
    item: dict,
    source: str,
    kind: str,
    labels: dict[tuple[str, str], str],
    properties: dict[tuple[str, str], str],
    base_items: dict[str, dict],
) -> dict:
    type_code, type_source = split_code(item.get("type"))
    # Item mágico que não traz tipo é maravilhoso (Bag of Holding, anel…).
    item_type = lookup(labels, type_code, type_source or source) if type_code else ""
    if not type_code:
        if kind == "magic":
            type_code, item_type = "W", "Wondrous Item"
        else:
            type_code, item_type = "OTH", "Other"

    # A arma mágica ("+1 Longsword") herda dano e propriedades da arma base.
    base = base_items.get(str(item.get("baseItem") or "").split("|")[0].lower())
    merged = dict(base or {})
    merged.update({key: value for key, value in item.items() if value is not None})

    rarity = str(item.get("rarity") or "").strip().lower()
    if rarity == "none":
        rarity = ""

    weight = merged.get("weight")
    value = merged.get("value")
    strength = merged.get("strength")

    names = []
    for code in merged.get("property") or []:
        code_text, code_source = split_code(code)
        names.append(lookup(properties, code_text, code_source or source))
    mastery = [
        str(code).split("|")[0].strip()
        for code in (merged.get("mastery") or [])
        if str(code).split("|")[0].strip()
    ]

    body = text_field(item.get("entries"))
    if not body and kind == "magic":
        # Equipamento comum não tem texto próprio (as regras de arma e
        # armadura são do tipo), mas item mágico sem texto é perda de dado.
        variants = [
            str(name).split("|")[0] for name in (item.get("variants") or item.get("items") or [])
        ]
        if variants:
            body = "Variants: " + ", ".join(variants)
        else:
            warn(f"item mágico sem texto: {item.get('name')}")

    return {
        "name": item["name"],
        "source": item["source"],
        "source_page": item.get("page"),
        "kind": kind,
        "type_code": type_code,
        "item_type": item_type,
        "rarity": rarity,
        "attunement": attunement_text(item),
        "weight": weight if isinstance(weight, (int, float)) else None,
        "value_cp": value if isinstance(value, int) else None,
        "damage": damage_text(merged),
        "range": text_field(merged.get("range")),
        "properties": names,
        "mastery": mastery,
        "armor_class": armor_text(merged, type_code),
        "strength_req": int(strength) if str(strength or "").isdigit() else None,
        "stealth_disadvantage": bool(merged.get("stealth")),
        "body": body,
    }


# ---------------------------------------------------------------------------
# SQL
# ---------------------------------------------------------------------------


def sql_value(column: str, value) -> str:
    if column in LIST_COLUMNS:
        values = list(value or [])
        if not values:
            return "'{}'::text[]"
        return "ARRAY[" + ", ".join(quote(item) for item in values) + "]::text[]"
    return quote(value)


def sql_insert(row: dict) -> str:
    columns = ", ".join(COLUMNS)
    values = ", ".join(sql_value(column, row[column]) for column in COLUMNS)
    updates = ", ".join(
        f"{column} = EXCLUDED.{column}" for column in COLUMNS if column not in PRESERVED
    )
    return (
        f"INSERT INTO dnd_items ({columns}) VALUES ({values}) "
        f"ON CONFLICT (source, name) "
        f"DO UPDATE SET {updates}, updated_at = now();"
    )


def preview(row: dict) -> str:
    """Ficha do item em texto, para conferir o Markdown."""
    tags = [row["item_type"] or row["type_code"]]
    if row["rarity"]:
        tags.append(row["rarity"])
    if row["attunement"]:
        tags.append("sintonização")
    lines = [f"# {row['name']}", "", " · ".join(tags), ""]
    numbers = []
    if row["damage"]:
        numbers.append(f"**Dano** {row['damage']}")
    if row["range"]:
        numbers.append(f"**Alcance** {row['range']}")
    if row["armor_class"]:
        numbers.append(f"**CA** {row['armor_class']}")
    if row["properties"]:
        numbers.append("**Propriedades** " + ", ".join(row["properties"]))
    if row["mastery"]:
        numbers.append("**Maestria** " + ", ".join(row["mastery"]))
    if row["weight"] is not None:
        numbers.append(f"**Peso** {row['weight']} lb")
    if row["value_cp"] is not None:
        numbers.append(f"**Preço** {row['value_cp'] / 100:g} PO")
    if numbers:
        lines += [" · ".join(numbers), ""]
    if row["attunement"]:
        lines.append(f"**{row['attunement']}**")
        lines.append("")
    lines.append(row["body"])
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--out", default="", help="arquivo .sql de saída (padrão: stdout)")
    parser.add_argument(
        "--cache-dir", default="/tmp/kangen-items", help="cache dos JSON do 5e.tools"
    )
    parser.add_argument("--fetch", action="store_true", help="baixa de novo, ignorando o cache")
    parser.add_argument("--preview", nargs="*", default=None, help="itens para imprimir em texto")
    parser.add_argument(
        "--kind",
        action="append",
        choices=["gear", "magic"],
        help="só equipamento (`gear`) ou só item mágico (`magic`); repetível",
    )
    args = parser.parse_args()

    cache = Path(args.cache_dir)
    base = download(cache, "items-base.json", args.fetch)
    items = download(cache, "items.json", args.fetch)

    labels = type_labels(base)
    properties = property_labels(base)

    base_items: dict[str, dict] = {}
    for entry in base.get("baseitem", []):
        if entry.get("source") in ("XPHB", "XDMG"):
            base_items[entry["name"].strip().lower()] = entry

    wanted = set(args.kind or ["gear", "magic"])
    rows: list[dict] = []
    seen: set[str] = set()

    # Primeiro o equipamento do PHB (base + itens), depois os itens mágicos do
    # DMG: o nome que os dois livros reimprimem fica com o PHB.
    for source in SOURCES:
        for entry in base.get("baseitem", []):
            if entry.get("source") != source.upper() or "gear" not in wanted:
                continue
            key = entry["name"].strip().lower()
            if key in seen:
                continue
            seen.add(key)
            rows.append(item_row(entry, source, "gear", labels, properties, base_items))

        for entry in items.get("item", []):
            if entry.get("source") != source.upper():
                continue
            kind = "gear" if str(entry.get("rarity") or "").lower() in ("", "none") else "magic"
            if kind not in wanted:
                continue
            if kind == "gear" and split_code(entry.get("type"))[0] in TREASURE_TYPES:
                continue
            key = entry["name"].strip().lower()
            if key in seen:
                continue
            seen.add(key)
            rows.append(item_row(entry, source, kind, labels, properties, base_items))

    rows.sort(key=lambda row: (row["kind"], row["item_type"], row["name"].lower()))

    if args.preview is not None:
        wanted_names = {name.lower() for name in args.preview}
        selected = (
            [row for row in rows if row["name"].lower() in wanted_names]
            if wanted_names
            else rows[:2]
        )
        for row in selected:
            print(preview(row))
            print("\n" + "=" * 72 + "\n")
        return 0

    statements = [
        "-- Catálogo de itens do kangen: equipamento do "
        + SOURCE_LABELS["xphb"]
        + " e itens mágicos do",
        f"-- {SOURCE_LABELS['xdmg']}, gerado por scripts/import-items.py. Reimportar",
        "-- atualiza os textos do livro e preserva notas, cor, posição e arquivamento.",
        "BEGIN;",
    ]
    statements += [sql_insert(row) for row in rows]
    statements.append("COMMIT;")

    sql = "\n".join(statements) + "\n"
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(sql, encoding="utf-8")
        print(f"{len(rows)} itens em {args.out} ({len(sql)} bytes)", file=sys.stderr)
    else:
        sys.stdout.write(sql)
    return 0


if __name__ == "__main__":
    sys.exit(main())
