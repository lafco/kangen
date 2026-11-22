-- Vínculos de nota com o catálogo do PHB 2024: classe, espécie, antecedente e
-- talento.
--
-- O `@` das notas já vinculava card, ficha, monstro, magia e item (0053). O
-- resto do acervo do livro também é citável: a nota do mundo precisa apontar
-- para a classe (o Mago), a espécie, o antecedente e o talento. O desenho é o
-- mesmo: uma linha por alvo, cascade ao apagar o alvo e índice único por nota,
-- com a regra de alvo único valendo para as nove colunas.
--
-- Os nomes `class_id`, `species_id`, `background_id` e `feat_id` seguem as
-- tabelas de origem (`dnd_classes`, `dnd_species`, `dnd_backgrounds`,
-- `dnd_feats`).

ALTER TABLE journal_links
    ADD COLUMN class_id uuid REFERENCES dnd_classes (id) ON DELETE CASCADE,
    ADD COLUMN species_id uuid REFERENCES dnd_species (id) ON DELETE CASCADE,
    ADD COLUMN background_id uuid REFERENCES dnd_backgrounds (id) ON DELETE CASCADE,
    ADD COLUMN feat_id uuid REFERENCES dnd_feats (id) ON DELETE CASCADE;

ALTER TABLE journal_links DROP CONSTRAINT journal_links_one_target;

ALTER TABLE journal_links
    ADD CONSTRAINT journal_links_one_target CHECK (
        (task_id IS NOT NULL)::int
        + (character_id IS NOT NULL)::int
        + (monster_id IS NOT NULL)::int
        + (spell_id IS NOT NULL)::int
        + (item_id IS NOT NULL)::int
        + (class_id IS NOT NULL)::int
        + (species_id IS NOT NULL)::int
        + (background_id IS NOT NULL)::int
        + (feat_id IS NOT NULL)::int = 1
    );

CREATE UNIQUE INDEX journal_links_class_unique ON journal_links (entry_id, class_id)
    WHERE class_id IS NOT NULL;
CREATE UNIQUE INDEX journal_links_species_unique ON journal_links (entry_id, species_id)
    WHERE species_id IS NOT NULL;
CREATE UNIQUE INDEX journal_links_background_unique ON journal_links (entry_id, background_id)
    WHERE background_id IS NOT NULL;
CREATE UNIQUE INDEX journal_links_feat_unique ON journal_links (entry_id, feat_id)
    WHERE feat_id IS NOT NULL;
