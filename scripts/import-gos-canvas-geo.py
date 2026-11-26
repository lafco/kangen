#!/usr/bin/env python3
"""Canvas geográfico de Ghosts of Saltmarsh: a vila e a região sobre os mapas.

Cria o canvas "Saltmarsh · geografia (mapas 1.1 e 1.2)" no perfil `dnd`:

    - mapa 1.1 (vila, p. 15) como imagem de fundo, com os 30 cards de Locais
      ancorados no número correspondente;
    - mapa 1.2 (região, p. 23) como imagem de fundo, com os 18 cards de Regiões
      ancorados no ponto correspondente;
    - uma nota por sessão (01, 02A-02D) junto do lugar onde ela acontece.

As imagens NÃO vêm no repositório (o `data/` é ignorado). Gere antes com
poppler + ImageMagick, a partir do PDF do livro:

    mkdir -p data/uploads
    nix shell nixpkgs#poppler-utils nixpkgs#imagemagick --command bash -c '
      pdftoppm -f 16 -l 16 -r 300 -png "<livro>.pdf" /tmp/gos-vila
      pdftoppm -f 24 -l 24 -r 300 -png "<livro>.pdf" /tmp/gos-regiao
      magick /tmp/gos-vila-016.png   -crop 2245x2820+150+30 +repage -resize 2800 -quality 88 data/uploads/gos-mapa-vila.jpg
      magick /tmp/gos-regiao-024.png -crop 2075x2915+195+35 +repage -resize 2800 -quality 88 data/uploads/gos-mapa-regiao.jpg
    '

Uso:

    scripts/import-gos-canvas-geo.py              # imprime o SQL
    scripts/import-gos-canvas-geo.py --apply      # aplica direto (usa DATABASE_URL)
    psql "$DATABASE_URL" -f <(scripts/import-gos-canvas-geo.py)

As posições dos números no mapa foram calibradas à mão (a imagem é um scan, sem
metadados): cada card fica ~100 px acima do número, então um erro pequeno não
esconde o algarismo. Cards que colidem são empurrados para o ponto livre mais
próximo, sempre acima quando dá. Reexecutar reconstrói o canvas (nós e conexões
são apagados e recriados; o canvas e o id permanecem).
"""

from __future__ import annotations

import argparse
import os
import subprocess
import sys

CAMPAIGN = "89b8f3b2-b9cf-42d6-afe5-468e6ee10036"  # projeto Ghost of Saltmarsh
CANVAS_NAME = "Saltmarsh · geografia (mapas 1.1 e 1.2)"

TOWN_IMAGE = "/media/gos-mapa-vila.jpg"
TOWN_SIZE = (2800, 3517)  # 2245x2820 recortados da p. 15
TOWN_SCALE = 2800 / 2245
TOWN_ORIGIN = (300, 400)

REGION_IMAGE = "/media/gos-mapa-regiao.jpg"
REGION_SIZE = (2800, 3934)  # 2075x2915 recortados da p. 23
REGION_SCALE = 2800 / 2075
REGION_ORIGIN = (TOWN_ORIGIN[0] + TOWN_SIZE[0] + 500, TOWN_ORIGIN[1])

# Cores das notas.
LEGEND = "#4aa3a3"
BRANCH = "#b06bd6"

CARD_W = 220
CARD_H = 84  # título de duas linhas + respiro
MARGIN = 10

# Número do local -> título do card no board.
LOCAIS = {
    1: "01 Portão da Cidade",
    2: "02 Quartel e Prisão",
    3: "03 The Wicker Goat",
    4: "04 Casa de Eliander",
    5: "05 Sede da Companhia de Mineração",
    6: "06 Torre de Keledek",
    7: "07 Intendentes Fiéis de Iuz",
    8: "08 Empty Net",
    9: "09 Mercado Verde",
    10: "10 Ponte Sharkfin",
    11: "11 Kester's Leather Goods",
    12: "12 Torre Hoolwatch",
    13: "13 The Snapping Line",
    14: "14 Salão do Conselho",
    15: "15 Mercado Semanal",
    16: "16 Mansão Primewater",
    17: "17 The Dwarven Anvil",
    18: "18 Fábricas de Peixe",
    19: "19 Casa Oweland",
    20: "20 Casa Solmor",
    21: "21 Guilda dos Marinheiros",
    22: "22 Casa de Ingo the Drover",
    23: "23 Guilda dos Carpinteiros",
    24: "24 Crabber's Cove",
    25: "25 The Leap",
    26: "26 Templo de Procan",
    27: "27 Cemitério de Saltmarsh",
    28: "28 Winston's Store",
    29: "29 Bosque Marinho de Obad-Hai",
    30: "30 Pedras Erguidas",
}

# Posição do número de cada local na imagem recortada (px de town_crop.png).
LOCAL_POS = {
    1: (449, 2104),
    2: (688, 1954),
    3: (716, 2090),
    4: (1057, 2381),
    5: (1121, 2200),
    6: (1235, 2265),
    7: (1394, 1960),
    8: (1316, 1850),
    9: (1178, 1878),
    10: (1057, 1808),
    11: (893, 1735),
    12: (649, 1692),
    13: (1058, 1625),
    14: (1199, 1625),
    15: (1213, 1695),
    16: (1284, 1709),
    17: (1321, 1540),
    18: (1476, 1488),
    19: (1401, 1277),
    20: (1281, 1255),
    21: (1276, 1196),
    22: (1467, 913),
    23: (1538, 884),
    24: (1667, 687),
    25: (1481, 511),
    26: (1312, 666),
    27: (1086, 623),
    28: (1185, 814),
    29: (663, 1159),
    30: (1886, 1711),
}

# Região -> (título do card, posição na imagem recortada).
REGIOES = {
    "estradas": ("01 Estradas e Caminhos", (1360, 1760)),
    "burle": ("02 Burle", (1581, 1417)),
    "abadia": ("03 Ilha da Abadia", (614, 1956)),
    "mina": ("04 Mina Anã", (731, 2249)),
    "casa": ("05 Casa Mal-Assombrada", (803, 2029)),
    "lagarto": ("06 Covil dos Homens-Lagarto", (509, 1489)),
    "sahuagin": ("07 Fortaleza Sahuagin", (173, 781)),
    "seaton": ("08 Seaton", (710, 2636)),
    "zenopus": ("09 Torre de Zenopus", (769, 1713)),
    "pavoroso": ("10 Bosque Pavoroso (Dreadwood)", (1825, 2853)),
    "afogado": ("11 Bosque Afogado (Drowned Forest)", (1765, 325)),
    "hool": ("12 Pântanos Hool", (825, 365)),
    "dunwater": ("13 Rio Dunwater", (765, 865)),
    "silverstand": ("14 Silverstand", (1677, 1129)),
    "mar": ("15 Mar Azure", (185, 1693)),
    "naufragios": ("16 Naufrágios", (350, 2350)),
    "piratas": ("17 Navios Piratas", (250, 1250)),
    "costa": ("18 Costa (litoral)", (600, 2150)),
}

# Notas de leitura, uma sobre cada mapa.
LEGENDS = [
    (
        "legend_town",
        TOWN_ORIGIN[0],
        TOWN_ORIGIN[1] - 320,
        """MAPA 1.1 · A VILA (p. 15)
cada card fica logo acima do número do livro.
O mapa está girado: o norte aponta para a esquerda.
Do lado do portão: 01-07. Cruzando a ponte Sharkfin (10): 13-21.
Estrada do norte: 22-29. Na água: 08 e 30.
Notas roxas = a sessão que acontece ali.""",
    ),
    (
        "legend_region",
        REGION_ORIGIN[0],
        REGION_ORIGIN[1] - 320,
        """MAPA 1.2 · A REGIÃO (p. 23)
1 hex = 10 léguas; 1 subhex = 7.500 jardas.
A vila fica na costa, no meio do mapa.
04 e 05 descem pela costa; 08 Seaton mais abaixo;
02 Burle e 14 Silverstand à direita; 12/13/11 em cima;
10 Dreadwood embaixo à direita.""",
    ),
]

# Notas de sessão: (chave, âncora, texto). A âncora é a chave do card do lugar.
SESSIONS = [
    (
        "s01",
        "local:1",
        """01 · CHEGADA A SALTMARSH
a sessão inteira acontece na vila: portão (01), mercado (09),
conselho (14), tavernas (03, 13) e Empty Net (08).""",
    ),
    (
        "s02a",
        "regiao:mina",
        """02A · A MINA QUE ACORDOU
expedição na Mina Anã (04), com galeria, escavação e poço velho.""",
    ),
    (
        "s02b",
        "local:16",
        """02B · O CONTRABANDO DE PRIMEWATER
a prova está na mansão (16); a triagem é no Empty Net (08)
e o briefing na Torre Hoolwatch (12).""",
    ),
    (
        "s02c",
        "regiao:zenopus",
        """02C · O POÇO DE ZENOPUS
ruínas da torre (09), cemitério (27) e a torre de Keledek (06).""",
    ),
    (
        "s02d",
        "regiao:casa",
        """02D · A CASA MAL-ASSOMBRADA
4 milhas a leste, perto da estrada velha da costa;
a casa é a base de Sanbalet (05).""",
    ),
]

NOTE_W = 190
NOTE_H = 220  # estimativa para o encaixe; o app mede a altura real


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


def rects_overlap(a: tuple[float, ...], b: tuple[float, ...]) -> bool:
    ax, ay, aw, ah = a
    bx, by, bw, bh = b
    return (
        ax < bx + bw + MARGIN
        and bx < ax + aw + MARGIN
        and ay < by + bh + MARGIN
        and by < ay + ah + MARGIN
    )


def place(
    anchor: tuple[float, float],
    placed: list[tuple[float, float, float, float]],
    width: float,
    height: float,
) -> tuple[float, float]:
    """Encaixa um retângulo perto do número, sem cobrir o algarismo.

    A âncora é o número no mapa. O encaixe ideal põe o rodapé do card 44 px
    acima dele, centralizado; quando não cabe, testa deslocamentos num
    reticulado de 20 px e escolhe o mais perto do número, com penalidade para
    quem cobre o algarismo. Empate desempata pelo alinhamento vertical.
    """
    best: tuple[float, float, float, float, float] | None = None
    for oy in range(-700, 421, 20):
        for ox in range(-700, 701, 20):
            top = anchor[1] + oy - height
            left = anchor[0] + ox - width / 2
            rect = (left, top, width, height)
            if any(rects_overlap(rect, other) for other in placed):
                continue
            covers = top + height > anchor[1] - 20
            cost = (ox**2 + oy**2) ** 0.5 + (250 if covers else 0)
            score = (cost, abs(ox))
            if best is None or score < best[:2]:
                best = (cost, abs(ox), left, top, 0)
    if best is None:
        raise RuntimeError(f"sem espaço livre perto de {anchor}")
    _, _, left, top, _ = best
    placed.append((left, top, width, height))
    return left, top


def build_layout() -> tuple[
    list[tuple[str, str, float, float, tuple[float, float]]],
    list[tuple[str, str, float, float, str]],
    list[tuple[str, str, float, float, str]],
    list[tuple[str, str, str]],
]:
    """Devolve (imagens, cards, notas, conexões) já resolvidos."""
    # Os mapas não entram como obstáculo: os cards ficam POR CIMA deles.
    placed: list[tuple[float, float, float, float]] = []

    cards: list[tuple[str, str, float, float, str]] = []
    anchors: dict[str, tuple[float, float]] = {}

    for number, title in LOCAIS.items():
        raw = LOCAL_POS[number]
        anchor = (
            TOWN_ORIGIN[0] + raw[0] * TOWN_SCALE,
            TOWN_ORIGIN[1] + raw[1] * TOWN_SCALE,
        )
        x, y = place(anchor, placed, CARD_W, CARD_H)
        key = f"local:{number}"
        anchors[key] = (x + CARD_W / 2, y + CARD_H / 2)
        cards.append((key, title, x, y, ""))

    for key, (title, raw) in REGIOES.items():
        anchor = (
            REGION_ORIGIN[0] + raw[0] * REGION_SCALE,
            REGION_ORIGIN[1] + raw[1] * REGION_SCALE,
        )
        x, y = place(anchor, placed, CARD_W, CARD_H)
        full = f"regiao:{key}"
        anchors[full] = (x + CARD_W / 2, y + CARD_H / 2)
        cards.append((full, title, x, y, ""))

    notes: list[tuple[str, str, float, float, str]] = []
    for key, x, y, text in LEGENDS:
        placed.append((x, y, NOTE_W, NOTE_H))
        notes.append((key, text, x, y, LEGEND))

    edges: list[tuple[str, str, str]] = []
    for key, anchor_key, text in SESSIONS:
        anchor = anchors[anchor_key]
        x, y = place(anchor, placed, NOTE_W, NOTE_H + 40)
        notes.append((key, text, x, y, BRANCH))
        edges.append((key, anchor_key, ""))

    images = [
        ("img_town", TOWN_IMAGE, TOWN_ORIGIN[0], TOWN_ORIGIN[1], TOWN_SIZE),
        ("img_region", REGION_IMAGE, REGION_ORIGIN[0], REGION_ORIGIN[1], REGION_SIZE),
    ]
    return images, cards, notes, edges


def build_sql(
    ids: dict[str, str],
    canvas_id: str,
    node_ids: dict[str, str],
    layout,
) -> str:
    images, cards, notes, edges = layout
    canvas = sql_quote(CANVAS_NAME)
    where_canvas = f"(SELECT id FROM canvases WHERE name = {canvas} AND profile = 'dnd')"
    lines = [
        "-- Canvas geográfico de Ghosts of Saltmarsh, gerado por",
        "-- scripts/import-gos-canvas-geo.py.",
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

    for key, url, x, y, (w, h) in images:
        lines.append(
            "INSERT INTO canvas_nodes (id, canvas_id, kind, image_url, width, height, z, x, y) "
            f"SELECT {sql_quote(node_ids[key])}, id, 'image', {sql_quote(url)}, "
            f"{w}, {h}, -10, {x:.0f}, {y:.0f} "
            f"FROM canvases WHERE name = {canvas} AND profile = 'dnd';"
        )

    for key, title, x, y, color in cards:
        lines.append(
            "INSERT INTO canvas_nodes (id, canvas_id, kind, task_id, color, z, x, y) "
            f"SELECT {sql_quote(node_ids[key])}, id, 'card', "
            f"{sql_quote(ids[title])}::uuid, {sql_quote(color)}, 0, {x:.0f}, {y:.0f} "
            f"FROM canvases WHERE name = {canvas} AND profile = 'dnd';"
        )

    for key, text, x, y, color in notes:
        lines.append(
            "INSERT INTO canvas_nodes (id, canvas_id, kind, text, color, z, x, y) "
            f"SELECT {sql_quote(node_ids[key])}, id, 'note', "
            f"{dollar_quote('note', text)}, {sql_quote(color)}, 0, {x:.0f}, {y:.0f} "
            f"FROM canvases WHERE name = {canvas} AND profile = 'dnd';"
        )

    for source, target, label in edges:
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
    from pathlib import Path

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", help="DATABASE_URL (padrão: variável de ambiente)")
    parser.add_argument("--apply", action="store_true", help="aplica o SQL direto no banco")
    parser.add_argument("--out", help="grava o SQL neste arquivo em vez de stdout")
    args = parser.parse_args()

    url = args.db or os.environ.get("DATABASE_URL")
    if not url:
        sys.exit("defina DATABASE_URL (ou --db) para resolver os cards pelo título")

    for image in (TOWN_IMAGE, REGION_IMAGE):
        path = Path("data/uploads") / image.removeprefix("/media/")
        if not path.exists():
            sys.exit(f"falta {path}: gere as imagens do mapa (veja o docstring)")

    titles = set(LOCAIS.values()) | {title for title, _ in REGIOES.values()}
    ids = load_card_ids(url, titles)

    layout = build_layout()
    images, cards, notes, edges = layout
    keys = [image[0] for image in images]
    keys += [card[0] for card in cards]
    keys += [note[0] for note in notes]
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
    existing_ids = existing.stdout.strip().splitlines()
    canvas_id = existing_ids[0] if existing_ids else str(uuid.uuid4())

    sql = build_sql(ids, canvas_id, node_ids, layout)

    if args.apply:
        result = subprocess.run(["psql", url, "-X", "-v", "ON_ERROR_STOP=1"], input=sql, text=True)
        if result.returncode != 0:
            sys.exit("falha ao aplicar o SQL")
        print(
            f"canvas {CANVAS_NAME!r}: {len(images)} mapas, {len(cards)} cards, "
            f"{len(notes)} notas, {len(edges)} conexões"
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
