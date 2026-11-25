#!/usr/bin/env python3
"""Sessões iniciais de Ghosts of Saltmarsh: a introdução (nível 1) e os três
ramos semiprontos que saem da escolha da mesa.

O que entra no banco:

    01 · Chegada a Saltmarsh  -> nível 1, a cidade, o conselho e as três ofertas
    02A · A Mina que Acordou   -> expedição na Mina Anã (trogloditas, mortos-vivos, duergar)
    02B · O Contrabando de Primewater -> intriga e infiltração (Empty Net, mansão)
    02C · O Poço de Zenopus    -> exploração e negociação (ruínas, goblins, carniçais)

Todas são `journal_entries` com `kind = 'session'` na campanha Ghost of
Saltmarsh, sem data (aparecem como "por jogar" na aba Sessões da Mesa). Os cards
citados no texto entram como embutidos `![[card:<id>|Título]]` e como
`journal_links`, então os encontros aparecem na sessão prontos para ativar.

Uso:

    scripts/import-gos-sessoes.py                 # imprime o SQL
    scripts/import-gos-sessoes.py --apply         # aplica direto (usa DATABASE_URL)
    psql "$DATABASE_URL" -f <(scripts/import-gos-sessoes.py)

O script não inventa ids: resolve `{{Título}}` para o uuid do card na hora,
consultando o banco pelo psql. Precisa de DATABASE_URL no ambiente ou --db.
Reexecutar sobrescreve o texto das sessões de mesmo título (o id é preservado,
para não quebrar combates e vínculos feitos à mão) e reaplica só os vínculos
que faltam.

Fonte: Ghosts of Saltmarsh, cap. 1 (p. 7-23) e cap. 2 (p. 37-39). O nível 1 é o
que o livro recomenda para a primeira aventura ("designed for four to six
1st-level characters").
"""

from __future__ import annotations

import argparse
import os
import subprocess
import sys
import uuid

CAMPAIGN = os.environ.get("GOS_CAMPANHA", "89b8f3b2-b9cf-42d6-afe5-468e6ee10036")

SESSIONS = [
    {
        "title": "01 · Chegada a Saltmarsh (introdução)",
        "position": 1,
        "content": """NÍVEL 1 · 4 ou 5 PJs · 3 a 4 h · sessão de introdução
Fonte: Ghosts of Saltmarsh, cap. 1 (p. 7-19) e cap. 2 (p. 37-39)

O QUE ESTA SESSÃO FAZ
Apresenta a cidade, os três conselheiros e as três facções. Dá ao grupo três trabalhos e termina com a
escolha de qual perseguir. Não precisa de combate: o objetivo é a mesa sair com um destino e com vontade de
voltar. A escolha aponta para um dos ramos semiprontos (Sessões 02A, 02B, 02C e 02D).

O QUE O LIVRO RECOMENDA
Começar no nível 1, com "O Segredo Sinistro de Saltmarsh" (cap. 2): "designed for four to six 1st-level
characters", e o grupo chega ao nível 3 completando a casa assombrada e o Sea Ghost. Esta sessão é a rampa
de entrada: a cidade, os ganchos e a escolha.

ANTES DE JOGAR
- Antecedente de Saltmarsh (Pescador, Marinheiro, Contrabandista…) deixa o PJ conhecido no porto e rende
  vantagem nas cenas sociais com pescadores e guardas. Os cards ficam na coluna Background.
- Deixe abertos: 01 Portão, 09 Mercado Verde, 14 Salão do Conselho, 03 Wicker Goat, 08 Empty Net.

CENA 1 · O PORTÃO (10 min)
{{01 Portão da Cidade}}
LEIA: "A chuva fina não para desde o cabo. A muralha de Saltmarsh é mais velha que o reino que a usa: pedra
esfarelando, um portão só, dois guardas grisalhos que olham a sua carga antes do seu rosto. Atrás deles a
cidade sobe o morro em telhados cinzentos, e o cheiro de peixe e sal bate junto com o vento."
Os guardas são aposentados, fofoqueiros e molhados: uísque ou 1 po compra informação sem teste. Três
assuntos circulam — a casa assombrada a leste, os anões que "furaram fundo demais" e o Conselho que não se
entende. DC 10 Carisma (Persuasão) para o quarto: um navio sem luzes encosta à noite, longe do cais.

CENA 2 · O PORTO E O MERCADO (20 min)
{{09 Mercado Verde}} {{18 Fábricas de Peixe}}
- DC 12 Sabedoria (Percepção) ou Investigação: marcas de carga pesada subindo para a Mansão Primewater, feitas
  de madrugada.
- DC 10 Carisma (Persuasão) com pescadores: os barcos de Eda voltaram vazios duas vezes na semana; ela anda
  de mau humor e paga bem por uma resposta.
- Uma criança vende "o mapa da casa assombrada" por 2 pc. É falso, mas leva ao nome do alquimista e à
  história do tesouro (gancho do cap. 2).

CENA 3 · O CONSELHO (30 min)
{{14 Salão do Conselho}} {{Eda Oweland}} {{Gellan Primewater}} {{Eliander Fireborn}} {{Manistrad Copperlocks}}
O corno da torre chama sessão. Forasteiros armados são novidade, e o grupo é chamado a falar. Cada
conselheiro empurra o próprio problema; Gellan não oferece trabalho nenhum.
- Manistrad (mineração): túnel novo com trogloditas, mortos-vivos na escavação e duergar no poço velho.
  Paga 150 po pelo problema resolvido e 25 po por dia de escolta.                      -> ramo 02A
- Eliander (coroa): quer prova, não barulho. O Empty Net vende carga fora da alfândega e ele desconfia que
  alguém do Conselho protege a operação. Paga 100 po por prova que se sustente.          -> ramo 02B
- Eda (tradicionalistas): pescadores viram goblins nas ruínas da Torre de Zenopus e sumiu gente perto do
  cemitério velho. Se ninguém olhar, ela manda a guarda, e a guarda não volta.          -> ramo 02C
- Qualquer um deles, ou só o boato no porto: a casa assombrada a 6 km a leste, onde há tesouro escondido e
  ninguém pisa há vinte anos. É a aventura do livro (cap. 2) e a única feita para nível 1.   -> ramo 02D
- Gellan (tradicionalistas): sorri, elogia a coragem do grupo, paga uma rodada e oferece a mansão para
  "qualquer necessidade". DC 14 Sabedoria (Intuição): ele fica desconfortável quando o porto entra na conversa.

CENA 4 · A NOITE (30-40 min)
{{03 The Wicker Goat}} {{13 The Snapping Line}} {{08 Empty Net}}
- Wicker Goat: Manistrad fecha contrato ali. Dardos (DC 12 Destreza, melhor de 3) e conversa (DC 12 Carisma)
  rendem 25 po a mais no adiantamento.
- Snapping Line: marinheiros, claw wine e histórias. DC 12 Carisma (Persuasão): um marinheiro jura ter visto
  o navio sem luzes três noites atrás, perto das ruínas.
- Empty Net: entrar aqui de noite já é o ramo 02B começando. Kreb cobra 5 po por pergunta e detesta guarda na
  porta. {{Kreb Shenker}}

COMBATE OPCIONAL (só se a mesa pedir iniciativa)
{{01 Estradas: emboscada de bandidos}}
Para nível 1: use 2 bandidos (50 XP) e deixe o capitão aparecer no fim só para fugir. Serve para a mesa
sentir cobertura, esquiva e cura sem risco de morte. O card tem os 6 do livro: o Ativar traz todos, então
apague os extras no combate.

FECHO E NÍVEL
- Peça a escolha em voz alta e anote no título da próxima sessão (02A, 02B, 02C ou 02D).
- Suba o grupo para o nível 2 no fim da noite (marco; não conte XP) — menos se a escolha for a casa
  assombrada (02D): o livro escreve essa aventura para nível 1, então o nível 2 sai no fim dela.
- Se o grupo não escolher nada: o Conselho manda a guarda investigar o porto e o grupo é contratado à força
  no começo da próxima sessão (ramo 02B).

SE PREFERIREM A CASA MAL-ASSOMBRADA
É a aventura canônica do cap. 2 e a única do livro escrita para nível 1: é lá que a gangue de Sanbalet e o
Sea Ghost aparecem. Os encontros já estão importados, card por card (jardim, poço, térreo, andar de cima,
porão, cavernas e navio), e o roteiro completo está na sessão 02D. Nesse caso a introdução vira a chegada na
cidade e a noite no porto; o conselho fica para depois, quando o grupo voltar com a história.
{{05 Casa Mal-Assombrada}} {{05.0 Jardim e poço}}
""",
    },
    {
        "title": "02A · A Mina que Acordou",
        "position": 2,
        "content": """NÍVEL 1-2 · 4 ou 5 PJs · 3 a 4 h · expedição (dungeon)
Ramo da sessão 01, escolha de Manistrad. Fonte: Ghosts of Saltmarsh, cap. 1, p. 15 e p. 21.

GANCHO
Fechado no Wicker Goat: 150 po pelo problema resolvido + 25 po por dia de escolta. Manistrad não esconde a
pressa: "mineiro morto custa mais caro que aventureiro vivo".

O QUE ESTÁ ACONTECENDO (só para o mestre)
Três frentes no mesmo poço. A galeria nova abriu num ninho de trogloditas. Os trogloditas, cavando,
arrebentaram a parede de uma câmara funerária selada e acordaram o que dormia ali. E o poço velho, mais
fundo, tem duergar subindo do Subterrâneo atrás do veio. As três se puxam: limpar os trogloditas sem fechar
a brecha deixa o resto aberto; descer atrás dos duergar sem tratar os mortos deixa a mina em pânico.

CENA 1 · A MINA (20 min)
{{04 Mina Anã}}
Viagem curta pela costa. Duas torres no portão, muralha, vila de pedra, barulho de marreta. Passar sem
supervisão: partida de dardos no Miner's Respite (DC 12 Destreza, melhor de 3) e conversa (DC 10 Carisma).
DC 12 Sabedoria (Percepção) no pátio: pegada grande demais para anão, com garra.

CENA 2 · O BRIEFING (15 min)
Capataz e Manistrad. DC 12 Carisma (Persuasão) arranca o que o capataz cala: o poço velho estala à noite e
alguém cavou por baixo. DC 13 Sabedoria (Intuição): ele tem medo de dizer que perdeu três mineiros.

CENA 3 · A GALERIA DOS TROGLODITAS (40 min)
{{04 Mina Anã: galeria tomada por trogloditas}}
Corredor estreito de 1,5 m, água no tornozelo, cheiro de podridão adocicada.
- 4 PJs: 3 troglodytes (150 XP). 5 PJs: 4 troglodytes (200 XP).
- O fedor (CD 12 CON) é o que mais machuca: role antes da iniciativa e narre o enjoo.
- Recuem para a câmara aberta e tentem atrair o grupo para perto do buraco da parede.

CENA 4 · A ESCAVAÇÃO (40 min)
{{04 Mina Anã: mortos-vivos na escavação}}
Câmara funerária de pedra rachada, o furo dos trogloditas na parede, esqueletos em pé entre as pedras.
- Nível 1: 4 esqueletos + 2 zumbis (300 XP). Nível 2: 6 esqueletos + 4 zumbis (500 XP).
- Zumbis sobem pelas laterais e fecham a saída; esqueletos atiram flechas velhas à distância.
- Depois: DC 13 Investigação acha o selo quebrado — a origem é a parede, não um necromante.

CENA 5 · O POÇO VELHO (30 min)
{{04 Mina Anã: duergar do Subterrâneo}}
Os duergar não atacam primeiro. Querem o veio e propõem sair em paz.
- Negociação (DC 13 Carisma; com um anão no grupo, vantagem): pagam 50 po em minério para ninguém descer
  atrás deles.
- Combate: 2 duergar (400 XP). Invisibilidade + crescimento dão o susto da noite, de propósito.

RECOMPENSAS
- 150 po + 25 po por dia + uma pepita de 50 po se o grupo poupar os duergar e contar tudo.
- XP conforme a calibragem: 850 a 1.100 no total.
- Nível 3 se as três frentes foram fechadas ou negociadas (marco).

NÃO USE
O cofre do porão da sede da mineração ("05 Sede da Mineração: cofre do porão") tem 1.250 XP e é nível 6+:
fica como tentação e gancho, não como encontro desta sessão. O card está na coluna Encontros.

GANCHOS DE SAÍDA
- Os duergar mencionam "o poço que desce para o mar".
- O brasão da câmara funerária é de uma casa que Krag (coveiro) reconhece: gancho para o cemitério e a
  Torre de Zenopus.
""",
    },
    {
        "title": "02B · O Contrabando de Primewater",
        "position": 3,
        "content": """NÍVEL 1-2 · 4 ou 5 PJs · 3 a 4 h · intriga e infiltração
Ramo da sessão 01, escolha de Eliander. Fonte: Ghosts of Saltmarsh, cap. 1, p. 7-19.

GANCHO
Eliander quer prova, não barulho: descobrir quem move carga fora da alfândega e se há conselheiro por trás.
Paga 100 po pela prova, e a guarda não entra no Empty Net.

O QUE ESTÁ ACONTECENDO (só para o mestre)
Gellan Primewater usa o porão da própria mansão: a carga entra por uma porta secreta no cais e sai de
madrugada. Kreb triagem compradores no Empty Net e recruta capangas. As armas curtas do último lote não são
para a cidade — vão rio acima para os homens-lagarto do Dunwater (gancho do cap. 3). Skerrin usa a mesma rota
para a Irmandade Escarlate. A sessão entrega só a ponta.

CENA 1 · A TORRE HOOLWATCH (15 min)
{{12 Torre Hoolwatch}} {{Eliander Fireborn}}
Briefing e o limite: "se a guarda entrar no Empty Net, a cidade toda fica sabendo em uma hora". O quadro de
trabalhos da torre serve de distração. DC 10 Sabedoria (Intuição): Eliander sabe mais do que diz sobre o porto.

CENA 2 · O EMPTY NET (45 min)
{{08 Empty Net}} {{Kreb Shenker}}
Três caminhos, todos válidos:
- Blefe (DC 13 Carisma/Enganação): passando por comprador, Kreb manda buscar em "quatro noites".
- Bebida e dardos (DC 12 Destreza e DC 12 Carisma): o grupo fica amigo da casa e ouve a rota de graça.
- Vigiar de fora (DC 12 Sabedoria/Percepção, 2 h): carroças saem de madrugada rumo à mansão.
Falha feia: Kreb põe 2 capangas (2 thugs) para "acompanhar" o grupo até a porta. Basta ir embora.

CENA 3 · A FESTA (40 min)
{{16 Mansão Primewater}} {{Gellan Primewater}} {{Feliza}}
Gellan dá banquete toda semana. Feliza, a cozinheira gnoma, contrata ajuda por 5 po por noite e é a porta de
entrada — ela não sabe do contrabando e entra em pânico se descobrir.
- DC 13 Destreza (Furtividade) para chegar à escada de serviço.
- DC 14 Destreza (Prestidigitação) para tirar a chave do porão do cinto do mordomo.
- DC 15 Sabedoria (Intuição) ouvindo Gellan: ele negocia "o lote do rio" com alguém que não está na festa.

CENA 4 · O PORÃO (30 min)
Barris com o leão de Keoland, caixas de armas curtas, um livro-caixa com nomes e datas.
- Abrir a caixa do livro: DC 12 Destreza (Ferramentas de ladrão) ou DC 14 Força.
- Complicação: Gellan desce com 2 guarda-costas. Use o card "08 Empty Net: a turma do Kreb" no combate e
  apague o capitão e um capanga, deixando 2 thugs (150 XP) — ou role a briga na mão. Gellan não luta: ele sai,
  chama a guarda e depois compra o silêncio.
- Fuga pelo cais: DC 13 Destreza (Acrobacia) para saltar entre botes, ou DC 12 Força para empurrar a carroça
  na frente dos perseguidores.

CENA 5 · A ESCOLHA (20 min)
- Entregar a Eliander: 100 po, favor da coroa, Gellan cai em 1d3 dias (mas o contrabando não acaba).
- Vender a Gellan: 200 po e um jantar; Eliander passa a desconfiar do grupo.
- Levar para a Capitã Xendros: 150 po e um pedido — "me traga a próxima carga inteira".
  {{Capitã Xendros}} {{07 Intendentes Fiéis de Iuz}}

RECOMPENSAS E DEPOIS
- XP baixo de propósito (sessão social): 50 a 150 por PJ.
- Nível 2 no fim; nível 3 quando o grupo decidir o que fazer com a prova.
- O que o livro planta: armas para os homens-lagarto (cap. 3) e Skerrin protegendo Gellan no Conselho.

NÃO USE NESTA SESSÃO
"22 Casa de Ingo: assassinos do Overking" (3 assassinos, nível 10+) e "24 Crabber's Cove: Xolec e os
caranguejos" (vampiro, nível 8+) ficam como ameaça de fundo, fora desta sessão.
{{Skerrin Wavechaser}}
""",
    },
    {
        "title": "02C · O Poço de Zenopus",
        "position": 4,
        "content": """NÍVEL 2 · 4 ou 5 PJs · 3 a 4 h · exploração e negociação
Ramo da sessão 01, escolha de Eda (ou gancho de Krag). Fonte: Ghosts of Saltmarsh, cap. 1, p. 22-23.

GANCHO
Eda: pescadores viram goblins entre as ruínas e dois sumiram perto do cemitério velho.
Krag: como historiador, sabe da noite do fogo verde e das correntes de prata na porta do porão.
Keledek: o mago da cidade paga melhor por qualquer coisa que venha de baixo — e é ele que move os fios.

O QUE ESTÁ ACONTECENDO (só para o mestre)
Keledek abriu a porta do porão com magia e achou passagens até uma caverna marinha, hoje ponto de encontro
dos contrabandistas. Pagou goblins para vigiar e criou uma serpente constritora desde o ovo. Os goblins
barricaram os túneis de baixo depois de perder companheiros para carniçais e ratos gigantes.

CENA 1 · O CEMITÉRIO (20 min)
{{27 Cemitério de Saltmarsh}} {{Krag}}
Krag conta a história da torre: o fogo verde, as runas, as correntes de prata, o galeão que bombardeou as
ruínas por ordem do Conselho. DC 10 Carisma (Persuasão) e ele entrega o nome de Keledek. DC 13 Sabedoria
(Intuição): Krag tem medo do que Keledek anda cavando.

CENA 2 · AS RUÍNAS (20 min)
{{09 Torre de Zenopus}}
Penhascos, escombro, uma fumaça verde rara entre as pedras. DC 13 Destreza (Furtividade) para chegar aos
vigias sem alarme; DC 12 Sabedoria (Sobrevivência) acha a trilha dos goblins pelo mato.

CENA 3 · OS GOBLINS (40 min)
{{09 Torre de Zenopus: goblins e o constritor}}
Os goblins não querem morrer: trabalham para Keledek e têm medo do que sobe de baixo. Negociação honesta
(DC 13 Carisma, 10 po de suborno) evita o combate e entrega o mapa do porão.
- Nível 2, 5 PJs: 4 goblins + a constritora (650 XP, difícil mas justo).
- Nível 1-2, 4 PJs: 3 goblins; a constritora dorme atrás da barricada e só aparece se o grupo descer.
- Tática: goblins atiram por frestas do escombro e fogem para a caverna; a constritora agarra e arrasta.

CENA 4 · O FUNDO (40 min)
{{09 Torre de Zenopus: o que sobe do porão}}
Escuridão, barricadas quebradas, cheiro de terra molhada. Avise a mesa: carniçal paralisa (CD 10 CON).
- Nível 2: 2 carniçais + 4 ratos gigantes (500 XP).
- Nível 1: 1 carniçal + 3 ratos gigantes.
- Os carniçais obedecem a um instinto só: derrubar e arrastar para o escuro. Use isso na narração.

CENA 5 · A PORTA DE ZENOPUS (30 min)
Runas e correntes de prata no fim da escada. DC 15 Inteligência (Arcanismo) decifra o aviso; DC 14 Destreza
com ferramentas abre sem arrebentar a corrente. Atrás dela, decida: o que há embaixo é gancho de nível 5+
(o aparato de Kwalish e a corte de Xendros). Nesta sessão a porta pode simplesmente não abrir.

FECHO
Keledek paga 100 po e uma poção de cura pela informação. Se o grupo mentir, o imp Zivmal conta tudo (DC 14
Sabedoria/Intuição de Keledek, ou a cena com o familiar espiando). Xendros aparece depois oferecendo mais por
"qualquer aparelho de metal que vocês acharem lá embaixo" — semente do Mar Azure.
{{Keledek the Unspoken}} {{06 Torre de Keledek}} {{Capitã Xendros}}

RECOMPENSAS
- 100 po + poção de cura (Keledek) e 25 po de Eda pela notícia.
- 650 a 900 XP no total, conforme a calibragem.
- Nível 3 no fim, com a porta de Zenopus ficando como mistério aberto.
""",
    },
    {
        "title": "02D · O Segredo da Casa Mal-Assombrada",
        "position": 5,
        "content": """NÍVEL 1 · 4 ou 5 PJs · 3 a 4 h (parte 1: a casa) · dungeon de investigação
Ramo da sessão 01 (ou o começo da campanha, se a mesa escolher direto). Esta é a aventura do livro:
Ghosts of Saltmarsh, cap. 2, p. 37-50.

GANCHO (o livro dá três)
- Tesouro escondido: histórias de fortuna guardada nas paredes do alquimista.
- Conhecimento sem limite: ele teria achado como transformar metal em ouro (a biblioteca existe, com pistas
  falsas).
- Purificar o lugar: alguém quer a casa limpa das "assombrações".
Use o que casar com os PJs. O conselho paga 200 po no fim, quando o grupo volta com a verdade.

O SEGREDO (só para o mestre)
Não é assombrada: é a base de Sanbalet, mago contrabandista, há três anos. As luzes vistas de longe são
sinais para o Sea Ghost; os gritos são bocas mágicas. Na casa, quando o grupo chega: Sanbalet, dois
hobgoblins, quatro bandidos e quatro batedores espalhados pelo porão e pelas cavernas — nenhum deles conhece
o laboratório secreto da área 24. Ned Shakeshaft, espião pago por um mercador da cidade, espera no quarto da
área 15 fingindo ter sido atacado.

CENA 1 · A ESTRADA (15 min)
Moradores curiosos acompanham parte do caminho, repetem os boatos e recuam assim que a casa aparece. Na
cidade, um caçador velho entrou pela porta dos fundos anos atrás e conhece a porta dos fundos, o poço, a
cozinha e a copa (DC 10 Carisma para achar e convencer).
{{05 Casa Mal-Assombrada}}

CENA 2 · JARDIM E POÇO (20 min)
{{05.0 Jardim e poço}}
- Roseira do portão: Investigação ou Sobrevivência CD 10 acha a toca, e as quatro doninhas emboscam quem
  investiga o jardim, tentando arrastar o menor PJ para dentro.
  {{05.0 Jardim: a família de doninhas}}
- Poço: Percepção CD 12 de longe nota os restos de animais. No fundo, 14 pp; as duas serpentes atacam quem
  desce ou demora perto.
  {{05.0 Poço: as serpentes do poço}}

CENA 3 · TÉRREO (40 min)
{{05.1 Térreo}}
Leia a área 1. As trilhas (CD 10 Investigação ou Sobrevivência) são o fio da sessão: uma vai para a área 9,
a outra para a área 4 (o alçapão do porão).
- Área 3: nicho secreto (Investigação CD 14) com duas doses de poção de cura. Isso importa: o grupo é nível 1.
- Área 4: boca mágica "Bem-vindos, tolos…" — Vontade CD 12 ou desvantagem em testes por 1 h.
- Área 8: aranhas na lareira.  {{05.1 Térreo: as aranhas da sala de retirada}}
- Área 9: centopeias sob a pia.  {{05.1 Térreo: as centopeias da cozinha}}
- Área 10: dois enxames e a boca mágica dos gritos.  {{05.1 Térreo: as aranhas da copa}}
Disparar as bocas mágicas = gangue alertada. Troque as composições dos cards do porão e das cavernas pelas
versões "alertadas", e Ned fica mais desesperado.

CENA 4 · ANDAR DE CIMA (40 min)
{{05.2 Andar de cima}}
- Balcão da área 1: Destreza CD 12 ou queda de 3 m.
- Área 11: o manto com mofo amarelo é perigo, não monstro.
- Área 13: é daqui que se sinaliza para o navio. Investigação CD 12 acha arranhões frescos no peitoril — a
  primeira pista de que alguém usa a casa.
- Área 19: os stirges do sótão (a escada desabou; só se chega por fora).  {{05.2 Andar de cima: os stirges do sótão}}
- Área 15: Ned.  {{05.2 Andar de cima: Ned, o falso prisioneiro}}
  Como mestrar Ned: ele "ajuda", exagera perigos, sugere recuar e causa acidentes. Só cai se o grupo juntar
  as peças (Investigaçao CD 15: fechadura lubrificada, roupas dele na área 17, nenhuma marca de luta). No
  combate, aplica o veneno como ação bônus quando ninguém está olhando.

CENA 5 · PORÃO (50 min)
{{05.3 Porão}}
- Área 20: enxames de larvas no cadáver, e a garrafa de vinho raro embaixo da prateleira (50 po).
  {{05.3 Porão: os enxames do cadáver}}
- Área 21: o bandido foge se não houver alerta.  {{05.3 Porão: o bandido do alojamento}}
- Área 22: Sanbalet, se não houver alerta. É aqui que está a pista que vale a segunda parte: o pergaminho
  com o sistema de sinais e a lanterna de foco.  {{05.3 Porão: Sanbalet no quarto}}
- Área 23: seis esqueletos e o alquimista esquelético (que carrega a pedra da sorte amaldiçoada). A mesa
  sente o nível 1 aqui, mas os esqueletos são fracos e o alquimista só sai se o grupo demorar.
  {{05.3 Porão: os esqueletos e o alquimista}}
- Área 24: laboratório secreto — 47 po, dois grimórios, o livro do filósofo (50 po) e objetos de ouro que
  parecem mágicos. Deixe o grupo acreditar na pedra filosofal; a verdade aparece na sintonia.

CORTE DE SESSÃO (onde parar)
Depois do porão, a porta secreta para as cavernas aparece atrás das estantes (Investigação CD 12). É o ponto
natural para encerrar as 3-4 h — as cavernas e o Sea Ghost ficam para a próxima.

SE AINDA HOUVER FÔLEGO · CAVERNAS (30-40 min)
{{05.4 Cavernas}}
- Área 25: limo verde cai do teto em quem passa.
- Área 26: três batedores descansando.  {{05.4 Cavernas: os batedores da caverna 26}}
- Área 27: o depósito.  {{05.4 Cavernas: o depósito da área 27}}
  Com a gangue alertada, troque pelo card da defesa.  {{05.4 Cavernas: a defesa do depósito}}
- Área 29: o vigia.  {{05.4 Cavernas: o vigia da caverna 29}}
- Área 30: dois hobgoblins, o bote e a saída para o mar.  {{05.4 Cavernas: os hobgoblins da caverna do mar}}

RECOMPENSAS
Tesouro por área: 14 pp no poço; 30 pc e pós alquímicos na área 8; 5 pp na 10; 20 po de jade no sótão; placas,
espada longa e escudo na 20; 70 po nos armários da 21 (7 po + 15 pp cada); 30 po em costelas de ouro na 23;
47 po e grimórios na 24; 330 po em seda e conhaque na 27 (os mercadores de Saltmarsh reconhecem como
roubado); bote de 100 po na 30. O conselho paga 200 po quando o grupo volta e conta tudo.
XP: limpar a casa rende uns 3.000 XP — mais do que o nível 1 precisa. Use marco: nível 2 quando voltarem a
Saltmarsh com a história, e nível 3 no fim do Sea Ghost, como o livro prevê.

GANCHOS DE SAÍDA
- O pergaminho e a lanterna de Sanbalet explicam o sistema de sinais: o Sea Ghost volta na lua nova.
- O conselho oferece 400 po para tomar o navio — é a segunda parte (Sea Ghost). Os cinco cards da tripulação
  (05.5 Sea Ghost: convés, tombadilho, porão de carga, homens-lagarto e tripulação inteira) já estão prontos na
  coluna Encontros para essa segunda parte, e não nesta sessão.
{{05.5 Sea Ghost}}

CALIBRAGEM
- 4 PJs: corte 1 doninha, 1 centopeia e 2 stirges; os esqueletos viram 4 + o alquimista.
- 5 PJs: use os números do livro como estão.
- Nível 2: dobre os enxames de larvas (4) e faça o alquimista aparecer sempre.
- Regra de ouro: são uns 100 XP de combate por PJ por dia. Deixe o grupo respirar entre porão e cavernas; se
  não descansar, faça a gangue fugir em vez de lutar até a morte.
""",
    },
]


def db_url(explicit: str | None) -> str:
    url = explicit or os.environ.get("DATABASE_URL")
    if not url:
        sys.exit("defina DATABASE_URL (ou --db) para resolver os cards pelo título")
    return url


def sql_quote(text: str) -> str:
    return "'" + text.replace("'", "''") + "'"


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
    return ids


def render(content: str, ids: dict[str, str]) -> tuple[str, list[str]]:
    """Troca `{{Título}}` pelo embutido e devolve os cards citados."""
    used: list[str] = []
    out = []
    rest = content
    while "{{" in rest:
        before, _, tail = rest.partition("{{")
        title, _, rest = tail.partition("}}")
        title = title.strip()
        card_id = ids.get(title)
        if card_id is None:
            sys.exit(f"card não encontrado: {title!r}")
        out.append(before)
        out.append(f"![[card:{card_id}|{title}]]")
        if card_id not in used:
            used.append(card_id)
    out.append(rest)
    return "".join(out), used


def build_sql(ids: dict[str, str]) -> str:
    campaign = sql_quote(CAMPAIGN)
    lines = ["BEGIN;"]
    for session in SESSIONS:
        content, links = render(session["content"], ids)
        title = sql_quote(session["title"])
        body = "$sess$" + content + "$sess$"
        position = session["position"]
        entry_id = str(uuid.uuid4())
        lines.append(
            "\n-- "
            + session["title"]
            + "\nINSERT INTO journal_entries (id, project_id, title, kind, position, content)\n"
            f"SELECT {sql_quote(entry_id)}, {campaign}, {title}, 'session', {position}, {body}\n"
            f"WHERE NOT EXISTS (SELECT 1 FROM journal_entries WHERE project_id = {campaign} "
            f"AND title = {title});"
        )
        lines.append(
            f"UPDATE journal_entries SET content = {body}, kind = 'session', position = {position},"
            f" updated_at = now() WHERE project_id = {campaign} AND title = {title};"
        )
        for card_id in links:
            lines.append(
                "INSERT INTO journal_links (id, entry_id, task_id)\n"
                "SELECT gen_random_uuid(), e.id, "
                f"{sql_quote(card_id)}::uuid FROM journal_entries e "
                f"WHERE e.project_id = {campaign} AND e.title = {title} "
                "AND NOT EXISTS (SELECT 1 FROM journal_links l WHERE l.entry_id = e.id"
                f" AND l.task_id = {sql_quote(card_id)}::uuid);"
            )
        # Como o editor de notas faz ao salvar: vínculo de card que saiu do texto
        # também sai da sessão.
        if links:
            id_list = ", ".join(f"{sql_quote(card_id)}::uuid" for card_id in links)
            lines.append(
                "DELETE FROM journal_links l USING journal_entries e "
                f"WHERE l.entry_id = e.id AND e.project_id = {campaign} "
                f"AND e.title = {title} AND l.task_id IS NOT NULL "
                f"AND l.task_id NOT IN ({id_list});"
            )
    lines.append("COMMIT;")
    return "\n".join(lines) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", help="DATABASE_URL (padrão: variável de ambiente)")
    parser.add_argument("--apply", action="store_true", help="aplica o SQL direto no banco")
    parser.add_argument("--out", help="grava o SQL neste arquivo em vez de stdout")
    args = parser.parse_args()

    url = db_url(args.db)
    titles = set()
    for session in SESSIONS:
        rest = session["content"]
        while "{{" in rest:
            _, _, tail = rest.partition("{{")
            title, _, rest = tail.partition("}}")
            titles.add(title.strip())
    ids = load_card_ids(url, titles)
    sql = build_sql(ids)

    if args.apply:
        result = subprocess.run(["psql", url, "-X", "-v", "ON_ERROR_STOP=1"], input=sql, text=True)
        if result.returncode != 0:
            sys.exit("falha ao aplicar o SQL")
        print(f"{len(SESSIONS)} sessões aplicadas na campanha {CAMPAIGN}")
        return
    if args.out:
        with open(args.out, "w", encoding="utf-8") as handle:
            handle.write(sql)
        print(f"SQL gravado em {args.out}")
        return
    sys.stdout.write(sql)


if __name__ == "__main__":
    main()
