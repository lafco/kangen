-- Equipamento da ficha passa a apontar para o catálogo de itens.
--
-- `character_entries` com `kind = 'equipment'` já guardava nome e quantidade,
-- mas o item adicionado era só texto: não havia como abrir a ficha do catálogo
-- nem saber que aquele "Escudo" é o escudo do PHB.
--
-- Agora a linha pode apontar para `dnd_items`, como a magia aponta para
-- `spells` (`0049_entry_spell.sql`). A linha continua sendo um retrato: ao
-- vincular, o nome é copiado do catálogo, e o mestre pode ajustar quantidade e
-- notas na ficha. Desvincular (ou apagar o item do catálogo) não apaga a
-- linha — o equipamento vira de casa, como era antes. Por isso SET NULL.

ALTER TABLE character_entries
    ADD COLUMN item_id uuid REFERENCES dnd_items (id) ON DELETE SET NULL;

-- Consulta reversa: quais fichas carregam este item.
CREATE INDEX character_entries_item_idx ON character_entries (item_id)
    WHERE item_id IS NOT NULL;
