-- Os itens mágicos de Ghosts of Saltmarsh saem do board e entram no catálogo.
--
-- Até aqui o acervo da campanha tinha a coluna `Equipment` (cards de tarefa) e
-- o catálogo da Mesa tinha os itens dos livros (`dnd_items`). São a mesma
-- coisa: o card de equipamento era o item. A coluna fica só com a cópia
-- duplicada dos seis itens do livro, então ela sai e o texto passa para o
-- catálogo, com os campos que o card do board não tinha (raridade,
-- sintonização, tipo e página).
--
-- O texto em português veio dos cards criados por `scripts/import-gos-cards.py`
-- (`kind = items`); o nome do livro fica em `name` e o português em
-- `translation->>'name'`, como nos outros catálogos. A linha "Aventura: …" de
-- cada card é nota do mestre e vai para `notes`.
--
-- A coluna `Equipment` também existia no projeto `Dnd`, vazia. As duas saem.

INSERT INTO dnd_items
    (source, name, source_page, kind, type_code, item_type, rarity, attunement, body, notes, translation)
VALUES
    (
        'GoS', 'Charm of Plant Command', 229, 'magic', 'W', 'Wondrous Item', 'rare',
        'Requires Attunement',
        $body$Um amuleto do tamanho de um punho, feito de um feixe de caules secos enrolados em fio de prata. Preso a uma tira de couro, costuma ser usado no pescoço ou no cinto.

O amuleto tem 3 cargas. Enquanto o carrega, você pode gastar 1 carga com uma ação para conjurar falar com plantas. Durante a magia, também tem vantagem em testes de Carisma para influenciar o comportamento, o humor e a atitude de plantas. O amuleto recupera todas as cargas ao amanhecer.$body$,
        'Aventura: O Destino de Tammeraut',
        '{"name": "Amuleto de Comando de Plantas"}'::jsonb
    ),
    (
        'GoS', 'Cursed Luckstone', 229, 'magic', 'W', 'Wondrous Item', 'uncommon',
        'Requires Attunement',
        $body$Uma pedra de rio plana, cinza e preta, gravada com um símbolo arcano desconhecido e fria ao toque. Enquanto a carrega, você pode ganhar vantagem em um teste de atributo à sua escolha. A pedra não pode ser usada assim de novo até o próximo amanhecer.

MALDICAO
O item é amaldiçoado. Sintonizar-se a ele amaldiçoa você até que seja alvo de remover maldição ou magia semelhante. Enquanto estiver amaldiçoado, não consegue se livrar da pedra: ela volta imediatamente para o seu bolso ou mochila. Depois de usar a magia da pedra, seus próximos dois testes de atributo são feitos com desvantagem.$body$,
        'Aventura: O Segredo Sinistro de Saltmarsh',
        '{"name": "Pedra da Sorte Amaldiçoada"}'::jsonb
    ),
    (
        'GoS', 'Helm of Underwater Action', 229, 'magic', 'W', 'Wondrous Item', 'uncommon',
        'Requires Attunement',
        $body$Enquanto usar este elmo de latão, você pode respirar debaixo d'água, ganha visão no escuro com alcance de 18 metros e ganha deslocamento de natação de 9 metros.$body$,
        'Aventuras: Perigo em Dunwater; O Destino de Tammeraut',
        '{"name": "Elmo de Ação Submarina"}'::jsonb
    ),
    (
        'GoS', 'Pipe of Remembrance', 229, 'magic', 'W', 'Wondrous Item', 'common',
        '',
        $body$Este cachimbo longo e delicado de madeira tem um fornilho de pedra de rio polida. Quando aceso, a fumaça exalada não se dissipa: fica ao redor de quem o usa. Depois de 10 minutos, a fumaça forma figuras em movimento que reencenam os feitos mais impressionantes e heroicos do portador por 5 minutos. Terminada a apresentação, a fumaça se dissipa. O cachimbo não pode ser usado assim de novo até o próximo amanhecer.$body$,
        'Aventura: O Segredo Sinistro de Saltmarsh',
        '{"name": "Cachimbo da Lembrança"}'::jsonb
    ),
    (
        'GoS', 'Pressure Capsule', 229, 'magic', 'W', 'Wondrous Item', 'common',
        '',
        $body$Uma cápsula pequena feita de cera de abelha misturada com areia e plantas aquáticas encantadas. Quem a consome ignora os efeitos de nadar em profundidades maiores que 30 metros (veja "Ambientes Incomuns" no capítulo 5 do Guia do Mestre).$body$,
        'Aventura: O Destino de Tammeraut',
        '{"name": "Cápsula de Pressão"}'::jsonb
    ),
    (
        'GoS', 'Sekolahian Worshiping Statuette', 229, 'magic', 'W', 'Wondrous Item', 'common',
        '',
        $body$Esculpida com perícia em arenito, esta estatueta de 30 cm mostra um tubarão se contorcendo na água com a boca aberta. Se qualquer animal marinho Miúdo chegar a 2,5 cm da boca da estatueta, o tubarão ganha vida por um instante e causa 1 de dano perfurante a ele. O tubarão não causa dano assim mais de uma vez por hora.$body$,
        'Aventura: O Inimigo Final',
        '{"name": "Estatueta de Adoração Sekolahiana"}'::jsonb
    )
ON CONFLICT DO NOTHING;

-- Os cards que viraram item saem do board: sem isso a coluna apagada deixaria
-- seis tarefas soltas no projeto da campanha.
DELETE FROM tasks t
USING sections s, projects p
WHERE s.id = t.section_id
  AND p.id = s.project_id
  AND p.profile = 'dnd'
  AND NOT p.is_mesa
  AND lower(btrim(s.name)) IN ('equipment', 'equipamento')
  AND t.title IN (
      'Amuleto de Comando de Plantas (Charm of Plant Command)',
      'Pedra da Sorte Amaldiçoada (Cursed Luckstone)',
      'Elmo de Ação Submarina (Helm of Underwater Action)',
      'Cachimbo da Lembrança (Pipe of Remembrance)',
      'Cápsula de Pressão (Pressure Capsule)',
      'Estatueta de Adoração Sekolahiana (Sekolahian Worshiping Statuette)'
  );

-- A coluna sai das campanhas. Se sobrar card (item de casa que não é do livro),
-- a coluna fica: nada é apagado no escuro.
DELETE FROM sections s
USING projects p
WHERE p.id = s.project_id
  AND p.profile = 'dnd'
  AND NOT p.is_mesa
  AND lower(btrim(s.name)) IN ('equipment', 'equipamento')
  AND NOT EXISTS (SELECT 1 FROM tasks t WHERE t.section_id = s.id);
