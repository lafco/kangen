#!/usr/bin/env python3
"""Cards de Ghosts of Saltmarsh na campanha: backgrounds, itens, NPCs, facções,
locais da cidade e da região.

Fonte: o PDF do livro. O texto é extraído coluna a coluna (`pdftotext -x -W`,
porque o -layout embaralha as duas colunas da página) e limpo à mão: o OCR do
livro troca l por I, O por 0, { por ( e "are" por "arc". Os blocos de
estatística não vêm daqui — para monstros e NPCs com ficha, o caminho é
scripts/import-monsters.py (fonte GoS do 5e.tools).

Uso:

    scripts/import-gos-cards.py                          # SQL de todos os cards
    scripts/import-gos-cards.py --kind npcs --out /tmp/x.sql
    scripts/import-gos-cards.py --kind backgrounds --kind items

O SQL é de uma carga só (`ON CONFLICT DO NOTHING` sem chave única não protege
nada): rodar de novo duplica os cards. Para atualizar um card, edite o texto
aqui e recarregue depois de apagar os antigos da coluna.

Seções e colunas: backgrounds -> Background, items -> Equipment, npcs -> NPCs,
factions -> Misc, locations -> Locais, region -> Regiões. As duas colunas de
lugar são separadas: os locais mantêm o número do livro ("12 Torre Hoolwatch")
e as regiões ganham número próprio, com as sub-áreas numeradas pela região
("03 Ilha da Abadia", "03.1 Dunas de Crânios").
"""

from __future__ import annotations

import argparse
import re
import sys

CAMPAIGN = "89b8f3b2-b9cf-42d6-afe5-468e6ee10036"  # projeto Ghost of Saltmarsh
SECTIONS = {
    "backgrounds": "37ad821e-6ca5-4adc-ae0b-fa6715272a42",
    "items": "49849362-987c-46c2-a9da-8df9f1b4b2d5",
    "npcs": "c81775db-32c6-45be-9e0a-73de05496b46",
    "factions": "972cf68f-aa1b-413a-9709-f36122f6c1e8",
    "locations": "65ec075d-efe4-4d78-8f89-8f0e32b14549",
    "region": "fef1b083-ab0c-4722-b2da-3c4893f27691",
}

# Posição inicial de cada grupo na coluna, para os cards ficarem agrupados.
POSITIONS = {
    "backgrounds": 1000,
    "items": 1000,
    "npcs": 2000,
    "factions": 3000,
    "locations": 1000,
    "region": 2000,
}

BACKGROUNDS = [
    {
        "title": "Pescador (Fisher)",
        "page": "p. 29-30",
        "notes": """DESCRICAO
Você passou a vida a bordo de barcos de pesca ou vasculhando os raseiros atrás do que o mar dá. Talvez tenha nascido numa família de pescadores, trabalhando com os seus para alimentar a vila; talvez o trabalho tenha sido um meio de escapar de uma situação ruim. De um jeito ou de outro, você se apaixonou pelo mar, pela arte da pesca e pela promessa do horizonte eterno.

PROFICIENCIAS
Perícias: História, Sobrevivência
Idiomas: um à sua escolha
Equipamento: apetrechos de pesca, uma rede, uma isca favorita (ou botas de vadeação de couro engraxado), roupas de viajante e uma bolsa com 10 po

CARACTERISTICA: COLHER DO MAR
Vantagem em testes de atributo com apetrechos de pesca. Se tiver acesso a água com vida marinha, sustenta um estilo de vida moderado trabalhando como pescador e pesca comida suficiente para você e até dez outras pessoas por dia.

CONTO DE PESCADOR
Uma vez por dia, conte uma história (verdadeira ou inventada) para ouvintes dispostos: alguns podem ficar amistosos, a critério do mestre. Role 1d8 ou escolha:
1. Luta com lagosta - combate corpo a corpo com uma lagosta imensa.
2. Arrastou o barco - quase peguei um peixe enorme que puxou meu barco por quilômetros.
3. Barbatanas de ouro puro - peguei um animal cujas barbatanas eram de ouro, mas outro pescador roubou.
4. Peixe fantasma - assombrado por um peixe que só você vê.
5. Marisco nêmesis - um marisco com uma pérola do tamanho da minha cabeça levou um dedo meu; um dia eu volto.
6. Engoliu o sol - vi um peixe saltar e transformar o dia em noite.
7. Mergulho no Abismo - encontrei uma caverna submersa que dava no Abismo, e minha sorte azedou desde então.
8. História de amor - amei uma criatura de água pura, e o romance acabou em tragédia.

CARACTERISTICAS SUGERIDAS
Pescadores só vencem se passarem tempo no trabalho: quase todos têm ética de trabalho forte e admiram quem ganha a vida honestamente. Costumam ser supersticiosos, apegados a uma isca ou a um ponto de pesca, ligados ao corpo d'água onde pescam e críticos de quem prejudica o sustento alheio.

PERSONALIDADE
Traços (d8)
1. Nada me abala diante da fúria da natureza.
2. Meus amigos são minha tripulação: afundamos ou boiamos juntos.
3. Preciso de longos períodos de silêncio para clarear a cabeça.
4. Rico não sabe a satisfação do trabalho duro.
5. Rio com vontade, sinto fundo e não temo nada.
6. Trabalho duro; a natureza não dá nada de graça.
7. Odeio pechinchar: diga o preço e sustente.
8. A sorte me favorece, e assumo riscos que outros evitariam.

Ideais (d6)
1. Camaradagem (Bom) - gente boa torna a viagem mais longa suportável.
2. Sorte (Leal) - nossa sorte depende de respeitar as regras dela; jogue esse sal por cima do ombro.
3. Ousadia (Caótico) - a melhor pescaria é de quem arrisca tudo.
4. Pilhagem (Mau) - leve tudo e não deixe nada para os carniceiros.
5. Equilíbrio (Neutro) - não pesque o mesmo ponto duas vezes seguidas; segure a ganância e a natureza recompensa.
6. Trabalho duro (Qualquer) - nenhuma onda move uma alma que está trabalhando.

Vínculos (d6)
1. Perdi algo importante no fundo do mar e vou encontrar.
2. A ganância de alguém destruiu meu sustento, e vou ser compensado.
3. Vou pescar nas águas famosas desta terra.
4. Os deuses me salvaram numa tempestade, e vou honrar esse dom.
5. Meu destino espera no fundo de um lago no Feérico.
6. Preciso pagar a dívida da minha vila.

Fraquezas (d6)
1. Sou julgador, principalmente com quem considero caseiro ou preguiçoso.
2. Fico depressivo e ansioso longe do mar por muito tempo.
3. Tive uma vida dura e me custa ter empatia pelos outros.
4. Conto histórias longas na hora errada.
5. Trabalho duro, mas me divirto mais ainda.
6. Sou obcecado por pegar uma besta aquática que nunca aparece, muitas vezes em prejuízo do resto.

LACOS COM SALTMARSH
Eda Oweland e a família dela lideram informalmente a pesca na cidade. Você sempre pode contar com os Oweland para ajuda pequena e consegue chegar até Eda quando a necessidade é óbvia e iminente.""",
    },
    {
        "title": "Fuzileiro naval (Marine)",
        "page": "p. 31-32",
        "notes": """DESCRICAO
Você foi treinado para a batalha em praias de areia e costões rochosos. Já lançou ataques à meia-noite de navios velozes cujos nomes espalham terror no coração dos inimigos. A água é sua segunda casa, a chuva seu abrigo e as ondas quebrando, seu grito de guerra.

PROFICIENCIAS
Perícias: Atletismo, Sobrevivência
Ferramentas: veículos (aquáticos, terrestres)
Equipamento: uma adaga que pertenceu a um camarada morto, uma bandeira dobrada com o símbolo do seu navio ou companhia, roupas de viajante e uma bolsa com 10 po

CARACTERISTICA: FIRMEZA
Você aguenta o dobro do tempo normal (até 16 horas) por dia antes de sofrer os efeitos de uma marcha forçada. Além disso, encontra automaticamente uma rota segura para encostar um barco na praia, se existir alguma.

DIFICULDADE SUPORTADA
Role 1d6 ou escolha a provação que formou você:
1. Quase afogado - escondido debaixo d'água por muito tempo, teve uma revelação pouco antes de morrer.
2. Capturado - meses de sede, fome e tortura, e você nunca quebrou.
3. Sacrifício - possibilitou a fuga dos companheiros a um custo alto; alguns talvez pensem que você morreu.
4. Imparável - nenhuma explicação razoável para você ter sobrevivido àquela batalha; todas as flechas erraram, você abateu dezenas sozinho.
5. Passageiro clandestino - dias escondido no porão de um navio inimigo, sobrevivendo de água salobra e ratos, até tomar o navio sozinho.
6. Ninguém fica para trás - carregou um fuzileiro ferido por quilômetros até escapar.

CARACTERISTICAS SUGERIDAS
Fuzileiros são admirados pelos soldados e respeitados pelos superiores: veteranos que raramente perdem a compostura em combate. Fora do serviço viram mercenários, e a experiência também faz deles bons aventureiros. Autossuficientes, rendem melhor em grupo e valorizam a camaradagem.

PERSONALIDADE
Traços (d8)
1. Falo pouco, mas cada palavra é para valer.
2. Rio alto e acho graça nas situações de tensão.
3. Prefiro resolver sem violência, mas termino brigas de forma decisiva.
4. Gosto de estar ao ar livre; tempo ruim não estraga meu humor.
5. Sou confiável.
6. Estou sempre metido em algum projeto.
7. Fico rabugento e calado na chuva.
8. Com o mar à vista, fico alegre e otimista.

Ideais (d6)
1. Trabalho em equipe (Bom) - sucesso depende de cooperação e comunicação.
2. Código (Leal) - o código dos fuzileiros tem solução para tudo, e seguir é obrigatório.
3. Enfrentamento (Caótico) - a vida é bagunça; jogar-se no pior dela é o que resolve.
4. Poder (Mau) - os fortes treinam para governar os fracos.
5. Bravura (Qualquer) - agir quando os outros tremem é a essência do guerreiro.
6. Perseverança (Qualquer) - nenhuma ferida ou obstáculo me desvia do objetivo.

Vínculos (d6)
1. Enfrento perigo e mal para compensar um ato imperdoável do meu passado.
2. Vou. Terminar. O. Trabalho.
3. Preciso ser exemplo de esperança para quem desistiu.
4. Procuro um companheiro capturado por um inimigo que nunca se deixa pegar.
5. O medo leva à tirania, e os dois precisam ser erradicados.
6. Meu comandante traiu minha unidade, e vou me vingar.

Fraquezas (d6)
1. Fico agressivo e imprevisível quando bebo.
2. Acho difícil a vida civil e raramente digo a coisa certa em sociedade.
3. Minha intensidade afasta as pessoas.
4. Guardo ressentimento e custa-me perdoar.
5. Fico irracional quando inocentes se machucam.
6. Às vezes passo a noite ouvindo os fantasmas dos inimigos que matei.

LACOS COM SALTMARSH
Como ex-integrante do contingente de elite de Saltmarsh, você é amigo de Tom e Will Stoutly e pode contar com a ajuda deles. Eliander Fireborn, capitão da guarda, também arruma tempo para ouvir suas preocupações.""",
    },
    {
        "title": "Carpinteiro naval (Shipwright)",
        "page": "p. 33-34",
        "notes": """DESCRICAO
Você já entrou em guerra pelos conveses de grandes navios, remendando cascos com tigelas de sopa e orações. Já ajudou a construir um barco de pesca que, sozinho, salvou uma cidade da fome. Já viu em sonho uma proa magnífica que não conseguiu reproduzir em madeira. Desde criança ama a água e as muitas embarcações que passam por ela.

PROFICIENCIAS
Perícias: História, Percepção
Ferramentas: ferramentas de carpinteiro, veículos (aquáticos)
Equipamento: ferramentas de carpinteiro muito usadas, um livro em branco, 1 onça de tinta, uma pena, roupas de viajante e uma bolsa de couro com 10 po

CARACTERISTICA: EU REMENDO!
Com ferramentas de carpinteiro e madeira, você repara um veículo aquático e restaura pontos de vida do casco iguais a 5 x o seu bônus de proficiência. Um mesmo veículo não pode receber esse remendo de novo antes de ser puxado para terra e reparado por completo.

VIDA NO MAR
Role 1d6 ou escolha como o mar marcou você:
1. Grandes projetos - trabalha nos planos de um navio novo e muito rápido e precisa examinar o máximo de embarcações diferentes.
2. Sólido e firme - remendou uma galera de guerra e evitou que afundasse; a marinha local trata você como amigo.
3. Favorecido - insistiu em forro mais grosso para um navio mercante, que se salvou de um recife; tem convite permanente para a mansão do mercador.
4. Mestre de armamentos - especialista em defesas navais; reconhece e avalia esse tipo de peça com facilidade.
5. Lugares baixos - tem contatos com os contrabandistas da costa e às vezes conserta os navios deles por dinheiro e favores.
6. Mistérios das profundezas - encontrou, navegando sozinho, um ser possivelmente divino; combine com o mestre o segredo que ele revelou sobre as águas profundas.

CARACTERISTICAS SUGERIDAS
Carpinteiros navais são carpinteiros e projetistas engenhosos, com um lugar cativo na taverna local, porque são valiosos demais para comunidades costeiras. Alguns viajam com frotas e viram oficiais, se o temperamento permitir. Têm afinidade com as mãos e realizam proezas de carpintaria que outros julgariam milagrosas.

PERSONALIDADE
Traços (d8)
1. Gosto mais de falar e ser ouvido do que de escutar.
2. Sou louco por quebra-cabeças.
3. Trabalho bem sob pressão.
4. Adoro desenhar e projetar objetos, principalmente barcos.
5. Não tenho medo de trabalho duro; na verdade prefiro.
6. Um cachimbo, uma cerveja e cheiro de mar: paraíso.
7. Tenho um estoque infinito de histórias de advertência sobre o mar.
8. Não me incomodo de sujar as mãos.

Ideais (d6)
1. Tripulação (Bom) - se todos a bordo ajudam, nunca afundamos.
2. Linhas cuidadosas (Leal) - um navio precisa ser equilibrado conforme as leis do universo.
3. Invenção (Caótico) - faça o que precisa com o que estiver à mão.
4. Perfeição (Mau) - medir alguém e achá-lo falho é a maior decepção.
5. Reflexão (Qualquer) - água turva sempre clareia com o tempo.
6. Esperança (Qualquer) - o horizonte guarda a maior promessa.

Vínculos (d6)
1. Preciso navegar todos os oceanos do mundo e ver os navios que passam por eles.
2. Boa parte do tesouro que eu pegar vai enriquecer minha comunidade.
3. Preciso achar uma madeira que dizem ter propriedades mágicas.
4. Conserto coisas quebradas para redimir o que está quebrado em mim.
5. Vou construir um barco capaz de atravessar as tempestades mais perigosas.
6. Um kraken destruiu minha obra-prima; os dentes dele vão enfeitar minha lareira.

Fraquezas (d6)
1. Não sei jogar nada fora: nunca se sabe quando vai ser útil.
2. Fico frustrado a ponto de me distrair com trabalho mal-feito.
3. Apesar de excelente artesão, meu trabalho sempre parece coisa de navio.
4. Sou tão obcecado por desenhar invenções que esqueço coisas pequenas, como comer e dormir.
5. Julgo quem não sabe lidar com ferramentas.
6. Às vezes pego o que não é meu, principalmente se for muito bem-feito.

LACOS COM SALTMARSH
Navios movem a economia de Saltmarsh. Você tem contato com um destes líderes da cidade (1d6): 1-2 Eda Oweland; 3-4 Gellan Primewater; 5-6 Anders Solmor.""",
    },
    {
        "title": "Contrabandista (Smuggler)",
        "page": "p. 34-35",
        "notes": """DESCRICAO
Numa barcaça caindo aos pedaços, você levou cem espadas longas dentro de barris de peixe, direto pela cara dos subordinados desatentos do capitão do porto. Já remou um barco cheio de vinho élfico roubado sob o luar e vendeu tudo pelo dobro na manhã seguinte. Em tempos mais generosos, transportou inocentes para fora de zonas de guerra e guiou animais em segurança pela margem de um rio em chamas.

PROFICIENCIAS
Perícias: Atletismo, Enganação
Ferramentas: veículos (aquáticos)
Equipamento: um colete de couro chique ou um par de botas de couro, roupas comuns e uma bolsa de couro com 15 po

CARACTERISTICA: NA SURDINA
Você conhece uma rede de contrabandistas disposta a tirar você de enrascadas. Numa cidade ou comunidade de porte semelhante (a critério do mestre), você e seus companheiros se hospedam de graça em casas seguras, com estilo de vida pobre. Enquanto estiver numa casa segura, você pode escolher manter sua presença (e a dos companheiros) em segredo.

MOTIVO DE ORGULHO
Todo contrabandista tem a história que o distingue de um criminoso comum. Role 1d6 ou escolha:
1. Espírito da baleia - contrabandeei destilados anões roubados dentro do corpo de uma baleia morta, rebocada por um barco de pesca; na entrega, o cadáver explodiu e espalhou carne e garrafas por meia milha.
2. Carroça e espada - atravessei o meio de um campo de batalha com uma carroça de arte roubada, cantando canções marítimas para confundir os combatentes.
3. O recruta - me alistei na marinha de outra nação só para contrabandear joias até um porto distante; cheguei a uma patente baixa antes de sumir.
4. Rio de sombras - meu barco escorregou pelo véu para o Reino das Sombras por algumas horas; lá vendi artefatos roubados de draconatos antes de voltar.
5. Coração frio - transportei uma família fugindo da guerra; o bebê começou a chorar num posto de controle e eu dei todo meu ouro aos guardas para passar. A família nunca soube.
6. Jogando dos dois lados - contrabandeei caixotes de virotes e feixes de flechas para lados opostos da mesma guerra ao mesmo tempo; os compradores chegaram quase juntos e não descobriram o truque.

CARACTERISTICAS SUGERIDAS
Contrabandistas valorizam a sobrevivência e, depois, o lucro. Podem integrar uma organização grande ou tocar o próprio barco pequeno. Vivem as mentiras que contam e têm memória natural para todas as falsidades que já disseram.

PERSONALIDADE
Traços (d8)
1. Amo estar na água, mas odeio pescar.
2. Penso em tudo em termos de valor monetário.
3. Nunca paro de sorrir.
4. Nada me abala; tenho uma mentira para cada ocasião.
5. Amo ouro, mas não engano um amigo.
6. Gosto de fazer o que os outros acham impossível.
7. Fico nostálgico quando vejo o sol nascer sobre o mar.
8. Não sou um criminoso comum; sou um estrategista.

Ideais (d6)
1. Riqueza (Qualquer) - montes de moedas num cofre seguro é tudo o que sonho.
2. Código dos contrabandistas (Leal) - sigo as regras não escritas: não enganar os pares nem ferir inocentes.
3. Por uma moeda (Mau) - faço quase qualquer coisa pelo lucro.
4. Paz e prosperidade (Bom) - contrabandeio só para alcançar um objetivo maior que beneficia minha comunidade.
5. Pessoas (Qualquer) - apesar de todas as mentiras, dou muito valor à amizade.
6. Ousadia (Qualquer) - sou mais feliz arriscando tudo.

Vínculos (d6)
1. Roubaram meu barco, e queimo de vontade de recuperá-lo.
2. Pretendo liderar a rede de contrabandistas a que pertenço.
3. Devo um favor que não se paga em ouro.
4. Depois de um último serviço, largo o ramo.
5. Outro contrabandista me enganou e levou algo precioso; vou achar o ladrão.
6. Dou a maior parte do lucro a uma causa beneficente e não gosto de falar disso.

Fraquezas (d6)
1. Minto por reflexo, às vezes sem perceber.
2. Costumo medir meus relacionamentos em lucro e prejuízo.
3. Acredito que todo mundo tem um preço e desconfio de quem se diz virtuoso.
4. Custa-me confiar na palavra dos outros.
5. Pouca gente conhece quem eu realmente sou.
6. Por trás do charme, não sinto nada pelos outros e não sei o que é amizade.

LACOS COM SALTMARSH
É segredo de polichinelo, ao menos entre os antigos da cidade, que Gellan Primewater comanda a maior operação de contrabando desta parte da costa. Você tem contatos com ele e com sua organização e consegue pedir audiência quando precisa.""",
    },
    {
        "title": "Acólito (Acolyte)",
        "page": "p. 29-30",
        "notes": """ADAPTACAO PARA SALTMARSH
Um personagem com este background pode ser seguidor de Procan ou missionário de outro deus enviado para fundar um templo na cidade. Saltmarsh nunca foi um lugar muito religioso, mas o crescimento torna a cidade um alvo ideal para expansão.

VARIANTES
Acólito de Procan: se você segue Procan, a característica Abrigo dos Fiéis vale para o templo de Procan em Saltmarsh. Wellgar Brinehanded é seu amigo e mentor e espera que você represente o templo em tudo o que fizer.
Missionário: se venera outra divindade, você possui um pequeno prédio em Saltmarsh e recebeu dos anciãos da sua fé a missão de estabelecer um santuário. Mora ali, com uma equipe de 1d4 locais já recrutados. Abrigo dos Fiéis vale para um templo em Seaton, a capital provincial a leste de Saltmarsh.""",
    },
    {
        "title": "Charlatão (Charlatan)",
        "page": "p. 29",
        "notes": """ADAPTACAO PARA SALTMARSH
Conforme Saltmarsh prospera, vira lugar mais atraente para trapaceiros como você. Para fazer negócio na cidade, vai cruzar com Winston, o dono da loja que leva o nome dele. O mercador halfling está sempre atrás de novidades para oferecer, conhece bem o povo local e dá conselhos sobre como andar na linha entre lucrar e enfurecer os moradores.""",
    },
    {
        "title": "Criminoso (Criminal)",
        "page": "p. 29",
        "notes": """ADAPTACAO PARA SALTMARSH
Saltmarsh pode ser uma cidade sonolenta, mas muita gente a vê como o jeito ideal de entrar em Keoland sem chamar atenção. Como criminoso aqui, você provavelmente se envolve com contrabando e já trabalhou com Kreb Shenker no Empty Net. Ele contrata tripulações para fazer as coletas na costa em nome dos chefões do contrabando local.""",
    },
    {
        "title": "Artista (Entertainer)",
        "page": "p. 29",
        "notes": """ADAPTACAO PARA SALTMARSH
Bardos e artistas nunca faltam em Saltmarsh. Você usa a característica Em Demanda Popular para arrumar trabalho no Wicker Goat ou no Snapping Line. O Wicker Goat é o ponto da guarda da cidade e dos anões da mina; o Snapping Line é frequentado por pescadores, marinheiros e trabalhadores do porto. Escolha uma das tavernas como seu palco preferido: a equipe, o dono e os fregueses tratam você como amigo.""",
    },
    {
        "title": "Herói popular (Folk Hero)",
        "page": "p. 30",
        "notes": """ADAPTACAO PARA SALTMARSH
Saltmarsh sempre contou com o próprio povo para enfrentar ameaças à vila; só recentemente o rei passou a olhar a região com atenção. Você é querido pelos marinheiros e pescadores locais pelos seus feitos, embora os recém-chegados (guarda da cidade e anões da mina) saibam pouco sobre você.

EVENTO DEFINIDOR EM SALTMARSH (d4, no lugar da tabela do Livro do Jogador)
1. Entrei escondido num navio de razia dos Príncipes do Mar e libertei pescadores capturados destinados à escravidão. Anders Solmor, figura importante da cidade, é meu amigo desde então.
2. Um acidente quase provocou um incêndio que teria destruído os cais, não fosse a minha ação. Ainda tenho cicatrizes e ainda não paguei uma refeição na cidade. Eda Oweland, dona de vários barcos de pesca, deu uma festa em minha homenagem.
3. Quando goblins saíram do Bosque Pavoroso para atacar a região, distraí-los o bastante para a milícia armar uma emboscada e expulsá-los. O capitão da guarda, Eliander Fireborn, me deu uma patente de oficial da vigilância.
4. Uma tripulação pirata invadiu os armazéns do cais numa noite. Dei o alarme e liderei a defesa. Gellan Primewater, mercador importante da cidade, me deve um grande favor por salvar o negócio dele.""",
    },
    {
        "title": "Artesão de guilda (Guild Artisan)",
        "page": "p. 30-31",
        "notes": """ADAPTACAO PARA SALTMARSH
Pelo tamanho e pelo foco na pesca, Saltmarsh nunca teve muitos artesãos. Com este background, escolha uma das opções abaixo.

OPCOES
Guilda dos marinheiros: você trabalha com a guilda fornecendo cordas, velas, ferramentas e outros produtos aos navegantes. Tem uma oficina anexa ao salão da guilda e pode receber apoio de guildas semelhantes em portos do mundo inteiro. Fez muitos negócios com a família de Eda Oweland e está em bons termos com ela.
Artesãos anões: você chegou à cidade junto com um empreendimento mercantil ligado ao clã Copperlocks. Hoje os anões dependem da sua guilda para abastecer o trabalho da mina. É amigo de vários mineradores, tem acesso ao canteiro e boa relação com a líder do clã, Manistrad.""",
    },
    {
        "title": "Eremita (Hermit)",
        "page": "p. 31",
        "notes": """ADAPTACAO PARA SALTMARSH
As terras selvagens ao redor de Saltmarsh parecem ideais para paz e silêncio, mas os monstros da região tornam o isolamento perigoso. Role 1d4 ou escolha o segredo que o fez voltar à civilização:
1. Vi um encontro clandestino fora da cidade: um sujeito rico chamado Skerrin conversava sobre trazer escravos para Saltmarsh. Suspeito de problema e vim investigar.
2. O fantasma angustiado de um elfo assombra meus sonhos, insistindo que eu derrube as pedras eretas perto de Saltmarsh. Ele diz que há magia sombria por trás da fartura de peixes da região.
3. Sou assombrado por visões de uma onda gigante trazendo um enxame de tubarões que arrasa tudo. Talvez alguém na cidade possa ajudar.
4. As terras ao redor são perigosas demais para ficar sozinho. Os homens-lagarto do pântano eram meus amigos, mas desapareceram há pouco tempo, e vim para Saltmarsh por necessidade.""",
    },
    {
        "title": "Nobre (Noble)",
        "page": "p. 32",
        "notes": """ADAPTACAO PARA SALTMARSH
O povo de Saltmarsh não liga para nobres e títulos. O rei governa no papel, mas o sul há muito tempo é deixado por conta própria. Você é um nobre local que partiu para a aventura, ou veio de fora em busca de fama e fortuna? De todo modo, a característica Posição de Privilégio permite pedir audiência a qualquer autoridade da cidade, inclusive membros do conselho, que costumam levar 1d6 + 1 dias para atender.

COMO VOCE CHEGOU (d6)
1-2. O próprio rei Skotti enviou você, e deve manter seus laços com a coroa em segredo para enxergar a região com clareza. Se o povo souber que representa o rei, todos vão esconder justamente os problemas que você veio descobrir. Acima de tudo, o rei teme um grupo secreto chamado Irmandade Escarlate: descubra o que eles tramam aqui, se puder.
3-4. Sua família tem um pequeno solar nos arredores. Seus irmãos herdam as terras e sobram poucas perspectivas para você. Com algumas aventuras bem-sucedidas, talvez alcance fama em Saltmarsh.
5-6. Sua família perdeu as posses quando os inimigos de Keoland empurraram as fronteiras para trás. Como compensação, a coroa lhe deu uma carta de fundação de um novo baronato. O problema é que a terra cedida foi engolida pelo Bosque Afogado.""",
    },
    {
        "title": "Forasteiro (Outlander)",
        "page": "p. 32",
        "notes": """ADAPTACAO PARA SALTMARSH
Forasteiros são comuns em portos como Saltmarsh: até um porto pequeno atrai gente do mundo inteiro, ainda que o caminho até aqui varie muito. Role 1d6 ou escolha:
1-2. Passei anos naufragado numa ilha deserta, até um navio a caminho de Saltmarsh me recolher. Fiquei preso lá depois que piratas atacaram o navio em que eu estava e mataram todos os outros; sobrevivi saltando ao mar e nadando por horas.
3-4. Meu povo viveu por anos numa vila isolada nos Pântanos Hool. No ano passado, homens-lagarto atacaram meu lar. Escapei na confusão, me perdi e acabei aqui; se alguém quiser bater nesses assassinos escamosos, estou pronto.
5-6. Eu era de uma tribo distante quando navios de velas vermelhas apareceram. Os marinheiros foram amistosos, dividiram comida e bebida, e acordei horas depois no porão de um navio negreiro dos Príncipes do Mar, drogado. Um navio keolandês interceptou o barco e me salvou: devo a vida a Eliander Fireborn e aos fuzileiros Tom e Will Stoutly, que atenderam o aviso e mandaram o esquadrão.""",
    },
    {
        "title": "Sábio (Sage)",
        "page": "p. 32-33",
        "notes": """ADAPTACAO PARA SALTMARSH
Saltmarsh não é centro de estudo, mas a falta de investigação sobre os arredores faz dela um lugar ideal para pesquisar. O mistério da Torre de Zenopus também atrai acadêmicos.

OPCOES
Pesquisador histórico: o zelador do cemitério, Krag, e o capitão da guarda, Eliander, são especialistas em história local. Você chegou à cidade para pesquisar e fez amizade com eles: Eliander dá acesso à biblioteca pessoal e usa o conhecimento de idiomas para traduzir documentos, enquanto Krag ajuda a catalogar o acervo.
Buscador arcano: o mago Keledek contratou você para projetos: organizar livros antigos, identificar poções e verificar receitas alquímicas. Não era um mestre gentil, mas pagava bem. Ele já o dispensou; sempre foi frio, mas tinha negócios com o carismático mercador Gellan Primewater. Você jantou algumas vezes na mansão de Gellan, que às vezes pede ajuda para identificar bugigangas que as tripulações trazem do mar.""",
    },
    {
        "title": "Marinheiro (Sailor)",
        "page": "p. 33",
        "notes": """ADAPTACAO PARA SALTMARSH
Incontáveis marinheiros já andaram pelas ruas de Saltmarsh. Ao escolher este background, decida se você é local, que abraçou a vida no mar, ou estrangeiro chegado de um porto distante.

VARIANTES
Cão do mar local: como marinheiro nascido na cidade, você conhece muita gente do cais. Tem amigos na família Oweland, que conseguem acesso a Eda, líder local, quando preciso. Também tem amigos entre as tripulações e conhece o melhor e o pior dos negócios que as atendem.
Viajante de longe: você é novo na cidade e desconhecido da maioria, mas conhece os costumes do mar e se mistura no cais com facilidade. Convive com tripulações estrangeiras, troca notícias e faz amizades rápidas. Algumas delas têm contato com contrabandistas locais, e você ouviu falar de cavernas marinhas escondidas perto da cidade onde o mago Keledek negocia itens arcanos.""",
    },
    {
        "title": "Soldado (Soldier)",
        "page": "p. 35",
        "notes": """ADAPTACAO PARA SALTMARSH
Muitos soldados reformados do exército keolandês moram no sul, e você é mais um. Talvez tenha servido um tempo na guarda da cidade. De qualquer forma, tem vários amigos nas fileiras: o capitão da guarda, Eliander Fireborn, é simpático a veteranos e arranja tempo para você quando a necessidade é urgente. Se quiser, também possui um pequeno lote de terra e uma fazenda nos arredores da cidade.""",
    },
    {
        "title": "Gatuno (Urchin)",
        "page": "p. 35",
        "notes": """ADAPTACAO PARA SALTMARSH
Ainda jovem você perdeu um ou os dois pais numa tragédia no mar e cresceu contando com a bondade dos outros. Mais importante: os anos na rua deram a você a habilidade de se esgueirar sem ser notado, ouvindo fofocas e presenciando cenas que os outros preferiam manter em segredo. Escolha um membro do conselho de Saltmarsh: o mestre vai revelar um segredo sobre essa pessoa ou deixar você criar o detalhe de um favor que fez e deixou a pessoa em dívida (por exemplo, você ouviu ladrões planejando roubar Gellan Primewater).""",
    },
]

ITEMS = [
    {
        "title": "Amuleto de Comando de Plantas (Charm of Plant Command)",
        "page": "p. 229",
        "notes": """Tipo: item maravilhoso, raro (requer sintonia)
Aventura: O Destino de Tammeraut

Um amuleto do tamanho de um punho, feito de um feixe de caules secos enrolados em fio de prata. Preso a uma tira de couro, costuma ser usado no pescoço ou no cinto.

O amuleto tem 3 cargas. Enquanto o carrega, você pode gastar 1 carga com uma ação para conjurar falar com plantas. Durante a magia, também tem vantagem em testes de Carisma para influenciar o comportamento, o humor e a atitude de plantas. O amuleto recupera todas as cargas ao amanhecer.""",
    },
    {
        "title": "Pedra da Sorte Amaldiçoada (Cursed Luckstone)",
        "page": "p. 229",
        "notes": """Tipo: item maravilhoso, incomum (requer sintonia)
Aventura: O Segredo Sinistro de Saltmarsh

Uma pedra de rio plana, cinza e preta, gravada com um símbolo arcano desconhecido e fria ao toque. Enquanto a carrega, você pode ganhar vantagem em um teste de atributo à sua escolha. A pedra não pode ser usada assim de novo até o próximo amanhecer.

MALDICAO
O item é amaldiçoado. Sintonizar-se a ele amaldiçoa você até que seja alvo de remover maldição ou magia semelhante. Enquanto estiver amaldiçoado, não consegue se livrar da pedra: ela volta imediatamente para o seu bolso ou mochila. Depois de usar a magia da pedra, seus próximos dois testes de atributo são feitos com desvantagem.""",
    },
    {
        "title": "Elmo de Ação Submarina (Helm of Underwater Action)",
        "page": "p. 229",
        "notes": """Tipo: item maravilhoso, incomum (requer sintonia)
Aventuras: Perigo em Dunwater; O Destino de Tammeraut

Enquanto usar este elmo de latão, você pode respirar debaixo d'água, ganha visão no escuro com alcance de 18 metros e ganha deslocamento de natação de 9 metros.""",
    },
    {
        "title": "Cachimbo da Lembrança (Pipe of Remembrance)",
        "page": "p. 229",
        "notes": """Tipo: item maravilhoso, comum
Aventura: O Segredo Sinistro de Saltmarsh

Este cachimbo longo e delicado de madeira tem um fornilho de pedra de rio polida. Quando aceso, a fumaça exalada não se dissipa: fica ao redor de quem o usa. Depois de 10 minutos, a fumaça forma figuras em movimento que reencenam os feitos mais impressionantes e heroicos do portador por 5 minutos. Terminada a apresentação, a fumaça se dissipa. O cachimbo não pode ser usado assim de novo até o próximo amanhecer.""",
    },
    {
        "title": "Cápsula de Pressão (Pressure Capsule)",
        "page": "p. 229",
        "notes": """Tipo: item maravilhoso, comum
Aventura: O Destino de Tammeraut

Uma cápsula pequena feita de cera de abelha misturada com areia e plantas aquáticas encantadas. Quem a consome ignora os efeitos de nadar em profundidades maiores que 30 metros (veja "Ambientes Incomuns" no capítulo 5 do Guia do Mestre).""",
    },
    {
        "title": "Estatueta de Adoração Sekolahiana (Sekolahian Worshiping Statuette)",
        "page": "p. 229",
        "notes": """Tipo: item maravilhoso, comum
Aventura: O Inimigo Final

Esculpida com perícia em arenito, esta estatueta de 30 cm mostra um tubarão se contorcendo na água com a boca aberta. Se qualquer animal marinho Miúdo chegar a 2,5 cm da boca da estatueta, o tubarão ganha vida por um instante e causa 1 de dano perfurante a ele. O tubarão não causa dano assim mais de uma vez por hora.""",
    },
]

NPCS = [
    {
        "title": "Eda Oweland",
        "page": "p. 7-8",
        "notes": """PAPEL
Conselheira mais antiga do conselho de Saltmarsh, dona de três grandes barcos de pesca. Lidera a facção dos tradicionalistas.
Ficha: nobre humano, caótica e boa.

HISTORIA
Viveu em Saltmarsh a vida inteira e já foi eleita três vezes para o conselho. Mulher rude e pragmática, cabelo grisalho cortado curto, rosto marcado por uma vida ao ar livre. Quer expandir a pesca da cidade e mira um trecho selvagem da costa onde espera construir um novo cais. Desconfia do empreendimento de mineração dos anões e duvida que dê em algo.

PERSONALIDADE
Traços: pragmática e direta; pragueja como um marinheiro quando está frustrada ou com raiva, e o povo que a apoia admira que ela brigue por eles. Apesar do temperamento, respeita quem mantém a calma; quem a enfrenta ganha seu respeito, quem tenta bajulá-la ganha seu desprezo.
Ideal: se alguém na cidade precisa de ajuda, Eda é a primeira a se oferecer. Acredita que a comunidade une as pessoas e permite atravessar a pior tempestade.
Vínculo: Saltmarsh é a casa dela; protegeria a cidade até o último suspiro e quer que o povo prospere.
Fraqueza: desconfia de forasteiros e confia rápido demais em quem é familiar.

NOTAS
- Encontrada na Casa Oweland (local 19) e nas sessões do conselho.
- A família Oweland tem a liderança informal da pesca e criou a capital dos pescadores; a mansão tem túneis escondidos de um passado contrabandista.
- Ganchos: expansão da pesca e do cais; desconfiança da mina; eventos tradicionalistas (1d20 na tabela d20 do livro, p. 8).""",
    },
    {
        "title": "Gellan Primewater",
        "page": "p. 8",
        "notes": """PAPEL
Conselheiro, o homem mais rico de Saltmarsh, chefe do maior cartel de contrabando da costa. Fação: tradicionalistas.
Ficha: nobre humano, neutro e mau.

HISTORIA
Cavalheiro idoso, elegante e de fala fácil, barba bem aparada e guarda-roupa caro. Com instinto para negócios, colocou a família como a principal casa mercantil da cidade, mas enfrenta um problema: fez fortuna contrabandeando, usando exportações de tecido e madeira como fachada. Quando Saltmarsh era um fim de mundo, operava sem problemas; agora que a cidade atrai atenção, o negócio ficou mais difícil e menos lucrativo. Cultivou contatos com os Príncipes do Mar e move mercadorias ilícitas, inclusive escravos, entre o reino deles e Keoland, mantendo isso em segredo: qualquer suspeita de envolvimento com escravistas acabaria com seus dias na cidade, ou com sua vida. Quer ver o cartel funcionando com o mínimo de interferência, e um assento no conselho é o lugar perfeito para isso.

PERSONALIDADE
Traços: adora representar o papel de dândi afetado; gosta de vinho bom, comida boa e da moda mais recente. É patrono das artes e gasta muito em festivais, peças e concertos.
Ideal: para Gellan, beleza e elegância são tudo; ele se diverte vendo a cidade aproveitar os eventos que patrocina.
Vínculo: valoriza a reputação acima de tudo e quer ser admirado pelo povo de Saltmarsh.
Fraqueza: a ganância colore tudo o que faz; não recusa a chance de lucrar nem quando é ilegal. Secretamente acredita que, se for pego, pode comprar seu caminho de volta com o maior e mais extravagante festival que a cidade já viu.

NOTAS
- Vive na Mansão Primewater, no cais (local 16), com entrada secreta no porão para os contrabandistas. Dá ao menos uma festa por semana.
- Trabalha com Kreb Shenker (Empty Net) na triagem de compradores e na contratação de capangas; tem negócios com Keledek.
- A Irmandade Escarlate quer provas do envolvimento dele com escravidão dos Príncipes do Mar para explodir a cidade.""",
    },
    {
        "title": "Eliander Fireborn",
        "page": "p. 9-10",
        "notes": """PAPEL
Capitão da guarda de Saltmarsh, comandante da Torre Hoolwatch. Fação: legalistas.
Ficha: gladiador humano, leal e neutro.

HISTORIA
Lutou no exército real de Keoland e ganhou nome expulsando as coisas selvagens do Bosque Pavoroso das terras povoadas. Numa batalha contra uma coruja-urso sofreu uma lesão grave na perna e hoje anda com uma perna de madeira finamente entalhada. Apesar da deficiência e da idade, continua uma figura imponente. É celebridade local pela facilidade com línguas e é chamado por todas as organizações da cidade para traduzir: lê e escreve Comum, Anão, Gnômico, Élfico e Halfling, e fala e entende Orc e Dracônico. Numa crise, pode colocar o bem da coroa acima do governo local: tem uma carta real que lhe permite assumir autoridade sobre a guarda em emergências, mas reluta em usá-la, porque o povo pode se revoltar.

PERSONALIDADE
Traços: a cautela guia cada pensamento e cada ação. Vê Saltmarsh à beira de um crescimento enorme e enxerga a influência dos Príncipes do Mar atrás de cada desgraça. Gosta de dizer que devagar e sempre se chega lá.
Ideal: é servo fiel da coroa; a lei deve ser obedecida, e serviço leal e disciplina de ferro são o caminho mais seguro para a paz e a ordem.
Vínculo: uma vez dada a palavra, Eliander a mantém até a morte. Honra é a vida dele, e traição desperta sua ira.
Fraqueza: teimoso ao extremo; quando decide acreditar em algo ou seguir um caminho, pouca coisa o demove.

NOTAS
- Mora na casa dele à beira-mar (local 4), com a maior biblioteca da cidade, e passa a maior parte do tempo na Torre Hoolwatch (local 12), onde afixa trabalhos no quadro da entrada.
- Amigo de Krag, que o ajuda a organizar e traduzir a biblioteca; amigo de Ingo the Drover; confia a vida ao carcereiro Kraddok.
- Na ficha já existe uma cópia em PCs: usar como NPC de mesa se o grupo não tiver um capitão próprio.""",
    },
    {
        "title": "Manistrad Copperlocks",
        "page": "p. 9-10",
        "notes": """PAPEL
Conselheira, líder da nova operação de mineração anã. Fação: legalistas.
Ficha: veterana anã, leal e neutra.

HISTORIA
Mulher anã de vontade de ferro, comanda a mineração a partir de um pequeno escritório na saída da cidade. Líder competente e mineradora experiente, com fama de resolver trabalhos impossíveis. Está convencida de que as veias de prata nos penhascos perto de Saltmarsh indicam pedras mais valiosas no fundo da rocha. Já foi uma guerreira temível e não hesita em dar alguns golpes bem colocados para garantir que suas ordens sejam cumpridas. Ocupa um lugar estranho no conselho: foi colocada ali por decreto real, porque os mineradores precisavam de voz política. Uma figura mais diplomática teria suavizado a tensão, mas Manistrad tem pouca paciência e vê o resto do conselho, exceto Eliander, como caipiras.

PERSONALIDADE
Traços: mulher de poucas palavras; curta e rápida, mas dá a cada um que comparece ao conselho um julgamento justo. Não é boba.
Ideal: curiosidade e trabalho duro marcam tudo o que faz; quando se interessa por um assunto, não para até dominá-lo, e obstáculos não a atrasam.
Vínculo: intensamente leal ao seu povo e à operação de mineração que o clã quer estabelecer aqui; ameaças ao sustento dos anões despertam sua ira.
Fraqueza: pouca paciência; tende a empurrar por resultados rápidos em vez de uma abordagem mais ponderada.

NOTAS
- Mora na sede da companhia de mineração (local 5) quando precisa tratar de negócios na cidade; é encontrada no Wicker Goat (local 3) quando não está na mina.
- Ganchos: tarefas da mina (1d6 na tabela do local 3): dutos atacados por duergar, escolta de suprimentos, túnel com trogloditas, mineradores desaparecidos, ladrão de equipamento, mortos-vivos na mina.""",
    },
    {
        "title": "Anders Solmor",
        "page": "p. 10-11",
        "notes": """PAPEL
Conselheiro mais jovem da história de Saltmarsh, herdeiro da frota de pesca Solmor. Sem saber, é o instrumento da Irmandade Escarlate.
Ficha: nobre humano, leal e bom.

HISTORIA
Herdou recentemente a frota de barcos de pesca da família depois da morte prematura da mãe, Petra. É a pessoa mais jovem já eleita para o conselho. Impulsivo e inexperiente, é um homem franzino, de traços afiados e sorriso aberto. As incursões recentes no comércio o tornaram celebridade local: como tem frota de pesca e navios mercantes, vende o pescado a preço muito competitivo e paga melhor aos pescadores da cidade. Todos os envolvidos na pesca o apoiam, e sua energia o tornou uma espécie de herói popular no cais. Em compensação, sua oposição aberta ao contrabando e o ódio à escravidão dos Príncipes do Mar o tornam um espinho no lado dos contrabandistas. Sem que ele saiba, o mordomo Skerrin Wavechaser é agente da Irmandade Escarlate: articulou a morte da mãe dele e colocou vários agentes em postos-chave da frota Solmor.

PERSONALIDADE
Traços: solar e otimista; vê potencial de lucro e oportunidade em qualquer desafio, mas é jovem demais para temperar as visões com uma avaliação realista dos riscos.
Ideal: acredita que a liberdade é a raiz da felicidade; paga bem aos empregados e quer ver Saltmarsh virar uma cidade próspera. Acima de tudo, odeia os Príncipes do Mar e quer ver o reino deles e o comércio de escravos varridos da face da terra.
Vínculo: a mãe, Petra, era o centro da vida dele, e o senso de responsabilidade vem do exemplo dela; toda decisão importante é guiada pelo desejo de estar à altura. Se Skerrin for implicado no assassinato dela, o domínio que tem sobre Anders se desfaz.
Fraqueza: ingênuo, por juventude e criação protegida; dependia da experiência da mãe em quase tudo, o que abriu espaço para Skerrin ganhar sua confiança.

NOTAS
- Mora na Casa Solmor (local 20), cercada por uma dúzia de guardas e quatro veteranos comandados por Skerrin — todos leais à Irmandade, não aos Solmor.
- A Irmandade o usa para desestabilizar a região; o plano final é matá-lo e colocar Skerrin no lugar.
- Gancho: provas sobre a morte de Petra e sobre a infiltração da Irmandade viram a mesa.""",
    },
    {
        "title": "Skerrin Wavechaser",
        "page": "p. 11",
        "notes": """PAPEL
Mordomo de Anders Solmor e chefe secreto da Irmandade Escarlate em Saltmarsh.
Ficha: assassino humano, leal e mau.

HISTORIA
Alto, magro, bronzeado, cabelo curto prateado; fala em frases precisas e medidas, de quem tem olho para detalhe. Dispassional, assume postura protetora em relação a Anders. Para os observadores, não passa de um mordomo fiel e de confiança. Foi famoso pela paciência nos tempos de assassino da Irmandade: uma vez se escondeu no sótão acima do quarto de um nobre e esperou em transe três dias e três noites até o alvo se posicionar sob uma fresta no teto; deixou cair uma única gota de veneno no crânio careca do nobre e esperou mais um dia inteiro pelo contato. Articulou a morte de Petra Solmor e infiltrou agentes na frota da família; descobriu até túneis da Casa Oweland que nem a família conhece.

PERSONALIDADE
Traços: literalmente duas personalidades. Parece uma figura paterna e preocupada, um criado leal que se aflige pelo jovem senhor; com alguns instantes de concentração, vira um assassino frio e paciente.
Ideal: como servo de Anders, acredita que cabe aos experientes aconselhar os jovens; como assassino, sustenta que os fortes só florescem eliminando os fracos.
Vínculo: alterna entre Anders e a Irmandade Escarlate, vendo os dois como as melhores apostas para trazer ordem e segurança ao mundo.
Fraqueza: arrogância. Acredita de verdade que, se quisesse, mataria todas as pessoas importantes da cidade numa única noite e entregaria o lugar à Irmandade — e às vezes é tentado a provar.

NOTAS
- Vive na Casa Solmor (local 20). Queima os relatórios que recebe depois de ler (memória eidética), mas às vezes deixa restos de papel semiqueimado no lixo.
- Sabe da Casa Oweland mais do que a própria família.
- Xolec, o vampiro preso em Crabber's Cove (local 24), conhece toda a operação dele e negocia a informação por liberdade.""",
    },
    {
        "title": "Kraddok Stonehorn",
        "page": "p. 14",
        "notes": """PAPEL
Carcereiro do quartel-prisão de Saltmarsh.
Ficha: gladiador humano, leal e bom.

HISTORIA
Velho camarada de Eliander. Rigoroso com as regras, e Eliander confia nele com a própria vida. Toma conta das celas: uma grande câmara no subsolo para bêbados e pescadores brigões, e uma passagem lateral com seis celas individuais — uma delas protegida contra teleporte e adivinhação, usada para conjuradores e para reuniões secretas do capitão.

NOTAS
- Quartel e prisão (local 2), no alto de uma colina. Guarda 2d4 guardas liderados por um veterano.
- Presos com penas de até um ano ficam aqui; penas maiores vão para a prisão de Seaton.""",
    },
    {
        "title": "Lankus Kurrid",
        "page": "p. 14",
        "notes": """PAPEL
Dono do Wicker Goat, a taverna mais antiga da cidade.
Ficha: guarda humano, neutro e bom.

HISTORIA
Oficial aposentado do exército keolandês. Atende os mineradores anões e a guarda da cidade. O prédio de dois andares tem quartos para alugar no andar de cima, o suficiente para o fluxo lento de viajantes que passam por Saltmarsh a caminho de outro lugar.

NOTAS
- Local 3. É onde Manistrad Copperlocks pode ser encontrada quando não está na mina.
- Ponto de partida para tarefas da mina (tabela 1d6 do local).""",
    },
    {
        "title": "Keledek the Unspoken",
        "page": "p. 14",
        "notes": """PAPEL
O sábio e mago residente de Saltmarsh; contato de Gellan Primewater.
Ficha: mago humano, leal e mau.

HISTORIA
Pele escura, cabeça raspada, turbante de seda vermelha e quase 2,10 m de altura — figura inconfundível. Chegou anos atrás vindo de Ket, reino distante visto com desprezo, desconfiança e medo pelos locais. Dizem na cidade que falar o nome dele em voz alta permite que ele escute a conversa por um tempo; na verdade, ele usa o familiar, um imp chamado Zivmal, para espionar o povo. É próximo de Gellan Primewater e usa a magia para ajudar a gangue de contrabandistas baseada na Torre de Zenopus, em troca de componentes raros e itens mágicos.

NOTAS
- Torre de Keledek (local 6), de três andares.
- Ganchos: a Irmandade Escarlate o chantageia (evento 11-12) e o usa como agente; a gangue da Torre de Zenopus aparece em O Segredo Sinistro de Saltmarsh.""",
    },
    {
        "title": "Capitã Xendros",
        "page": "p. 14",
        "notes": """PAPEL
Chefe da delegação dos Intendentes Fiéis de Iuz, compradores de peixe em grande escala. Também vende e intermedeia itens mágicos.
Ficha: clériga tiefling, caótica e má.

HISTORIA
Lidera uma delegação comercial que veio a Saltmarsh adquirir grandes quantidades de peixe salgado e conservado em nome de Iuz, cambion poderoso e semideus que governa boa parte do norte distante. O reino de Iuz não produz comida suficiente e depende de importação; Saltmarsh é um dos fornecedores principais. Os lacaios de Iuz raramente entram em conflito direto com Keoland, e a guerra em curso com os rivais torna a nação um parceiro aceitável aos olhos do rei. Os emissários pagam em dia e compram cargas inteiras de uma vez, então ninguém investiga de perto a voz sepulcral da capitã nem o gosto dela por joias de ouro gravadas com desenhos sinistros.

NOTAS
- Posto dos Intendentes Fiéis (local 7).
- Vende itens mágicos: o livro traz a tabela de compra e venda (p. 20) e ela pode conseguir qualquer coisa, abaixo de artefato, com tempo para mandar recado a Iuz.
- Contrata aventureiros atrás de um aparato de Kwalish; se a oferta for recusada, agentes de Iuz convocam assassinos demoníacos para tomar o aparelho.""",
    },
    {
        "title": "Kreb Shenker",
        "page": "p. 14-15",
        "notes": """PAPEL
Dono do Empty Net, taverna de contrabandistas, mercenários e piratas. Recrutador de Gellan.
Ficha: capanga humano, neutro e mau.

HISTORIA
Aceita moeda de qualquer um e não faz perguntas. Quem causa problema é jogado porta afora, por cima do corrimão, no porto fétido. Trabalha com Gellan Primewater triando compradores e vendedores de mercadoria contrabandeada, e recruta capangas e marinheiros locais para os negócios de Gellan, preferindo os que pensam como comerciantes e causam menos problema.

NOTAS
- Empty Net (local 8), taverna parcialmente sobre palafitas na água do porto.
- Melhor lugar para carousing e uma noite de bebedeira e briga; a guarda só aparece se for chamada.""",
    },
    {
        "title": "Kiorna Kester",
        "page": "p. 16",
        "notes": """PAPEL
Dona da curtume Kester's Leather Goods.
Ficha: plebeia humana, leal e neutra.

HISTORIA
Produz couro liso e colorido para todo tipo de uso e vende tanto os couros curtidos quanto os itens que fabrica. Interessa-se vivamente por couros de criaturas exóticas e paga em ouro 100 vezes o ND da criatura pela pele intacta de qualquer besta ou monstruosidade de ND 3 ou maior. Colher a pele exige carcaça intacta, uma hora de trabalho e um teste de Destreza (Prestidigitação) ou Sabedoria (Sobrevivência) CD 15; numa falha, a pele não serve para os fins dela, mas ainda pode ser vendida por menos.

NOTAS
- Local 11. Gancho de caça e de comércio: destino natural para as peles que o grupo trouxer.""",
    },
    {
        "title": "Hanna Rist",
        "page": "p. 16-17",
        "notes": """PAPEL
Dona do The Snapping Line, taverna e estalagem frequentada por pescadores e marinheiros.
Ficha: plebeia humana, neutra e boa.

HISTORIA
Mulher jovem, vem de uma família de famosos pescadores de lagosta. A família também produz um destilado de carne de lagosta com batata chamado claw wine, que é, no mínimo, um gosto adquirido. Hanna emprega vários ex-estivadores para manter a paz no bar. O prédio foi construído com as tábuas e cascos de meia dúzia de barcos de pesca desativados: o cheiro de peixe nunca saiu das paredes e gruda na bagagem de quem passa a noite.

NOTAS
- Local 13. Ponto de encontro de marinheiros e pescadores para trocar histórias.
- Palco preferido se o artista escolher esta taverna na adaptação do background Entertainer.""",
    },
    {
        "title": "Feliza",
        "page": "p. 16-17",
        "notes": """PAPEL
Cozinheira da Mansão Primewater.
Ficha: plebeia gnoma (sem bloco no livro).

HISTORIA
Jovem gnoma responsável pela cozinha de Gellan, que dá ao menos um banquete extravagante por semana, com comida e bebida trazidas de portos distantes.

NOTAS
- Local 16. Contrata aventureiros para buscar ervas raras, carnes e ingredientes para os pratos dela.""",
    },
    {
        "title": "Mafera e Jasker",
        "page": "p. 16",
        "notes": """PAPEL
Mestra ferreira e seu melhor oficial, na forja The Dwarven Anvil.
Ficha: plebeus humanos, leais e bons.

HISTORIA
A forja tem uma única bigorna, de origem anã inconfundível, e uma fila de pedidos de dez milhas. Os ferreiros humanos fazem anzóis, pregos, arpões, facas, pesos de pesca e muito mais o dia inteiro. Mafera é a mestra, mulher idosa de pele escura; Jasker é o filho e o melhor oficial dela. Há um pequeno santuário de Moradin sob o beiral, um tanto negligenciado.

NOTAS
- Local 17. Gancho: alguns anões da mineração querem saber como um humano ficou com ferramentas anãs tão boas; alguns suspeitam de traição e podem contratar o grupo para roubar o que "por direito" pertence aos anões.""",
    },
    {
        "title": "Ingo the Drover (General Illinar V)",
        "page": "p. 17",
        "notes": """PAPEL
Fornecedor de guardas, fuzileiros e músculo para travessias difíceis — e general desgraçado disfarçado.
Ficha: gladiador humano, leal e neutro.

HISTORIA
General Illinar V, do Grande Reino, caiu em desgraça e vive em Saltmarsh tentando ficar um passo à frente dos assassinos do Overking depois de apoiar uma tentativa fracassada de usurpar o trono. Usa o nome Ingo the Drover e constrói aos poucos a reputação de boa fonte de guardas, fuzileiros e capangas para navegar em águas perigosas. Sua única ligação com a vida anterior são as medalhas de campanha — lembranças das glórias passadas, ainda que descobri-las revelem o passado. Mantém um guardião escudo em casa, último recurso escondido contra tentativas de matá-lo.

PERSONALIDADE
Tenta manter perfil baixo e evita tomar partido em conflito, mas, se o disfarce for pressionado, pode ser compelido a escolher um lado. Tem boa amizade com Eliander: os dois se encontram para beber e trocar histórias militares; Ingo mantém as histórias vagas, mas Eliander suspeita da origem dele.

NOTAS
- Casa de Ingo (local 22).
- Gancho: a Irmandade o chantageia (evento 11-12) e o transforma em agente.""",
    },
    {
        "title": "Jilar Kanklesten",
        "page": "p. 17",
        "notes": """PAPEL
Chefe da guilda dos carpinteiros.
Ficha: plebeia gnoma, neutra.

HISTORIA
Gnoma esnobe, comanda uma guilda com muito trabalho: casas, barris de peixe, reparo de cais e mais. O prédio inteiro é uma maravilha de carpintaria feita sem um único prego. Jilar é obcecada por madeiras raras e paga bem para aventureiros fazerem expedições atrás de árvores específicas nos Pântanos Hool, no Bosque Afogado e no Bosque Pavoroso.

NOTAS
- Local 23. Tabela 1d8 de objetos encomendados: galho de árvore usada para enforcar um assassino; lascas de árvore atingida por raio; estilhaço de casca de ent dado de livre vontade; estaca usada para empalar um vampiro; gavinhas de monturo errante; tábuas de convés roubadas de navio pirata; toro tirado dos Pântanos Hool e transportado em água de pântano; madeira de naufrágio.""",
    },
    {
        "title": "Xolec",
        "page": "p. 17",
        "notes": """PAPEL
Vampiro preso sob Crabber's Cove; fonte de informação sobre a Irmandade Escarlate.
Ficha: vampiro (Manual dos Monstros).

HISTORIA
Foi enterrado numa tumba antiga e solto em Saltmarsh décadas atrás, quando o caixão lacrado foi trazido por um comerciante e aberto. Uma clériga de St. Cuthbert o enfrentou, mas não conseguiu destruí-lo: lançou sobre ele uma maldição poderosa, e Xolec só pode sair do porão se alguém de coração puro o carregar para fora. Está preso sob uma das cabanas velhas de Crabber's Cove.

NOTAS
- Local 24. Agentes da Irmandade usam a cabana acima dele para reuniões clandestinas; ele conhece toda a operação e o papel de Skerrin.
- Gancho: troca a informação pela liberdade, se confrontado por aventureiros. Melhor deixá-lo preso — a não ser que o grupo queira saber o que ele sabe.""",
    },
    {
        "title": "Wellgar Brinehanded",
        "page": "p. 18",
        "notes": """PAPEL
Sacerdote do templo de Procan.
Ficha: sacerdote humano, caótico e bom.

HISTORIA
Ex-baleeiro de uma perna só, idoso, com memória afiada para cada tempestade, navio perdido e pescaria enorme que chegou ao porto de Saltmarsh. Sabe muitas histórias fantásticas de naufrágios, fugas por sorte e capitães famosos. Assuntos em terra raramente interessam a ele; o templo e a torre do sino são atendidos por meia dúzia de noviços e leigos. Usa as bênçãos de Procan para localizar naufrágios e recuperar os restos dos marinheiros para um enterro digno, e troca magias de clérigo de até 5º nível — inclusive reviver os mortos — pela recuperação dos restos que procura.

NOTAS
- Templo de Procan (local 26). Também é o mentor de quem tem o background Acólito de Procan.
- Procan é caótico e neutro, deus do mar e do tempo, com domínio da Tempestade (texto completo na p. 19).""",
    },
    {
        "title": "Krag",
        "page": "p. 18-19",
        "notes": """PAPEL
Coveiro, historiador da cidade e conhecedor de saber local.
Ficha: plebeu meio-orc, neutro e bom.

HISTORIA
O cemitério é bem cuidado, mas muitos túmulos são apenas pedras memoriais para quem morreu no mar. Krag é o coveiro e também uma espécie de historiador e loremaster de Saltmarsh: pesquisou a fundo os moradores enterrados ali e os eventos da região. É recurso valioso para aventureiros atrás de informação, especialmente para quem o ajuda na pesquisa. Nas horas vagas ajuda a organizar e traduzir a biblioteca de Eliander, com quem é amigo próximo, e mora numa sala na casa do capitão.

NOTAS
- Cemitério (local 27) e Casa de Eliander (local 4).
- Gancho: acesso à história local, ao passado de Saltmarsh como antigo porto e aos mortos que importam para a trama.""",
    },
    {
        "title": "Winston",
        "page": "p. 18-19",
        "notes": """PAPEL
Dono da Winston's Store, mercador e ex-fora da lei.
Ficha: bandido halfling, neutro.

HISTORIA
Ladrão aposentado que conhece muito bem os Pântanos Hool. Passou anos como fora da lei escondido no pântano, até um assalto a uma caravana pagadora do exército lhe render o suficiente para abrir o negócio. A presença crescente da lei em Saltmarsh o deixa nervoso: teme que o envolvimento no assalto venha à tona. Enquanto isso, negocia com marinheiros, aventureiros e quem precisa de "mercadoria sólida a preço honesto", como ele diz. Tem alguns mapas do pântano, e quem pretende explorar a área costuma procurá-lo para orientação.

NOTAS
- Local 28. Fornecedor de equipamento geral e de mapas dos Pântanos Hool.
- Gancho: o passado criminoso dele e o medo de ser descoberto; a adaptação do background Charlatão passa por aqui.""",
    },
    {
        "title": "Ferrin Kastilar",
        "page": "p. 19",
        "notes": """PAPEL
Guardião do Bosque Marinho de Obad-Hai.
Ficha: druida halfling, neutro e bom.

HISTORIA
Indivíduo de meia-idade um tanto melancólico, cuida do santuário ao ar livre com a companhia do sapo-touro Lorys. O bosque é ponto de encontro de gaivotas, marinheiros e gente do pântano, além de mercado de informação para comerciantes e caçadores. Ferrin está sempre atento a rumores de aberrações na natureza e tem contato com os elfos do Bosque Pavoroso, que avisam quando um monstro escapa da floresta na direção de Saltmarsh.

NOTAS
- Local 29. Se chega notícia de uma aberração, ele contrata aventureiros para caçá-la e matá-la.""",
    },
]

FACTIONS = [
    {
        "title": "Facção: Tradicionalistas",
        "page": "p. 7-8",
        "notes": """RESUMO
Aliança das famílias de pescadores e comerciantes importantes da cidade com os trabalhadores que dependem dessas indústrias. Lembram os tempos terríveis das razias dos Príncipes do Mar e não querem que a ambição da coroa leve a uma guerra aberta. Os contrabandistas da região tendem a ser tradicionalistas: a maioria se passa por comerciante e usa os contatos locais para mover mercadoria sem a guarda nem os agentes reais. Contrabando sempre foi jeito fácil de ganhar dinheiro em Saltmarsh, e o povo faz vista grossa, vendo como crime sem vítima.

OBJETIVOS
Querem ver a mineração dos anões fracassar e o interesse do norte esfriar, para que a pesca siga firme e os contrabandistas sejam deixados em paz. Ressentem a intromissão de forasteiros que querem transformar Saltmarsh e tirar poder das famílias de pescadores para dar a anões e comerciantes. A lealdade ao rei vem em segundo lugar, atrás do desejo de paz e sossego.

COMPOSICAO
Liderados por Eda Oweland, com apoio de Gellan Primewater; Anders Solmor é jovem e imprevisível, mas apoiou a pauta tradicionalista na maioria das questões. No melhor, são gente comunitária que quer a cidade no jeito antigo, argumentando que ela sobreviveu um século mantendo as prioridades originais. No pior, resistem a qualquer mudança com protesto e resistência aberta.

EVENTOS (d20)
1-6. Um grupo de pescadores confronta anões e forasteiros, exigindo que saiam da cidade.
7-10. Gellan importa flores exóticas para decorar a cidade e distribui frutas tropicais de graça.
11-12. Um incêndio atinge a cidade e Eda levanta fundos para quem perdeu a casa.
13-14. Um barco de pesca desaparece com a tripulação: levavam um carregamento de pérolas negras, e Gellan quer o tesouro de volta sem queimar o disfarce.
15-16. Uma pescaria abundante vira dia de festa e reconciliação entre as facções.
17-18. Uma operação de contrabando malfeita põe gente respeitada na cadeia e quase causa motim de pescadores.
19. Uma criatura marinha horrível é avistada e trava o cais; Gellan promete uma arma mágica a quem a matar.
20. Várias tripulações somem e o povo exige que Keoland mande navios caçar os escravistas dos Príncipes do Mar.""",
    },
    {
        "title": "Facção: Legalistas",
        "page": "p. 9-10",
        "notes": """RESUMO
Forasteiros vindos do norte de Keoland, leais ao rei Kimbertos Skotti. Acham que a cidade deve virar ativo útil à coroa e valorizam o bem do reino acima do bem da região. A guarda, os anões e os fazendeiros locais são, em geral, legalistas.

OBJETIVOS
Segurança acima de tudo: manter os inimigos de Keoland longe e garantir lei e ordem. Veem o contrabando como problema central, porque enriquece os Príncipes do Mar às custas do tesouro real e dos mercadores honestos. Exercem influência pela guarda, mas dentro da legalidade. No melhor, querem Saltmarsh como entreposto comercial com padrão de vida e segurança melhores: com os Príncipes contidos e as rotas limpas, a cidade pode virar a inveja do mundo. No pior, veem o povo local como traidor aliado dos Príncipes.

COMPOSICAO
Eliander Fireborn (capitão da guarda) e Manistrad Copperlocks (mineração) os representam no conselho. Foco duplo: fazer a mina anã dar certo e apertar o cerco ao contrabando.

EVENTOS (d20)
1-6. A guarda reprime o contrabando casa por casa atrás de mercadoria ilegal.
7-10. Uma tribo de saqueadores (gnolls, orcs ou goblins) entra na área e Eliander convoca a milícia; os tradicionalistas se incomodam com as ordens dele.
11-12. Um motim liberta uma tripulação de contrabandistas das masmorras e aumenta a tensão.
13-14. Os anões fazem uma descoberta espetacular na mina e planejam expandir a presença e o cais.
15-16. Eliander e a guarda são chamados para uma ameaça do Bosque Pavoroso, deixando só um esqueleto de tropa na cidade.
17-18. Uma nova onda de imigrantes do norte chega e pode dar maioria legalista na próxima eleição do conselho.
19. Uma batalha sangrenta contra piratas deixa um esquadrão naval keolandês desfalcado; ele vem à cidade recrutar à força, e Eliander passa em segredo nomes de tradicionalistas exaltados.
20. Eliander junta provas e prende Gellan, mandando-o a Seaton para responder por contrabando. A cidade entra em convulsão.""",
    },
    {
        "title": "Facção: Irmandade Escarlate",
        "page": "p. 10-11",
        "notes": """RESUMO
Grupo secreto que diz descendender do antigo Império Suel e quer restaurar as casas nobres suloises ao poder. Seus membros se veem superiores a todos os outros povos e os únicos aptos a governar. Há décadas conspira para espalhar medo, caos e incerteza; quando a hora chegar, vai tomar as rédeas em reinos do mundo inteiro. Assassinos da Irmandade já mataram quem poderia se opor, e agentes ocuparam posições de influência em quase toda corte.

OBJETIVOS
Em Saltmarsh, apoiam o conselheiro Anders Solmor e o cartel comercial da família dele, para usá-lo e desestabilizar a região, enfraquecer a coroa e abrir caminho. Fazem os navios Solmor encontrarem mercadores que pagam acima do mercado, garantindo popularidade e dependência. Planejam cercá-lo de conselheiros e funcionários, atiçar guerra aberta entre Keoland e os Príncipes do Mar e, no meio do caos, assumir o controle. Não há lado bom: são vilões.

MEMBROS
Skerrin Wavechaser é o chefe dos agentes na cidade, disfarçado de mordomo de Anders. Infiltrou agentes-chave na frota Solmor e articulou a morte de Petra Solmor. A Irmandade também chantageia Ingo the Drover e Keledek the Unspoken para usá-los como agentes.

PLANO PASSO A PASSO
1. Achar provas do envolvimento de Gellan Primewater com os Príncipes do Mar e com escravidão.
2. Usar a acusação para atiçar a tensão entre tradicionalistas e legalistas.
3. Assassinar líderes dos dois lados e usar Anders como pacificador.
4. Assassinar Anders, culpar os Príncipes do Mar e instalar Skerrin no lugar.
5. Agitar a guerra e seguir infiltrando cidades do sul de Keoland.

EVENTOS (d20)
1-6. A Irmandade entrega provas de contrabando à guarda e faz prender donos de barcos populares.
7-10. Agentes espalham que a mina vai falir e que a coroa dará o governo da cidade aos anões.
11-12. Ingo the Drover e Keledek são chantageados e viram agentes úteis.
13-14. Grão contaminado entregue por um mercador aliado causa surto de peste.
14-15. Sequestro ou chantagem transforma um membro importante de outra facção em aliado.
17-18. Um grupo de escravos fugidos chega à cidade e acusa marinheiros do cais de tráfico, com Anders exigindo justiça.
19. A atividade pirata aumenta com a marca dos Príncipes do Mar; navios da Irmandade adotam a insígnia deles para confundir.
20. Skerrin, entediado e confiante demais, assassina uma figura importante de uma facção e tenta culpar os Príncipes do Mar.""",
    },
]

LOCATIONS = [
    {
        "title": "Local 01: Portão da Cidade",
        "page": "p. 13",
        "notes": """Saltmarsh foi construída sobre as ruínas de um assentamento mais antigo, às vezes chamado de Velho Saltmarsh ou Velho Porto. Uma das marcas é este trecho curto de muralha com um único portão, guardado por dois ou três soldados. A muralha é velha, esfarelando e castigada por séculos de chuva e vento do Mar Azure.

O QUEM
A guarnição do portão é de guardas mais velhos, perto da aposentadoria e sem condição de patrulhar. Têm olho afiado e adoram fofoca: um gole de uísque ou algumas moedas de prata compram informação sobre visitantes recentes.""",
    },
    {
        "title": "Local 02: Quartel e Prisão",
        "page": "p. 13-14",
        "notes": """O quartel de Saltmarsh fica no alto de uma colina e é também a prisão: um dos poucos prédios da cidade com subsolo. O carcereiro é Kraddok Stonehorn, velho camarada de Eliander, rigoroso com as regras e com a confiança total do capitão.

A PRISÃO
No subsolo são duas áreas: uma câmara grande para bêbados, pescadores brigões e encrenqueiros que precisam esfriar a cabeça (fechadura de qualidade, Destreza CD 20 com ferramentas de ladrão), e uma passagem lateral com seis celas individuais de fechadura melhor (CD 25) e portas maciças sem janela. Uma das celas foi protegida contra teleporte e adivinhação: conjuradores ficam ali, de olhos vendados e algemados, e Eliander às vezes usa a cela para reuniões sigilosas.

NOTAS
Aguardam aqui presos com pena de até um ano; penas maiores ou trabalhos forçados vão para a prisão de Seaton. A guarda local é de 2d4 guardas liderados por um veterano.""",
    },
    {
        "title": "Local 03: The Wicker Goat",
        "page": "p. 14",
        "notes": """A taverna mais antiga da cidade, dona de uma honra duvidosa. Pertence a Lankus Kurrid, oficial aposentado do exército keolandês que atende os mineradores anões e a guarda da cidade. O prédio de dois andares tem quartos para alugar no andar de cima, suficiente para o fluxo lento de viajantes a caminho de outro lugar.

NOTAS
É aqui que Manistrad Copperlocks pode ser encontrada quando não está na mina. Ela às vezes precisa de aventureiros para manter a operação segura; role 1d6:
1. Guardar um poço de mina atacado por duergar do Subterrâneo.
2. Escoltar carroças de suprimento entre a cidade e a mina.
3. Explorar um túnel novo com sinais de trogloditas.
4. Achar mineradores perdidos no subsolo, talvez levados por escravistas.
5. Caçar o ladrão que roubou um carregamento caro de equipamento em Saltmarsh.
6. Descobrir a origem dos zumbis e esqueletos vistos na mina.""",
    },
    {
        "title": "Local 04: Casa de Eliander",
        "page": "p. 14",
        "notes": """Afastada do centro e de frente para o mar, a casa de Eliander é o refúgio dele longe do agito da cidade. Mantém ali a maior biblioteca de Saltmarsh: nos tempos de serviço militar fazia de colecionar livros raros um hobby.

NOTAS
Quem precisa de informação sobre a história de Saltmarsh encontra nos arquivos dele. Krag ajuda a organizar e traduzir a coleção e mora numa sala da casa; os dois são amigos próximos.""",
    },
    {
        "title": "Local 05: Sede da Companhia de Mineração",
        "page": "p. 14",
        "notes": """Antiga mansão de uma família nobre local, comprada pela coroa e hoje sede da companhia de mineração anã em Saltmarsh. Manistrad Copperlocks fica aqui quando tem negócios na cidade; no resto do tempo, escrivães anões registram entregas no cais a caminho da mina e organizam o minério processado para navios mercantes.

O COFRE
Dizem que há um cofre sob o prédio. No porão os anões cavaram uma câmara selada por porta de ferro pesada e fechadura fina (Destreza CD 25 com ferramentas de ladrão). Guardam ali cerca de 1.000 po em moedas e gemas, protegidos por quatro armaduras animadas e um tapete sufocante. As criaturas não atacam anões e podem ser desativadas por 10 minutos com a palavra de comando "Tatalot", conhecida por Manistrad e pelos conselheiros dela.""",
    },
    {
        "title": "Local 06: Torre de Keledek",
        "page": "p. 14",
        "notes": """Torre de três andares, casa do sábio e mago da cidade, Keledek the Unspoken. Pele escura, cabeça raspada, turbante de seda vermelha e quase 2,10 m: inconfundível. Veio de Ket, reino distante visto com desprezo, desconfiança e medo pelos locais.

NOTAS
Dizem que falar o nome dele em voz alta permite que escute a conversa; na verdade usa o familiar, o imp Zivmal, para espionar o povo. É próximo de Gellan Primewater e usa a magia para ajudar a gangue de contrabandistas da Torre de Zenopus, em troca de componentes raros e itens mágicos.""",
    },
    {
        "title": "Local 07: Intendentes Fiéis de Iuz",
        "page": "p. 14",
        "notes": """Posto comercial comandado pela Capitã Xendros, uma clériga tiefling que compra peixe salgado e conservado em grandes quantidades em nome de Iuz, semideus que governa boa parte do norte. O reino dele não produz comida suficiente, e Saltmarsh é um dos fornecedores principais.

NOTAS
Os lacaios de Iuz raramente entram em conflito direto com Keoland, e a guerra em curso faz da nação um parceiro comercial aceitável aos olhos do rei. Pagam em dia e compram cargas inteiras, então ninguém investiga a voz sepulcral da capitã nem as joias de ouro com gravuras sinistras.
Xendros compra e vende itens mágicos (tabelas de compra e venda na p. 20) e contrata aventureiros atrás de um aparato de Kwalish.""",
    },
    {
        "title": "Local 08: Empty Net",
        "page": "p. 14-15",
        "notes": """Taverna parcialmente apoiada em estacas cravadas na água do porto, tida como refúgio de contrabandistas, mercenários, assassinos e até piratas. O dono, Kreb Shenker, aceita moeda de qualquer um e não faz perguntas; quem causa problema é jogado porta afora, por cima do corrimão, no porto fétido.

NOTAS
Melhor lugar da cidade para carousing e uma noite de bebedeira e briga. A guarda só aparece se for chamada. Kreb trabalha com Gellan Primewater triando compradores e recrutando capangas.""",
    },
    {
        "title": "Local 09: Mercado Verde",
        "page": "p. 16",
        "notes": """Faixa de terra aberta onde se vende tudo o que não é peixe, sal ou artigo náutico. O mercado ocupa uma dúzia de barracas até a ponte: algumas cabras, ovos, tecido, plantas do pântano e panelas, além de uma mula ou um boi ocasional para puxar carroça.""",
    },
    {
        "title": "Local 10: Ponte Sharkfin",
        "page": "p. 16",
        "notes": """Uma única ponte grande sobre o rio, com lojas e casas ao longo de toda a extensão. É mais antiga que a vila e larga o bastante para duas carroças carregadas passarem lado a lado.

NOTAS
Elfos e criaturas feéricas sentem um enjoo vago ao cruzar a ponte, por causa de uma maldição antiga lançada muito antes de Keoland existir.""",
    },
    {
        "title": "Local 11: Kester's Leather Goods",
        "page": "p. 16",
        "notes": """Curtume de Kiorna Kester, onde se produz couro liso e colorido para todo tipo de uso; vende tanto os couros curtidos quanto os itens que fabrica.

GANCHO
Kiorna paga em ouro 100 vezes o ND da criatura pela pele intacta de qualquer besta ou monstruosidade de ND 3 ou maior. Colher exige carcaça intacta, uma hora de trabalho e teste de Destreza (Prestidigitação) ou Sabedoria (Sobrevivência) CD 15; numa falha, a pele não serve para os fins dela, mas ainda pode ser vendida por menos.""",
    },
    {
        "title": "Local 12: Torre Hoolwatch",
        "page": "p. 16",
        "notes": """Torre de 18 metros, primeira construção defensiva de Saltmarsh; ainda serve de arsenal, mirante e base oficial da guarda. Eliander passa a maior parte do tempo aqui no posto de comandante.

NOTAS
Ele às vezes precisa de aventureiros: há um quadro de trabalhos na entrada da torre. Role 1d6 (objetivo / inimigos / local):
1. Recuperar mercadoria roubada / goblins / Pântanos Hool.
2. Capturar criminoso procurado / feras selvagens / Pântanos Hool.
3. Resgatar um cativo / bandidos / Bosque Pavoroso.
4. Derrotar uma ameaça / cultistas / Bosque Pavoroso.
5. Achar uma patrulha perdida / homens-lagarto / Bosque Afogado.
6. Explorar uma área perigosa / mortos-vivos / Mar Azure.""",
    },
    {
        "title": "Local 13: The Snapping Line",
        "page": "p. 16-17",
        "notes": """Estalagem e taverna popular, construída com as tábuas e os cascos de meia dúzia de barcos de pesca desativados. A decoração é previsivelmente náutica e os quartos são versões simples e confortáveis de cabines de navio. O cheiro de peixe nunca saiu das paredes: quem dorme sai com a bagagem impregnada por vários dias.

NOTAS
Marinheiros e pescadores se reúnem aqui para trocar histórias e beber até tarde. A dona é Hanna Rist, de uma família famosa de pescadores de lagosta; a família também faz o claw wine, destilado de carne de lagosta com batata. Hanna emprega ex-estivadores para manter a paz.""",
    },
    {
        "title": "Local 14: Salão do Conselho",
        "page": "p. 16",
        "notes": """Prédio grande de tijolo com os escritórios do conselho e a câmara onde os conselheiros se reúnem. Construído com pedra robusta dos penhascos e madeiras dos Pântanos Hool; sobre as portas duplas há uma placa de madeira com uma rede cheia de peixes. Uma pequena torre abriga um corno, soprado para anunciar sessões e eventos importantes.

NOTAS
Na frente há um patíbulo e um palanque, usados em execuções — raras, mas com plateia cheia. Em qualquer semana há 2% de chance de execução, normalmente de algum bandido forasteiro.""",
    },
    {
        "title": "Local 15: Mercado Semanal",
        "page": "p. 16",
        "notes": """Praça grande em volta do primeiro poço cavado para os pescadores, onde mercadores de todo tipo se reúnem no primeiro dia de cada semana. Nasceu para vender peixe e cresceu para uma variedade enorme de mercadorias.

NOTAS
No centro há uma dúzia de mesas compridas para refeições comunitárias. Itens do Livro do Jogador de até 150 po estão disponíveis aqui.""",
    },
    {
        "title": "Local 16: Mansão Primewater",
        "page": "p. 16",
        "notes": """Mansão grande de Gellan Primewater, bem no cais, de onde ele acompanha os navios pela janela do andar de cima e grita ordens aos capitães. A posição também facilita para os contrabandistas: as tripulações escoam mercadoria por uma entrada secreta que dá no porão.

NOTAS
O destaque é o saguão e o salão de banquetes: Gellan dá ao menos um banquete extravagante por semana, com comida e bebida de portos distantes. A cozinheira, a jovem gnoma Feliza, às vezes contrata aventureiros para buscar ervas, carnes e ingredientes raros.""",
    },
    {
        "title": "Local 17: The Dwarven Anvil",
        "page": "p. 17",
        "notes": """Forja com uma única bigorna de origem anã inconfundível e uma fila de pedidos de dez milhas. Ferreiros humanos fazem anzóis, pregos, arpões, facas, pesos de pesca e muito mais o dia inteiro.

QUEM ESTA AQUI
A mestra ferreira é Mafera, mulher idosa de pele escura; o filho, Jasker, é o melhor oficial dela. Há um pequeno santuário de Moradin sob o beiral, um tanto negligenciado.

GANCHO
Alguns anões da mineração querem saber como um humano ficou com ferramentas anãs tão boas. Alguns suspeitam de traição e podem contratar o grupo para invadir o local e levar o que "por direito" pertence aos anões.""",
    },
    {
        "title": "Local 18: Fábricas de Peixe",
        "page": "p. 17",
        "notes": """Prédios grandes de processamento de peixe, com cheiro de prosperidade (e de peixe). Todos se dedicam a salgar ou conservar em salmoura a pescaria trazida pela frota.

NOTAS
Na maior parte do tempo estão ocupados, e os trabalhadores têm pouca paciência para conversa.""",
    },
    {
        "title": "Local 19: Casa Oweland",
        "page": "p. 17",
        "notes": """Mansão espaçosa da família Oweland, que a possui há gerações. Apesar da riqueza, o prédio é um amontoado de construções novas, ampliações e anexos: cada geração acrescentou algo para acomodar o crescimento do clã. A família acolhe pescadores em dificuldade e divide a riqueza até eles se recuperarem.

NOTAS
O interior labiríntico alimenta rumores de passagens e câmaras secretas. A família já contrabandeou no passado, e vários túneis escondidos ligam os porões a pontos fora da cidade — alguns desconhecidos até pela família, mas descobertos por Skerrin Wavechaser.""",
    },
    {
        "title": "Local 20: Casa Solmor",
        "page": "p. 17",
        "notes": """Complexo modesto de vários prédios da família Solmor: a maior é a mansão pessoal; três menores abrigam criados, empregados da frota comercial e estoque seguro de mercadoria cara.

NOTAS
A família mantém uma dúzia de guardas comandados por quatro veteranos — todos humanos leais e maus, mercenários que respondem a Skerrin e, apesar de servirem os Solmor na aparência, são leais à Irmandade Escarlate.
Skerrin evita deixar prova incriminadora por aí: a memória eidética permite queimar avisos e relatórios depois de ler, mas às vezes ele é descuidado e deixa restos de papel semiqueimado no lixo.""",
    },
    {
        "title": "Local 21: Guilda dos Marinheiros",
        "page": "p. 17",
        "notes": """A guilda atende todas as cidades da costa, dando cama e comida a marinheiros de passagem. Capitães em busca de tripulação param aqui, assim como quem procura notícia de longe.

NOTAS
Lugar excelente para conversar sobre navegação e sobre as ameaças das rotas costeiras.""",
    },
    {
        "title": "Local 22: Casa de Ingo the Drover",
        "page": "p. 17-18",
        "notes": """O general Illinar V, do Grande Reino, vive aqui sob o nome de Ingo the Drover, tentando ficar um passo à frente dos assassinos do Overking depois de apoiar uma tentativa fracassada de usurpar o trono. Construiu aos poucos a reputação de boa fonte de guardas, fuzileiros e músculo para travessias difíceis.

NOTAS
A única ligação com a vida anterior são as medalhas de campanha, que revelariam o passado se descobertas. Mantém um guardião escudo em casa, último recurso contra tentativas de assassinato.
Ingo evita tomar partido, mas se o disfarce for pressionado pode ser compelido a escolher um lado. É amigo de Eliander — os dois bebem e trocam histórias militares; Eliander suspeita da origem dele, mas Ingo mantém as histórias vagas.""",
    },
    {
        "title": "Local 23: Guilda dos Carpinteiros",
        "page": "p. 17",
        "notes": """Guilda com muito trabalho: casas, barris de peixe, reparo de cais e mais. O prédio inteiro é uma maravilha de carpintaria, feita sem um único prego. A chefe é a gnoma esnobe Jilar Kanklesten.

GANCHO
Jilar é obcecada por madeiras raras e paga bem por expedições atrás de árvores específicas nos Pântanos Hool, no Bosque Afogado e no Bosque Pavoroso. Role 1d8:
1. Galho da árvore usada para enforcar um assassino.
2. Lascas de uma árvore atingida por raio.
3. Estilhaço da casca de um ent, dado de livre vontade.
4. Estaca usada para empalar um vampiro.
5. Gavinhas colhidas de um monturo errante.
6. Tábuas de convés roubadas de um navio pirata.
7. Toro tirado dos Pântanos Hool e transportado em água de pântano.
8. Madeira de um naufrágio.""",
    },
    {
        "title": "Local 24: Crabber's Cove",
        "page": "p. 17-18",
        "notes": """Poucas construções à beira de uma enseada isolada a leste do cais, abandonadas há anos. Desde então milhares de caranguejos ocuparam as ruínas. Os catadores da cidade evitam o lugar: mais de um pescador afoito desapareceu naquela escuridão estalando.

NOTAS
Debaixo de uma das cabanas está Xolec, um vampiro preso. Foi enterrado numa tumba antiga e solto em Saltmarsh décadas atrás, quando o caixão lacrado foi trazido por um comerciante e aberto. Uma clériga de St. Cuthbert não conseguiu destruí-lo e o prendeu com uma maldição: só sai do porão se alguém de coração puro o carregar para fora.
Agentes da Irmandade Escarlate usam a cabana acima dele para reuniões clandestinas, e Xolec conhece toda a operação e o papel de Skerrin. Troca a informação pela liberdade.""",
    },
    {
        "title": "Local 25: The Leap",
        "page": "p. 18",
        "notes": """Penhasco de quase 30 metros sobre a água agitada. Bancos de pedra ficam perto da borda, com alguns marcos de pedra no capim alto.

TRADICAO
Quando alguém morre afogado no mar, o povo de Saltmarsh salta do penhasco para a água. O salto quase nunca é fatal: a água abaixo é livre de pedras e a volta a terra firme é curta.""",
    },
    {
        "title": "Local 26: Templo de Procan",
        "page": "p. 18",
        "notes": """Templo do deus do mar, com serviços bem frequentados. A congregação é liderada por Wellgar Brinehanded, ex-baleeiro de uma perna só, com memória afiada para cada tempestade, navio perdido e pescaria enorme que chegou ao porto.

NOTAS
Wellgar usa as bênçãos de Procan para localizar naufrágios e recuperar restos de marinheiros para enterro digno. Troca magias de clérigo de até 5º nível — inclusive reviver os mortos — pela recuperação dos restos que procura. O templo e a torre do sino são atendidos por meia dúzia de noviços e leigos.""",
    },
    {
        "title": "Local 27: Cemitério de Saltmarsh",
        "page": "p. 18-19",
        "notes": """Cemitério bem cuidado, ainda que muitos túmulos sejam só pedras memoriais para quem morreu no mar.

QUEM ESTA AQUI
Krag, o coveiro, também é historiador e loremaster da cidade: pesquisou a fundo os moradores enterrados e os eventos da região. Ajuda a organizar e traduzir a biblioteca de Eliander, é amigo próximo do capitão e mora numa sala na casa dele.""",
    },
    {
        "title": "Local 28: Winston's Store",
        "page": "p. 18-19",
        "notes": """Loja de Winston, ladrão aposentado que conhece muito bem os Pântanos Hool. Passou anos como fora da lei escondido no pântano, até um assalto a uma caravana pagadora do exército lhe render o suficiente para abrir o negócio.

NOTAS
A presença maior da lei em Saltmarsh o deixa nervoso: teme que o envolvimento no assalto venha à tona. Negocia com marinheiros, aventureiros e quem precisa de "mercadoria sólida a preço honesto". Tem mapas do pântano, e quem pretende explorar a área costuma consultá-lo.""",
    },
    {
        "title": "Local 29: Bosque Marinho de Obad-Hai",
        "page": "p. 19",
        "notes": """Santuário ao ar livre num bosque fora da cidade, ponto de encontro de gaivotas, marinheiros e gente do pântano, além de mercado de informação para comerciantes e caçadores.

QUEM ESTA AQUI
Ferrin Kastilar, druida halfling de meia-idade e um tanto melancólico, cuida do local com o sapo-touro Lorys. Está sempre atento a rumores de aberrações e tem contato com os elfos do Bosque Pavoroso, que avisam quando um monstro escapa na direção de Saltmarsh. Se chega notícia de aberração, contrata aventureiros para caçá-la.""",
    },
    {
        "title": "Local 30: Pedras Erguidas",
        "page": "p. 19",
        "notes": """Duas pedras rúnicas enormes numa ilha. Em eras passadas, uma sereia foi acorrentada e sacrificada ali por uma tribo humana maligna como oferta ao mar; desde então a pesca na região prosperou.

NOTAS
O espírito da sereia ficou preso nas pedras, e o canto dela continua ecoando pela trama e atraindo peixes. As irmãs e aliadas da sereia — entre elas um gênio poderoso — procuram o espírito dela pelos planos há séculos. O segredo aparece no background Eremita (d4, opção 2).""",
    },
]

REGION = [
    {
        "title": "Região: Estradas e Caminhos",
        "page": "p. 20",
        "notes": """As estradas ao redor de Saltmarsh são muito patrulhadas, parte do esforço da coroa para marcar presença na região. Viajar por elas costuma ser seguro: a maioria dos encontros é de caravanas de mercadores, patrulhas da guarda e outros viajantes. Fazendas e solares pequenos se aglomeram perto das estradas, contando com as patrulhas para segurança; onde os assentamentos ficam mais espaçados, as razias de bandidos ficam mais prováveis.

NÚMEROS DE VIAGEM
- Por dia: 1d4 caravanas e 1d3 pequenas vilas ou solares; 25% de chance de a vila ser de halflings (senão, enclave humano).
- 5% de chance por dia de cair numa emboscada de 2d4 bandidos liderados por um capitão bandido.
- Muitos solares pertencem a veteranos de guerra que receberam terra por decreto real.""",
    },
    {
        "title": "Região: Burle",
        "page": "p. 21",
        "notes": """Posto fortificado sempre em guarda contra os monstros que saem do Bosque Pavoroso, e parada obrigatória para quem segue para o interior. A comunidade é dominada por um pequeno fortim no alto de uma colina, de frente para a floresta; algumas fazendas se aglomeram em volta, contando com a guarnição real.

O PACT O DO FOGO SELVAGEM
Dentro do fortim cresce um bosque de árvores, onde vive o ent antigo Wander Root, embaixador informal entre os humanos de Keoland e os elfos e fadas benignas do Bosque Pavoroso. Depois que os cavaleiros de Keoland ajudaram os povos da floresta a derrotar uma incursão de cultistas do fogo elemental, elfos, ents e a coroa observam o Pacto do Fogo Selvagem: defesa mútua contra os horrores da floresta.

QUEM COMAND A
A castelã Kiara Shadowbreaker, cavaleira meia-elfa leal e boa, já liderou muitas incursões bem-sucedidas ao Bosque Pavoroso. Figura severa, sempre consciente da ameaça da floresta: vê problema atrás de qualquer notícia e mantém guerreiros e patrulheiros prontos para lutar a qualquer momento.

GANCHOS
Kiara quer notícias da Irmandade Escarlate e está convencida de que a organização é ameaça grave, mas não achou prova concreta; suspeita que o Duque Feldren de Seaton esteja comprometido e procura em segredo espiões para investigá-lo. Paga recompensa de 5 po por dado de vida de qualquer aberração, elemental ou fora da lei morto na região, com quadro de recompensas no portão para alvos específicos.""",
    },
    {
        "title": "Região: Ilha da Abadia",
        "page": "p. 21",
        "notes": """Ilha ao sul de Saltmarsh, palco da aventura A Ilha da Abadia. Abriga uma pequena abadia abandonada há muito pela ordem de monges que a construiu; desde então, gangues de fora da lei e monstros a usaram como covil.

NOTAS
Para a descrição de salas e encontros, usar o texto da aventura.""",
    },
    {
        "title": "Região: Mina Anã",
        "page": "p. 21",
        "notes": """Garimpeiros anões trabalham nesta mina nova há três anos. Soldados do exército real de Keoland estão estacionados aqui para segurança, junto com guerreiros anões do clã Copperlocks.

ESTRUTURA
A mina é um poço largo cavado numa encosta íngreme perto da costa. Muros de pedra cercam o conjunto, com duas torres sobre o portão principal e outras três distribuídas pelo perímetro. Dentro, uma pequena vila com armazéns, oficinas e casas — tudo construído no começo da escavação, quando sobrava pedra para edificar.

NOTAS
Viajantes podem dormir em catres nas torres, mas só quem tem negócio na mina entra sem supervisão. Os trabalhadores construíram a taverna Miner's Respite, onde bebem, trocam histórias e apostam; dardos viraram obsessão, e quem joga bem consegue convencer o guarda da porta a deixar entrar para uma partida.""",
    },
    {
        "title": "Região: Casa Mal-Assombrada",
        "page": "p. 21",
        "notes": """Casa abandonada nos arredores da cidade, centro da ação de O Segredo Sinistro de Saltmarsh — usar a descrição daquela aventura.

NOTAS
Serve de ponto de entrega para os contrabandistas da região: Gellan Primewater depende daqui para boa parte do negócio.""",
    },
    {
        "title": "Região: Covil dos Homens-Lagarto",
        "page": "p. 21",
        "notes": """Local apresentado em Perigo em Dunwater — usar a descrição daquela aventura.

NOTAS
Os homens-lagarto consideram toda a área do pântano seu domínio: ameaçam intrusos para afastá-los e só atacam quem insiste em ficar. Não guardam apenas o território: protegem um dragão negro jovem, que ordenou que mantivessem a existência dele em segredo enquanto constrói um exército de seguidores para, um dia, sair e conquistar a região.""",
    },
    {
        "title": "Região: Fortaleza Sahuagin",
        "page": "p. 22",
        "notes": """Penhascal rochoso sobre uma fortaleza submersa ocupada pelos sahuagin. O detalhamento completo está em O Inimigo Final.

NOTAS
É um reduto submarino mantido pelos sahuagin, de onde atacam navios de passagem e planejam crescer até poder arrasar Saltmarsh. Estão aqui trinta sahuagin, uma sacerdotisa sahuagin e um barão sahuagin.""",
    },
    {
        "title": "Região: Seaton",
        "page": "p. 22",
        "notes": """O povo de Saltmarsh aponta Seaton como o destino que quer evitar. Por anos foi o dobro do tamanho de Saltmarsh, com pesca e navegação prósperas. Quando o rei Kimbertos Skotti voltou a atenção para o sul para tratar dos Príncipes do Mar, os almirantes escolheram Seaton para sediar um porto militar importante. Hoje a cidade deixou de ser vila de pescadores robusta para virar fortaleza sem graça: o porto é fortemente fortificado e uma grande guarnição de navios, infantaria e cavalaria serve como principal ponto de defesa da região.

O DUQUE
Marik Feldren, cavaleiro humano caótico e neutro, governa a cidade como governador da província sul. O rei deu o posto ao irmão mais velho dele, o herói de guerra Obertus Feldren, mas o reinado afável durou pouco: ele adoeceu e morreu um ano depois, e o título passou para Marik — um cabeça-quente protegido que quer superar a lenda do irmão. Vê o povo da região como covardes que se esconderam em vilas isoladas enquanto o norte sofria, e acredita que o irmão, que gostava de verdade dos pescadores e comerciantes locais, foi derrubado por traidores a serviço dos Príncipes do Mar.

GANCHOS
Marik pretende aumentar impostos para financiar uma expansão agressiva da marinha real e lançar razias contra o domínio dos Príncipes do Mar. A Irmandade Escarlate adora os planos dele: se puder, planta provas de conspirações contra o duque para alimentar a desconfiança contra os locais e, com sorte, provocar desordem que atraia os Príncipes.""",
    },
    {
        "title": "Região: Torre de Zenopus",
        "page": "p. 22-23",
        "notes": """O mago Zenopus viveu nesta torre nos penhascos fora de Saltmarsh e construiu o covil ao lado dos restos de um cemitério antigo, tido como assombrado. Numa noite a torre foi tomada por uma aura verde de fogo. Alguns corajosos da cidade investigaram e acharam o lugar abandonado: a porta no fim da escada do porão estava coberta de símbolos estranhos e enrolada em correntes de prata. Um explorador tentou abri-la e quase morreu com o raio das runas. Depois disso surgiram espíritos estranhos e fadas dançando no alto da torre, e após viajantes sumirem ali perto, o conselho pediu que um galeão keolandês bombardeasse a estrutura até virar escombro.

NOTAS
O local caiu no esquecimento — exceto para Keledek, que abriu a porta do porão com magia e descobriu que as passagens levavam a uma caverna marinha escondida, hoje ponto de encontro dos contrabandistas. Recrutou goblins para vigiar e criou uma serpente constritora gigante desde o ovo. Os goblins barricaram vários túneis depois de perder companheiros para carniçais e ratos gigantes que subiram das profundezas.
Keledek reluta em falar do reduto secreto, mas não consegue largar a ideia de descer mais fundo atrás dos segredos perdidos de Zenopus. Se o grupo ganhar a confiança dele, pode ser levado ao segredo.""",
    },
    {
        "title": "Região: Bosque Pavoroso (Dreadwood)",
        "page": "p. 23-25",
        "notes": """Há muito tempo lar de monstros horríveis e saqueadores cruéis. Keoland mantém patrulhas de guardiões nos arredores, e vários clãs de elfos da floresta vivem na borda. As duas forças, em geral, contêm os monstros; às vezes surge ameaça que escapa delas e causa destruição.

AS PROFUNDEZAS
Nas partes mais fundas, as amarras planares entre Oerth e o Reino das Sombras são finas: mortos-vivos e monstros malignos prosperam, e o interior da floresta se mistura ao plano sombrio, formando um espelho distorcido. A moradora mais poderosa é Granny Nightshade, bruxa noturna antiquíssima, com magia de igual a um mago poderoso e pactos com vários duques dos Nove Infernos. A fortaleza torta dela, Castle Spiral, fica no ponto de encontro entre o Reino das Sombras e Oerth, e dali saem esqueletos, zumbis, sombras e outros horrores. Tem como principais lacaios os jackalweres, além de goblins, orcs, hobgoblins, ogros e trolls; bruxas verdes servas agem como baronesas de cada trecho, uma guarda de elite de 23 oni serve de mensageira e executora, e ela mantém três consortes, vampiros poderosos que brigam pelo favor dela.

ZONAS
- Borda externa (8 a 16 km floresta adentro): mata rala, segura, graças às patrulhas de guardiões e elfos. Ameaças comuns: corujas-urso, lobos e algumas gangues de bandidos.
- Trecho médio: a copa densa devora a luz; luz brilhante alcança só 6 m de qualquer fonte, o resto vira penumbra e a penumbra vira escuridão. Sem fonte de luz, tudo fica em penumbra durante o dia, e há trechos escuros.
- Fundo pavoroso: luz natural desconhecida; luz brilhante alcança 3 m, e mesmo a visão no escuro fica limitada a 9 m.

SONHOS SOMBRIOS
Descansar longo em qualquer ponto do bosque pode atrair a atenção de Granny Nightshade: cada personagem rola 1d20, e num 1 sofre sonhos horríveis que o marcam — criaturas do bosque ganham vantagem em todos os ataques contra ele pelo dia seguinte e passam a saber nome e detalhes dele.

ENCONTROS
Rolar 1d20 por dia; 18+ há encontro (dia ou noite, metade de chance). Borda externa: 1-3 2d6 goblins; 4-5 2d6 veteranos elfos; 6-7 3d6 bandidos; 8-9 2d4 jackalweres; 10 3d6 stirges; 11 1d3 blights de vinha; 12 2d4 hobgoblins; 13 1d3 lobos terríveis; 14 1d4 bruxas verdes; 15 1d3 ents; 16 2d4 kobolds; 17 1 unicórnio; 18 1 troll; 19 2d6 hobgoblins; 20 1d3 ogros.
Trecho médio: 2d6 esqueletos; 1d10 zumbis; 2d6 hobgoblins; 1d6 bugbears; 2d4 carniçais; 1d6 espectros; 1d3 wraiths; 1d3 górgonas; 1d3 múmias; 1d4+1 sombras; 1 vampiro.
Fundo pavoroso: 4d6 esqueletos; 3d10 zumbis; 3d4 carniçais; 2d6 espectros; 2d4 wights; 1d6 crias de vampiro; 1d6 wraiths; 2d6 múmias; 2d4+2 sombras; 1d3 vampiros; 1d3 bruxas noturnas; 2d4 monturos errantes; 1d4 oni; 1 dragão verde adulto; 1 cavaleiro da morte.""",
    },
    {
        "title": "Região: Bosque Afogado (Drowned Forest)",
        "page": "p. 25-26",
        "notes": """Na borda dos Pântanos Hool, o Bosque Afogado já foi uma região verdejante. Décadas atrás o pântano avançou; com a água subindo, a floresta virou lugar sinistro: monturos errantes e blights apareceram em número crescente enquanto a água apodrecia as árvores, e por fim brotaram cogumelos e fungos por toda parte. Hoje talvez seja o lugar mais perigoso da região: as árvores continuam de pé, mas sem folhagem, pouco mais que madeira morta apodrecendo na lama, com cogumelos por todo lado e uma nuvem espessa de esporos que bloqueia o sol.

INCURSAO ABISSAL
O bosque é palco de uma invasão do Abismo em curso. Anos atrás, cultistas de Zuggtmoy entraram na floresta, já escravizados pelos esporos, e — por ordem dela — tinham um decanter distorcido de água infinita ligado aos mares do Abismo; quebraram o recipiente e criaram um portal instável. Zuggtmoy foi presa nas ruínas do Templo do Mal Elemental antes de concluir o plano, e sem direção os cultistas caíram na briga entre si. Hoje os portais ainda trazem demônios e os esporos transformaram a floresta em reino letal.

REGRAS DO LUGAR
- Esporos: gastar Dados de Vida no bosque recupera só metade dos PV; depois de cada descanso longo, o máximo de PV diminui em 1 por Dado de Vida (volta ao normal após um descanso longo fora do bosque).
- Fungos malignos: em combate, role 1d20; 15+ e 1d6 fungos violeta surgem escondidos nos destroços e atacam os mais barulhentos.
- Shriekers: uma vez por dia cada personagem faz teste de Sabedoria (Percepção) ou Inteligência (Natureza); total 20+ e a viagem passa segura. Se houver mais resultados abaixo de 10 que acima, o grupo acorda um grupo de shriekers e o berreiro atrai monstros.

ESTRANHEZAS (d10)
1. Zumbi humano acorrentado a uma estaca, com restos de outros zumbis em volta; marcas de treino de tiro ao alvo (Investigação ou Sobrevivência CD 10).
2. Cabana de 6 m de diâmetro feita de ossos de animais e galhos secos, com o chão coberto de dentes humanoides.
3. Fumaça de um santuário de pedra dedicado a Semuanya, deus dos homens-lagarto, visível a 800 m.
4. Cabana de caçador tomada por musgo viscoso; esqueleto humanoide no chão, com o peito explodido como origem do musgo.
5. Poço de 6 m cheio de água do mar fétida, com estrelas-do-mar e anêmonas zumbificadas.
6. Pilha de ferramentas de fazenda enferrujadas no meio de uma clareira.
7. Carruagem abandonada que é casa de um pudim negro, com roupas chiques corroídas por ácido.
8. Navio intacto preso nos galhos de um bosque baixo, balançando como se estivesse no mar.
9. Escultura de sapo de 12 m feita de dejetos animais, com cheiro sentido a 1,6 km e cinco enxames de insetos em volta.
10. Poça de água limpa de 15 m que chama criaturas a 30 m; quem entende algum idioma ouve o próprio nome.

ENCONTROS (1d20/dia, 18+)
1-3 1d4 árvores despertas; 4-5 2d6 zumbis; 6-7 1d3 monturos errantes; 8-9 2d4 adultos micônides e 1 soberano; 10 3d6 stirges; 11 1d3 trolls; 12 2d4 gnolls e 1 senhor de matilha; 13 1 elemental da água; 14 1 vrock; 15 2d6 manes; 16 2d4 dretches; 17 1d8 bullywugs; 18 1d4 blights de vinha; 19 2d8 blights de ramo; 20 2d4 blights de agulha.""",
    },
    {
        "title": "Região: Pântanos Hool",
        "page": "p. 26-27",
        "notes": """Os pântanos traiçoeiros são famosos pelas poças que parecem fáceis de cruzar mas escondem poços fundos e camadas de lama. A área é cheia de árvores altas e doentes e nuvens de insetos. Só os desesperados entram aqui, o que faz do lugar esconderijo ideal para fora da lei e saqueadores.

INSETOS
Mosquitos e pragas tornam o acampamento difícil: para descansar (curto ou longo), um personagem faz teste de Sabedoria (Sobrevivência) CD 15; no sucesso o grupo ganha o benefício do descanso, na falha não ganha nada.

ENCONTROS (1d20/dia, 18+)
1-3 2d10 bullywugs; 4-5 2d6 bandidos; 6-7 2d4 blights de vinha com 1d6 blights de agulha; 8-9 1d4 cobras venenosas; 10 3d6 ratos; 11 1d6 sapos gigantes; 12 1d4 crocodilos; 13 2d6 kobolds; 14 2d6 homens-lagarto; 15 1 hidra; 16 1 monturo errante; 17 1 bruxa verde e 1d3 fogos-fátuos; 18 1d3 trolls; 19 1d4 geles ocre; 20 1 dragão negro jovem.""",
    },
    {
        "title": "Região: Rio Dunwater",
        "page": "p. 27",
        "notes": """O Dunwater serpenteia até o Mar Azure: largo, de correnteza lenta, cheio de juncos e raso demais em muitos pontos para outra coisa que não jangadas.

NOTAS
É terreno ideal para bandidos: fora da lei e humanoides malignos erguem fortes temporários ao longo do rio, vigiando quem tenta subir ou descer. Algumas gangues esticam correntes na água para parar barcos e jangadas e atacar.
Em algum ponto do rio (as contas variam) ficam as ruínas cobertas de mato de uma torre que abrigou uma ordem de alquimistas. Eles tiveram fim explosivo quando um experimento fez o andar de cima explodir e vários tonéis de produtos químicos estourarem, inundando o porão; a mistura ganhou consciência vaga e virou muitos geles que hoje infestam o rio. Os geles do rio têm deslocamento de natação igual ao normal e respiram ar e água.

ENCONTROS (1d20/dia, 18+)
1-3 2d6 bandidos; 4 1d4 geles cinzentos; 5 1d6 ogros; 6-7 1d3 crocodilos; 8-10 2d6 bullywugs; 11-12 1 pudim negro; 13 1 cubo gelatinoso; 14-15 2d4 homens-lagarto; 16 1 monturo errante; 17-19 1d3 geles ocre; 20 1 dragão negro jovem.""",
    },
    {
        "title": "Região: Silverstand",
        "page": "p. 27",
        "notes": """Floresta batizada pelo brilho prateado das folhas e da casca das árvores. Há muito tempo, elfos do Feérico cruzaram as fronteiras planares e se estabeleceram aqui; hoje vários clãs de elfos da floresta vivem em estruturas elegantes de madeira erguidas na copa. Nenhuma criatura entra ou sai dos limites da floresta sem que os elfos saibam.

NOTAS
Os elfos mandam grupos de guerra patrulhar os arredores do Bosque Pavoroso. O Pacto do Fogo Selvagem — aliança entre os elfos, o reino de Keoland e os ents da região — compromete os três a repelir os monstros que saem da floresta. Em raras ocasiões os elfos organizam patrulhas nas partes mais fundas e mortais do Bosque Pavoroso, para derrotar ameaças ainda no começo.""",
    },
    {
        "title": "Região: Mar Azure",
        "page": "p. 27",
        "notes": """Corpo d'água turbulento em todos os sentidos: as tempestades afundaram incontáveis navios e guerras de todo tipo são travadas na superfície. Piratas ligados aos Príncipes do Mar, junto com saqueadores independentes, atacam navios que tentam cruzar o oceano, e monstros estranhos — inclusive dinossauros ferozes da selva Amedio, no sul distante — emergem das profundezas de tempos em tempos.

NOTAS
Apesar dos perigos, vários reinos dependem do mar para o comércio: traçando rotas pelo Mar Azure, navios mercantes alcançam quase todos os reinos comerciais importantes de Greyhawk.

ENCONTROS NA COSTA (1d20/dia, 18+)
1-3 2d6 blood hawks; 4 2d6 stirges; 5 1d6 caranguejos gigantes; 6-7 1d3 perytons; 8-10 1d3 lagartos gigantes; 11-12 2d8 ratos gigantes; 13 2d6 sahuagin; 14-15 2d4 homens-lagarto; 16 1d3 merrows; 17-19 1 ciclope; 20 1d3 chuuls.

ENCONTROS NO MAR (1d20/dia, 18+)
1-2 1d3 polvos gigantes; 3-4 1 plesiossauro; 5-6 1d3 perytons; 7 1d3 elementais da água; 8-10 2d4 tubarões de recife; 11-12 2d8 sahuagin; 13 1d4+1 merrows; 14-15 2d6 pteranodontes; 16 1 dragão de bronze adulto; 17 navio pirata Gnasher; 18 navio pirata Pale Prow; 19 navio pirata Salted Glade; 20 navio pirata Dreadnaught.""",
    },
    {
        "title": "Região: Naufrágios",
        "page": "p. 27",
        "notes": """As águas do Mar Azure engoliram muitos navios, por causas naturais ou em combate naval. Alguns são notáveis pelo tesouro que guardam: em águas costeiras rasas, são acessíveis a quem tem magia, astúcia e coragem para saqueá-los. As posições não estão no mapa — o mestre escolhe onde ficam e pode mudar os detalhes.

SINKER
Pequeno barco de pesca em água de 4,5 m, batizado pelo aparelho de pesca prateado e requintado do antigo dono. A vara, que vale 200 po, está nos destroços — mas um caranguejo gigante fez covil nos restos.

ESCAPE
Veleiro famoso como quebra-bloqueio antes de ser alcançado e destruído por navios dos Príncipes do Mar. Os destroços estão espalhados a 9 m de profundidade. Um baú impermeável dentro do casco partido traz o leão rampante de Keoland e 500 po. Dois enxames de quippers rondam a área à procura de comida.

CURIOSITY
Galeão do mago Mordenkainen, enviado a uma costa distante em busca de tesouro; afundou numa tempestade misteriosa e feroz. Nos porões há um aparato de Kwalish convincente em forma de caranguejo, e uma marilith presa a guardá-lo mata qualquer um que não seja Mordenkainen e encoste nele. O navio está a cerca de 30 m de profundidade.""",
    },
    {
        "title": "Região: Navios Piratas",
        "page": "p. 28",
        "notes": """Os navios mais notórios do Mar Azure. A tabela de encontros no mar traz quatro: Gnasher, Pale Prow, Salted Glade e Dreadnaught — os três primeiros são detalhados aqui (o Salted Glade só aparece na tabela).

GNASHER
Thereax Guldeer, veterana meio-dragão vermelha leal e má, assumiu o comando do navio de guerra anos atrás, quando o pai dela foi morto num duelo com um almirante da marinha de Keoland. Impiedosa, com a ganância de um dragão vermelho. Só ela consegue soprar o corno de dragão instalado na proa, que ruge como um dragão enorme. Tripulação: 23 orcs, 40 goblins, 4 hobgoblins, 12 kobolds e 2 bugbears, todos com medo e admiração dela; o imediato é um ogro chamado Yem, cujo método de disciplina costuma ser fatal. Bandeira: asa de dragão vermelha em fundo negro.

PALE PROW
Navio velho, de casco desbotado e velas roídas por ratos, que esconde velocidade e ferocidade. É um navio de guerra caindo aos pedaços, com um leme ornamentado de osso e madeira que não está ligado à roda do timão: é operado por seis crias de vampiro, que o giram à ordem do capitão. Não navega sob o sol e é sempre precedido de uma névoa pesada que aparece sem aviso. Dizem que nunca foi tocado por carpinteiro, apesar das avarias — ninguém sabe como é reparado. Comanda o capitão Ineca Sufocan, elfo vampiro leal e mau, que navega de uma ilha escondida pela névoa; procura um coração de pérola com gotas de sangue seco da amante verdadeira, que trocou de mãos por décadas. O resto da tripulação são servos mortos-vivos, corpóreos e fantasmagóricos; necromantes são atraídos ao navio quando ele se aproxima de terra. Bandeira: caveira prateada em campo branco, com presas de prata.

DREADNAUGHT
Navio de guerra pesado coberto de placas de ferro queimado sobre madeira cor de carvão. Sem escotilhas, sem fendas de remo, sem mastro: a superfície rebitada é perfeita. Na popa há uma cabine reforçada com barras de aço, de onde pulsa um brilho vermelho fosco. O capitão é o mago e inventor louco Vigr Thrass, humano caótico e mau, que enlouqueceu ao encontrar um tomo com rituais para animar construtos. Saqueia navios mercantes e da marinha, usa uma armadura mágica de placas que dá força e velocidade sobrenaturais sem atrapalhar a conjuração, e se mistura às comunidades costeiras fingindo ser um mercador bondoso atrás de tripulantes — na verdade procura escravos para limpar e reparar seus autômatos. Tripulação: 12 armaduras animadas e várias espadas voadoras fazendo tarefas, com uma dúzia de escravos humanoides a bordo.""",
    },
]


def cards_of(kind: str) -> list[dict]:
    """Cards de um grupo."""
    if kind == "backgrounds":
        return BACKGROUNDS
    if kind == "items":
        return ITEMS
    if kind == "npcs":
        return NPCS
    if kind == "factions":
        return FACTIONS
    if kind == "locations":
        return LOCATIONS
    if kind == "region":
        return REGION
    raise ValueError(f"grupo desconhecido: {kind}")


LOCATION_TITLE = re.compile(r"^Local (\d+): (.*)$")
REGION_TITLE = re.compile(r"^Região: (.*)$")
SUBAREA_TITLE = re.compile(r"^([^:]+): (.*)$")


def board_titles(kind: str, cards: list[dict]) -> list[str]:
    """Título do card no board, já no formato da coluna separada.

    Os títulos do livro trazem o tipo no prefixo ("Local 01:", "Região:") e a
    sub-área repete o nome da região ("Ilha da Abadia: Dunas de Crânios"). Com
    as colunas separadas o prefixo sai; o local fica com o número do livro e a
    região com o número dela, que a sub-área segue ("03.1").
    """
    if kind == "locations":
        return [LOCATION_TITLE.sub(r"\1 \2", card["title"]) for card in cards]
    if kind != "region":
        return [card["title"] for card in cards]

    titles: list[str] = []
    region = 0
    subarea = 0
    for card in cards:
        title = card["title"]
        match = REGION_TITLE.match(title)
        if match:
            region += 1
            subarea = 0
            titles.append(f"{region:02d} {match.group(1)}")
            continue
        subarea += 1
        name = SUBAREA_TITLE.match(title)
        titles.append(f"{region:02d}.{subarea} {name.group(2) if name else title}")
    return titles


def quote(text: str) -> str:
    """Dollar-quoting: o texto dos cards tem aspas de todo tipo."""
    tag = "$card$"
    while tag in text:
        tag = "$card_" + tag
    return f"{tag}{text}{tag}"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument(
        "--kind",
        action="append",
        choices=sorted(SECTIONS),
        help="grupo a gerar; repetível (padrão: todos)",
    )
    parser.add_argument("--out", default="", help="arquivo .sql (padrão: stdout)")
    args = parser.parse_args()

    kinds = args.kind or ["backgrounds", "items", "npcs", "factions", "locations", "region"]
    lines = [
        "-- Cards de Ghosts of Saltmarsh (backgrounds, itens, NPCs, facções,",
        "-- locais e região), gerado por scripts/import-gos-cards.py.",
        "BEGIN;",
    ]
    total = 0
    for kind in kinds:
        cards = cards_of(kind)
        titles = board_titles(kind, cards)
        base = POSITIONS[kind]
        for index, card in enumerate(cards):
            notes = f"Livro: Ghosts of Saltmarsh, {card['page']}\n\n" + card["notes"]
            lines.append(
                "INSERT INTO tasks (project_id, section_id, title, notes, position) VALUES ("
                f"'{CAMPAIGN}', '{SECTIONS[kind]}', {quote(titles[index])}, {quote(notes)}, "
                f"{base + index * 10}) ON CONFLICT DO NOTHING;"
            )
            total += 1
    lines.append("COMMIT;")

    sql = "\n".join(lines) + "\n"
    if args.out:
        from pathlib import Path

        Path(args.out).write_text(sql, encoding="utf-8")
        print(f"{total} cards em {args.out}", file=sys.stderr)
    else:
        sys.stdout.write(sql)
    return 0


if __name__ == "__main__":
    sys.exit(main())
