-- Talento de origem da ficha passa a apontar para o catálogo.
--
-- `character_entries` com `kind = 'feat'` guardava só o nome: o talento que o
-- antecedente concede ("Iniciado em Magia (Clérigo)") ficava como texto, sem o
-- texto do livro na ficha e sem a pendência conseguir fechar.
--
-- Agora a linha pode apontar para `dnd_feats`, como a magia aponta para
-- `spells` (`0049_entry_spell.sql`) e o equipamento para `dnd_items`
-- (`0060_equipment_items.sql`). A linha continua sendo um retrato: o nome fica
-- como o antecedente o imprime (a variante "(Clérigo)" diz qual lista de magias
-- foi escolhida) e o vínculo só abre o card do livro. Desvincular ou apagar o
-- talento do catálogo não apaga a linha — por isso SET NULL.

ALTER TABLE character_entries
    ADD COLUMN feat_id uuid REFERENCES dnd_feats (id) ON DELETE SET NULL;

-- Consulta reversa: quais fichas têm este talento.
CREATE INDEX character_entries_feat_idx ON character_entries (feat_id)
    WHERE feat_id IS NOT NULL;
