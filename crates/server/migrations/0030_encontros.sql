-- Encontro de combate (cards da coluna Encontros da campanha).
--
-- O encontro é um card do acervo que monta o combate a partir do bestiário:
-- cada monstro do encontro é uma linha de `encounter_monsters`, com a
-- quantidade que entra na iniciativa. O título do card é o nome do encontro e
-- as notas são a descrição.
--
-- `tasks.monster_count` é o total cacheado (soma das quantidades): o card
-- mostra "6 monstros" na lista sem precisar carregar os monstros de cada um.
--
-- A numeração salta de 0027 para 0030 de propósito: o bestiário (0027 e 0028)
-- foi escrito em paralelo, em outro ramo.

ALTER TABLE tasks ADD COLUMN monster_count integer NOT NULL DEFAULT 0
    CHECK (monster_count >= 0);
ALTER TABLE tasks ADD COLUMN loot text NOT NULL DEFAULT '';

CREATE TABLE encounter_monsters (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id    uuid NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
    -- O monstro pode ser do bestiário global ou homebrew da campanha.
    monster_id uuid NOT NULL REFERENCES monsters (id) ON DELETE CASCADE,
    quantity   integer NOT NULL DEFAULT 1 CHECK (quantity > 0),
    position   double precision NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (task_id, monster_id)
);

CREATE INDEX encounter_monsters_task_idx ON encounter_monsters (task_id, position);
