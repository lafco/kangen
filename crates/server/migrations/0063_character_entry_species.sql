-- Traço de espécie da ficha passa a apontar para o catálogo de espécies.
--
-- `character_entries` com `kind = 'trait'` guardava só nome e texto: a ficha
-- nascia com "Traços de espécie" vazio, e o traço copiado do livro não tinha
-- como abrir o card da espécie nem como ser trocado junto com ela.
--
-- Agora a linha pode apontar para `dnd_species`, como o talento aponta para
-- `dnd_feats` (`0061_character_entry_feat.sql`). O vínculo é da linha com a
-- espécie, não com o traço: o livro guarda os traços em `traits` (JSONB), sem
-- id próprio, então `species_id` diz de qual espécie a linha veio e o nome do
-- traço continua sendo o texto da ficha. É isso que permite trocar de espécie
-- e limpar só o que veio do livro, sem tocar no traço escrito à mão.
--
-- Apagar a espécie do catálogo não apaga o traço: a linha vira texto de casa.
-- Por isso SET NULL.

ALTER TABLE character_entries
    ADD COLUMN species_id uuid REFERENCES dnd_species (id) ON DELETE SET NULL;

-- Consulta reversa: quais fichas usam esta espécie.
CREATE INDEX character_entries_species_idx ON character_entries (species_id)
    WHERE species_id IS NOT NULL;
