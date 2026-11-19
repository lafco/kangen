-- Local do encontro e resumo dos monstros no card.
--
-- `tasks.place_id` aponta para o card de local onde o encontro acontece (a
-- coluna "Locais e regiões" da campanha). É um vínculo só: o encontro ocorre
-- em um lugar. A região sai do pai desse card (`parent_id` do local aponta
-- para a região), o mesmo vínculo pai/filho que o board já usa. Apagar o local
-- não apaga o encontro: o card fica sem local.
--
-- `tasks.encounter_summary` é o resumo dos monstros cacheado no card, no
-- formato "3x Goblin, 1x Ogre". É o que o board mostra sem carregar os
-- monstros de cada encontro — mesma ideia de `monster_count`. Como o nome do
-- monstro vem traduzido do bestiário e não muda, o cache só é refeito quando
-- a quantidade muda (veja `refresh_total` em routes/encounter_monsters.rs).

ALTER TABLE tasks ADD COLUMN place_id uuid REFERENCES tasks (id) ON DELETE SET NULL;
ALTER TABLE tasks ADD COLUMN encounter_summary text NOT NULL DEFAULT '';

CREATE INDEX tasks_place_idx ON tasks (place_id);

-- Cards que já têm monstros ganham o resumo agora: só a próxima mudança em
-- `refresh_total` o refaria.
UPDATE tasks t
SET encounter_summary = COALESCE(
    (SELECT string_agg(
                CASE WHEN em.quantity > 1 THEN em.quantity || 'x ' ELSE '' END || m.name,
                ', ' ORDER BY em.position, lower(m.name))
     FROM encounter_monsters em
     JOIN monsters m ON m.id = em.monster_id
     WHERE em.task_id = t.id), '')
WHERE t.monster_count > 0;
