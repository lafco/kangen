#!/usr/bin/env python3
"""Mapa mental (canvas) da sessão de abertura de Ghosts of Saltmarsh.

Cria o canvas "Saltmarsh · Sessão 01 e os 4 ramos" no perfil `dnd`, com:

    - uma nota por sessão (01 e os ramos 02A, 02B, 02C, 02D), porque sessão é
      `journal_entries` e o canvas só aceita card (tarefa), nota e imagem;
    - uma nota por cena da sessão 01, com os DCs e os ganchos que importam;
    - os cards reais do banco (locais, regiões, NPCs e facções) ligados à cena
      ou ao ramo em que são usados;
    - uma nota de leitura ligando mapa 1.1 (locais) e mapa 1.2 (regiões).

O mapa responde à pergunta "o que eu abro em cada cena e para onde cada
escolha leva", não substitui o texto das sessões na aba Sessões.

Fonte: Ghosts of Saltmarsh, cap. 1 (p. 7-28) e cap. 2 (p. 37-39); mapas 1.1
(p. 15) e 1.2 (p. 23).

Uso:

    scripts/import-gos-canvas.py                 # imprime o SQL
    scripts/import-gos-canvas.py --apply         # aplica direto (usa DATABASE_URL)
    psql "$DATABASE_URL" -f <(scripts/import-gos-canvas.py)

Reexecutar reconstrói o canvas: os nós e as conexões dele são apagados e
recriados (o canvas e o id permanecem). Se você editou o mapa à mão, essas
edições se perdem.
"""

from __future__ import annotations

import argparse
import os
import subprocess
import sys

CAMPAIGN = "89b8f3b2-b9cf-42d6-afe5-468e6ee10036"  # projeto Ghost of Saltmarsh
CANVAS_NAME = "Saltmarsh · Sessão 01 e os 4 ramos"

# Cores das notas: o app tinge a borda e o fundo da nota com a cor escolhida.
LEGEND = "#4aa3a3"
HUB = "#e8b84b"
SCENE = "#5b8def"
OPTIONAL = "#d97a3a"
CLOSE = "#5fb85f"
BRANCH = "#b06bd6"
PEOPLE = "#c9c94a"

# Notas: (chave, x, y, cor, texto).
NOTES = [
    (
        "legend",
        0,
        0,
        LEGEND,
        """COMO LER ESTE MAPA
amarelo = a sessão · azul = cena · roxo = ramo (02A-D) · verde = fecho.
cards = o que abrir na mesa em cada momento.
Locais (01-30) ficam dentro da vila; Regiões (01-18) ficam fora.
Sub-áreas (05.1, 09.2…) são partes de dentro do card pai.""",
    ),
    (
        "hub",
        0,
        240,
        HUB,
        """SESSÃO 01 · CHEGADA A SALTMARSH
nível 1 · 4-5 PJs · 3-4 h
Fonte: cap. 1 (p. 7-19) e cap. 2 (p. 37-39).
O livro escreve a casa assombrada para nível 1 e leva o grupo ao nível 3 no
fim do Sea Ghost.
Objetivo da noite: a mesa sai com um destino escolhido (Cena 3).""",
    ),
    (
        "geo",
        1560,
        0,
        LEGEND,
        """LOCAIS × REGIÕES (mapas 1.1 e 1.2)
Locais 01-30 = dentro da vila (mapa 1.1, p. 15).
Regiões 01-18 = fora da vila (mapa 1.2, p. 23); 1 hex = 10 léguas.
A numeração se repete: "01 Portão da Cidade" é local; "01 Estradas e Caminhos" é região.

MAPA 1.1, do lado do portão (sul do Kingfisher): 01 portão, 02 quartel,
03 Wicker Goat, 05 mineração, 06 Keledek, 07 Iuz, 04 casa de Eliander na
falésia; 09 mercado na cabeceira da ponte.
Cruzando a ponte Sharkfin (10): 13, 14 conselho, 15 mercado semanal,
16 mansão Primewater, 17 forja, 18 fábricas, 19 Oweland, 20 Solmor, 21 guilda.
Pela estrada do norte: 27 cemitério, 26 templo, 28 Winston, 29 bosque,
23 carpinteiros, 22 Ingo, 24 Crabber's Cove.
Na água: 08 Empty Net em palafitas e 30 Pedras Erguidas na ilhota.

MAPA 1.2: 04 Mina Anã e 05 Casa Mal-Assombrada descem pela costa a partir da
vila; 09 Torre de Zenopus fica na costa, logo acima; 08 Seaton mais abaixo;
02 Burle e 14 Silverstand à direita; 12 Pântanos Hool, 13 Dunwater e
11 Bosque Afogado em cima; 10 Dreadwood embaixo à direita.""",
    ),
    (
        "c1",
        320,
        180,
        SCENE,
        """CENA 1 · O PORTÃO (10 min) · Local 01
muralha velha, dois guardas aposentados e fofoqueiros.
Uísque ou 1 po compra informação; DC 10 Carisma (Persuasão) para o quarto boato.
Três assuntos: a casa assombrada a leste, os anões que "furaram fundo demais"
e o Conselho que não se entende.""",
    ),
    (
        "c2",
        320,
        450,
        SCENE,
        """CENA 2 · PORTO E MERCADO (20 min) · Locais 09 e 18
DC 12 Percepção/Investigação: carga pesada subindo para a Mansão Primewater de madrugada.
DC 10 Persuasão com pescadores: os barcos de Eda voltaram vazios duas vezes.
Uma criança vende o "mapa da casa assombrada" por 2 pc: é falso, mas planta o cap. 2.""",
    ),
    (
        "c3",
        320,
        720,
        SCENE,
        """CENA 3 · O CONSELHO (30 min) · Local 14
o corno da torre chama sessão e o grupo é chamado a falar.
Cada conselheiro empurra o próprio problema; Gellan não oferece trabalho.
A escolha da mesa aqui define o ramo: 02A (Manistrad), 02B (Eliander),
02C (Eda) ou 02D (casa assombrada).""",
    ),
    (
        "c4",
        320,
        1010,
        SCENE,
        """CENA 4 · A NOITE (30-40 min) · Locais 03, 13 e 08
Wicker Goat: Manistrad fecha contrato; dardos e conversa rendem +25 po.
Snapping Line: marinheiro jura ter visto o navio sem luzes.
Empty Net: entrar de noite já é o 02B começando; Kreb cobra 5 po por pergunta.""",
    ),
    (
        "cb",
        320,
        1290,
        OPTIONAL,
        """COMBATE OPCIONAL (só se a mesa pedir iniciativa)
2 bandidos (50 XP); o capitão aparece no fim só para fugir.
Serve para a mesa sentir cobertura, esquiva e cura sem risco de morte.""",
    ),
    (
        "cf",
        320,
        1490,
        CLOSE,
        """FECHO E NÍVEL
peça a escolha em voz alta e anote no título da próxima sessão.
Nível 2 no fim da noite (marco, sem contar XP); se a escolha for a casa
assombrada (02D), o nível 2 sai no fim dela.""",
    ),
    (
        "people",
        1220,
        560,
        PEOPLE,
        """QUEM PUXA O CONSELHO
Legalistas: Manistrad e Eliander (coroa, guarda, anões).
Tradicionalistas: Eda e Gellan (pesca, porto e contrabando).
Irmandade Escarlate: ninguém sabe; Skerrin se move por trás.""",
    ),
    (
        "branches",
        0,
        1760,
        BRANCH,
        """OS QUATRO RAMOS
saem da escolha da Cena 3; cada ramo já tem sessão pronta na aba Sessões.
02D é a aventura do livro (cap. 2) e a única escrita para nível 1.""",
    ),
    (
        "s02a",
        0,
        1960,
        BRANCH,
        """02A · A MINA QUE ACORDOU
nível 1-2 · expedição (dungeon)
Gancho: Manistrad, 150 po + 25 po por dia de escolta.
Três frentes no mesmo poço: trogloditas, mortos-vivos e duergar.""",
    ),
    (
        "s02b",
        350,
        1960,
        BRANCH,
        """02B · O CONTRABANDO DE PRIMEWATER
nível 1-2 · intriga e infiltração
Gancho: Eliander, 100 po por prova que se sustente.
Gellan usa o porão da própria mansão; o lote do rio vai para o Dunwater (cap. 3).""",
    ),
    (
        "s02c",
        700,
        1960,
        BRANCH,
        """02C · O POÇO DE ZENOPUS
nível 2 · exploração e negociação
Gancho: Eda (goblins nas ruínas) ou Krag (fogo verde e correntes de prata).
Keledek abriu a porta do porão e move os fios por baixo.""",
    ),
    (
        "s02d",
        1050,
        1960,
        BRANCH,
        """02D · O SEGREDO DA CASA MAL-ASSOMBRADA
nível 1 · a aventura do livro (cap. 2, p. 37-50)
Ganchos: tesouro escondido, conhecimento sem limite ou purificar o lugar.
A casa fica a 4 milhas (6,4 km) a leste, perto da estrada velha da costa.""",
    ),
]

# Cards: (chave, título no board, x, y). Título repetido cria outro nó do mesmo
# card, de propósito: o mesmo lugar aparece na cena e no ramo que o usa.
CARDS = [
    ("gate", "01 Portão da Cidade", 620, 190),
    ("green", "09 Mercado Verde", 620, 460),
    ("fish", "18 Fábricas de Peixe", 620, 535),
    ("council", "14 Salão do Conselho", 620, 730),
    ("goat", "03 The Wicker Goat", 620, 1020),
    ("snapping", "13 The Snapping Line", 620, 1095),
    ("empty", "08 Empty Net", 620, 1170),
    ("kreb", "Kreb Shenker", 900, 1170),
    ("ambush", "01 Estradas: emboscada de bandidos", 620, 1300),
    ("manistrad", "Manistrad Copperlocks", 900, 730),
    ("eliander", "Eliander Fireborn", 900, 805),
    ("gellan", "Gellan Primewater", 900, 880),
    ("eda", "Eda Oweland", 900, 955),
    ("fac_legal", "Facção: Legalistas", 1220, 790),
    ("fac_trad", "Facção: Tradicionalistas", 1220, 865),
    ("fac_irma", "Facção: Irmandade Escarlate", 1220, 940),
    ("skerrin", "Skerrin Wavechaser", 1220, 1015),
    ("mine", "04 Mina Anã", 0, 2240),
    ("mine_trog", "04 Mina Anã: galeria tomada por trogloditas", 0, 2330),
    ("mine_dead", "04 Mina Anã: mortos-vivos na escavação", 0, 2420),
    ("mine_duergar", "04 Mina Anã: duergar do Subterrâneo", 0, 2510),
    ("hoolwatch", "12 Torre Hoolwatch", 350, 2240),
    ("manor", "16 Mansão Primewater", 350, 2330),
    ("empty_b", "08 Empty Net", 350, 2420),
    ("iuz", "07 Intendentes Fiéis de Iuz", 350, 2510),
    ("feliza", "Feliza", 350, 2600),
    ("xendros", "Capitã Xendros", 350, 2690),
    ("zenopus", "09 Torre de Zenopus", 700, 2240),
    ("zen_gob", "09 Torre de Zenopus: goblins e o constritor", 700, 2330),
    ("zen_deep", "09 Torre de Zenopus: o que sobe do porão", 700, 2420),
    ("cemetery", "27 Cemitério de Saltmarsh", 700, 2510),
    ("keltower", "06 Torre de Keledek", 700, 2600),
    ("krag", "Krag", 700, 2690),
    ("keledek", "Keledek the Unspoken", 700, 2780),
    ("house", "05 Casa Mal-Assombrada", 1050, 2240),
    ("garden", "05.0 Jardim e poço", 1050, 2330),
]

# Conexões: (de, para, rótulo).
EDGES = [
    ("hub", "c1", ""),
    ("hub", "c2", ""),
    ("hub", "c3", ""),
    ("hub", "c4", ""),
    ("hub", "cb", "opcional"),
    ("hub", "cf", ""),
    ("c1", "gate", "cena"),
    ("c2", "green", "cena"),
    ("c2", "fish", "cena"),
    ("c3", "council", "cena"),
    ("council", "manistrad", "conselheira"),
    ("council", "eliander", "conselheiro"),
    ("council", "gellan", "conselheiro"),
    ("council", "eda", "conselheira"),
    ("c4", "goat", "cena"),
    ("c4", "snapping", "cena"),
    ("c4", "empty", "cena"),
    ("c4", "kreb", "dono"),
    ("cb", "ambush", "usa"),
    ("manistrad", "fac_legal", "aderente"),
    ("eliander", "fac_legal", "líder da guarda"),
    ("eda", "fac_trad", "líder"),
    ("gellan", "fac_trad", "aderente"),
    ("fac_irma", "skerrin", "agente"),
    ("hub", "branches", "a escolha acontece na Cena 3"),
    ("branches", "s02a", "Manistrad · 150 po"),
    ("branches", "s02b", "Eliander · 100 po"),
    ("branches", "s02c", "Eda"),
    ("branches", "s02d", "boato · casa"),
    ("s02a", "mine", "leva"),
    ("mine", "mine_trog", "galeria nova"),
    ("mine", "mine_dead", "escavação"),
    ("mine", "mine_duergar", "poço velho"),
    ("s02b", "hoolwatch", "briefing"),
    ("s02b", "manor", "porão"),
    ("s02b", "empty_b", "triagem"),
    ("s02b", "iuz", "compra a prova"),
    ("manor", "feliza", "porta de entrada"),
    ("iuz", "xendros", "capitã"),
    ("s02c", "zenopus", "leva"),
    ("zenopus", "zen_gob", "ruínas"),
    ("zenopus", "zen_deep", "fundo"),
    ("s02c", "cemetery", "gancho do Krag"),
    ("s02c", "keltower", "manda por baixo"),
    ("cemetery", "krag", "coveiro"),
    ("keltower", "keledek", "dono"),
    ("s02d", "house", "leva"),
    ("house", "garden", "parte 1"),
]


def sql_quote(text: str) -> str:
    return "'" + text.replace("'", "''") + "'"


def dollar_quote(tag: str, text: str) -> str:
    marker = f"${tag}$"
    while marker in text:
        marker = f"${tag}_" + marker
    return f"{marker}{text}{marker}"


def load_card_ids(url: str, titles: set[str]) -> dict[str, str]:
    """Título -> uuid do card. Prefere a ficha de NPC quando há homônimos."""
    array = ", ".join(sql_quote(title) for title in sorted(titles))
    sql = (
        "SELECT DISTINCT ON (t.title) t.title, t.id "
        "FROM tasks t LEFT JOIN npc_sheets n ON n.task_id = t.id "
        f"WHERE t.title IN ({array}) "
        "ORDER BY t.title, (n.id IS NOT NULL) DESC, t.created_at"
    )
    result = subprocess.run(
        ["psql", url, "-X", "-At", "-F", "\t", "-c", sql],
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        sys.exit(f"psql falhou: {result.stderr.strip()}")
    ids = {}
    for line in result.stdout.splitlines():
        if not line.strip():
            continue
        title, card_id = line.split("\t", 1)
        ids[title] = card_id.strip()
    missing = titles - ids.keys()
    if missing:
        sys.exit("cards não encontrados: " + ", ".join(sorted(missing)))
    return ids


def build_sql(ids: dict[str, str], canvas_id: str, node_ids: dict[str, str]) -> str:
    canvas = sql_quote(CANVAS_NAME)
    where_canvas = f"(SELECT id FROM canvases WHERE name = {canvas} AND profile = 'dnd')"
    lines = [
        "-- Mapa mental da sessão 01 de Ghosts of Saltmarsh, gerado por",
        "-- scripts/import-gos-canvas.py.",
        "BEGIN;",
        "INSERT INTO canvases (id, name, profile, project_id, position)",
        "SELECT "
        f"{sql_quote(canvas_id)}, {canvas}, 'dnd', {sql_quote(CAMPAIGN)}, "
        "(SELECT COALESCE(MAX(position), 0) + 1 FROM canvases)",
        f"WHERE NOT EXISTS (SELECT 1 FROM canvases WHERE name = {canvas} "
        "AND profile = 'dnd');",
        "",
        "-- Reconstrói o conteúdo: apagar os nós leva junto as conexões.",
        f"DELETE FROM canvas_nodes WHERE canvas_id IN {where_canvas};",
    ]

    for key, x, y, color, text in NOTES:
        lines.append(
            "INSERT INTO canvas_nodes (id, canvas_id, kind, text, color, z, x, y) "
            f"SELECT {sql_quote(node_ids[key])}, id, 'note', "
            f"{dollar_quote('note', text)}, {sql_quote(color)}, 0, {x}, {y} "
            f"FROM canvases WHERE name = {canvas} AND profile = 'dnd';"
        )

    for key, title, x, y in CARDS:
        task_id = ids[title]
        lines.append(
            "INSERT INTO canvas_nodes (id, canvas_id, kind, task_id, z, x, y) "
            f"SELECT {sql_quote(node_ids[key])}, id, 'card', "
            f"{sql_quote(task_id)}::uuid, 0, {x}, {y} "
            f"FROM canvases WHERE name = {canvas} AND profile = 'dnd';"
        )

    for source, target, label in EDGES:
        lines.append(
            "INSERT INTO canvas_edges (id, canvas_id, from_node_id, to_node_id, label) "
            f"SELECT gen_random_uuid(), {where_canvas}, "
            f"{sql_quote(node_ids[source])}, {sql_quote(node_ids[target])}, "
            f"{dollar_quote('edge', label)};"
        )

    lines.append("COMMIT;")
    return "\n".join(lines) + "\n"


def main() -> None:
    import uuid

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", help="DATABASE_URL (padrão: variável de ambiente)")
    parser.add_argument("--apply", action="store_true", help="aplica o SQL direto no banco")
    parser.add_argument("--out", help="grava o SQL neste arquivo em vez de stdout")
    args = parser.parse_args()

    url = args.db or os.environ.get("DATABASE_URL")
    if not url:
        sys.exit("defina DATABASE_URL (ou --db) para resolver os cards pelo título")

    titles = {card[1] for card in CARDS}
    ids = load_card_ids(url, titles)

    keys = [note[0] for note in NOTES] + [card[0] for card in CARDS]
    node_ids = {key: str(uuid.uuid4()) for key in keys}

    existing = subprocess.run(
        [
            "psql",
            url,
            "-X",
            "-At",
            "-c",
            f"SELECT id FROM canvases WHERE name = {sql_quote(CANVAS_NAME)} AND profile = 'dnd'",
        ],
        capture_output=True,
        text=True,
    )
    if existing.returncode != 0:
        sys.exit(f"psql falhou: {existing.stderr.strip()}")
    canvas_id = existing.stdout.strip().splitlines()
    canvas_id = canvas_id[0] if canvas_id else str(uuid.uuid4())

    sql = build_sql(ids, canvas_id, node_ids)

    if args.apply:
        result = subprocess.run(["psql", url, "-X", "-v", "ON_ERROR_STOP=1"], input=sql, text=True)
        if result.returncode != 0:
            sys.exit("falha ao aplicar o SQL")
        print(
            f"canvas {CANVAS_NAME!r}: {len(NOTES)} notas, {len(CARDS)} cards, "
            f"{len(EDGES)} conexões"
        )
        return
    if args.out:
        with open(args.out, "w", encoding="utf-8") as handle:
            handle.write(sql)
        print(f"SQL gravado em {args.out}")
        return
    sys.stdout.write(sql)


if __name__ == "__main__":
    main()
