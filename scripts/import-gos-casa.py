#!/usr/bin/env python3
"""Encontros do capítulo 2 de Ghosts of Saltmarsh: a Casa Mal-Assombrada e o
Sea Ghost.

O import do cap. 1 (`import-gos-encontros.py`) só trouxe as âncoras das tabelas
aleatórias, e por isso os encontros da aventura de abertura — a única feita para
personagens de nível 1 — ficaram de fora. Este script fecha essa lacuna: um
lugar novo (o jardim e o poço) e um card de combate para cada grupo de criaturas
que o livro coloca na casa, no porão, nas cavernas e no navio.

Uso:

    scripts/import-gos-casa.py > /tmp/casa.sql
    psql "$DATABASE_URL" -f /tmp/casa.sql

O SQL é idempotente: o lugar e os cards são pulados quando já existem pelo
título (o card, na seção Encontros da Mesa; o lugar, na seção Regiões da
campanha). Depois da carga os cards passam por `refresh_total` (monster_count e
encounter_summary), a mesma conta que o servidor faz ao mexer nos monstros.

Os números e as CD são os do livro: cada card espelha o texto sala a sala que já
está nas regiões 05.x. Quando o livro dá duas composições (grupo alertado ou
não), o card usa a versão padrão e a nota registra a outra.

Fonte: Ghosts of Saltmarsh, cap. 2 (O Segredo Sinistro de Saltmarsh), áreas 1 a
30 do mapa da casa e áreas 1 a 16 do Sea Ghost.
"""

from __future__ import annotations

import os
import sys
import uuid

PROJETO_CAMPANHA = os.environ.get("GOS_CAMPANHA", "89b8f3b2-b9cf-42d6-afe5-468e6ee10036")
PROJETO_MESA = os.environ.get("GOS_MESA", "f4ba2b82-2c1f-4706-9816-c5c05cb8dc03")
SECAO_REGIOES = os.environ.get("GOS_REGIOES", "fef1b083-ab0c-4722-b2da-3c4893f27691")

FONTE = "Fonte: Ghosts of Saltmarsh, cap. 2 (O Segredo Sinistro de Saltmarsh), {}."

# --- lugar novo ------------------------------------------------------------
# O jardim e o poço são as duas primeiras coisas que o grupo encontra, e o livro
# não lhes deu área numerada; o card entra entre a visão geral (05) e o térreo.
LUGARES = [
    (
        "05.0 Jardim e poço",
        4040.5,
        "O muro de pedra de 1,8 m cerca o jardim e caiu em vários trechos; o portão de "
        "metal está aberto e balança. A roseira perto do portão tomou o muro, e a casa "
        "fica no ponto mais alto, com o poço de telhado podre no meio do mato alto.\n\n"
        "O livro não numera o exterior: use este card para o jardim (quatro doninhas "
        "gigantes na toca da roseira) e para o poço (duas serpentes venenosas gigantes e "
        "14 pp no fundo).\n\n" + FONTE.format("áreas externas"),
    ),
]

# --- encontros -------------------------------------------------------------
# (título, lugar, nota, [(monstro, quantidade)], ouro)
# `monstro` aceita "Nome|Fonte" quando o bestiário tem homônimos (o capitão pirata
# do livro é o de CR 2, fonte GoS, não o de CR 6 do Monster Manual).
ENCONTROS = [
    (
        "05.0 Jardim: a família de doninhas",
        "05.0 Jardim e poço",
        "Investigação ou Sobrevivência CD 10 perto da roseira acha um buraco grande demais "
        "para camundongo. Quatro doninhas gigantes moram embaixo do muro, agressivas: "
        "emboscam quem investiga o jardim e tentam agarrar o menor do grupo para arrastar "
        "até a toca.\n\n" + FONTE.format("exterior, jardim"),
        [("Giant Weasel", 4)],
        0,
    ),
    (
        "05.0 Poço: as serpentes do poço",
        "05.0 Jardim e poço",
        "Percepção CD 12 vista de longe nota restos de pequenos animais na grama em volta. "
        "O poço tem 6 m, água limpa e 14 pp brilhando no fundo; dá para descer pelas paredes "
        "de pedra. Duas serpentes venenosas gigantes moram nas frestas e atacam quem desce "
        "ou demora por perto.\n\n" + FONTE.format("exterior, poço"),
        [("Giant Venomous Snake", 2)],
        14,
    ),
    (
        "05.1 Térreo: as aranhas da sala de retirada",
        "05.1 Térreo",
        "Área 8. Um enxame de aranhas vive nas frestas da lareira e ataca quem chega a 1,5 m. "
        "Percepção CD 12 acha a pedra solta na chaminé: caixa de madeira com 30 pc e dois "
        "saquinhos de pó alquímico (5 po cada). Ossos de camundongo saindo do braseiro são o "
        "aviso.\n\n" + FONTE.format("área 8"),
        [("Swarm of Insects", 1)],
        0,
    ),
    (
        "05.1 Térreo: as centopeias da cozinha",
        "05.1 Térreo",
        "Área 9. Quatro centopeias gigantes aninham sob o piso, abaixo da pia, e sobem pelo "
        "ralo assim que alguém examina o armário ou a pia. A trilha do hall continua para a "
        "copa (Investigação ou Sobrevivência CD 10 para retomar).\n\n" + FONTE.format("área 9"),
        [("Giant Centipede", 4)],
        0,
    ),
    (
        "05.1 Térreo: as aranhas da copa",
        "05.1 Térreo",
        "Área 10. Dois enxames de aranhas: um cai sobre quem se aproxima da lareira e o outro "
        "desce das teias sobre a porta. Na lareira, um berloque de cristal (5 pp) que "
        "Investigação CD 10 identifica como peso de conjunto de alquimia. A boca mágica no "
        "degrau de cima grita como alma penada (Vontade CD 12).\n\n" + FONTE.format("área 10"),
        [("Swarm of Insects", 2)],
        0,
    ),
    (
        "05.2 Andar de cima: os stirges do sótão",
        "05.2 Andar de cima",
        "Área 19. Seis stirges aninham nas vigas do sótão e descem pouco depois de o grupo "
        "entrar. O sótão só é alcançável por fora, porque a escada desabou. Quem revira o "
        "entulho acha uma boneca de porcelana vestida de marinheiro, com olhos de duas peças "
        "de jade (10 po cada).\n\n" + FONTE.format("área 19"),
        [("Stirge", 6)],
        0,
    ),
    (
        "05.2 Andar de cima: Ned, o falso prisioneiro",
        "05.2 Andar de cima",
        "Área 15. A porta está trancada e a chave foi deixada à vista no corredor (Percepção "
        "CD 10); a fechadura foi lubrificada há pouco. Dentro, Ned Shakeshaft (espião) "
        "amarrado e amordaçado, só de roupa de baixo. Ele finge ter sido atacado, tenta "
        "convencer o grupo a desistir e a causar acidentes; quando a farsa cai, usa uma dose "
        "de veneno básico escondida na cintura (ação bônus). Não há como ler as intenções "
        "dele: a história foi combinada com o mercador que o enviou.\n\n" + FONTE.format("área 15"),
        [("Spy", 1)],
        0,
    ),
    (
        "05.3 Porão: os enxames do cadáver",
        "05.3 Porão",
        "Área 20. Um aventureiro de armadura de placas está caído no centro da adega, com "
        "espada longa ao lado e escudo sobre as pernas. Dois enxames de larvas de podridão "
        "infestam o corpo e atacam quem toca, saindo pelas frestas da armadura. A placas "
        "amassada ainda serve para criatura Média; espada, escudo e mochila de explorador "
        "(sem rações) estão em bom estado.\n\n" + FONTE.format("área 20"),
        [("Swarm of Rot Grubs", 2)],
        0,
    ),
    (
        "05.3 Porão: o bandido do alojamento",
        "05.3 Porão",
        "Área 21. Sem alerta, um bandido lava panelas e foge pela porta secreta assim que o "
        "grupo aparece; se a gangue foi avisada, dois bandidos e um batedor esperam prontos "
        "para lutar. Os dez armários estão trancados (Destreza CD 12 com ferramentas ou Força "
        "CD 12 com pé de cabra) e cada um tem uma bolsa com 7 po e 15 pp.\n\n"
        + FONTE.format("área 21"),
        [("Bandit", 1)],
        70,
    ),
    (
        "05.3 Porão: Sanbalet no quarto",
        "05.3 Porão",
        "Área 22. Se a gangue não foi alertada, Sanbalet está no quarto cuidando dos livros; "
        "senão, o quarto está vazio. Investigação CD 12 acha o compartimento sob a mesa com o "
        "grimório dele, e a caixa de madeira guarda o pergaminho do sistema de sinais do Sea "
        "Ghost — a pista que vale a segunda parte da aventura.\n\n" + FONTE.format("área 22"),
        [("Sanbalet", 1)],
        0,
    ),
    (
        "05.3 Porão: os esqueletos e o alquimista",
        "05.3 Porão",
        "Área 23. Seis esqueletos atacam assim que o grupo entra, com desvantagem na "
        "iniciativa por causa das décadas dormindo. Ossos reforçados: o primeiro dano de "
        "ataque corpo a corpo é reduzido à metade. Se o grupo demorar, uma luz azul cresce na "
        "fresta da porta secreta e o alquimista esquelético sai da área 24 para ajudar. Cada "
        "esqueleto tem uma costela banhada a ouro (5 po).\n\n" + FONTE.format("área 23"),
        [("Skeleton", 6), ("Skeletal Alchemist", 1)],
        30,
    ),
    (
        "05.4 Cavernas: os batedores da caverna 26",
        "05.4 Cavernas",
        "Área 26. Caverna circular de 7,5 m, no escuro. Sem alerta, três batedores descansam "
        "aqui esperando ordens. Nada de valor.\n\n" + FONTE.format("área 26"),
        [("Scout", 3)],
        0,
    ),
    (
        "05.4 Cavernas: o depósito da área 27",
        "05.4 Cavernas",
        "Área 27. Sem alerta: dois bandidos e um batedor bebem da aguardente do estoque. A "
        "carga é de cinco peças de seda (50 po cada) e oito barris de conhaque (10 po cada), "
        "que os mercadores de Saltmarsh reconhecem como roubados. Se a gangue foi avisada, use "
        "o card 'a defesa do depósito'.\n\n" + FONTE.format("área 27"),
        [("Bandit", 2), ("Scout", 1)],
        330,
    ),
    (
        "05.4 Cavernas: a defesa do depósito",
        "05.4 Cavernas",
        "Área 27 com a gangue alertada: Sanbalet se protege atrás dos barris no canto sudeste, "
        "um hobgoblin e um bandido bloqueiam a entrada e um batedor atira de longe. Sanbalet "
        "carrega um cachimbo da lembrança e dados viciados (20 po); o hobgoblin veste armadura "
        "de marinheiro.\n\n" + FONTE.format("área 27"),
        [("Sanbalet", 1), ("Hobgoblin Warrior", 1), ("Scout", 1), ("Bandit", 1)],
        330,
    ),
    (
        "05.4 Cavernas: o vigia da caverna 29",
        "05.4 Cavernas",
        "Área 29. Sem alerta, um bandido sozinho; se alguma boca mágica disparou, quem vigia é "
        "um hobgoblin, de olho em quem chega pelo mar, e ele corre para a área 27 ao ouvir "
        "combate. O card usa a versão alertada, que é a que dá trabalho. Três peças de seda e "
        "cinco barris, mesmo valor e mesmas condições da área 27.\n\n" + FONTE.format("área 29"),
        [("Hobgoblin Warrior", 1)],
        0,
    ),
    (
        "05.4 Cavernas: os hobgoblins da caverna do mar",
        "05.4 Cavernas",
        "Área 30. Se nenhuma boca mágica disparou, dois hobgoblins vigiam a caverna aberta para "
        "o mar. O bote encostado na rampa leva umas oito pessoas, vale até 100 po e é o jeito "
        "de levar a carga até Saltmarsh.\n\n" + FONTE.format("área 30"),
        [("Hobgoblin Warrior", 2)],
        100,
    ),
    (
        "05.5 Sea Ghost: o convés e o castelo",
        "05.5 Sea Ghost",
        "Áreas 1 e 2. Bloody Bjorn (imediato pirata) e um bandido encostados na amurada, "
        "olhando a costa; um bandido no castelo de proa, de olho em sinais da praia. A escada "
        "de corda do ninho do corvo está pronta para ser jogada.\n\n" + FONTE.format("áreas 1 e 2"),
        [("Pirate First Mate", 1), ("Bandit", 2)],
        0,
    ),
    (
        "05.5 Sea Ghost: o tombadilho",
        "05.5 Sea Ghost",
        "Área 3. Punketah (mago de bordo), o capitão Sigurd \"Olhos de Cobra\" e um bandido com "
        "a lanterna de foco, mandando o sinal combinado; outro bandido na cana do leme. É o "
        "grupo que decide se o navio percebe a abordagem.\n\n" + FONTE.format("área 3"),
        [("Pirate Captain|GoS", 1), ("Pirate Deck Wizard", 1), ("Bandit", 2)],
        0,
    ),
    (
        "05.5 Sea Ghost: o porão de carga",
        "05.5 Sea Ghost",
        "Área 11. Foul Frithoff (contramestre pirata) e quatro bandidos fazem inventário da "
        "carga e atacam assim que percebem o grupo. Atrás da porta secreta (Percepção CD 12) "
        "fica o depósito de armas destinadas aos homens-lagarto — o centro da trama da segunda "
        "parte.\n\n" + FONTE.format("área 11"),
        [("Pirate Bosun", 1), ("Bandit", 4)],
        0,
    ),
    (
        "05.5 Sea Ghost: os homens-lagarto",
        "05.5 Sea Ghost",
        "Área 7. Três guerreiros homens-lagarto dormem em redes, armas embaixo, e um "
        "pseudodragão (Bimz) dorme atrás do baú: no cômodo, ataques com armas de duas mãos têm "
        "desvantagem. O baú tem agulha envenenada (Investigação CD 12 para ver, Destreza CD 12 "
        "para desarmar) e dez barras de electro de 100 ep. Os lagartos não defendem o navio: "
        "tratados com respeito, viram aliados contra a tripulação.\n\n" + FONTE.format("área 7"),
        [("Lizardfolk Scaleshield", 3), ("Pseudodragon", 1)],
        0,
    ),
    (
        "05.5 Sea Ghost: a tripulação inteira",
        "05.5 Sea Ghost",
        "Card de emergência para quando o alarme toca e a tripulação toda converge: capitão, "
        "imediato, contramestre, mago de bordo, sete bandidos e os três homens-lagarto. O livro "
        "manda os lagartos ficarem de fora do combate; se o grupo os tratou bem, deixe-os "
        "neutros ou lutando do lado dos personagens.\n\n" + FONTE.format("tripulação do Sea Ghost"),
        [
            ("Pirate Captain|GoS", 1),
            ("Pirate First Mate", 1),
            ("Pirate Bosun", 1),
            ("Pirate Deck Wizard", 1),
            ("Bandit", 7),
            ("Lizardfolk Scaleshield", 3),
        ],
        0,
    ),
]


def q(text: str) -> str:
    tag = "$t$"
    while tag in text:
        tag = "$" + tag + "$"
    return f"{tag}{text}{tag}"


def monster_values(monstros: list[tuple[str, int]]) -> str:
    """(nome, qtde, fonte) com fonte opcional: 'Nome|GoS'."""
    values = []
    for nome, qtde in monstros:
        base, _, fonte = nome.partition("|")
        fonte = q(fonte) if fonte else "NULL"
        values.append(f"({q(base)}, {qtde}, {fonte})")
    return ", ".join(values)


def main() -> int:
    out: list[str] = ["BEGIN;"]

    out.append("-- lugar novo: jardim e poço")
    for titulo, posicao, nota in LUGARES:
        out.append(
            "INSERT INTO tasks (id, project_id, section_id, title, notes, position) "
            f"SELECT '{uuid.uuid4()}', '{PROJETO_CAMPANHA}', '{SECAO_REGIOES}', {q(titulo)}, "
            f"{q(nota)}, {posicao} "
            f"WHERE NOT EXISTS (SELECT 1 FROM tasks WHERE section_id = '{SECAO_REGIOES}' "
            f"AND title = {q(titulo)});"
        )

    out.append("-- encontros da casa, do porão, das cavernas e do Sea Ghost")
    for i, (titulo, lugar, nota, monstros, ouro) in enumerate(ENCONTROS):
        task_id = str(uuid.uuid4())
        valores = monster_values(monstros)
        out.append(
            "INSERT INTO tasks (id, project_id, section_id, campaign_id, title, notes, position, "
            "place_id, loot_gold) "
            f"SELECT '{task_id}', '{PROJETO_MESA}', (SELECT id FROM sections WHERE project_id = "
            f"'{PROJETO_MESA}' AND lower(name) = 'encontros'), '{PROJETO_CAMPANHA}', {q(titulo)}, "
            f"{q(nota)}, {550 + i * 10}, (SELECT id FROM tasks WHERE title = {q(lugar)} "
            f"AND section_id = '{SECAO_REGIOES}'), {ouro} "
            "WHERE NOT EXISTS (SELECT 1 FROM tasks t JOIN sections s ON s.id = t.section_id "
            f"WHERE s.project_id = '{PROJETO_MESA}' AND t.title = {q(titulo)});"
        )
        # Rerodar o script atualiza o texto do card que já existe.
        out.append(
            "UPDATE tasks t SET notes = "
            f"{q(nota)}, position = {550 + i * 10}, loot_gold = {ouro}, "
            f"place_id = (SELECT id FROM tasks WHERE title = {q(lugar)} "
            f"AND section_id = '{SECAO_REGIOES}'), updated_at = now() "
            f"FROM sections s WHERE s.id = t.section_id AND s.project_id = '{PROJETO_MESA}' "
            f"AND lower(s.name) = 'encontros' AND t.title = {q(titulo)};"
        )
        # Os monstros entram mesmo quando o card já existia (reparo de carga parcial).
        out.append(
            "INSERT INTO encounter_monsters (task_id, monster_id, quantity, position) "
            "SELECT t.id, m.id, v.qtde, row_number() OVER (ORDER BY m.name) "
            "FROM tasks t "
            "JOIN sections s ON s.id = t.section_id "
            f"AND s.project_id = '{PROJETO_MESA}' AND lower(s.name) = 'encontros' "
            f"CROSS JOIN (VALUES {valores}) AS v(nome, qtde, fonte) "
            "JOIN monsters m ON lower(m.name) = lower(v.nome) "
            "AND (v.fonte IS NULL OR m.source = v.fonte) "
            f"WHERE t.title = {q(titulo)} "
            "ON CONFLICT (task_id, monster_id) DO NOTHING;"
        )

    out.append("-- resumo e contagem, como o refresh_total do servidor")
    out.append(
        "UPDATE tasks t SET "
        "monster_count = COALESCE((SELECT SUM(quantity) FROM encounter_monsters WHERE task_id = t.id), 0), "
        "encounter_summary = COALESCE((SELECT string_agg("
        "CASE WHEN em.quantity > 1 THEN em.quantity || 'x ' ELSE '' END || m.name, ', ' "
        "ORDER BY em.position, lower(m.name)) "
        "FROM encounter_monsters em JOIN monsters m ON m.id = em.monster_id "
        "WHERE em.task_id = t.id), ''), updated_at = now() "
        f"WHERE t.section_id = (SELECT id FROM sections WHERE project_id = '{PROJETO_MESA}' "
        "AND lower(name) = 'encontros');"
    )
    out.append("COMMIT;")
    sys.stdout.write("\n".join(out) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
