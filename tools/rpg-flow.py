#!/usr/bin/env python3
"""Exercita a API do RPG (hrpg) de ponta a ponta, com os payloads da SPA.

Cobre o caminho que o usuário percorre na Mesa: campanha, catálogo do livro,
ficha e blocos derivados, encontro com monstros e loot, NPC com magias,
combate (iniciativa, dano, cura, loot para o PC) e as exclusões em cascata.

Uso:
    python3 tools/rpg-flow.py [--base http://127.0.0.1:8787] [--token XXX]

Sem `--base`, usa a variável BASE (padrão: servidor local na 8787). O script
cria os próprios dados e apaga no fim; rode contra um banco descartável (a
`scripts/rpg-smoke.sh` sobe um).
"""
import argparse
import json
import os
import sys
import urllib.error
import urllib.request

parser = argparse.ArgumentParser()
parser.add_argument("--base", default=os.environ.get("BASE", "http://127.0.0.1:8787"))
parser.add_argument("--token", default="")
args = parser.parse_args()

BASE = args.base.rstrip("/") + "/api/v1"
TOKEN = args.token
falhas = []
ok = 0


def req(metodo, caminho, corpo=None):
    dados = json.dumps(corpo).encode() if corpo is not None else None
    cabecalhos = {"Content-Type": "application/json"}
    if TOKEN:
        cabecalhos["Authorization"] = f"Bearer {TOKEN}"
    r = urllib.request.Request(BASE + caminho, data=dados, method=metodo, headers=cabecalhos)
    try:
        with urllib.request.urlopen(r) as resp:
            txt = resp.read().decode()
            return resp.status, (json.loads(txt) if txt.strip() else None)
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()[:400]


def passo(nome, metodo, caminho, corpo=None, esperado=(200, 201)):
    global ok
    st, out = req(metodo, caminho, corpo)
    if st not in esperado:
        falhas.append(f"{nome}: {metodo} {caminho} -> {st} {out}")
        print(f"FAIL {nome}: {st} {out}")
        return None
    ok += 1
    print(f"ok   {nome}")
    return out


proj = passo("criar projeto dnd", "POST", "/projects", {"name": "Flow RPG", "profile": "dnd"})
pid = proj["id"]
secoes = passo("listar seções", "GET", f"/projects/{pid}/sections")
sec = secoes[0]["id"] if secoes else None
if not sec:
    sec = passo("criar seção", "POST", f"/projects/{pid}/sections", {"name": "Sessões"})["id"]

# Catálogo do livro (leitura + patch)
classes = passo("catálogo classes", "GET", "/classes")
especies = passo("catálogo espécies", "GET", "/species")
passo("catálogo antecedentes", "GET", "/backgrounds")
passo("catálogo talentos", "GET", "/feats")
itens = passo("catálogo itens", "GET", "/items")
magias = passo("catálogo magias", "GET", "/spells")

# --- ficha ---
ficha = passo("criar ficha", "POST", "/characters", {
    "name": "Aria", "class": "Ranger", "level": 3, "campaign_id": pid,
})
char_id = ficha["id"]
passo("editar ficha (hp/ac)", "PATCH", f"/characters/{char_id}",
      {"hp_max": 28, "ac": 15})
passo("listar fichas", "GET", "/characters")
e1 = passo("entry de arma", "POST", f"/characters/{char_id}/entries", {
    "kind": "weapon", "name": "Arco longo", "notes": "1d8+3",
})
passo("entry de magia (catálogo)", "POST", f"/characters/{char_id}/entries", {
    "kind": "spell", "name": "Mísseis mágicos", "spell_id": magias[0]["id"],
})
e3 = passo("entry de item (catálogo)", "POST", f"/characters/{char_id}/entries", {
    "kind": "equipment", "name": "Corda", "item_id": itens[0]["id"],
})
passo("entries da ficha", "GET", f"/characters/{char_id}/entries")
if e1:
    passo("editar entry", "PATCH", f"/character-entries/{e1['id']}", {"notes": "1d8+4"})
passo("reconciliar entries", "POST", f"/characters/{char_id}/entries/reconcile", {})

# Ficha derivada do catálogo: classe do livro e reconciliação (o caminho que
# gera blocos em massa — talentos, magias, característica de classe).
classe = classes[0]
ficha2 = passo("ficha com classe do livro", "POST", "/characters", {
    "name": "Borin", "class_id": classe["id"], "level": 5, "campaign_id": pid,
})
if ficha2:
    passo("mudar nível", "PATCH", f"/characters/{ficha2['id']}", {"level": 6})
    derivadas = passo("reconciliar com cláusula", "POST",
                      f"/characters/{ficha2['id']}/entries/reconcile", {})
    print("     entries derivadas:", len(derivadas or []))
    passo("entries do segundo", "GET", f"/characters/{ficha2['id']}/entries")
if e3:
    passo("apagar entry", "DELETE", f"/character-entries/{e3['id']}", esperado=(200, 204))

# --- card de encontro + bestiário dentro dele ---
card = passo("criar card encontro", "POST", f"/projects/{pid}/tasks", {
    "section_id": sec, "title": "Emboscada em Saltmarsh", "position": 0,
})
task_id = card["id"]
monstros = passo("listar monstros", "GET", "/monsters?all=true")
mon_id = monstros[0]["id"]
passo("monstro do bestiário", "GET", f"/monsters/{mon_id}")
mon_card = passo("monstro no encontro", "POST", f"/tasks/{task_id}/monsters",
                 {"monster_id": mon_id, "quantity": 2})
passo("monstros do encontro", "GET", f"/tasks/{task_id}/monsters")
if mon_card:
    passo("ajustar quantidade", "PATCH", f"/encounter-monsters/{mon_card['id']}", {"quantity": 3})
extra = passo("segundo monstro no encontro", "POST", f"/tasks/{task_id}/monsters",
              {"monster_id": monstros[1]["id"]})
if extra:
    passo("remover monstro do encontro", "DELETE", f"/encounter-monsters/{extra['id']}",
          esperado=(200, 204))
loot = passo("loot do encontro", "POST", f"/tasks/{task_id}/loot",
             {"item_id": itens[0]["id"], "quantity": 2})
passo("loot listado", "GET", f"/tasks/{task_id}/loot")
if loot:
    passo("ajustar loot", "PATCH", f"/loot-items/{loot['id']}", {"quantity": 5})

# --- NPC preso ao card ---
passo("upsert npc", "PUT", f"/npcs/{task_id}", {"name": "Kreb Shenker", "hp_max": 9, "ac": 12})
passo("ler npc", "GET", f"/npcs/{task_id}")
passo("listar npcs", "GET", "/npcs")
passo("magia do npc", "POST", f"/npcs/{task_id}/spells", {"spell_id": magias[0]["id"]})
npc_sp = passo("magias do npc", "GET", f"/npcs/{task_id}/spells")
if npc_sp:
    passo("editar magia do npc", "PATCH", f"/npc-spells/{npc_sp[0]['id']}", {"usage": "3/dia"})
    passo("remover magia do npc", "DELETE", f"/npc-spells/{npc_sp[0]['id']}", esperado=(200, 204))

# --- sessão e combate ---
sessao = passo("criar sessão (journal)", "POST", "/journal", {
    "project_id": pid, "title": "Sessão 12", "kind": "session", "content": "notas",
})
passo("card da sessão", "POST", f"/projects/{pid}/tasks", {
    "section_id": sec, "title": "Sessão 12", "position": 1,
})
combate = passo("criar combate", "POST", "/combats", {
    "name": "Sessão 12", "session_id": sessao["id"], "encounter_id": task_id,
})
cid = combate["id"]
passo("ler combate", "GET", f"/combats/{cid}")
cs = passo("combatentes (PC da sessão)", "GET", f"/combats/{cid}/combatants")
passo("combatente monstro", "POST", f"/combats/{cid}/combatants",
      {"monster_id": mon_id, "quantity": 2})
passo("combatente ficha", "POST", f"/combats/{cid}/combatants", {"character_id": char_id})
cs = passo("listar combatentes", "GET", f"/combats/{cid}/combatants") or []
if cs:
    passo("rolar iniciativa", "POST", f"/combats/{cid}/initiative",
          {"rolls": [{"combatant_id": c["id"], "initiative": 10 + i} for i, c in enumerate(cs)]})
    alvo = cs[0]["id"]
    passo("dano", "POST", f"/combatants/{alvo}/damage", {"amount": 5})
    passo("cura", "POST", f"/combatants/{alvo}/damage", {"amount": 3, "heal": True})
    passo("editar combatente", "PATCH", f"/combatants/{alvo}", {"initiative": 9})
passo("próximo turno", "PATCH", f"/combats/{cid}", {"round": 2})
passo("entregar loot ao PC", "POST", f"/combats/{cid}/loot", {"character_id": char_id})
passo("combates listados", "GET", "/combats")

# --- acervo: magia e monstro ---
magia = passo("criar magia", "POST", "/spells", {
    "name": "Flow Bolt", "level": 2, "school": "V", "casting_time": "1 ação",
    "range": "18 metros", "components": "V, S", "duration": "Instantâneo",
    "description": "Raio de teste.",
})
if magia:
    passo("editar magia", "PATCH", f"/spells/{magia['id']}", {"level": 3})
    passo("duplicar magia", "POST", f"/spells/{magia['id']}/duplicate", {"project_id": pid})
    passo("filtro magia por escola", "GET", "/spells?school=V&all=true")
    passo("filtro magia por classe", "GET", "/spells?class=Mago&all=true")
    passo("apagar magia", "DELETE", f"/spells/{magia['id']}", esperado=(200, 204))

m = passo("criar monstro", "POST", "/monsters", {
    "name": "Flow Beast", "kind": "aberration", "size": "M", "ac": 13,
    "hp_max": 30, "challenge_rating": "2", "environments": ["forest"],
})
if m:
    passo("ler monstro novo", "GET", f"/monsters/{m['id']}")
    passo("filtro por ambiente", "GET", "/monsters?all=true&environment=forest")
    passo("busca no bestiário", "GET", "/monsters?q=goblin&all=true")
    passo("filtro por tipo", "GET", "/monsters?all=true&kind=aberration")
    passo("filtro por nível de desafio", "GET", "/monsters?all=true&cr_max=2")
    passo("magia do monstro", "POST", f"/monsters/{m['id']}/spells", {"spell_id": magias[0]["id"]})
    passo("magias do monstro", "GET", f"/monsters/{m['id']}/spells")
    passo("duplicar monstro", "POST", f"/monsters/{m['id']}/duplicate", {"project_id": pid})
    passo("apagar monstro", "DELETE", f"/monsters/{m['id']}", esperado=(200, 204))

# --- exclusões (onde o FK do SQLite diverge do Postgres) ---
extra_char = passo("ficha com combatente e entries", "POST", "/characters",
                   {"name": "Temporário", "class": "Bardo", "level": 1})
if extra_char:
    passo("entry na ficha temporária", "POST", f"/characters/{extra_char['id']}/entries",
          {"kind": "trait", "name": "Traço"})
    if combate:
        passo("ficha temporária no combate", "POST", f"/combats/{cid}/combatants",
              {"character_id": extra_char["id"]})
    passo("apagar ficha (com entries e combatente)", "DELETE",
          f"/characters/{extra_char['id']}", esperado=(200, 204))
    passo("listar fichas depois", "GET", "/characters")

if combate:
    passo("apagar combate", "DELETE", f"/combats/{cid}", esperado=(200, 204))
    passo("combates depois", "GET", "/combats")

# Encounter card: apagar o card derruba monstros e loot dele (cascade).
passo("apagar card de encontro", "DELETE", f"/tasks/{task_id}", esperado=(200, 204))
passo("loot do card apagado", "GET", f"/tasks/{task_id}/loot", esperado=(200, 404))
passo("apagar projeto da campanha", "DELETE", f"/projects/{pid}", esperado=(200, 204))
passo("projetos depois", "GET", "/projects")

print()
if falhas:
    print(f"{ok} ok, {len(falhas)} falhas")
    for f in falhas:
        print(" -", f)
    sys.exit(1)
print(f"{ok} passos ok, nenhuma falha")
