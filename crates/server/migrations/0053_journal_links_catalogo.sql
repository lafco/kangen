-- Vínculos de nota com o catálogo da Mesa: monstros, magias e itens.
--
-- Até aqui `journal_links` (0025) ligava a anotação a um card (tarefa) ou a uma
-- ficha. Com o `@` nas notas de mundo o vínculo passa a valer também para o
-- que a nota cita do livro: o monstro, a magia e o item, cada um na sua coluna.
--
-- O desenho é o mesmo dos dois alvos originais: uma linha por alvo, cascade ao
-- apagar o alvo (o vínculo não sobrevive à ficha que ele aponta) e um índice
-- único por nota, para o `@` não vincular o mesmo item duas vezes. A regra de
-- alvo único continua: exatamente uma das cinco colunas preenchida.
--
-- O alvo é a linha do catálogo (global ou homebrew da campanha). "Usar nesta
-- campanha" copia a ficha e gera outro id, então o vínculo antigo continua
-- apontando para o original, como já acontecia com monstros nas sessões.

ALTER TABLE journal_links
    ADD COLUMN monster_id uuid REFERENCES monsters (id) ON DELETE CASCADE,
    ADD COLUMN spell_id uuid REFERENCES spells (id) ON DELETE CASCADE,
    ADD COLUMN item_id uuid REFERENCES dnd_items (id) ON DELETE CASCADE;

ALTER TABLE journal_links DROP CONSTRAINT journal_links_one_target;

ALTER TABLE journal_links
    ADD CONSTRAINT journal_links_one_target CHECK (
        (task_id IS NOT NULL)::int
        + (character_id IS NOT NULL)::int
        + (monster_id IS NOT NULL)::int
        + (spell_id IS NOT NULL)::int
        + (item_id IS NOT NULL)::int = 1
    );

CREATE UNIQUE INDEX journal_links_monster_unique ON journal_links (entry_id, monster_id)
    WHERE monster_id IS NOT NULL;
CREATE UNIQUE INDEX journal_links_spell_unique ON journal_links (entry_id, spell_id)
    WHERE spell_id IS NOT NULL;
CREATE UNIQUE INDEX journal_links_item_unique ON journal_links (entry_id, item_id)
    WHERE item_id IS NOT NULL;
