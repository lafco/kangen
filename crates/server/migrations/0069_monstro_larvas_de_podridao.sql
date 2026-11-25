-- O enxame de larvas de podridão ganha o bloco de estatística que faltava.
--
-- O catálogo do bestiário vem do 5e.tools (`source = 'GoS'`), e nesse registro a
-- criatura veio só com nome e tipo: AC 10, 0 pontos de vida, atributos 10 e sem
-- ações. O card "05.3 Porão: os enxames do cadáver" usa o enxame e o livro dá o
-- bloco completo (Ghosts of Saltmarsh, apêndice C, CR 1/2 e 100 XP). Sem isso o
-- combate começa com 0 pontos de vida e sem ataque, então o encontro do porão
-- não roda.
--
-- O texto em inglês fica em `traits`/`actions` e o português em `translation`,
-- como nos outros monstros. É idempotente: só toca a linha que ainda está vazia.

UPDATE monsters SET
    cr = '1/2',
    cr_value = 0.5,
    xp = 100,
    ac = 8,
    hp_average = 22,
    hp_formula = '5d8',
    initiative_bonus = -2,
    speed = '{"walk": 5, "climb": 5}'::jsonb,
    strength = 2,
    dexterity = 7,
    constitution = 10,
    intelligence = 1,
    wisdom = 2,
    charisma = 1,
    passive_perception = 6,
    alignment = '{U}'::text[],
    resistances = '[{"kind":"piercing","note":""},{"kind":"slashing","note":""}]'::jsonb,
    condition_immunities = '[{"kind":"charmed","note":""},{"kind":"frightened","note":""},{"kind":"grappled","note":""},{"kind":"paralyzed","note":""},{"kind":"petrified","note":""},{"kind":"prone","note":""},{"kind":"restrained","note":""}]'::jsonb,
    senses = '[{"note":"","type":"blindsight","range":10}]'::jsonb,
    traits = '[{"name":"Swarm","body":"The swarm can occupy another creature''s space and vice versa, and the swarm can move through any opening large enough for a Tiny maggot. The swarm can''t regain hit points or gain temporary hit points."}]'::jsonb,
    actions = '[{"name":"Bites","body":"Melee Weapon Attack: +0 to hit, reach 0 ft., one creature in the swarm''s space. Hit: The target is infested by 1d4 rot grubs. At the start of each of the target''s turns, the target takes 1d6 piercing damage per rot grub infesting it. Applying fire to the bite wound before the end of the target''s next turn deals 1 fire damage to the target and kills these rot grubs. After this time, these rot grubs are too far under the skin to be burned. If a target infested by rot grubs ends its turn with 0 hit points, it dies as the rot grubs burrow into its heart and kill it. Any effect that cures disease kills all rot grubs infesting the target."}]'::jsonb,
    translation = '{"name":"Enxame de Larvas de Podridão","traits":[{"name":"Enxame","body":"O enxame pode ocupar o espaço de outra criatura e vice-versa, e pode atravessar qualquer abertura grande o bastante para uma larva Miúda. O enxame não recupera pontos de vida nem ganha pontos de vida temporários."}],"actions":[{"name":"Mordida","body":"Teste de Ataque Corpo a Corpo: +0 para acertar, alcance 0 m, uma criatura no espaço do enxame. Acerto: o alvo é infestado por 1d4 larvas de podridão. No início de cada turno do alvo, ele sofre 1d6 de dano perfurante por larva que o infesta. Aplicar fogo no ferimento antes do fim do próximo turno do alvo causa 1 de dano de fogo e mata essas larvas. Depois disso, as larvas estão fundo demais sob a pele para serem queimadas. Se um alvo infestado termina o turno com 0 pontos de vida, morre quando as larvas chegam ao coração. Qualquer efeito que cure doenças mata todas as larvas que infestam o alvo."}],"bonus_actions":[],"reactions":[],"legendary_actions":[],"lair_actions":"","regional_effects":""}'::jsonb,
    translated_at = now(),
    updated_at = now()
WHERE name = 'Swarm of Rot Grubs'
  AND source = 'GoS'
  AND hp_average = 0;
