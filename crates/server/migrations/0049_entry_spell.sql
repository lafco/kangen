-- Magia da ficha de personagem passa a apontar para o catálogo.
--
-- `character_entries` com `kind = 'spell'` guardava nome, nível, tempo,
-- alcance e marcadores como texto solto: a mesma magia escrita de novo em cada
-- ficha que a conhece. Agora a linha pode apontar para `spells`, como o
-- monstro (`0041_monster_spells.sql`) e o NPC (`0048_npc_sheet_spells.sql`).
--
-- A linha continua sendo um retrato: ao vincular, os campos são copiados do
-- catálogo (nome, nível, tempo, alcance, concentração, ritual, material) e o DM
-- pode ajustá-los na ficha. Desvincular não apaga o texto — a magia vira de
-- casa, como era antes. Por isso `ON DELETE SET NULL`, e não `CASCADE`.

ALTER TABLE character_entries
    ADD COLUMN spell_id uuid REFERENCES spells (id) ON DELETE SET NULL;

-- Consulta reversa: quais fichas conhecem esta magia.
CREATE INDEX character_entries_spell_idx ON character_entries (spell_id)
    WHERE spell_id IS NOT NULL;
