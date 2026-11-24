#!/usr/bin/env python3
"""Gera o SQL dos encontros do cap. 1 de Ghosts of Saltmarsh (p. 7-36).

Nível B: as âncoras (listas fixas de monstros no texto) + as linhas de CR 5+
das tabelas aleatórias, com a quantidade pela média dos dados. Escreve também
os lugares que faltavam (naufrágios do cap. 1, navios piratas, litoral) e um
card de encontro ligado a cada lugar.

Uso:

    scripts/import-gos-encontros.py > /tmp/encontros.sql
    psql "$DATABASE_URL" -f /tmp/encontros.sql

O SQL é idempotente: lugar já existente pelo título e encontro já existente na
seção Encontros da Mesa são pulados. Os IDs abaixo são da campanha local
"Ghost of Saltmarsh"; para outra campanha, ajuste as constantes ou passe
`GOS_CAMPANHA`/`GOS_MESA` no ambiente.

Depois do import o card passa por `refresh_total` (monster_count e
encounter_summary), a mesma conta que o servidor faz ao mexer nos monstros.
"""

from __future__ import annotations

import os
import sys
import uuid

PROJETO_CAMPANHA = os.environ.get("GOS_CAMPANHA", "89b8f3b2-b9cf-42d6-afe5-468e6ee10036")
PROJETO_MESA = os.environ.get("GOS_MESA", "f4ba2b82-2c1f-4706-9816-c5c05cb8dc03")
SECAO_REGIOES = os.environ.get("GOS_REGIOES", "fef1b083-ab0c-4722-b2da-3c4893f27691")
SECAO_LOCAIS = os.environ.get("GOS_LOCAIS", "65ec075d-efe4-4d78-8f89-8f0e32b14549")

FONTE = "Fonte: Ghosts of Saltmarsh, cap. 1, p. {}."

# --- lugares novos (título, posição, nota) ---------------------------------
LUGARES = [
    (
        "16.3 Sinker",
        4153,
        "Pequeno barco de pesca a 4,5 m de profundidade, batizado pelo bastão de pesca "
        "prateado do dono (200 po), que continua no casco. Um caranguejo gigante fez "
        "toca nos destroços.\n\n" + FONTE.format("26"),
    ),
    (
        "16.4 Escape",
        4154,
        "Veleiro usado como rompe-bloqueio, afundado por navios dos Príncipes do Mar. "
        "Destroços espalhados a 9 m de profundidade. O baú impermeável dentro do casco "
        "quebrado traz o leão rampante de Keoland e 500 po. Dois enxames de quippers "
        "rondam a área em busca de comida.\n\n" + FONTE.format("26"),
    ),
    (
        "16.5 Curiosity",
        4155,
        "Galeão do mago Mordenkainen, afundado numa tempestade fora do comum. A cerca de "
        "30 m de profundidade, o porão ainda guarda um aparato de Kwalish com aparência "
        "de caranguejo, vigiado por uma marilith que ataca quem não for Mordenkainen e "
        "tocar no aparelho.\n\n" + FONTE.format("26"),
    ),
    (
        "17.1 Gnasher",
        4161,
        "Navio de guerra comandado por Thereax Guldeer, meia-dragão vermelha que só ela "
        "consegue soar o chifre de dragão preso na proa. Tripulação: 23 orcs, 40 goblins, "
        "4 hobgoblins, 12 kobolds e 2 bugbears, com o ogro Yem de imediato. Estandarte: "
        "asa de dragão vermelho sobre fundo negro.\n\n" + FONTE.format("27"),
    ),
    (
        "17.2 Pale Prow",
        4162,
        "Casco desbotado e velas roídas que escondem velocidade e ferocidade. O leme de "
        "osso é operado por seis crias de vampiro. Nunca navega sob o sol, e uma névoa "
        "pesada a antecede. Capitão: Ineca Sufocan, vampiro que caça um coração de pérola.\n\n"
        + FONTE.format("27"),
    ),
    (
        "17.3 Salted Glade",
        4163,
        "Navio pirata listado na tabela do Mar Azure (p. 26). O capítulo 1 não detalha "
        "capitão nem tripulação; fica sem encontro até o apêndice A ou criação própria.",
    ),
    (
        "17.4 Dreadnought",
        4164,
        "Navio de guerra pesado, placas de ferro queimado sobre madeira cor de carvão, sem "
        "portinholas nem mastros. Capitão: Vigr Thrass, mago louco que rouba carga e "
        "escraviza tripulações para consertar seus autômatos. Bordo: 12 armaduras "
        "animadas, espadas voadoras e uma dúzia de escravos.\n\n" + FONTE.format("27"),
    ),
    (
        "18 Costa (litoral)",
        4170,
        "Faixa costeira ao redor de Saltmarsh, incluindo praias, falésias e águas rasas. "
        "É a região da tabela Coast Random Encounters (p. 26): rolar 1d20 por dia, 18+ "
        "há encontro, dia ou noite.\n\n" + FONTE.format("26"),
    ),
]

# --- encontros -------------------------------------------------------------
# (título, lugar, nota, [(monstro, quantidade)], ouro)
ENCONTROS = [
    (
        "01 Estradas: emboscada de bandidos",
        "01 Estradas e Caminhos",
        "A estrada é patrulhada, mas onde os assentamentos rareiam a emboscada fica "
        "provável: 5% de chance por dia de ser alvo de 2d4 bandidos liderados por um "
        "capitão. Card com a média (5 bandidos).\n\n" + FONTE.format("20"),
        [("Bandit", 5), ("Bandit Captain", 1)],
        0,
    ),
    (
        "02 Burle: incursão vinda do Dreadwood",
        "02 Burle",
        "Burle vive em guarda contra o que sai do Dreadwood. Kiara Shadowbreaker paga "
        "5 po por Dado de Vida de aberração, elemental ou fora-da-lei morto na região, e "
        "o quadro no portão oferece mais por alvos específicos. Combo típico de ataque à "
        "estrada: um troll com hobgoblins.\n\n" + FONTE.format("20"),
        [("Troll", 1), ("Hobgoblin Warrior", 4)],
        0,
    ),
    (
        "02 Quartel e Prisão: guarda da prisão",
        "02 Quartel e Prisão",
        "A qualquer momento, 2d4 guardas chefiados por um veterano vigiam o prédio (média "
        "de 4). O carcereiro Kraddok Stonehorn é um gladiador, velho companheiro de "
        "Eliander e rígido com as regras. A masmorra tem uma cela grande para bêbados e "
        "seis celas individuais; uma delas é protegida contra teleporte e adivinhação.\n\n"
        + FONTE.format("12"),
        [("Guard", 4), ("Warrior Veteran", 1), ("Gladiator", 1)],
        0,
    ),
    (
        "04 Mina Anã: galeria tomada por trogloditas",
        "04 Mina Anã",
        "Trabalho que a Companhia de Mineração oferece a aventureiros: explorar um túnel "
        "recém-aberto que mostra sinais de infestação de trogloditas.\n\n"
        + FONTE.format("15"),
        [("Troglodyte", 4)],
        0,
    ),
    (
        "04 Mina Anã: mortos-vivos na escavação",
        "04 Mina Anã",
        "Trabalho que a Companhia de Mineração oferece a aventureiros: localizar a origem "
        "dos zumbis e esqueletos vistos na mina nos últimos dias.\n\n"
        + FONTE.format("15"),
        [("Skeleton", 6), ("Zombie", 4)],
        0,
    ),
    (
        "04 Mina Anã: duergar do Subterrâneo",
        "04 Mina Anã",
        "Trabalho que a Companhia de Mineração oferece a aventureiros: proteger um poço "
        "atacado recentemente por duergar vindos do Subterrâneo.\n\n"
        + FONTE.format("15"),
        [("Duergar", 3)],
        0,
    ),
    (
        "05 Sede da Mineração: cofre do porão",
        "05 Sede da Companhia de Mineração",
        "Câmara cavada na terra, fechada por porta de ferro e fechadura fina (DC 25 com "
        "ferramentas de ladrão). Guarda cerca de 1.000 po em moedas e pedras, defendidos "
        "por 4 armaduras animadas e um tapete asfixiante. As criaturas não atacam anões e "
        "podem ser desligadas por 10 minutos com a palavra de comando \"Tatalot\".\n\n"
        + FONTE.format("15"),
        [("Animated Armor", 4), ("Animated Rug of Smothering", 1)],
        0,
    ),
    (
        "06 Covil dos Homens-Lagarto: patrulha da fronteira",
        "06 Covil dos Homens-Lagarto",
        "Os lagartos veem o pântano como domínio próprio: ameaçam intrusos para avisá-los "
        "e só atacam quem insiste em ficar. Estão guardando a existência de um dragão "
        "negro jovem.\n\n" + FONTE.format("21"),
        [("Lizardfolk Scaleshield", 6)],
        0,
    ),
    (
        "06 Covil dos Homens-Lagarto: o dragão negro jovem",
        "06 Covil dos Homens-Lagarto",
        "O dragão negro jovem ordenou aos lagartos que escondam sua existência enquanto "
        "junta seguidores, para um dia emergir e conquistar a região.\n\n"
        + FONTE.format("21"),
        [("Young Black Dragon", 1)],
        0,
    ),
    (
        "06 Torre de Keledek: o mago e o familiar",
        "06 Torre de Keledek",
        "Keledek, o Calado (mago, LE), usa o imp Zivmal para espionar a cidade. A lenda "
        "local diz que falar o nome dele em voz alta o deixa ouvir a conversa; a verdade é "
        "o familiar. Ele trabalha com Gellan Primewater e negocia com os contrabandistas da "
        "Torre de Zenopus.\n\n" + FONTE.format("16"),
        [("Mage", 1), ("Imp", 1)],
        0,
    ),
    (
        "07 Fortaleza Sahuagin: a guarnição",
        "07 Fortaleza Sahuagin",
        "A fortaleza submersa no rochedo abriga trinta sahuagin, uma sacerdotisa e um "
        "barão. Dali eles atacam navios e planejam crescer até arrasar Saltmarsh.\n\n"
        + FONTE.format("22"),
        [("Sahuagin Warrior", 30), ("Sahuagin Priest", 1), ("Sahuagin Baron", 1)],
        0,
    ),
    (
        "07 Intendentes de Iuz: assassinos demoníacos",
        "07 Intendentes Fiéis de Iuz",
        "A capitã Xendros (sacerdotisa, CE) compra peixe em quantidade para Iuz e às vezes "
        "precisa de aventureiros: quer especialmente um aparato de Kwalish e paga com "
        "itens mágicos. Se a oferta for recusada, agentes de Iuz conjuram uma equipe de "
        "assassinos demoníacos para tomar o aparelho.\n\n" + FONTE.format("16"),
        [("Priest", 1), ("Assassin", 4)],
        0,
    ),
    (
        "08 Empty Net: a turma do Kreb",
        "08 Empty Net",
        "Kreb Shenker (capitão bandido, NE) aceita dinheiro de qualquer um e não faz "
        "perguntas. Encrenqueiros saem porta afora, por cima da amurada, no porto fedido. "
        "Trabalha com Gellan para filtrar compradores e vender o que é contrabandeado, e "
        "recruta capangas locais para as empreitadas dele. A guarda só aparece se for "
        "chamada.\n\n" + FONTE.format("16"),
        [("Bandit Captain", 1), ("Thug", 3)],
        0,
    ),
    (
        "09 Torre de Zenopus: goblins e o constritor",
        "09 Torre de Zenopus",
        "Keledek abriu a porta do porão com magia e achou passagens até uma caverna "
        "marítima, que usa como ponto de encontro dos contrabandistas. Recrutou goblins "
        "para vigiar o lugar e criou uma serpente constritora gigante desde filhote.\n\n"
        + FONTE.format("22"),
        [("Goblin Warrior", 4), ("Giant Constrictor Snake", 1)],
        0,
    ),
    (
        "09 Torre de Zenopus: o que sobe do porão",
        "09 Torre de Zenopus",
        "Os goblins barricaram várias passagens para o fundo da masmorra depois de perder "
        "gente para carniçais e ratos gigantes que subiram das profundezas.\n\n"
        + FONTE.format("22"),
        [("Ghoul", 3), ("Giant Rat", 6)],
        0,
    ),
    (
        "10 Dreadwood, borda externa: treant",
        "10 Bosque Pavoroso (Dreadwood)",
        "Borda externa (5 a 10 milhas floresta adentro), a mais segura graças às patrulhas "
        "de guardiões e elfos. Rolagem da tabela: 1d3 treants (média 2). Rolagem de "
        "encontro: 1d20 por dia, 18+.\n\n" + FONTE.format("23"),
        [("Treant", 2)],
        0,
    ),
    (
        "10 Dreadwood, borda externa: unicórnio",
        "10 Bosque Pavoroso (Dreadwood)",
        "Rolagem da tabela da borda externa: 1 unicórnio. Encontro raro e não "
        "necessariamente hostil. Rolagem: 1d20 por dia, 18+.\n\n" + FONTE.format("23"),
        [("Unicorn", 1)],
        0,
    ),
    (
        "10 Dreadwood, borda externa: troll",
        "10 Bosque Pavoroso (Dreadwood)",
        "Rolagem da tabela da borda externa: 1 troll. Rolagem: 1d20 por dia, 18+.\n\n"
        + FONTE.format("23"),
        [("Troll", 1)],
        0,
    ),
    (
        "10 Dreadwood, trecho médio: wraiths",
        "10 Bosque Pavoroso (Dreadwood)",
        "No trecho médio a copa densa devora a luz: luz brilhante alcança só 6 m, o resto "
        "vira penumbra e a penumbra vira escuridão. Rolagem: 1d3 wraiths (média 2).\n\n"
        + FONTE.format("23"),
        [("Wraith", 2)],
        0,
    ),
    (
        "10 Dreadwood, trecho médio: górgonas",
        "10 Bosque Pavoroso (Dreadwood)",
        "Rolagem da tabela do trecho médio: 1d3 górgonas (média 2).\n\n"
        + FONTE.format("23"),
        [("Gorgon", 2)],
        0,
    ),
    (
        "10 Dreadwood, trecho médio: vampiro",
        "10 Bosque Pavoroso (Dreadwood)",
        "Rolagem da tabela do trecho médio: 1 vampiro. É a linha mais letal dessa faixa "
        "da floresta.\n\n" + FONTE.format("23"),
        [("Vampire", 1)],
        0,
    ),
    (
        "10 Dreadwood, fundo pavoroso: crias de vampiro",
        "10 Bosque Pavoroso (Dreadwood)",
        "No fundo pavoroso não há luz natural, luz brilhante alcança 3 m e até a visão no "
        "escuro fica limitada a 9 m. Descanso longo ali pode atrair Granny Nightshade: 1 "
        "num d20 marca o personagem com pesadelos. Rolagem: 1d6 crias de vampiro (média 4).\n\n"
        + FONTE.format("23"),
        [("Vampire Spawn", 4)],
        0,
    ),
    (
        "10 Dreadwood, fundo pavoroso: wraiths",
        "10 Bosque Pavoroso (Dreadwood)",
        "Rolagem da tabela do fundo pavoroso: 1d6 wraiths (média 4).\n\n"
        + FONTE.format("23"),
        [("Wraith", 4)],
        0,
    ),
    (
        "10 Dreadwood, fundo pavoroso: bruxas noturnas",
        "10 Bosque Pavoroso (Dreadwood)",
        "Granny Nightshade comanda o bosque e tem bruxas verdes como baronesas; as bruxas "
        "noturnas aparecem no fundo. Rolagem: 1d3 bruxas noturnas (média 2).\n\n"
        + FONTE.format("23"),
        [("Night Hag", 2)],
        0,
    ),
    (
        "10 Dreadwood, fundo pavoroso: monturos errantes",
        "10 Bosque Pavoroso (Dreadwood)",
        "Rolagem da tabela do fundo pavoroso: 2d4 monturos errantes (média 5).\n\n"
        + FONTE.format("23"),
        [("Shambling Mound", 5)],
        0,
    ),
    (
        "10 Dreadwood, fundo pavoroso: oni",
        "10 Bosque Pavoroso (Dreadwood)",
        "A guarda de elite de Granny Nightshade tem vinte e três oni, mensageiros e "
        "executores dela. Rolagem: 1d4 oni (média 3).\n\n" + FONTE.format("23"),
        [("Oni", 3)],
        0,
    ),
    (
        "10 Dreadwood, fundo pavoroso: dragão verde adulto",
        "10 Bosque Pavoroso (Dreadwood)",
        "Rolagem da tabela do fundo pavoroso: 1 dragão verde adulto.\n\n"
        + FONTE.format("23"),
        [("Adult Green Dragon", 1)],
        0,
    ),
    (
        "10 Dreadwood, fundo pavoroso: cavaleiro da morte",
        "10 Bosque Pavoroso (Dreadwood)",
        "Rolagem da tabela do fundo pavoroso: 1 cavaleiro da morte. O fundo se mistura ao "
        "Reino das Sombras, e Castle Spiral fica no ponto de encontro dos planos.\n\n"
        + FONTE.format("23"),
        [("Death Knight", 1)],
        0,
    ),
    (
        "10 Dreadwood, fundo pavoroso: vampiros",
        "10 Bosque Pavoroso (Dreadwood)",
        "Granny Nightshade mantém três consortes vampiros que brigam pelo favor dela, e "
        "mais vampiros vagam pelo fundo. Rolagem: 1d3 vampiros (média 2).\n\n"
        + FONTE.format("23"),
        [("Vampire", 2)],
        0,
    ),
    (
        "11 Bosque Afogado: monturos errantes",
        "11 Bosque Afogado (Drowned Forest)",
        "Monturos e blights apareceram em número crescente conforme a água subiu e apodreceu "
        "as árvores. Em combate, 15+ num d20 faz 1d6 fungos violetas brotarem do chão. "
        "Rolagem da tabela: 1d3 monturos (média 2, card com 3 pela faixa da tabela).\n\n"
        + FONTE.format("24"),
        [("Shambling Mound", 3)],
        0,
    ),
    (
        "11 Bosque Afogado: trolls",
        "11 Bosque Afogado (Drowned Forest)",
        "Rolagem da tabela do bosque: 1d3 trolls (média 2).\n\n" + FONTE.format("24"),
        [("Troll", 2)],
        0,
    ),
    (
        "11 Bosque Afogado: elemental da água",
        "11 Bosque Afogado (Drowned Forest)",
        "Rolagem da tabela do bosque: 1 elemental da água. O portal abissal aberto pelos "
        "cultistas de Zuggtmoy ainda puxa coisas para o mundo.\n\n" + FONTE.format("24"),
        [("Water Elemental", 1)],
        0,
    ),
    (
        "11 Bosque Afogado: vrock",
        "11 Bosque Afogado (Drowned Forest)",
        "Rolagem da tabela do bosque: 1 vrock. Demônios ainda atravessam os portais "
        "instáveis do bosque.\n\n" + FONTE.format("24"),
        [("Vrock", 1)],
        0,
    ),
    (
        "12 Pântanos Hool: hidra",
        "12 Pântanos Hool",
        "Poços de água que parecem rasos escondem poços fundos e camadas de lama. "
        "Rolagem da tabela: 1 hidra.\n\n" + FONTE.format("25"),
        [("Hydra", 1)],
        0,
    ),
    (
        "12 Pântanos Hool: monturo errante",
        "12 Pântanos Hool",
        "Rolagem da tabela dos pântanos: 1 monturo errante.\n\n" + FONTE.format("25"),
        [("Shambling Mound", 1)],
        0,
    ),
    (
        "12 Pântanos Hool: trolls",
        "12 Pântanos Hool",
        "Rolagem da tabela dos pântanos: 1d3 trolls (média 2).\n\n" + FONTE.format("25"),
        [("Troll", 2)],
        0,
    ),
    (
        "12 Pântanos Hool: dragão negro jovem",
        "12 Pântanos Hool",
        "Rolagem da tabela dos pântanos: 1 dragão negro jovem. O mesmo dragão que os "
        "lagartos escondem pode ser este.\n\n" + FONTE.format("25"),
        [("Young Black Dragon", 1)],
        0,
    ),
    (
        "13 Rio Dunwater: monturo errante",
        "13 Rio Dunwater",
        "O rio é raso e cheio de juncos, bom para emboscada de fora-da-lei e humanoides "
        "maus. Rolagem da tabela: 1 monturo errante.\n\n" + FONTE.format("26"),
        [("Shambling Mound", 1)],
        0,
    ),
    (
        "13 Rio Dunwater: dragão negro jovem",
        "13 Rio Dunwater",
        "Rolagem da tabela do rio: 1 dragão negro jovem.\n\n" + FONTE.format("26"),
        [("Young Black Dragon", 1)],
        0,
    ),
    (
        "15 Mar Azure: elementais da água",
        "15 Mar Azure",
        "Rolagem da tabela do mar: 1d3 elementais da água (média 2). Rolagem de encontro: "
        "1d20 por dia, 18+.\n\n" + FONTE.format("26"),
        [("Water Elemental", 2)],
        0,
    ),
    (
        "15 Mar Azure: dragão de bronze adulto",
        "15 Mar Azure",
        "Rolagem da tabela do mar: 1 dragão de bronze adulto. A linha mais rara da tabela, "
        "a 18.\n\n" + FONTE.format("26"),
        [("Adult Bronze Dragon", 1)],
        0,
    ),
    (
        "16.3 Sinker: o caranguejo no casco",
        "16.3 Sinker",
        "Barco de pesca a 4,5 m de profundidade. O bastão de pesca prateado do antigo dono "
        "(200 po) continua nos destroços, mas um caranguejo gigante fez toca no casco.\n\n"
        + FONTE.format("26"),
        [("Giant Crab", 1)],
        0,
    ),
    (
        "16.4 Escape: enxames no casco",
        "16.4 Escape",
        "Dois enxames de quippers rondam os destroços a 9 m de profundidade, e o baú "
        "impermeável com o leão de Keoland e 500 po está dentro do casco quebrado.\n\n"
        + FONTE.format("26"),
        [("Swarm of Quippers", 2)],
        500,
    ),
    (
        "16.5 Curiosity: a marilith e o aparato",
        "16.5 Curiosity",
        "O galeão de Mordenkainen está a cerca de 30 m. No porão, um aparato de Kwalish "
        "parecido com um caranguejo permanece guardado por uma marilith, que tenta matar "
        "qualquer um que não seja Mordenkainen e ponha a mão no aparelho.\n\n"
        + FONTE.format("26"),
        [("Marilith", 1)],
        0,
    ),
    (
        "17.1 Gnasher: a tripulação",
        "17.1 Gnasher",
        "Composição completa do navio de Thereax Guldeer: 23 orcs, 40 goblins, 4 "
        "hobgoblins, 12 kobolds e 2 bugbears, com o ogro Yem de imediato. A capitã é uma "
        "meia-dragão vermelha que só ela soa o chifre de dragão da proa.\n\n"
        + FONTE.format("27"),
        [
            ("Orc", 23),
            ("Goblin Warrior", 40),
            ("Hobgoblin Warrior", 4),
            ("Kobold Warrior", 12),
            ("Bugbear Warrior", 2),
            ("Ogre", 1),
            ("Half-Dragon", 1),
        ],
        0,
    ),
    (
        "17.2 Pale Prow: o capitão morto-vivo",
        "17.2 Pale Prow",
        "Ineca Sufocan (vampiro) caça um coração de pérola com gotas do sangue seco da "
        "amada. O resto da tripulação é de servos mortos-vivos, corpóreos e espectrais; um "
        "espectro vigia do cesto da gávea e seis crias de vampiro movem o leme de osso.\n\n"
        + FONTE.format("27"),
        [("Vampire", 1), ("Vampire Spawn", 6), ("Specter", 1)],
        0,
    ),
    (
        "17.4 Dreadnought: a tripulação de autômatos",
        "17.4 Dreadnought",
        "Vigr Thrass (mago, CE) navega roubando carga e armas. Doze armaduras animadas "
        "formam a tripulação, ferramentas e armas voadoras circulam pelo navio e uma dúzia "
        "de escravos faz o que os autômatos não fazem.\n\n" + FONTE.format("27"),
        [("Mage", 1), ("Animated Armor", 12), ("Animated Flying Sword", 12)],
        0,
    ),
    (
        "18 Costa: ciclope",
        "18 Costa (litoral)",
        "Rolagem da tabela da costa: 1 ciclope.\n\n" + FONTE.format("26"),
        [("Cyclops Sentry", 1)],
        0,
    ),
    (
        "18 Costa: chuuls",
        "18 Costa (litoral)",
        "Rolagem da tabela da costa: 1d3 chuuls (média 2, card com 3 pela faixa).\n\n"
        + FONTE.format("26"),
        [("Chuul", 3)],
        0,
    ),
    (
        "20 Casa Solmor: a guarda de Skerrin",
        "20 Casa Solmor",
        "O complexo tem uma dúzia de guardas chefiados por quatro veteranos, todos humanos "
        "leais e na folha de Skerrin: por fora servem os Solmor, na verdade obedecem à Irmandade "
        "Escarlate.\n\n" + FONTE.format("18"),
        [("Guard", 12), ("Warrior Veteran", 4)],
        0,
    ),
    (
        "22 Casa de Ingo: o guarda-escudo",
        "22 Casa de Ingo the Drover",
        "O general Illinar V, disfarçado de Ingo, mantém um guardião escudo em casa como "
        "último recurso contra os assassinos do Overking. Ele mesmo é um gladiador e evita "
        "tomar partido, mas pode ser forçado a escolher um lado se a fachada cair.\n\n"
        + FONTE.format("18"),
        [("Gladiator", 1), ("Shield Guardian", 1)],
        0,
    ),
    (
        "22 Casa de Ingo: assassinos do Overking",
        "22 Casa de Ingo the Drover",
        "Ingo vive um passo à frente dos assassinos do Overking desde que apoiou a tentativa "
        "de usurpar o trono do Grande Reino. Card de três assassinos para a visita que ele "
        "teme.\n\n" + FONTE.format("18"),
        [("Assassin", 3)],
        0,
    ),
    (
        "24 Crabber's Cove: Xolec e os caranguejos",
        "24 Crabber's Cove",
        "Milhares de caranguejos tomaram as casas abandonadas, e mais de um pescador "
        "desapareceu no estalo escuro. No porão escondido sob uma das cabanas está Xolec, "
        "vampiro preso por maldição: só sai se alguém puro de coração o carregar para fora. "
        "Ele troca a informação sobre a Irmandade Escarlate pela liberdade.\n\n"
        + FONTE.format("18"),
        [("Vampire", 1), ("Giant Crab", 6)],
        0,
    ),
    (
        "30 Pedras Erguidas: o gênio e o refrão",
        "30 Pedras Erguidas",
        "Uma sereia foi acorrentada às pedras e sacrificada por uma tribo humana, e desde "
        "então a pesca na região prospera: o espírito dela canta e atrai os peixes. As irmãs "
        "dela e aliados, entre eles um gênio poderoso, procuram o espírito pelos planos há "
        "séculos. O livro não traz ficha de sereia; as harpias fazem o papel do canto.\n\n"
        + FONTE.format("19"),
        [("Djinni", 1), ("Harpy", 2)],
        0,
    ),
]


def q(text: str) -> str:
    tag = "$t$"
    while tag in text:
        tag = "$" + tag + "$"
    return f"{tag}{text}{tag}"


def main() -> int:
    out: list[str] = ["BEGIN;"]

    # id da seção Encontros da Mesa (não presumido: vem do banco na hora)
    out.append("-- lugares novos")
    for titulo, posicao, nota in LUGARES:
        out.append(
            "INSERT INTO tasks (id, project_id, section_id, title, notes, position) "
            f"SELECT '{uuid.uuid4()}', '{PROJETO_CAMPANHA}', '{SECAO_REGIOES}', {q(titulo)}, {q(nota)}, {posicao} "
            "WHERE NOT EXISTS (SELECT 1 FROM tasks WHERE section_id = "
            f"'{SECAO_REGIOES}' AND title = {q(titulo)});"
        )

    out.append("-- encontros")
    for i, (titulo, lugar, nota, monstros, ouro) in enumerate(ENCONTROS):
        task_id = str(uuid.uuid4())
        valores = ", ".join(f"({q(nome)}, {qtde})" for nome, qtde in monstros)
        out.append(
            "WITH novo AS ("
            "INSERT INTO tasks (id, project_id, section_id, campaign_id, title, notes, position, "
            "place_id, loot_gold) "
            f"SELECT '{task_id}', '{PROJETO_MESA}', (SELECT id FROM sections WHERE project_id = "
            f"'{PROJETO_MESA}' AND lower(name) = 'encontros'), '{PROJETO_CAMPANHA}', {q(titulo)}, "
            f"{q(nota)}, {(i + 1) * 10}, (SELECT id FROM tasks WHERE title = {q(lugar)} "
            f"AND section_id IN ('{SECAO_LOCAIS}', '{SECAO_REGIOES}')), {ouro} "
            "WHERE NOT EXISTS (SELECT 1 FROM tasks t JOIN sections s ON s.id = t.section_id "
            f"WHERE s.project_id = '{PROJETO_MESA}' AND t.title = {q(titulo)}) "
            "RETURNING id) "
            "INSERT INTO encounter_monsters (task_id, monster_id, quantity, position) "
            f"SELECT novo.id, m.id, v.qtde, row_number() OVER (ORDER BY m.name) "
            f"FROM novo, (VALUES {valores}) AS v(nome, qtde) "
            "JOIN monsters m ON lower(m.name) = lower(v.nome);"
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
