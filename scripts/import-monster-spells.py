#!/usr/bin/env python3
"""Gera o SQL dos vínculos entre monstros e magias (`monster_spells`).

O que este script faz, em uma passada:

1. lê o bloco de conjuração de cada monstro nos JSON do 5e.tools e separa o que
   é do monstro (CD, atributo, espaços) do que é da magia (nome e frequência);
2. gera os vínculos `monster_spells` resolvendo o nome no catálogo `spells`;
3. encurta o bloco de conjuração para o cabeçalho — em inglês e no pt-BR já
   traduzido —, mas só quando **todas** as magias do bloco existem no catálogo.
   Se alguma não existir, o texto fica como está e o nome dela é reportado: é
   melhor sobrar texto do que perder magia.

Uso:

    scripts/import-monster-spells.py                     # escreve o SQL
    scripts/import-monster-spells.py --out /tmp/x.sql
    scripts/import-monster-spells.py --check             # só relata a cobertura
    scripts/import-monster-spells.py --source gos

    psql "$DATABASE_URL" -f /tmp/monster-spells.sql

É idempotente: apaga os vínculos dos monstros do bestiário global e recria;
encurtar um bloco já curto não muda nada (o primeiro parágrafo é ele mesmo).
Como depende do catálogo, rode **depois** de `scripts/import-spells.py`, e
rode de novo depois de cada `scripts/import-monsters.py` — o import do livro
devolve o texto inteiro para a ficha, e este script o reduz outra vez.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

from dnd5e import download, render, warn

SOURCES = ["xmm", "xphb", "gos"]

# Onde o bloco de conjuração é impresso, como o import do bestiário o distribui.
DISPLAY_KEYS = {
    "trait": "traits",
    "action": "actions",
    "bonus": "bonus_actions",
    "reaction": "reactions",
    "legendary": "legendary_actions",
}

SPELL_TAG = re.compile(r"\{@spell ([^}|]+)[^}]*\}")
# "(trident)", "(self only)": observação do monstro, não faz parte do nome.
TRAILING_NOTE = re.compile(r"\s*\([^)]*\)\s*$")


def spell_name(raw: str) -> str:
    """Nome limpo de uma referência de magia do 5e.tools.

    A referência vem como `{@spell spiritual weapon} (trident)`: o parêntese é
    observação do monstro, não faz parte do nome, e precisa sair antes do
    itálico que o `render` coloca em volta do nome.
    """
    text = TRAILING_NOTE.sub("", SPELL_TAG.sub(r"\1", raw).strip())
    return render(text).strip().strip("*").strip()


def spells_of(value) -> list:
    """Referências de magia de um campo que pode ser lista ou mapa de usos."""
    if isinstance(value, dict):
        out: list = []
        for spells in value.values():
            out.extend(spells or [])
        return out
    return value or []


def spellcasting_blocks(monster: dict) -> list[dict]:
    """Blocos de conjuração do monstro, com o array e o índice em que moram.

    O import do bestiário põe os blocos de conjuração na frente da seção em que
    o livro os imprime, na ordem do JSON: é assim que o índice é calculado aqui.
    """
    blocks: list[dict] = []
    counters: dict[str, int] = {}
    for entry in monster.get("spellcasting") or []:
        target = entry.get("displayAs", "action")
        key = DISPLAY_KEYS.get(target, "actions")
        index = counters.get(key, 0)
        counters[key] = index + 1

        refs: list[tuple[str, str, int | None]] = []

        def add(names, usage: str, slots: int | None = None) -> None:
            for raw in names or []:
                name = spell_name(raw)
                if name:
                    refs.append((name, usage, slots))

        add(entry.get("will"), "At Will")
        # `restLong`/`restShort` às vezes vem como lista, às vezes como
        # dicionário de usos por descanso (`{"1": [...]}` no Coven Magic).
        add(spells_of(entry.get("restLong")), "After a Long Rest")
        add(spells_of(entry.get("restShort")), "After a Short or Long Rest")
        for uses, spells in (entry.get("daily") or {}).items():
            # "1e" = "1/Dia cada"; "1" = uma vez por dia no total.
            each = str(uses).endswith("e")
            count = str(uses).rstrip("e")
            add(spells, f"{count}/Day{' Each' if each else ''}")
        for minimum, spells in (entry.get("recharge") or {}).items():
            # "6" é "Recharge 6"; "5" é "Recharge 5–6".
            label = "Recharge 6" if str(minimum) == "6" else f"Recharge {minimum}\u20136"
            add(spells, label)
        for group in (entry.get("spells") or {}).values():
            add(group.get("spells"), "Prepared", group.get("slots"))

        if refs:
            blocks.append({"key": key, "index": index, "refs": refs})
    return blocks


def spell_catalog(cache: Path, fetch: bool) -> set[str]:
    """Nomes do catálogo, em minúsculas (a mesma regra do import de magias)."""
    names: set[str] = set()
    for source in ("xphb", "phb"):
        data = download(cache, f"spells-{source}.json", fetch, "spells")
        for spell in data.get("spell", []):
            names.add(spell["name"].strip().lower())
    return names


# ---------------------------------------------------------------------------
# SQL
# ---------------------------------------------------------------------------


def quote(value) -> str:
    if value is None:
        return "NULL"
    if isinstance(value, int):
        return str(value)
    return "'" + str(value).replace("'", "''") + "'"


def sql_links(rows: list[tuple[str, str, str, str, int | None, int]]) -> str:
    """INSERT dos vínculos, resolvendo monstro e magia por nome no banco.

    O JOIN resolve o nome no catálogo global: magia que não existe (ou foi
    renomeada) simplesmente não entra, e o relatório diz qual faltou.
    """
    values = ",\n    ".join(
        f"({quote(source)}, {quote(monster)}, {quote(spell)}, {quote(usage)}, "
        f"{quote(slots) if slots is not None else 'NULL'}, {position})"
        for source, monster, spell, usage, slots, position in rows
    )
    return (
        "WITH refs (source, monster, spell, usage, slots, position) AS (\n"
        f"  VALUES\n    {values}\n"
        ")\n"
        "INSERT INTO monster_spells (monster_id, spell_id, usage, slots, position)\n"
        "SELECT m.id, s.id, r.usage, r.slots, r.position\n"
        "  FROM refs r\n"
        "  JOIN monsters m ON m.project_id IS NULL AND m.source = r.source AND m.name = r.monster\n"
        "  JOIN spells s ON s.project_id IS NULL AND lower(s.name) = lower(r.spell)\n"
        "ON CONFLICT (monster_id, spell_id, usage) DO UPDATE\n"
        "  SET slots = EXCLUDED.slots, position = EXCLUDED.position, updated_at = now();"
    )


def sql_truncate(source: str, monster: str, key: str, index: int) -> list[str]:
    """Corta o bloco de conjuração no primeiro parágrafo (inglês e pt-BR).

    O primeiro parágrafo é o cabeçalho ("The deck wizard is a 4th-level
    spellcaster… Its spellcasting ability is Intelligence…"); o que vem depois
    são as listas, que passam a ser lidas do catálogo.
    """
    where = (
        f"WHERE project_id IS NULL AND source = {quote(source)} AND name = {quote(monster)}"
    )
    # Caminho do bloco no jsonb: "{0,body}" no original, "{actions,0,body}" na
    # tradução (que repete os nomes dos campos do stat block).
    original_path = f"{{{index},body}}"
    translated_path = f"{{{key},{index},body}}"
    body = f"{key}->{index}->>'body'"
    translated = f"translation->'{key}'->{index}->>'body'"
    return [
        f"UPDATE monsters SET {key} = jsonb_set({key}, {quote(original_path)}, "
        f"to_jsonb(split_part({body}, E'\\n\\n', 1))), updated_at = now()\n"
        f"  {where} AND jsonb_typeof({key}->{index}->'body') = 'string' "
        f"AND strpos({body}, E'\\n\\n') > 0;",
        f"UPDATE monsters SET translation = jsonb_set(translation, "
        f"{quote(translated_path)}, to_jsonb(split_part({translated}, E'\\n\\n', 1)))\n"
        f"  {where} AND translated_at IS NOT NULL "
        f"AND jsonb_typeof(translation->'{key}'->{index}->'body') = 'string' "
        f"AND strpos({translated}, E'\\n\\n') > 0;",
    ]


def main() -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--out", default="", help="arquivo .sql de saída (padrão: stdout)")
    parser.add_argument(
        "--cache-dir", default="/tmp/kangen-monsters", help="cache dos JSON do 5e.tools"
    )
    parser.add_argument("--fetch", action="store_true", help="baixa de novo, ignorando o cache")
    parser.add_argument(
        "--source",
        action="append",
        choices=SOURCES,
        help="fonte a importar; repetível (padrão: todas)",
    )
    parser.add_argument(
        "--check", action="store_true", help="só relata a cobertura, sem gerar SQL"
    )
    args = parser.parse_args()

    chosen = args.source or SOURCES
    cache = Path(args.cache_dir)

    # O catálogo é exatamente o que `import-spells.py` carrega: as magias dos
    # dois PHB, uma por nome. Ler os mesmos JSON evita consultar o banco aqui.
    catalog = spell_catalog(cache, args.fetch)

    links: list[tuple[str, str, str, str, int | None, int]] = []
    truncations: list[str] = []
    incomplete: list[str] = []
    covered_monsters: list[str] = []
    total_refs = 0
    missing: dict[str, int] = {}

    for source in chosen:
        data = download(cache, f"bestiary-{source}.json", args.fetch, "bestiary")
        for monster in data.get("monster", []):
            blocks = spellcasting_blocks(monster)
            if not blocks:
                continue

            complete = True
            position = 0
            for block in blocks:
                for name, usage, slots in block["refs"]:
                    total_refs += 1
                    if name.lower() not in catalog:
                        complete = False
                        missing[name] = missing.get(name, 0) + 1
                        continue
                    position += 1
                    links.append(
                        (monster["source"], monster["name"], name, usage, slots, position)
                    )
                if complete:
                    truncations += sql_truncate(
                        monster["source"], monster["name"], block["key"], block["index"]
                    )
                else:
                    incomplete.append(f"{monster['name']} ({block['key']})")
            covered_monsters.append(f"{monster['source']}:{monster['name']}")

    for name, count in sorted(missing.items(), key=lambda kv: -kv[1]):
        warn(f"magia fora do catálogo: {name} ({count}x)")
    if incomplete:
        warn(f"{len(incomplete)} blocos ficaram com o texto inteiro: " + ", ".join(incomplete))

    print(
        f"{total_refs} referências, {len(links)} vínculos, "
        f"{len(covered_monsters)} monstros, {len(missing)} magias fora do catálogo",
        file=sys.stderr,
    )

    if args.check:
        return 0

    if not links:
        warn("nenhum vínculo gerado")
        return 1

    statements = [
        "-- Vínculos entre o bestiário e o catálogo de magias, gerado por",
        "-- scripts/import-monster-spells.py. Apaga e recria os vínculos dos",
        "-- monstros do bestiário global; homebrew da campanha não é tocado.",
        "BEGIN;",
        "DELETE FROM monster_spells WHERE monster_id IN ("
        "SELECT id FROM monsters WHERE project_id IS NULL AND source IN ("
        + ", ".join(quote(source.upper()) for source in chosen)
        + "));",
        sql_links(links),
        *truncations,
        "COMMIT;",
    ]

    sql = "\n".join(statements) + "\n"
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(sql, encoding="utf-8")
        print(f"{len(links)} vínculos em {args.out} ({len(sql)} bytes)", file=sys.stderr)
    else:
        sys.stdout.write(sql)
    return 0


if __name__ == "__main__":
    sys.exit(main())
