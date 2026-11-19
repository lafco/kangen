#!/usr/bin/env python3
"""Gera o SQL do bestiário do kangen a partir dos dados do 5e.tools.

Fonte: os JSON publicados em https://5e.tools/data/bestiary/, que trazem o
Monster Manual 2024 (`XMM`, 503 monstros), as criaturas do Player's Handbook
2024 (`XPHB`, 15) e as fichas de Ghosts of Saltmarsh (`GoS`, 47), mais
`legendarygroups.json` com as ações de covil e os efeitos regionais. O
dnd2024.wikidot.com não tem monstros: só magias, itens, talentos, espécies e
classes.

Uso:

    scripts/import-monsters.py                     # baixa/usa cache e escreve o SQL
    scripts/import-monsters.py --source gos        # só Ghosts of Saltmarsh
    scripts/import-monsters.py --preview "Adult Red Dragon" "Lich" "Goblin Warrior"
    scripts/import-monsters.py --out /tmp/monsters.sql

O SQL gerado é idempotente (conflito por `source` + `name` no bestiário global)
e não sobrescreve o que é seu: `notes`, `translation`, `portrait_url`, `color`,
`position` e `archived` ficam de fora do `ON CONFLICT`. Para carregar:

    psql "$DATABASE_URL" -f /tmp/monsters.sql

As distâncias ficam em pés, como no livro; a UI converte para metros. Textos
ficam em inglês: a tradução pt-BR é sob demanda (campo `translation`).

Monstros sem bloco de estatística (alguns NPCs nomeados do GoS: Captain
Xendros, Sauriv, Krell Grohlg…) ficam de fora — viram card de NPC, não ficha.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import urllib.request
from pathlib import Path

DATA_URL = "https://5e.tools/data/bestiary"
# 5e.tools responde 403 para clientes sem User-Agent de navegador.
HEADERS = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126"}
SOURCES = ["xmm", "xphb", "gos"]

# Rótulo de cada livro no cabeçalho do SQL gerado.
SOURCE_LABELS = {
    "xmm": "MM 2024 (XMM)",
    "xphb": "PHB 2024 (XPHB)",
    "gos": "Ghosts of Saltmarsh (GoS)",
}

# CR impresso no livro -> XP. Os dragões e outros "em covil" usam o XP do CR
# seguinte, que o JSON já traz em `xpLair`.
CR_XP = {
    "0": 10,
    "1/8": 25,
    "1/4": 50,
    "1/2": 100,
    "1": 200,
    "2": 450,
    "3": 700,
    "4": 1100,
    "5": 1800,
    "6": 2300,
    "7": 2900,
    "8": 3900,
    "9": 5000,
    "10": 5900,
    "11": 7200,
    "12": 8400,
    "13": 10000,
    "14": 11500,
    "15": 13000,
    "16": 15000,
    "17": 18000,
    "18": 20000,
    "19": 22000,
    "20": 25000,
    "21": 33000,
    "22": 41000,
    "23": 50000,
    "24": 62000,
    "25": 75000,
    "26": 90000,
    "27": 105000,
    "28": 120000,
    "29": 135000,
    "30": 155000,
}

ABILITIES = {
    "str": "strength",
    "dex": "dexterity",
    "con": "constitution",
    "int": "intelligence",
    "wis": "wisdom",
    "cha": "charisma",
}

# Nomes completos usados nas linhas "@actSave"/"@atkr" do livro.
ABILITY_NAMES = {
    "str": "Strength",
    "dex": "Dexterity",
    "con": "Constitution",
    "int": "Intelligence",
    "wis": "Wisdom",
    "cha": "Charisma",
}

SKILL_KEYS = {
    "sleight of hand": "sleight_of_hand",
    "animal handling": "animal_handling",
}

SPEED_KEYS = ["walk", "fly", "swim", "climb", "burrow"]

# Tags da marcação 5e.tools que não são "mostre o primeiro segmento".
INLINE_MARKERS = {
    "h": "Hit: ",
    "actSaveFail": "Failure:",
    "actSaveSuccess": "Success:",
    "actSaveSuccessOrFail": "Success or Failure:",
    "actSaveFailBy": "Failure by 5 or More:",
    "actTrigger": "Trigger:",
    "actResponse": "Response:",
}

TAG_RE = re.compile(r"\{@(\w+)((?:[^{}]|\{[^{}]*\})*)\}")


def warn(message: str) -> None:
    print(f"aviso: {message}", file=sys.stderr)


def download(cache_dir: Path, name: str, force: bool) -> dict:
    """Baixa (ou lê do cache) um JSON do 5e.tools."""
    cache_dir.mkdir(parents=True, exist_ok=True)
    path = cache_dir / name
    if force or not path.exists():
        url = f"{DATA_URL}/{name}"
        request = urllib.request.Request(url, headers=HEADERS)
        with urllib.request.urlopen(request, timeout=60) as response:
            path.write_bytes(response.read())
    return json.loads(path.read_text(encoding="utf-8"))


# ---------------------------------------------------------------------------
# Marcação 5e.tools -> Markdown
# ---------------------------------------------------------------------------


def render(text: str) -> str:
    """Troca a marcação inline do livro pelo texto que ele imprime."""

    def replace(match: re.Match[str]) -> str:
        tag = match.group(1)
        args = match.group(2).strip()

        if tag == "hit":
            return f"+{args}"
        if tag == "atkr":
            # "m" = corpo a corpo, "r" = à distância, "m,r" = os dois.
            modes = args.split(",")
            names = {"m": "Melee", "r": "Ranged"}
            if len(modes) == 2:
                return "Melee or Ranged Attack Roll:"
            return f"{names.get(modes[0].strip(), 'Melee')} Attack Roll:"
        if tag == "hitYourSpellAttack":
            return "Bonus equals your spell attack modifier"
        if tag == "damage" or tag == "dice":
            return args
        if tag == "dc":
            return f"DC {args}"
        if tag == "recharge":
            return f"(Recharge {args or '6'}\u20136)"
        if tag == "actSave":
            ability = args.split("|")[0].strip().lower()
            return f"{ABILITY_NAMES.get(ability, ability.title())} Saving Throw:"
        if tag in INLINE_MARKERS:
            return INLINE_MARKERS[tag]
        if tag == "spell":
            name = args.split("|")[0]
            return f"*{name}*"
        if tag in ("condition", "status"):
            return args.split("|")[0].title() if args[:1].isupper() else args.split("|")[0]
        # Demais tags: o livro imprime só o nome. Quando a tag traz três
        # segmentos (`{@variantrule Cone [Area of Effect]|XPHB|Cone}`), o
        # último é o texto que o livro imprime.
        parts = args.split("|")
        return parts[2] if len(parts) >= 3 and parts[2] else parts[0]

    return TAG_RE.sub(replace, text)


def render_entries(entries) -> str:
    """Converte a lista de entradas de um bloco em Markdown."""
    parts: list[str] = []
    for entry in entries:
        parts.append(render_entry(entry).strip())
    return "\n\n".join(part for part in parts if part)


def render_entry(entry) -> str:
    if isinstance(entry, str):
        return render(entry)
    if isinstance(entry, list):
        return render_entries(entry)
    if not isinstance(entry, dict):
        return str(entry)

    kind = entry.get("type")
    if kind == "list":
        items = entry.get("items", [])
        lines = []
        for index, item in enumerate(items):
            text = render_entry(item).strip().replace("\n\n", " ")
            if entry.get("style") in ("list-decimal", "list-alpha"):
                marker = f"{index + 1}." if entry["style"] == "list-decimal" else f"{chr(97 + index)}."
                lines.append(f"{marker} {text}")
            else:
                lines.append(f"- {text}")
        head = render_entries(
            [e for e in entry.get("entries", []) if isinstance(e, str)]
        )
        return f"{head}\n" + "\n".join(lines) if head else "\n".join(lines)
    if kind == "item":
        name = entry.get("name", "").strip()
        body = render_entries(entry.get("entries", []))
        return f"**{name}.** {body}" if name else body
    if kind in ("inset", "insetReadaloud"):
        body = render_entries(entry.get("entries", []))
        return "\n".join(f"> {line}" for line in body.splitlines())
    if kind == "table":
        rows = entry.get("rows", [])
        head = entry.get("colLabels", [])
        lines = ["| " + " | ".join(render(str(cell)) for cell in head) + " |"]
        lines.append("|" + " --- |" * len(head))
        for row in rows:
            cells = [render(str(cell)) if not isinstance(cell, dict) else render_entry(cell) for cell in row]
            lines.append("| " + " | ".join(cells) + " |")
        return "\n".join(lines)
    # Bloco só com `entries` (ou tipo desconhecido): desce um nível.
    if "entries" in entry:
        return render_entries(entry["entries"])
    warn(f"entrada de bloco não tratada: {kind}")
    return ""


def render_spellcasting(entry: dict) -> dict:
    """Spellcasting também é `{name, entries}` no livro: cabeça + listas."""
    header = render_entries(entry.get("headerEntries", []))
    lines = [header] if header else []

    if entry.get("will"):
        spells = ", ".join(render(spell) for spell in entry["will"])
        lines.append(f"At Will: {spells}")
    if entry.get("restLong"):
        spells = ", ".join(render(spell) for spell in entry["restLong"])
        lines.append(f"After a Long Rest: {spells}")
    if entry.get("restShort"):
        spells = ", ".join(render(spell) for spell in entry["restShort"])
        lines.append(f"After a Short or Long Rest: {spells}")
    for uses, spells in (entry.get("daily") or {}).items():
        # "1e" = "1/Dia cada" (each); "1" = uma vez por dia no total.
        each = str(uses).endswith("e")
        count = str(uses).rstrip("e")
        names = ", ".join(render(spell) for spell in spells)
        lines.append(f"{count}/Day{' Each' if each else ''}: {names}")
    for minimum, spells in (entry.get("recharge") or {}).items():
        # O nome do bloco já costuma trazer "(Recharge N–6)"; só lista aqui
        # quando ele não traz, para não repetir o mesmo texto.
        if "recharge" in render(entry.get("name", "")).lower():
            continue
        names = ", ".join(render(spell) for spell in spells)
        lines.append(f"(Recharge {minimum}\u20136): {names}")

    return {"name": render(entry.get("name", "Spellcasting")), "body": "\n\n".join(lines)}


def blocks_of(monster: dict, key: str) -> list[dict]:
    """Blocos nomeados de uma seção do stat block, já em Markdown."""
    out = []
    for entry in monster.get(key, []) or []:
        if not isinstance(entry, dict):
            continue
        name = render(entry.get("name", "")).strip()
        body = render_entries(entry.get("entries", []))
        if name or body:
            out.append({"name": name, "body": body})
    return out


def spellcasting_blocks(monster: dict) -> dict[str, list[dict]]:
    """Distribui o Spellcasting na seção em que o livro o imprime."""
    out: dict[str, list[dict]] = {}
    for entry in monster.get("spellcasting", []) or []:
        target = entry.get("displayAs", "action")
        block = render_spellcasting(entry)
        out.setdefault(target, []).append(block)
    return out


# ---------------------------------------------------------------------------
# Campos do stat block
# ---------------------------------------------------------------------------


def cr_parts(cr) -> tuple[str, float]:
    """CR impresso e o mesmo valor em número. Os convocados do PHB não têm CR
    fixo (depende do nível da magia): ficam com CR vazio e valor 0."""
    if isinstance(cr, dict):
        cr = cr.get("cr")
    cr = str(cr).strip() if cr is not None else ""
    if not cr or cr == "None":
        return "", 0.0
    if "/" in cr:
        numerator, denominator = cr.split("/", 1)
        value = float(numerator) / float(denominator)
    else:
        value = float(cr)
    return cr, value


def proficiency_bonus(cr_value: float) -> int:
    """Bônus de proficiência do CR, como o livro imprime."""
    if cr_value <= 4:
        return 2
    if cr_value <= 8:
        return 3
    if cr_value <= 12:
        return 4
    if cr_value <= 16:
        return 5
    if cr_value <= 20:
        return 6
    if cr_value <= 24:
        return 7
    if cr_value <= 28:
        return 8
    return 9


def initiative_bonus(monster: dict, pb: int) -> int:
    """O MM 2024 soma o bônus de proficiência (às vezes duas vezes) ao
    modificador de Destreza na iniciativa."""
    dex_mod = (monster["dex"] - 10) // 2
    multiplier = (monster.get("initiative") or {}).get("proficiency", 0)
    return dex_mod + multiplier * pb


def ac_parts(raw) -> tuple[int, str]:
    """CA e a origem dela, entre parênteses.

    O MM 2024 traz só o número. O GoS e partes do PHB usam objeto: `{ac, from}`
    para a armadura ("15 (hide armor, shield)") e `special` quando não há
    número, que vai para `ac_note` com a coluna no valor neutro."""
    first = (raw or [10])[0]
    if isinstance(first, dict):
        if "ac" in first:
            note = ", ".join(render(str(source)) for source in first.get("from", []))
            return int(first["ac"]), note
        return 10, render(str(first.get("special", "")))
    return int(first), ""


def hp_parts(raw) -> tuple[int, str]:
    """PV médios e a expressão; convocados do PHB só têm a expressão."""
    if "average" in raw:
        return raw["average"], raw.get("formula", "")
    return 0, render(str(raw.get("special", "")))


def speed_object(monster: dict) -> dict:
    """Deslocamento em pés, achatado em `{walk, fly, …}`."""
    raw = monster.get("speed") or {}
    out: dict = {}
    notes: list[str] = []
    for key, value in raw.items():
        if key in SPEED_KEYS:
            if isinstance(value, dict):
                if "number" in value:
                    out[key] = value["number"]
                    condition = str(value.get("condition", "")).strip()
                    if "hover" in condition:
                        out["hover"] = True
                    elif condition:
                        notes.append(f"{key} {condition}")
                elif "choose" in value:
                    choice = value["choose"]
                    notes.append(
                        f"{key}: choose {value['choose'].get('amount')} ft. "
                        f"from {', '.join(choice.get('from', []))}"
                        if isinstance(choice, dict)
                        else f"{key}: {choice}"
                    )
            else:
                out[key] = value
        elif key == "alternate":
            for mode, variants in (value or {}).items():
                for variant in variants:
                    condition = str(variant.get("condition", "")).strip()
                    notes.append(f"{mode} {variant.get('number')} ft. {condition}".strip())
        elif key in ("canHover", "hover"):
            out["hover"] = bool(value)
    if notes:
        out["note"] = "; ".join(notes)
    return out


def bonus_map(raw: dict | None, keys: dict | None = None) -> dict:
    out = {}
    for key, value in (raw or {}).items():
        key = keys.get(key, key) if keys else key
        if isinstance(value, str):
            # Alguns trazem condição junto ("+4 (+6 while in snake form)"):
            # fica o número, e o resto já está descrito no traço do monstro.
            match = re.match(r"\s*([+-]?\d+)", value)
            if not match:
                warn(f"bônus não numérico em {key}: {value!r}")
                continue
            if match.group(1) != value.strip():
                warn(f"bônus com condição em {key}: {value!r} (só o número foi guardado)")
            value = int(match.group(1))
        out[key] = value
    return out


def defenses(raw: list | None) -> list[dict]:
    out = []
    for item in raw or []:
        if isinstance(item, str):
            out.append({"kind": item.strip().lower(), "note": ""})
        elif isinstance(item, dict):
            note = str(item.get("note", "")).strip()
            for key in ("immune", "resist", "vulnerable", "conditionImmune"):
                for kind in item.get(key, []):
                    out.append({"kind": str(kind).strip().lower(), "note": note})
            if not any(key in item for key in ("immune", "resist", "vulnerable", "conditionImmune")):
                special = item.get("special")
                if special:
                    out.append({"kind": "", "note": render(str(special))})
    return out


SENSE_RE = re.compile(
    r"^(?P<type>Blindsight|Darkvision|Tremorsense|Truesight)\s+(?P<range>\d+)\s*ft\.?\s*(?P<rest>.*)$",
    # O MM 2024 escreve "Darkvision 60 ft."; o GoS, "darkvision 60 ft.".
    re.IGNORECASE,
)


def senses(raw: list | None) -> list[dict]:
    out = []
    for item in raw or []:
        text = render(str(item))
        match = SENSE_RE.match(text)
        if match:
            out.append(
                {
                    "type": match.group("type").lower(),
                    "range": int(match.group("range")),
                    "note": match.group("rest").strip(" ()"),
                }
            )
        elif text.strip():
            warn(f"sentido não reconhecido: {text}")
    return out


def monster_row(monster: dict, lairs: dict) -> dict:
    cr, cr_value = cr_parts(monster.get("cr"))
    pb = proficiency_bonus(cr_value)
    kind = monster["type"]
    type_tags = []
    if isinstance(kind, dict):
        tags = kind.get("tags", [])
        type_tags = [str(tag).strip().lower() for tag in tags]
        if isinstance(kind.get("type"), dict):
            # "Celestial or Fiend": fica o primeiro e o outro vira subtipo.
            options = kind["type"].get("choose", [])
            kind = options[0] if options else ""
            type_tags.extend(str(option).strip().lower() for option in options[1:])
        else:
            kind = kind.get("type", "")

    blocks = spellcasting_blocks(monster)
    traits = blocks.get("trait", []) + blocks_of(monster, "trait")
    actions = blocks.get("action", []) + blocks_of(monster, "action")
    bonus_actions = blocks.get("bonus", []) + blocks_of(monster, "bonus")
    reactions = blocks.get("reaction", []) + blocks_of(monster, "reaction")
    legendary = blocks.get("legendary", []) + blocks_of(monster, "legendary")

    lair = lairs.get((monster.get("legendaryGroup") or {}).get("name")) or {}
    lair_actions = render_entries(lair.get("lairActions", [])) if lair else ""
    regional = render_entries(lair.get("regionalEffects", [])) if lair else ""

    xp = CR_XP.get(cr, 0)
    if isinstance(monster.get("cr"), dict):
        xp = monster["cr"].get("xp", xp)

    ac, ac_note = ac_parts(monster.get("ac"))
    hp, hp_formula = hp_parts(monster.get("hp"))

    return {
        "name": monster["name"],
        "size": "/".join(monster.get("size", [])),
        "kind": str(kind).strip().lower(),
        "type_tags": type_tags,
        "alignment": [code for code in monster.get("alignment", [])],
        "family": ", ".join(monster.get("group", []) or []),
        "source": monster["source"],
        "source_page": monster.get("page"),
        "cr": cr,
        "cr_value": cr_value,
        "xp": xp,
        "xp_lair": (monster["cr"].get("xpLair") if isinstance(monster.get("cr"), dict) else None),
        "proficiency_bonus": pb,
        "ac": ac,
        "ac_note": ac_note,
        "hp_average": hp,
        "hp_formula": hp_formula,
        "initiative_bonus": initiative_bonus(monster, pb),
        "speed": speed_object(monster),
        "strength": monster["str"],
        "dexterity": monster["dex"],
        "constitution": monster["con"],
        "intelligence": monster["int"],
        "wisdom": monster["wis"],
        "charisma": monster["cha"],
        "saves": bonus_map(monster.get("save"), ABILITIES),
        "skills": bonus_map(monster.get("skill"), SKILL_KEYS),
        "passive_perception": monster.get("passive", 10),
        "resistances": defenses(monster.get("resist")),
        "immunities": defenses(monster.get("immune")),
        "vulnerabilities": defenses(monster.get("vulnerable")),
        "condition_immunities": defenses(monster.get("conditionImmune")),
        "senses": senses(monster.get("senses")),
        "languages": monster.get("languages", []) or [],
        "gear": monster.get("gear", []) or [],
        "environment": [env.strip().lower() for env in monster.get("environment", []) or []],
        "treasure": [item.strip().lower() for item in monster.get("treasure", []) or []],
        "traits": traits,
        "actions": actions,
        "bonus_actions": bonus_actions,
        "reactions": reactions,
        "legendary_actions": legendary,
        "legendary_uses": 3 if legendary else 0,
        "legendary_uses_lair": int(monster.get("legendaryActionsLair", 0) or 0),
        "lair_actions": lair_actions,
        "regional_effects": regional,
    }


# ---------------------------------------------------------------------------
# SQL
# ---------------------------------------------------------------------------

# Ordem das colunas no INSERT (sem id/created_at/updated_at, gerados no banco).
COLUMNS = [
    "name",
    "size",
    "kind",
    "type_tags",
    "alignment",
    "family",
    "source",
    "source_page",
    "cr",
    "cr_value",
    "xp",
    "xp_lair",
    "proficiency_bonus",
    "ac",
    "ac_note",
    "hp_average",
    "hp_formula",
    "initiative_bonus",
    "speed",
    "strength",
    "dexterity",
    "constitution",
    "intelligence",
    "wisdom",
    "charisma",
    "saves",
    "skills",
    "passive_perception",
    "resistances",
    "immunities",
    "vulnerabilities",
    "condition_immunities",
    "senses",
    "languages",
    "gear",
    "environment",
    "treasure",
    "traits",
    "actions",
    "bonus_actions",
    "reactions",
    "legendary_actions",
    "legendary_uses",
    "legendary_uses_lair",
    "lair_actions",
    "regional_effects",
]

# Colunas que o reimport não pode sobrescrever: são suas, não do livro.
PRESERVED = {"notes", "translation", "translated_at", "portrait_url", "color", "position", "archived"}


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
    if column in ("type_tags", "alignment", "languages", "gear", "environment", "treasure"):
        return array(list(value or []))
    return quote(value)


def sql_insert(row: dict) -> str:
    columns = ", ".join(COLUMNS)
    values = ", ".join(sql_value(column, row[column]) for column in COLUMNS)
    updates = ", ".join(
        f"{column} = EXCLUDED.{column}" for column in COLUMNS if column not in PRESERVED
    )
    return (
        f"INSERT INTO monsters ({columns}) VALUES ({values}) "
        f"ON CONFLICT (source, name) WHERE project_id IS NULL "
        f"DO UPDATE SET {updates}, updated_at = now();"
    )


def preview(row: dict) -> str:
    """Stat block em texto, para conferir o Markdown antes de carregar."""
    lines = [f"# {row['name']}", ""]
    subtitle = " ".join(
        part
        for part in [row["size"], row["kind"], f"({', '.join(row['type_tags'])})" if row["type_tags"] else "", ", ".join(row["alignment"])]
        if part
    )
    lines += [subtitle, ""]
    lines.append(
        f"**CA** {row['ac_note'] or row['ac']} · **PV** {row['hp_average'] or ''} ({row['hp_formula']}) · "
        f"**Init** {row['initiative_bonus']:+d} · **CR** {row['cr']} ({row['xp']} XP, PB {row['proficiency_bonus']})"
    )
    speed = row["speed"]
    if speed:
        parts = [f"{mode} {speed[mode]} ft." for mode in SPEED_KEYS if mode in speed]
        if speed.get("hover"):
            parts.append("(hover)")
        if speed.get("note"):
            parts.append(speed["note"])
        lines.append("**Speed** " + ", ".join(parts))
    if row["saves"]:
        lines.append(
            "**Testes de resistência** "
            + ", ".join(f"{key} {value:+d}" for key, value in row["saves"].items())
        )
    if row["skills"]:
        lines.append("**Perícias** " + ", ".join(f"{key} {value:+d}" for key, value in row["skills"].items()))
    lines.append(
        "**Atributos** "
        f"FOR {row['strength']} DES {row['dexterity']} CON {row['constitution']} "
        f"INT {row['intelligence']} SAB {row['wisdom']} CAR {row['charisma']}"
    )
    for label, key in [
        ("Resistências", "resistances"),
        ("Imunidades", "immunities"),
        ("Vulnerabilidades", "vulnerabilities"),
        ("Imunidades a condições", "condition_immunities"),
    ]:
        if row[key]:
            lines.append(f"**{label}** " + ", ".join(item["kind"] or item["note"] for item in row[key]))
    if row["senses"]:
        lines.append("**Sentidos** " + ", ".join(f"{s['type']} {s['range']} ft." for s in row["senses"]))
    if row["languages"]:
        lines.append("**Idiomas** " + ", ".join(row["languages"]))
    for label, key in [
        ("Traços", "traits"),
        ("Ações", "actions"),
        ("Ações bônus", "bonus_actions"),
        ("Reações", "reactions"),
        ("Ações lendárias", "legendary_actions"),
    ]:
        if not row[key]:
            continue
        lines += ["", f"## {label}", ""]
        for block in row[key]:
            lines += [f"***{block['name']}.*** {block['body']}", ""]
    if row["lair_actions"]:
        lines += ["", "## Ações de covil", "", row["lair_actions"]]
    if row["regional_effects"]:
        lines += ["", "## Efeitos regionais", "", row["regional_effects"]]
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", default="", help="arquivo .sql de saída (padrão: stdout)")
    parser.add_argument("--cache-dir", default="/tmp/kangen-monsters", help="cache dos JSON do 5e.tools")
    parser.add_argument("--fetch", action="store_true", help="baixa de novo, ignorando o cache")
    parser.add_argument("--preview", nargs="*", default=None, help="monstros para imprimir em texto")
    parser.add_argument(
        "--source",
        action="append",
        choices=SOURCES,
        help="fonte a importar; repetível (padrão: todas)",
    )
    args = parser.parse_args()

    chosen = args.source or SOURCES

    cache = Path(args.cache_dir)
    lair_data = download(cache, "legendarygroups.json", args.fetch)
    lairs = {
        group["name"]: group
        for group in lair_data.get("legendaryGroup", [])
        if group.get("source") == "XMM"
    }

    monsters: list[dict] = []
    without_block: list[str] = []
    for source in chosen:
        data = download(cache, f"bestiary-{source}.json", args.fetch)
        for monster in data.get("monster", []):
            # Sem bloco de estatística não há o que importar: esses NPCs
            # nomeados viram card, não ficha do bestiário.
            if not monster.get("hp"):
                without_block.append(monster["name"])
                continue
            monsters.append(monster)

    if without_block:
        warn(f"{len(without_block)} sem ficha (fora do import): " + ", ".join(sorted(without_block)))

    rows = [monster_row(monster, lairs) for monster in monsters]
    rows.sort(key=lambda row: (row["source"], row["name"]))

    if args.preview is not None:
        wanted = {name.lower() for name in args.preview}
        selected = [row for row in rows if row["name"].lower() in wanted] if wanted else rows[:3]
        for row in selected:
            print(preview(row))
            print("\n" + "=" * 72 + "\n")
        return 0

    statements = [
        "-- Bestiário do kangen: "
        + " + ".join(SOURCE_LABELS[source] for source in chosen)
        + ", gerado por",
        "-- scripts/import-monsters.py. Reimportar atualiza os textos do livro e",
        "-- preserva notas, tradução, retrato, cor, posição e arquivamento.",
        "BEGIN;",
    ]
    statements += [sql_insert(row) for row in rows]
    statements.append("COMMIT;")

    sql = "\n".join(statements) + "\n"
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(sql, encoding="utf-8")
        print(f"{len(rows)} monstros em {args.out} ({len(sql)} bytes)", file=sys.stderr)
    else:
        sys.stdout.write(sql)
    return 0


if __name__ == "__main__":
    sys.exit(main())
