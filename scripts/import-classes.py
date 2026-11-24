#!/usr/bin/env python3
"""Gera o SQL do catálogo de classes do kangen a partir do 5e.tools.

Fonte: os JSON publicados em https://5e.tools/data/class/ — o Player's
Handbook 2024 (`XPHB`) tem as 12 classes, com as 4 subclasses de cada uma, a
tabela de níveis 1-20 e as características de classe e de subclasse. O
`class/index.json` lista os arquivos; o texto de apresentação de cada classe
vem de `fluff-class-<slug>.json`, na mesma pasta.

Uso:

    scripts/import-classes.py                    # baixa/usa cache e escreve o SQL
    scripts/import-classes.py --preview Bárbaro Mago
    scripts/import-classes.py --out /tmp/classes.sql

O SQL gerado é idempotente: conflito por `source` + `name` atualiza os textos
do livro e preserva o que é seu (`notes`, `color`, `position`, `archived`).
Para carregar:

    psql "$DATABASE_URL" -f /tmp/classes.sql

Dados do livro ficam em inglês, como no import do bestiário; a interface
traduz o vocabulário fixo (atributos, perícias, proficiências) e deixa o texto
corrido para uma tradução sob demanda.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

from dnd5e import array, download, quote, render, render_entries, warn

SOURCE = "XPHB"
SOURCE_LABEL = "PHB 2024 (XPHB)"

# Colunas do import, na ordem do INSERT.
COLUMNS = [
    "name",
    "source",
    "source_page",
    "hit_die",
    "primary_abilities",
    "saving_throws",
    "armor_training",
    "weapon_proficiencies",
    "tool_proficiencies",
    "skill_count",
    "skill_options",
    "starting_equipment",
    "spellcasting",
    "subclass_title",
    "subclass_levels",
    "description",
    "level_table",
    "features",
    "subclasses",
    "position",
]

# Colunas que o reimport não pode sobrescrever: são suas, não do livro.
PRESERVED = {"notes", "color", "position", "archived"}

# Colunas de lista e o tipo de cada uma.
ARRAY_COLUMNS = {
    "primary_abilities": "text",
    "saving_throws": "text",
    "armor_training": "text",
    "weapon_proficiencies": "text",
    "tool_proficiencies": "text",
    "skill_options": "text",
    "subclass_levels": "integer",
}

# Perícias no formato chave da ficha (`animal handling` -> `animal_handling`).
SKILL_KEYS = {
    "sleight of hand": "sleight_of_hand",
    "animal handling": "animal_handling",
}



# ---------------------------------------------------------------------------
# Extração
# ---------------------------------------------------------------------------


def xphb(items: list[dict], **filters) -> list[dict]:
    """Entradas do PHB 2024 que casam com os filtros."""
    return [
        item
        for item in items
        if item.get("source") == SOURCE and all(item.get(k) == v for k, v in filters.items())
    ]


def skill_key(name: str) -> str:
    name = name.strip().lower()
    return SKILL_KEYS.get(name, name.replace(" ", "_"))


def ability_codes(raw) -> list[str]:
    """Lista de atributos (`[{"str": true}, {"dex": true}]`) em códigos."""
    codes: list[str] = []
    for choice in raw or []:
        if isinstance(choice, dict):
            codes.extend(choice.keys())
        elif isinstance(choice, str):
            codes.append(choice)
    return codes


def skill_choice(starting: dict) -> tuple[int, list[str]]:
    """Quantas perícias a classe deixa escolher e de qual lista."""
    for choice in starting.get("skills") or []:
        if "choose" in choice:
            choose = choice["choose"]
            options = [skill_key(name) for name in choose.get("from", [])]
            return int(choose.get("count", 1)), options
        if "any" in choice:
            return int(choice["any"]), []
    return 0, []


def text_list(values) -> list[str]:
    """Lista de proficiências como o livro imprime, sem marcação."""
    out = []
    for value in values or []:
        if isinstance(value, str):
            out.append(render(value).strip())
    return out


def cell_text(cell, empty: str = "0") -> str:
    """Uma célula da tabela de níveis em texto, como o livro imprime."""
    if cell is None:
        return empty
    if isinstance(cell, bool):
        return "Sim" if cell else empty
    if isinstance(cell, (int, float)):
        return str(cell) if cell != 0 else empty
    if isinstance(cell, str):
        return render(cell).strip()
    if isinstance(cell, dict):
        kind = cell.get("type")
        if kind == "bonus":
            value = int(cell.get("value", 0))
            return f"{value:+d}"
        if kind == "bonusSpeed":
            return f"{cell.get('value', 0)} ft."
        if kind == "dice":
            if cell.get("displayText"):
                return cell["displayText"]
            dice = "+".join(
                f"{roll.get('number', 1)}d{roll.get('faces', 4)}"
                for roll in cell.get("toRoll", [])
            )
            return dice or empty
        if "value" in cell:
            return str(cell["value"])
    return json.dumps(cell, ensure_ascii=False)


def level_table(cls: dict) -> dict:
    """Tabela de níveis 1-20, agrupada como no livro.

    O primeiro grupo traz as colunas da classe (Fúria, Dano de Fúria…); os
    conjuradores têm um segundo grupo com os espaços de magia por nível, que
    o JSON guarda em `rowsSpellProgression`.
    """
    groups = []
    for group in cls.get("classTableGroups") or []:
        columns = [render(label).strip() for label in group.get("colLabels", [])]
        if "rowsSpellProgression" in group:
            # Espaço de magia 0 é "não tem": o livro imprime um traço.
            rows = [
                [cell_text(value, empty="—") for value in row]
                for row in group["rowsSpellProgression"]
            ]
        else:
            rows = [[cell_text(value) for value in row] for row in group.get("rows", [])]
        groups.append(
            {
                "title": render(group.get("title", "")).strip(),
                "columns": columns,
                "rows": rows,
            }
        )
    return {"groups": groups}


def column_label(raw: str) -> str:
    """Rótulo de coluna com o nome completo do `@tip` quando houver.

    A marcação `{@tip Curto|Nome completo}` é usada nas tabelas de subclasse
    para o dado de energia ("Die Size" / "Psionic Energy Die Size"): o rótulo
    curto não diz de quem é o dado, e a ficha precisa do completo.
    """
    match = re.fullmatch(r"\s*\{@tip ([^}|]+)\|([^}]+)\}\s*", raw)
    if match:
        return match.group(2).strip()
    return render(raw).strip()


def subclass_tables(subclass: dict) -> dict:
    """Tabelas da subclasse (espaços do EK/AT, dados de energia).

    Mesmo formato da tabela da classe (`{groups: [{title, columns, rows}]}`),
    para a ficha ler as duas com o mesmo código. `rowsSpellProgression` é a
    tabela de espaços de magia do Cavaleiro Arcano e do Ladino Arcano.
    """
    groups = []
    for group in subclass.get("subclassTableGroups") or []:
        columns = [column_label(label) for label in group.get("colLabels", [])]
        if "rowsSpellProgression" in group:
            rows = [
                [cell_text(value, empty="—") for value in row]
                for row in group["rowsSpellProgression"]
            ]
        else:
            rows = [[cell_text(value) for value in row] for row in group.get("rows", [])]
        groups.append(
            {
                "title": render(group.get("title", "")).strip(),
                "columns": columns,
                "rows": rows,
            }
        )
    return {"groups": groups}


def spell_ref(ref: str) -> str:
    """`cure wounds|xphb` -> `cure wounds` (o nome que o catálogo guarda em caixa)."""
    return ref.split("|")[0].strip().lower()


def subclass_spells(subclass: dict) -> list[dict]:
    """Magias que a subclasse concede, por nível.

    O 5e.tools guarda isso estruturado em `additionalSpells`, melhor que o texto
    da característica (que repete a mesma tabela em Markdown):

    - `prepared`: sempre preparada (domínio, juramento, patrono, círculo);
    - `known`: conhecida (o livro a dá de graça, mas não é "sempre preparada");
    - `expanded`: lista de onde escolher (Cavaleiro Arcano) — não é concessão;
    - `innate`: uso por descanso, fica de fora (a ficha trata como dica da
      característica, sem linha de magia).

    O bloco pode ter `name` (Círculo da Terra: "Arid Land"), que vira a escolha
    de variante na ficha.
    """
    out = []
    for block in subclass.get("additionalSpells") or []:
        entry: dict = {}
        if block.get("name"):
            entry["name"] = block["name"]
        for key in ("prepared", "known", "expanded"):
            levels = block.get(key)
            if not isinstance(levels, dict):
                continue
            normalized = {}
            for level, values in levels.items():
                if not isinstance(values, list):
                    continue
                names = [spell_ref(value) for value in values if isinstance(value, str)]
                if names:
                    normalized[str(level)] = names
            if normalized:
                entry[key] = normalized
        if any(key in entry for key in ("prepared", "known", "expanded")):
            out.append(entry)
    return out


def subclass_casting(subclass: dict) -> dict:
    """Conjuração própria da subclasse (Cavaleiro Arcano, Ladino Arcano)."""
    out = {}
    if subclass.get("spellcastingAbility"):
        out["ability"] = subclass["spellcastingAbility"]
    if subclass.get("casterProgression"):
        out["progression"] = subclass["casterProgression"]
    return out


def feature_body(feature: dict) -> str:
    return render_entries(feature.get("entries", [])).strip()


def feature_ref(ref: str) -> tuple[str, int]:
    """`Nome|Classe|XPHB|3` -> (nome, nível)."""
    parts = ref.split("|")
    try:
        level = int(parts[3]) if len(parts) > 3 and parts[3].isdigit() else 0
    except ValueError:
        level = 0
    return parts[0], level


def references(entry: dict, key: str) -> list[str]:
    """Referências a outras características dentro do texto de uma delas.

    O 5e.tools agrupa as características de nível 3 da subclasse dentro da
    entrada de apresentação, como `refSubclassFeature`; sem expandir, elas
    sumiam da lista.
    """
    refs: list[str] = []

    def walk(node) -> None:
        if isinstance(node, dict):
            ref = node.get(key)
            if isinstance(ref, str):
                refs.append(ref)
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    walk(entry.get("entries", []))
    return refs


def intro_text(entry: dict) -> str:
    """Texto de apresentação sem as referências às características irmãs."""
    entries = [
        item
        for item in entry.get("entries", [])
        if not (isinstance(item, dict) and str(item.get("type", "")).startswith("ref"))
    ]
    return render_entries(entries).strip()


def class_features(data: dict, cls: dict) -> tuple[list[dict], list[int]]:
    """Características de classe na ordem do livro e os níveis de subclasse."""
    by_key = {
        (feature["name"], int(feature.get("level", 0))): feature
        for feature in xphb(data.get("classFeature") or [], classSource=SOURCE)
        if not feature.get("isClassFeatureVariant")
    }

    features: list[dict] = []
    subclass_levels: list[int] = []
    missing: list[str] = []
    seen: set[tuple[str, int]] = set()

    def add(ref: str) -> None:
        parts = ref.split("|")
        # Variante de outra fonte (`Totems|…|3|WoW`): fora do PHB 2024.
        if len(parts) > 4 and parts[4] not in (SOURCE, ""):
            return
        name, level = feature_ref(ref)
        # "Subclass Feature" só repete o que os níveis de subclasse já dizem.
        if name == "Subclass Feature" or (name, level) in seen:
            return
        feature = by_key.get((name, level))
        if feature is None:
            missing.append(ref)
            return
        seen.add((name, level))
        features.append({"level": level, "name": name, "body": feature_body(feature)})
        for child in references(feature, "classFeature"):
            add(child)

    for item in cls.get("classFeatures") or []:
        if isinstance(item, dict) and item.get("gainSubclassFeature"):
            subclass_levels.append(feature_ref(item["classFeature"])[1])
        add(item["classFeature"] if isinstance(item, dict) else item)

    if missing:
        warn(
            f"{cls['name']}: {len(missing)} características sem texto no JSON "
            f"({', '.join(missing[:4])}{'…' if len(missing) > 4 else ''})"
        )

    features.sort(key=lambda feature: feature["level"])
    return features, sorted(set(subclass_levels))


def subclasses_of(data: dict, cls: dict) -> list[dict]:
    """As subclasses da classe, com as características de cada uma."""
    by_key = {
        (feature["name"], int(feature.get("level", 0))): feature
        for feature in xphb(data.get("subclassFeature") or [], classSource=SOURCE)
    }

    out = []
    for subclass in xphb(data.get("subclass") or [], classSource=SOURCE):
        if subclass.get("className") != cls["name"]:
            continue
        features: list[dict] = []
        description = ""
        seen: set[tuple[str, int]] = set()

        def add(ref: str) -> None:
            nonlocal description
            parts = ref.split("|")
            # Variante de outra fonte (`…|3|SCAG`): fora do PHB 2024.
            if len(parts) > 6 and parts[6] not in (SOURCE, ""):
                return
            name = parts[0]
            level = int(parts[5]) if len(parts) > 5 and parts[5].isdigit() else 0
            # Referência a característica de outra subclasse: não é daqui.
            if len(parts) > 3 and parts[3] and parts[3] != subclass.get("shortName"):
                return
            if (name, level) in seen:
                return
            feature = by_key.get((name, level))
            if feature is None:
                warn(f"{cls['name']}/{subclass['name']}: sem texto para {ref}")
                return
            seen.add((name, level))
            # A primeira entrada da subclasse é a apresentação dela, não uma
            # característica de nível.
            if name == subclass["name"] and not description:
                description = intro_text(feature)
            else:
                features.append({"level": level, "name": name, "body": feature_body(feature)})
            for child in references(feature, "subclassFeature"):
                add(child)

        for ref in subclass.get("subclassFeatures") or []:
            add(ref)

        features.sort(key=lambda feature: feature["level"])
        caster = subclass_casting(subclass)
        spells = subclass_spells(subclass)
        tables = subclass_tables(subclass)
        out.append(
            {
                "name": subclass["name"],
                "short_name": subclass.get("shortName", subclass["name"]),
                "page": subclass.get("page"),
                "description": description,
                "features": features,
                # Conjuração própria (só EK/AT): a ficha passa a ter atributo e
                # espaços sem a classe conjurar.
                **({"caster": caster} if caster else {}),
                # Magias concedidas por nível, com a variante quando há (Terra).
                **({"spells": spells} if spells else {}),
                # Espaços e dados de energia que o livro imprime na subclasse.
                **({"tables": tables} if tables["groups"] else {}),
            }
        )
    out.sort(key=lambda subclass: subclass["name"])
    return out


def class_description(fluff: dict, name: str) -> str:
    """Texto de apresentação da classe (o que vem antes das características)."""
    for entry in xphb(fluff.get("classFluff") or []):
        if entry.get("name") == name:
            return render_entries(entry.get("entries", [])).strip()
    return ""


def equipment_text(cls: dict) -> str:
    return render_entries((cls.get("startingEquipment") or {}).get("entries", [])).strip()


def spellcasting(cls: dict) -> dict:
    """Habilidade e progressão de conjuração, quando a classe conjura."""
    out = {}
    if cls.get("spellcastingAbility"):
        out["ability"] = cls["spellcastingAbility"]
    if cls.get("casterProgression"):
        out["progression"] = cls["casterProgression"]
    return out


def class_row(data: dict, fluff: dict, position: float) -> dict:
    cls = xphb(data.get("class") or [])[0]
    starting = cls.get("startingProficiencies") or {}
    skill_count, skill_options = skill_choice(starting)
    features, subclass_levels = class_features(data, cls)

    return {
        "name": cls["name"],
        "source": cls["source"],
        "source_page": cls.get("page"),
        "hit_die": int((cls.get("hd") or {}).get("faces", 8)),
        "primary_abilities": ability_codes(cls.get("primaryAbility")),
        "saving_throws": list(cls.get("proficiency") or []),
        "armor_training": text_list(starting.get("armor")),
        "weapon_proficiencies": text_list(starting.get("weapons")),
        "tool_proficiencies": text_list(starting.get("tools")),
        "skill_count": skill_count,
        "skill_options": skill_options,
        "starting_equipment": equipment_text(cls),
        "spellcasting": spellcasting(cls),
        "subclass_title": cls.get("subclassTitle", "").strip(),
        "subclass_levels": subclass_levels,
        "description": class_description(fluff, cls["name"]),
        "level_table": level_table(cls),
        "features": features,
        "subclasses": subclasses_of(data, cls),
        "position": position,
    }


# ---------------------------------------------------------------------------
# SQL
# ---------------------------------------------------------------------------


def sql_value(column: str, value) -> str:
    if column in ARRAY_COLUMNS:
        return array(list(value or []), ARRAY_COLUMNS[column])
    if column in ("spellcasting", "level_table", "features", "subclasses"):
        return quote(value)
    return quote(value)


def sql_insert(row: dict) -> str:
    columns = ", ".join(COLUMNS)
    values = ", ".join(sql_value(column, row[column]) for column in COLUMNS)
    updates = ", ".join(
        f"{column} = EXCLUDED.{column}" for column in COLUMNS if column not in PRESERVED
    )
    return (
        f"INSERT INTO dnd_classes ({columns}) VALUES ({values}) "
        f"ON CONFLICT (source, name) DO UPDATE SET {updates}, updated_at = now();"
    )


def preview(row: dict) -> str:
    """Resumo em texto, para conferir os campos antes de carregar."""
    lines = [f"# {row['name']} ({row['source']}, p. {row['source_page']})", ""]
    lines.append(f"DV d{row['hit_die']} · atributos {', '.join(row['primary_abilities'])}")
    lines.append(f"Resistências {', '.join(row['saving_throws'])}")
    lines.append(f"Armaduras {', '.join(row['armor_training']) or '—'}")
    lines.append(f"Armas {', '.join(row['weapon_proficiencies']) or '—'}")
    lines.append(f"Ferramentas {', '.join(row['tool_proficiencies']) or '—'}")
    skills = ", ".join(row["skill_options"]) or "qualquer"
    lines.append(f"Perícias {row['skill_count']}: {skills}")
    if row["spellcasting"]:
        lines.append(f"Conjuração {row['spellcasting']}")
    lines.append(
        f"Subclasse: {row['subclass_title']} nos níveis "
        f"{', '.join(str(level) for level in row['subclass_levels'])}"
    )
    lines += ["", f"Apresentação ({len(row['description'])} caracteres):", row["description"][:400], ""]
    lines.append(f"Tabela: {len(row['level_table']['groups'])} grupo(s)")
    for group in row["level_table"]["groups"]:
        lines.append(f"  {group['title'] or 'classe'}: {group['columns']} ({len(group['rows'])} linhas)")
    lines.append(f"Características: {len(row['features'])}")
    for level in sorted({feature["level"] for feature in row["features"]}):
        names = [f["name"] for f in row["features"] if f["level"] == level]
        lines.append(f"  {level}: {', '.join(names)}")
    lines.append(f"Subclasses: {len(row['subclasses'])}")
    for subclass in row["subclasses"]:
        lines.append(
            f"  {subclass['name']} ({len(subclass['features'])} características, "
            f"descrição {len(subclass['description'])} caracteres)"
        )
        if subclass.get("caster"):
            lines.append(f"    conjuração própria: {subclass['caster']}")
        for table in (subclass.get("tables") or {}).get("groups", []):
            lines.append(
                f"    tabela {table['title'] or 'subclasse'}: {table['columns']} "
                f"({len(table['rows'])} linhas)"
            )
        for block in subclass.get("spells") or []:
            variant = f"[{block['name']}] " if block.get("name") else ""
            for kind in ("prepared", "known", "expanded"):
                levels = block.get(kind) or {}
                if not levels:
                    continue
                total = sum(len(names) for names in levels.values())
                lines.append(
                    f"    magias {variant}{kind}: {total} em {sorted(levels, key=int)}"
                )
    return "\n".join(lines)


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", default="", help="arquivo .sql de saída (padrão: stdout)")
    parser.add_argument("--cache-dir", default="/tmp/kangen-classes", help="cache dos JSON do 5e.tools")
    parser.add_argument("--fetch", action="store_true", help="baixa de novo, ignorando o cache")
    parser.add_argument("--preview", nargs="*", default=None, help="classes para imprimir em texto")
    args = parser.parse_args()

    cache = Path(args.cache_dir)
    index = download(cache, "index.json", args.fetch, "class")

    rows: list[dict] = []
    for slug, filename in sorted(index.items()):
        data = download(cache, filename, args.fetch, "class")
        if not xphb(data.get("class") or []):
            continue
        try:
            fluff = download(cache, f"fluff-{filename}", args.fetch, "class")
        except OSError as error:
            warn(f"{slug}: sem o texto de apresentação ({error})")
            fluff = {}
        rows.append(class_row(data, fluff, 0))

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
        f"-- Catálogo de classes do kangen: {SOURCE_LABEL}, gerado por",
        "-- scripts/import-classes.py. Reimportar atualiza os textos do livro e",
        "-- preserva notas, cor, posição e arquivamento.",
        "BEGIN;",
    ]
    statements += [sql_insert(row) for row in rows]
    statements.append("COMMIT;")

    sql = "\n".join(statements) + "\n"
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(sql, encoding="utf-8")
        print(f"{len(rows)} classes em {args.out} ({len(sql)} bytes)", file=sys.stderr)
    else:
        sys.stdout.write(sql)
    return 0


if __name__ == "__main__":
    sys.exit(main())
