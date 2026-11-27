-- Ficha de NPC (cards da coluna NPCs da campanha).
--
-- O NPC continua sendo um card do acervo (título, notas, checklist, links em
-- sessões). A ficha é o detalhe narrativo: uma linha só por card, criada no
-- primeiro salvamento (o resumo no card é opcional).
--
-- Não tem `project_id`: a campanha vem do card (`tasks.project_id`), evitando
-- que a ficha aponte para uma campanha diferente da do card.
--
-- `monster_id` só aponta para o stat block do bestiário; o NPC não guarda
-- números próprios de combate.

CREATE TABLE npc_sheets (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id      uuid NOT NULL UNIQUE REFERENCES tasks (id) ON DELETE CASCADE,
    -- Identidade.
    alias        text NOT NULL DEFAULT '',
    portrait_url text NOT NULL DEFAULT '',
    color        text NOT NULL DEFAULT '',
    occupation   text NOT NULL DEFAULT '',
    faction      text NOT NULL DEFAULT '',
    location     text NOT NULL DEFAULT '',
    attitude     text NOT NULL DEFAULT 'unknown'
        CHECK (attitude IN ('ally', 'friendly', 'neutral', 'hostile', 'unknown')),
    status       text NOT NULL DEFAULT 'alive'
        CHECK (status IN ('alive', 'dead', 'missing')),
    -- Resumo curto: é a linha que aparece no card do board.
    summary      text NOT NULL DEFAULT '',
    -- História.
    appearance   text NOT NULL DEFAULT '',
    personality  text NOT NULL DEFAULT '',
    motivation   text NOT NULL DEFAULT '',
    history      text NOT NULL DEFAULT '',
    -- Ganchos, vínculos e notas do mestre no mesmo campo de texto livre.
    hooks        text NOT NULL DEFAULT '',
    -- Combatente: stat block do bestiário usado quando o NPC entra no combate.
    monster_id   uuid REFERENCES monsters (id) ON DELETE SET NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX npc_sheets_task_idx ON npc_sheets (task_id);
