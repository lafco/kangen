-- Vínculo do NPC com o catálogo de espécies e de classes.
--
-- O NPC continua sendo um card (`tasks`) com a ficha em `npc_sheets`. Aqui
-- entram as referências ao livro: a espécie e a classe, com o nível na classe.
-- Uma classe só: multiclasse fica para quando houver uso na mesa (o formato
-- com várias classes exige uma tabela de níveis por classe).
--
-- `ON DELETE SET NULL` porque apagar um item do catálogo não pode apagar o
-- NPC: o vínculo some e o resto da ficha fica.

ALTER TABLE npc_sheets
    ADD COLUMN species_id uuid REFERENCES dnd_species (id) ON DELETE SET NULL;
ALTER TABLE npc_sheets
    ADD COLUMN class_id uuid REFERENCES dnd_classes (id) ON DELETE SET NULL;
ALTER TABLE npc_sheets
    ADD COLUMN class_level integer CHECK (class_level IS NULL OR class_level BETWEEN 1 AND 20);

CREATE INDEX npc_sheets_species_idx ON npc_sheets (species_id);
CREATE INDEX npc_sheets_class_idx ON npc_sheets (class_id);
