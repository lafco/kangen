-- Loot do encontro: itens do acervo + ouro disponível.
--
-- Antes o loot era um texto solto no card (`tasks.loot`). Agora o encontro
-- aponta para os cards da coluna Equipment da campanha, como o encontro já
-- aponta para o bestiário em `encounter_monsters`: cada linha é um item com a
-- quantidade que o grupo pode pegar.
--
-- `tasks.loot_gold` é o ouro disponível no encontro (em peças de ouro), o
-- número que o mestre lê em voz alta quando o grupo revira o baú.
--
-- `tasks.loot_count` é o total cacheado (soma das quantidades): o card mostra
-- "3 itens" na lista sem carregar os itens de cada encontro.
--
-- A numeração salta para 0036 de propósito: 0033–0035 estão em outro ramo
-- (magias, classes e fichas de NPC).

ALTER TABLE tasks ADD COLUMN loot_gold integer NOT NULL DEFAULT 0
    CHECK (loot_gold >= 0);
ALTER TABLE tasks ADD COLUMN loot_count integer NOT NULL DEFAULT 0
    CHECK (loot_count >= 0);

CREATE TABLE loot_items (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    -- Card do encontro.
    task_id    uuid NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
    -- Card de equipamento do acervo (coluna Equipment da campanha).
    item_id    uuid NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
    quantity   integer NOT NULL DEFAULT 1 CHECK (quantity > 0),
    position   double precision NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (task_id, item_id)
);

CREATE INDEX loot_items_task_idx ON loot_items (task_id, position);
CREATE INDEX loot_items_item_idx ON loot_items (item_id);
