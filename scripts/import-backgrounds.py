#!/usr/bin/env python3
"""Gera o SQL do catálogo de antecedentes do kangen a partir dos dados do 5e.tools.

Fonte: `data/backgrounds.json`, que traz os 16 antecedentes do Player's
Handbook 2024 (`XPHB`) com os aumentos de atributo, o talento de origem, as
perícias, as ferramentas e o equipamento inicial; e `data/fluff-backgrounds.json`,
com o texto de apresentação de cada um.

Uso:

    scripts/import-backgrounds.py                     # baixa/usa cache e escreve o SQL
    scripts/import-backgrounds.py --preview Acolyte Soldier
    scripts/import-backgrounds.py --out /tmp/backgrounds.sql

O SQL gerado é idempotente: conflito por `source` + `name` atualiza os textos
do livro e preserva o que é seu (`notes`, `color`, `position`, `archived`).
Para carregar:

    psql "$DATABASE_URL" -f /tmp/backgrounds.sql

O dinheiro do equipamento inicial fica como o livro imprime (8 GP, 50 GP), e
não em cobre como na coluna `value_cp` do catálogo de itens: aqui é texto,
para a ficha do antecedente ser lida como a página do livro.
"""

from __future__ import annotations

import argparse
import json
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
    "abilities",
    "ability_options",
    "feat",
    "skills",
    "tools",
    "equipment",
    "description",
    "body",
]

# Colunas que o reimport não pode sobrescrever: são suas, não do livro.
PRESERVED = {"notes", "color", "position", "archived"}

# Listas do 5e.tools -> nomes das colunas de lista.
LIST_COLUMNS = {"skills", "tools", "ability_options"}


def weighted_abilities(ability) -> list[dict]:
    """Aumentos de atributo no formato do livro: `[{from, weights}]`.

    O livro imprime dois blocos: "+2/+1" e "+1/+1/+1", os dois escolhidos
    entre os mesmos três atributos. Cada bloco vira um item da lista.
    """
    blocks: list[dict] = []
    for block in ability or []:
        choose = block.get("choose") or {}
        weighted = choose.get("weighted") or {}
        if weighted:
            blocks.append(
                {
                    "from": list(weighted.get("from") or []),
                    "weights": list(weighted.get("weights") or []),
                }
            )
            continue
        fixed = {key: value for key, value in block.items() if isinstance(value, int)}
        if fixed:
            blocks.append({"from": sorted(fixed), "weights": list(fixed.values())})
        elif block:
            warn(f"aumento de atributo não reconhecido: {block}")
    return blocks


def prof_list(value) -> list[str]:
    """Perícias/ferramentas fixas: `[{"insight": true}]` -> `["insight"]`.

    O campo pode trazer uma escolha (`{"choose": {...}}`) em vez de itens
    fixos; a lista de onde escolher fica para o card, no Markdown.
    """
    names: list[str] = []
    for block in value or []:
        if not isinstance(block, dict):
            names.append(str(block))
            continue
        for key, item in block.items():
            if key == "choose":
                options = (item or {}).get("from") or []
                names.extend(str(option) for option in options)
            elif item is True:
                names.append(key)
    return names


def entry_field(entries, prefix: str) -> str:
    """Texto de um item da lista do livro ("Feat:", "Equipment:").

    O livro imprime os traços do antecedente como uma lista de itens com nome
    ("Equipment:") e texto corrido; o `entry` de um item de lista é o texto.
    """
    for entry in entries or []:
        for item in flatten_items(entry):
            name = (item.get("name") or "").strip().rstrip(":").lower()
            if name == prefix.lower():
                text = item.get("entry") or item.get("entries") or ""
                return render_entries([text]).strip()
    return ""


def flatten_items(entry) -> list[dict]:
    """Itens de uma lista do livro, seja ela `list` ou solta no topo."""
    if not isinstance(entry, dict):
        return []
    if entry.get("type") == "list":
        return [item for item in entry.get("items") or [] if isinstance(item, dict)]
    return [entry]


def background_body(entries) -> str:
    """Traços do antecedente em Markdown: "**Feat:** Magic Initiate (Cleric)".

    O renderizador comum trata `type: item` como cabeçalho de um bloco com
    `entries`, e estes itens trazem o texto no campo `entry` (uma linha só).
    """
    lines: list[str] = []
    for entry in entries or []:
        for item in flatten_items(entry):
            name = (item.get("name") or "").strip()
            text = item.get("entry")
            if text is None:
                lines.append(render_entry(item))
                continue
            body = render(str(text)).strip()
            lines.append(f"**{name}** {body}" if name else body)
    return "\n\n".join(line for line in lines if line)


def title_case_tool(value: str) -> str:
    """"calligrapher's supplies" -> "Calligrapher's Supplies" (sem tocar no 's)."""
    return " ".join(word[:1].upper() + word[1:] for word in value.split())


def background_row(background: dict, fluff: dict | None) -> dict:
    entries = background.get("entries") or []
    abilities = weighted_abilities(background.get("ability"))
    options: list[str] = []
    for block in abilities:
        for ability in block["from"]:
            if ability not in options:
                options.append(ability)

    feat = entry_field(entries, "Feat")
    if not feat:
        # Fallback: as chaves de `feats` trazem "magic initiate; cleric|xphb".
        keys = [key.split("|")[0] for key in (background.get("feats") or {})]
        feat = ", ".join(key.split(";")[0].strip().title() for key in keys)

    return {
        "name": background["name"],
        "source": background["source"],
        "source_page": background.get("page"),
        "abilities": abilities,
        "ability_options": options,
        "feat": feat,
        "skills": prof_list(background.get("skillProficiencies")),
        "tools": [title_case_tool(tool) for tool in prof_list(background.get("toolProficiencies"))],
        "equipment": entry_field(entries, "Equipment"),
        "description": render_entries((fluff or {}).get("entries", [])),
        "body": background_body(entries),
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
    if column == "abilities":
        # `quote` já serializa lista como JSON; o cast só fixa o tipo.
        return quote(value or []) + "::jsonb"
    return quote(value)


def sql_insert(row: dict) -> str:
    columns = ", ".join(COLUMNS)
    values = ", ".join(sql_value(column, row[column]) for column in COLUMNS)
    updates = ", ".join(
        f"{column} = EXCLUDED.{column}" for column in COLUMNS if column not in PRESERVED
    )
    return (
        f"INSERT INTO dnd_backgrounds ({columns}) VALUES ({values}) "
        f"ON CONFLICT (source, name) "
        f"DO UPDATE SET {updates}, updated_at = now();"
    )


def preview(row: dict) -> str:
    """Ficha do antecedente em texto, para conferir o Markdown."""
    lines = [f"# {row['name']}", ""]
    if row["abilities"]:
        blocks = []
        for block in row["abilities"]:
            weights = "/".join(f"+{weight}" for weight in block["weights"])
            blocks.append(f"{weights} em {', '.join(block['from'])}")
        lines.append("**Atributos** " + " ou ".join(blocks))
    if row["feat"]:
        lines.append(f"**Talento** {row['feat']}")
    if row["skills"]:
        lines.append("**Perícias** " + ", ".join(row["skills"]))
    if row["tools"]:
        lines.append("**Ferramentas** " + ", ".join(row["tools"]))
    if row["equipment"]:
        lines.append(f"**Equipamento** {row['equipment']}")
    if row["description"]:
        lines += ["", row["description"]]
    lines += ["", row["body"]]
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--out", default="", help="arquivo .sql de saída (padrão: stdout)")
    parser.add_argument(
        "--cache-dir", default="/tmp/kangen-backgrounds", help="cache dos JSON do 5e.tools"
    )
    parser.add_argument("--fetch", action="store_true", help="baixa de novo, ignorando o cache")
    parser.add_argument(
        "--preview", nargs="*", default=None, help="antecedentes para imprimir em texto"
    )
    args = parser.parse_args()

    cache = Path(args.cache_dir)
    data = download(cache, "backgrounds.json", args.fetch)
    fluff_data = download(cache, "fluff-backgrounds.json", args.fetch)

    fluff = {
        (item.get("name") or "").strip().lower(): item
        for item in fluff_data.get("backgroundFluff", [])
        if item.get("source") == SOURCE
    }

    rows: list[dict] = []
    seen: set[str] = set()
    for background in data.get("background", []):
        if background.get("source") != SOURCE:
            continue
        key = background["name"].strip().lower()
        if key in seen:
            continue
        seen.add(key)
        rows.append(background_row(background, fluff.get(key)))

    rows.sort(key=lambda row: row["name"].lower())

    if args.preview is not None:
        wanted = {name.lower() for name in args.preview}
        selected = [row for row in rows if row["name"].lower() in wanted] if wanted else rows[:2]
        for row in selected:
            print(preview(row))
            print("\n" + "=" * 72 + "\n")
        return 0

    statements = [
        f"-- Catálogo de antecedentes do kangen: {SOURCE_LABEL}, gerado por",
        "-- scripts/import-backgrounds.py. Reimportar atualiza os textos do livro e",
        "-- preserva notas, cor, posição e arquivamento.",
        "BEGIN;",
    ]
    statements += [sql_insert(row) for row in rows]
    statements.append("COMMIT;")

    sql = "\n".join(statements) + "\n"
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(sql, encoding="utf-8")
        print(f"{len(rows)} antecedentes em {args.out} ({len(sql)} bytes)", file=sys.stderr)
    else:
        sys.stdout.write(sql)
    return 0


if __name__ == "__main__":
    sys.exit(main())
