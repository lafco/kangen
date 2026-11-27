#!/usr/bin/env python3
"""Leva o acervo do kangen/hrpg para fora do banco.

O banco SQLite é a cópia fiel (backup = `VACUUM INTO`). Este script é para o que
não pode ficar preso a ele: o texto escrito na mesa. Gera um diretório com

    acervo.json            dump de todas as tabelas (o que o app não mostra)
    INDICE.md              o que existe, em uma página
    campanhas/<nome>/      sessões, fichas, encontros, NPCs, locais e canvases
    notas/                 notas soltas, sem campanha

As sessões e notas saem byte a byte como foram escritas (o texto é Markdown),
então qualquer editor abre. Rode com o servidor parado ou não: lê o arquivo,
não passa pela API.

Uso:
    python3 tools/export-acervo.py                     # data/kangen.db -> acervo/
    python3 tools/export-acervo.py --db outro.db --out /tmp/x
"""
import argparse
import json
import os
import re
import sqlite3
import sys
import unicodedata
from datetime import datetime, timezone

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def abrir(caminho):
    if not os.path.exists(caminho):
        sys.exit(f"banco não encontrado: {caminho}")
    # Só leitura: abrir um banco que o servidor está usando não pode escrever
    # nada nem criar -wal/-shm por acidente.
    return sqlite3.connect(f"file:{caminho}?mode=ro", uri=True)


def texto(valor):
    """Uuid em BLOB vira texto; bytes que não são uuid viram base64 legível."""
    if isinstance(valor, bytes):
        if len(valor) == 16:
            h = valor.hex()
            return f"{h[0:8]}-{h[8:12]}-{h[12:16]}-{h[16:20]}-{h[20:]}"
        return valor.decode("utf-8", "replace")
    return valor


def linha(dados, colunas):
    return {c: texto(v) for c, v in zip(colunas, dados)}


UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", re.I)


def ident(valor):
    """Uuid em texto volta para BLOB na hora de consultar: o sqlx gravou assim."""
    if isinstance(valor, str) and UUID.match(valor):
        return bytes.fromhex(valor.replace("-", ""))
    return valor


def consultar(con, sql, *parametros):
    cur = con.execute(sql, [ident(p) for p in parametros])
    colunas = [d[0] for d in cur.description]
    return [linha(r, colunas) for r in cur]


def slug(nome, limite=60):
    base = unicodedata.normalize("NFKD", nome or "")
    base = base.encode("ascii", "ignore").decode()
    base = re.sub(r"[^\w\s-]", "", base).strip().lower()
    base = re.sub(r"[\s_-]+", "-", base)
    return (base[:limite].strip("-") or "sem-nome")


def escapar_md(titulo):
    return (titulo or "Sem título").replace("\n", " ").strip()


class Exportador:
    def __init__(self, con, destino):
        self.con = con
        self.destino = destino
        self.indice = []

    def caminho(self, *partes):
        caminho = os.path.join(self.destino, *partes)
        os.makedirs(os.path.dirname(caminho), exist_ok=True)
        return caminho

    def unico(self, caminho):
        """Evita sobrescrever: `nota.md`, `nota-2.md`, ..."""
        if not os.path.exists(caminho):
            return caminho
        base, extensao = os.path.splitext(caminho)
        numero = 2
        while os.path.exists(f"{base}-{numero}{extensao}"):
            numero += 1
        return f"{base}-{numero}{extensao}"

    def relativo(self, caminho, pasta):
        return os.path.relpath(caminho, os.path.join(self.destino, pasta)).replace(os.sep, "/")

    def escrever(self, caminho, conteudo):
        with open(caminho, "w", encoding="utf-8") as arquivo:
            arquivo.write(conteudo)

    # --- projetos -----------------------------------------------------------
    def projetos(self):
        return consultar(
            self.con,
            "SELECT id, name, description, profile, is_mesa, is_journal FROM projects "
            "WHERE NOT archived ORDER BY position, created_at",
        )

    def campanhas(self):
        """Só as campanhas do RPG: os projetos do planejador ficam de fora."""
        return [
            p
            for p in self.projetos()
            if p["profile"] == "dnd" and not p["is_mesa"] and not p["is_journal"]
        ]

    # --- notas e sessões ----------------------------------------------------
    def journal(self):
        return consultar(
            self.con,
            "SELECT id, title, entry_date, project_id, kind, content, bookmarks, updated_at "
            "FROM journal_entries ORDER BY entry_date, position, created_at",
        )

    def exportar_nota(self, nota, pasta, prefixo=""):
        titulo = escapar_md(nota["title"])
        nome = f"{prefixo}{slug(titulo)}.md"
        cabecalho = [f"# {titulo}", ""]
        if nota["entry_date"]:
            cabecalho.append(f"- data: {nota['entry_date']}")
        cabecalho.append(f"- tipo: {'sessão' if nota['kind'] == 'session' else 'nota'}")
        if nota["updated_at"]:
            cabecalho.append(f"- atualizada em: {nota['updated_at']}")
        cabecalho += ["", "---", ""]
        corpo = nota["content"] or "_vazia_"
        destino = self.unico(self.caminho(*pasta, nome))
        self.escrever(destino, "\n".join(cabecalho) + corpo + "\n")
        return destino

    # --- fichas -------------------------------------------------------------
    def exportar_ficha(self, ficha, pasta):
        entrys = consultar(
            self.con,
            "SELECT kind, name, level, notes, quantity, atk_bonus, damage FROM character_entries "
            "WHERE character_id = ? ORDER BY position",
            ficha["id"],
        )
        linhas = [
            f"# {escapar_md(ficha['name'])}",
            "",
            f"- classe: {ficha['class'] or '—'} {ficha['level'] or ''}".rstrip(),
        ]
        for rotulo, chave in (
            ("subclasse", "subclass"),
            ("espécie", "species"),
            ("antecedente", "background"),
            ("tendência", "alignment"),
        ):
            if ficha[chave]:
                linhas.append(f"- {rotulo}: {ficha[chave]}")
        linhas += [
            f"- CA: {ficha['ac']} · PV: {ficha['hp_current']}/{ficha['hp_max']} · XP: {ficha['xp']}",
            f"- atributos: FOR {ficha['strength']} DES {ficha['dexterity']} CON {ficha['constitution']} "
            f"INT {ficha['intelligence']} SAB {ficha['wisdom']} CAR {ficha['charisma']}",
        ]
        if ficha["backstory"]:
            linhas += ["", "## História", "", ficha["backstory"]]
        if ficha["notes"]:
            linhas += ["", "## Notas", "", ficha["notes"]]
        if entrys:
            linhas += ["", "## Blocos", "", "| tipo | nome | nível | detalhe |", "|---|---|---|---|"]
            for e in entrys:
                detalhe = (e["notes"] or "").replace("\n", " ")[:120]
                linhas.append(
                    f"| {e['kind']} | {e['name']} | {e['level'] or ''} | {detalhe} |"
                )
        destino = self.unico(self.caminho(*pasta, f"{slug(ficha['name'])}.md"))
        self.escrever(destino, "\n".join(linhas) + "\n")
        return destino

    # --- cards (encontros, NPCs, locais) ------------------------------------
    def exportar_card(self, card, pasta, monstros, loot):
        linhas = [f"# {escapar_md(card['title'])}", ""]
        if card["completed"]:
            linhas.append("- situação: concluído")
        if card["notes"]:
            linhas += ["", card["notes"]]
        if monstros:
            linhas += ["", "## Monstros", ""]
            for m in monstros:
                linhas.append(f"- {m['quantity']}× {m['name']} (ND {m['cr'] or '—'})")
        if loot:
            linhas += ["", "## Tesouro", ""]
            for item in loot:
                linhas.append(f"- {item['quantity']}× {item['nome']}")
            if card["loot_gold"]:
                linhas.append(f"- {card['loot_gold']} PO")
        destino = self.unico(self.caminho(*pasta, f"{slug(card['title'])}.md"))
        self.escrever(destino, "\n".join(linhas) + "\n")
        return destino

    # --- saída --------------------------------------------------------------
    def rodar(self):
        self.escrever(self.caminho("acervo.json"), self.json_completo())

        projetos = {p["id"]: p for p in self.projetos()}
        campanhas = self.campanhas()
        notas = self.journal()

        # Notas e sessões de campanha vão para a pasta da campanha; o resto
        # (notas soltas e as do acervo interno da Mesa) vai para notas/.
        ids_campanha = {c["id"] for c in campanhas}
        por_campanha = {}
        for nota in notas:
            chave = nota["project_id"] if nota["project_id"] in ids_campanha else None
            por_campanha.setdefault(chave, []).append(nota)

        usados = set()
        for campanha in campanhas:
            nome_pasta = slug(campanha["name"])
            if nome_pasta in usados:
                nome_pasta = f"{nome_pasta}-{slug(campanha['id'], 8)}"
            usados.add(nome_pasta)
            pasta = os.path.join("campanhas", nome_pasta)
            linhas = [f"# {escapar_md(campanha['name'])}", ""]
            if campanha["description"]:
                linhas += [campanha["description"], ""]
            secoes = {s["id"]: s for s in self.secoes(campanha["id"])}
            linhas += ["## Colunas", ""]
            for secao in secoes.values():
                linhas.append(f"- {secao['name']}")

            da_campanha = por_campanha.get(campanha["id"], [])
            sessoes = [n for n in da_campanha if n["kind"] == "session"]
            anotacoes = [n for n in da_campanha if n["kind"] != "session"]
            if sessoes:
                linhas += ["", "## Sessões", ""]
                for nota in sessoes:
                    rel = self.exportar_nota(nota, (pasta, "sessoes"))
                    linhas.append(
                        f"- [{escapar_md(nota['title'])}]({self.relativo(rel, pasta)})"
                    )
            if anotacoes:
                linhas += ["", "## Notas da campanha", ""]
                for nota in anotacoes:
                    rel = self.exportar_nota(nota, (pasta, "notas"))
                    linhas.append(
                        f"- [{escapar_md(nota['title']) or 'Sem título'}]({self.relativo(rel, pasta)})"
                    )

            fichas = consultar(
                self.con,
                "SELECT * FROM characters WHERE campaign_id = ? AND NOT archived ORDER BY position",
                campanha["id"],
            )
            if fichas:
                linhas += ["", "## Fichas", ""]
                for ficha in fichas:
                    rel = self.exportar_ficha(ficha, (pasta, "fichas"))
                    linhas.append(
                        f"- [{escapar_md(ficha['name'])}]({self.relativo(rel, pasta)})"
                    )

            cards = self.cards(campanha["id"])
            if cards["encontros"]:
                linhas += ["", "## Encontros", ""]
                for card in cards["encontros"]:
                    rel = self.exportar_card(
                        card,
                        (pasta, "encontros"),
                        self.monstros_do_card(card["id"]),
                        self.loot_do_card(card["id"]),
                    )
                    linhas.append(
                        f"- [{escapar_md(card['title'])}]({self.relativo(rel, pasta)})"
                    )
            if cards["npcs"]:
                linhas += ["", "## NPCs", ""]
                for card in cards["npcs"]:
                    rel = self.exportar_card(card, (pasta, "npcs"), [], [])
                    linhas.append(
                        f"- [{escapar_md(card['title'])}]({self.relativo(rel, pasta)})"
                    )
            for titulo, chave in (("Locais", "locais"), ("Regiões", "regioes")):
                if cards[chave]:
                    linhas += ["", f"## {titulo}", ""]
                    for card in cards[chave]:
                        rel = self.exportar_card(card, (pasta, chave), [], [])
                        linhas.append(
                            f"- [{escapar_md(card['title'])}]({self.relativo(rel, pasta)})"
                        )

            canvases = self.canvases(campanha["id"])
            if canvases:
                linhas += ["", "## Mapas mentais", ""]
                for mapa in canvases:
                    linhas.append(f"- {mapa['name']} ({mapa['nos']} nós)")
                    self.exportar_canvas(mapa, pasta)

            self.escrever(self.caminho(pasta, "README.md"), "\n".join(linhas) + "\n")
            self.indice.append((campanha["name"], pasta, len(sessoes), len(fichas), len(cards["todos"])))

        # Notas fora de campanha (e as da Mesa, que é acervo interno).
        soltas = por_campanha.get(None, [])
        if soltas:
            linhas = ["# Notas soltas", ""]
            for nota in soltas:
                rel = self.exportar_nota(nota, ("notas",))
                linhas.append(
                    f"- [{escapar_md(nota['title']) or 'Sem título'}]({self.relativo(rel, 'notas')})"
                )
            self.escrever(self.caminho("notas", "README.md"), "\n".join(linhas) + "\n")

        self.escrever(self.caminho("INDICE.md"), self.indice_md(len(notas)))
        return self.destino

    def secoes(self, projeto):
        return consultar(
            self.con,
            "SELECT id, name, position FROM sections WHERE project_id = ? ORDER BY position",
            projeto,
        )

    def cards(self, campanha):
        # O card pertence ao projeto (`project_id`); `campaign_id` é a etiqueta
        # que a Mesa usa para filtrar quando o card é do acervo interno.
        linhas = consultar(
            self.con,
            "SELECT t.id, t.title, t.notes, t.completed, t.loot_gold, s.name AS secao "
            "FROM tasks t LEFT JOIN sections s ON s.id = t.section_id "
            "WHERE t.project_id = ? OR t.campaign_id = ? "
            "ORDER BY t.position, t.created_at",
            campanha,
            campanha,
        )
        grupos = {
            "encontros": [],
            "npcs": [],
            "locais": [],
            "regioes": [],
            "todos": linhas,
        }
        com_monstros = self.ids_com_monstros()
        for card in linhas:
            secao = (card["secao"] or "").lower()
            if card["id"] in com_monstros:
                grupos["encontros"].append(card)
            elif "npc" in secao:
                grupos["npcs"].append(card)
            elif "regi" in secao:
                grupos["regioes"].append(card)
            elif "local" in secao or "lugar" in secao:
                grupos["locais"].append(card)
        return grupos

    def ids_com_monstros(self):
        if not hasattr(self, "_com_monstros"):
            self._com_monstros = {
                linha["task_id"]
                for linha in consultar(self.con, "SELECT DISTINCT task_id FROM encounter_monsters")
            }
        return self._com_monstros

    def monstros_do_card(self, card):
        return consultar(
            self.con,
            "SELECT m.name, m.cr, em.quantity FROM encounter_monsters em "
            "JOIN monsters m ON m.id = em.monster_id WHERE em.task_id = ? ORDER BY em.position",
            card,
        )

    def loot_do_card(self, card):
        return consultar(
            self.con,
            "SELECT COALESCE(NULLIF(json_extract(i.translation, '$.name'), ''), i.name) AS nome, "
            "li.quantity FROM loot_items li JOIN dnd_items i ON i.id = li.item_id "
            "WHERE li.task_id = ? ORDER BY li.position",
            card,
        )

    def canvases(self, campanha):
        return consultar(
            self.con,
            "SELECT c.id, c.name, (SELECT COUNT(*) FROM canvas_nodes n WHERE n.canvas_id = c.id) AS nos "
            "FROM canvases c WHERE c.project_id = ? ORDER BY c.position",
            campanha,
        )

    def exportar_canvas(self, mapa, pasta):
        nos = consultar(
            self.con,
            "SELECT kind, text, x, y FROM canvas_nodes WHERE canvas_id = ? ORDER BY z",
            mapa["id"],
        )
        linhas = [f"# {escapar_md(mapa['name'])}", "", f"{len(nos)} nós.", ""]
        for no in nos:
            rotulo = (no["text"] or no["kind"] or "").replace("\n", " ").strip()
            if rotulo:
                linhas.append(f"- [{no['kind']}] {rotulo}")
        self.escrever(
            self.caminho(pasta, "mapas", f"{slug(mapa['name'])}.md"), "\n".join(linhas) + "\n"
        )

    def json_completo(self):
        tabelas = [
            r[0]
            for r in self.con.execute(
                "SELECT name FROM sqlite_master WHERE type = 'table' "
                "AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_sqlx%' ESCAPE '\\' "
                "ORDER BY name"
            )
        ]
        dump = {
            "gerado_em": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "tabelas": {},
        }
        for tabela in tabelas:
            colunas = [r[1] for r in self.con.execute(f"PRAGMA table_info({tabela})")]
            linhas = self.con.execute(f"SELECT * FROM {tabela}").fetchall()
            dump["tabelas"][tabela] = [linha(r, colunas) for r in linhas]
            dump.setdefault("contagem", {})[tabela] = len(linhas)
        return json.dumps(dump, ensure_ascii=False, indent=1) + "\n"

    def indice_md(self, total_notas):
        linhas = [
            "# Acervo exportado",
            "",
            f"{len(self.indice)} campanha(s), {total_notas} sessões/notas.",
            "",
            "| campanha | sessões | fichas | cards | pasta |",
            "|---|---|---|---|---|",
        ]
        for nome, pasta, sessoes, fichas, cards in self.indice:
            linhas.append(f"| {nome} | {sessoes} | {fichas} | {cards} | `{pasta}` |")
        linhas += [
            "",
            "O texto de cada sessão e nota está como foi escrito (Markdown). "
            "`acervo.json` tem todas as tabelas, inclusive o que o app não mostra.",
        ]
        return "\n".join(linhas) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--db",
        default=os.environ.get("DATABASE_URL", os.path.join(RAIZ, "data", "kangen.db")),
    )
    parser.add_argument("--out", default=os.path.join(RAIZ, "acervo"))
    args = parser.parse_args()

    con = abrir(args.db.replace("sqlite:", ""))
    destino = Exportador(con, args.out).rodar()
    print(f"acervo exportado em {destino}")


if __name__ == "__main__":
    main()
