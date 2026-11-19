#!/usr/bin/env python3
"""Leitura dos JSON do 5e.tools, compartilhada pelos scripts de import.

O bestiário (`import-monsters.py`) e o catálogo de classes
(`import-classes.py`) baixam os mesmos arquivos e convertem a mesma marcação
(`{@damage 2d6}`, `{@spell fireball}`, `{@dc 15}`) para Markdown. O que é
comum aos dois mora aqui.
"""

from __future__ import annotations

import json
import re
import sys
import urllib.request
from pathlib import Path

DATA_URL = "https://5e.tools/data"
# 5e.tools responde 403 para clientes sem User-Agent de navegador.
HEADERS = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126"}

# Nomes completos usados nas linhas "@actSave"/"@atkr" do livro.
ABILITY_NAMES = {
    "str": "Strength",
    "dex": "Dexterity",
    "con": "Constitution",
    "int": "Intelligence",
    "wis": "Wisdom",
    "cha": "Charisma",
}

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


def download(cache_dir: Path, name: str, force: bool, subdir: str = "") -> dict:
    """Baixa (ou lê do cache) um JSON do 5e.tools.

    `subdir` é a pasta dentro de /data/ (`bestiary`, `class`); o cache fica
    achatado pelo nome do arquivo.
    """
    cache_dir.mkdir(parents=True, exist_ok=True)
    path = cache_dir / name
    if force or not path.exists():
        prefix = f"{DATA_URL}/{subdir}" if subdir else DATA_URL
        url = f"{prefix}/{name}"
        request = urllib.request.Request(url, headers=HEADERS)
        with urllib.request.urlopen(request, timeout=60) as response:
            path.write_bytes(response.read())
    return json.loads(path.read_text(encoding="utf-8"))


# ---------------------------------------------------------------------------
# Valores para o SQL gerado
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


def array(values: list, cast: str = "text") -> str:
    """`ARRAY[...]::text[]` (ou outro tipo) para as colunas de lista."""
    if not values:
        return f"'{{}}'::{cast}[]"
    return "ARRAY[" + ", ".join(quote(value) for value in values) + f"]::{cast}[]"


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
        if tag in ("scaledamage", "scaledice"):
            # `{@scaledamage 8d6|3-9|1d6}`: o livro imprime o incremento por
            # nível de espaço, que é o terceiro segmento ("increases by 1d6").
            parts = args.split("|")
            return parts[2] if len(parts) >= 3 and parts[2] else parts[0]
        if tag == "chance":
            # `{@chance 25|…}`: o livro imprime "25 percent".
            return f"{args.split('|')[0]} percent"
        if tag == "dc":
            return f"DC {args}"
        if tag == "filter":
            # `{@filter Cantrips|spells|level=0|class=Wizard}`: o livro
            # imprime o rótulo, não os filtros.
            return args.split("|")[0]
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
        if tag == "variantrule":
            # `{@variantrule Cone [Area of Effect]|XPHB|Cone}`: o livro imprime
            # o terceiro segmento.
            parts = args.split("|")
            return parts[2] if len(parts) >= 3 and parts[2] else parts[0]
        # Demais tags: o livro imprime o texto de exibição (o primeiro
        # segmento) — `{@book chapter 7|XPHB|7}` -> "chapter 7".
        return args.split("|")[0]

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
    if kind == "options":
        # Lista de opções (invocações, metamagia): cada uma é um item nomeado.
        return "\n\n".join(
            render_entry(option).strip() for option in entry.get("entries", [])
        )
    if kind == "statblock":
        # Bloco de estatística embutido (ex.: a lâmina psíquica do Rogue):
        # fica o nome, o stat block em si não entra no catálogo de classes.
        name = entry.get("name", "").strip()
        return f"**{name}.**" if name else ""
    if kind == "table":
        rows = entry.get("rows", [])
        head = entry.get("colLabels", [])
        lines = ["| " + " | ".join(render(str(cell)) for cell in head) + " |"]
        lines.append("|" + " --- |" * len(head))
        for row in rows:
            cells = [render(str(cell)) if not isinstance(cell, dict) else render_entry(cell) for cell in row]
            lines.append("| " + " | ".join(cells) + " |")
        return "\n".join(lines)
    # Referência a outra característica: o livro imprime o nome dela em
    # itálico (`refClassFeature`, `refSubclassFeature`, `refOptionalfeature`).
    if isinstance(kind, str) and kind.startswith("ref"):
        for value in entry.values():
            if isinstance(value, str) and "|" in value:
                return f"*{value.split('|')[0]}*"
        return ""
    # Bloco só com `entries` (ou tipo desconhecido): desce um nível.
    if "entries" in entry:
        return render_entries(entry["entries"])
    warn(f"entrada de bloco não tratada: {kind}")
    return ""
