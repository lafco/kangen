-- Magias que uma ficha de NPC conhece.
--
-- O NPC é um card do acervo e a ficha (`npc_sheets`) é o detalhe narrativo; o
-- stat block vem do bestiário. A magia que ele conjura mora no catálogo único
-- (`spells`), como no vínculo do monstro (`0041_monster_spells.sql`): aqui fica
-- só a frequência com que ele a usa.
--
-- Sem `slots`: os espaços por nível são do stat block que o NPC usa, não da
-- ficha. `usage` é o rótulo do livro em inglês ("At Will", "1/Day",
-- "Prepared"), traduzido na UI com o resto do vocabulário fixo.

CREATE TABLE npc_sheet_spells (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    npc_sheet_id  uuid NOT NULL REFERENCES npc_sheets (id) ON DELETE CASCADE,
    spell_id      uuid NOT NULL REFERENCES spells (id) ON DELETE CASCADE,
    -- "At Will", "1/Day", "2/Day Each", "Prepared".
    usage         text NOT NULL DEFAULT 'Prepared',
    -- Ordem em que o mestre quer ler as magias na ficha.
    position      double precision NOT NULL DEFAULT 0,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    -- A mesma magia pode aparecer em duas frequências.
    UNIQUE (npc_sheet_id, spell_id, usage)
);

CREATE INDEX npc_sheet_spells_sheet_idx ON npc_sheet_spells (npc_sheet_id, position);
-- Consulta reversa: qual NPC conhece esta magia.
CREATE INDEX npc_sheet_spells_spell_idx ON npc_sheet_spells (spell_id);
