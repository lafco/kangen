-- Vínculos de uma nota com cards e fichas.
--
-- Cada linha liga uma anotação a um card (tarefa) OU a uma ficha. Serve para a
-- sessão da campanha listar o que foi preparado (cards) e quem participou
-- (fichas). Apagar a nota, o card ou a ficha leva os vínculos junto.

CREATE TABLE journal_links (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    entry_id     uuid NOT NULL REFERENCES journal_entries (id) ON DELETE CASCADE,
    task_id      uuid REFERENCES tasks (id) ON DELETE CASCADE,
    character_id uuid REFERENCES characters (id) ON DELETE CASCADE,
    created_at   timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT journal_links_one_target CHECK (
        (task_id IS NOT NULL AND character_id IS NULL) OR
        (task_id IS NULL AND character_id IS NOT NULL)
    )
);

CREATE INDEX journal_links_entry_idx ON journal_links (entry_id, created_at);
CREATE UNIQUE INDEX journal_links_task_unique ON journal_links (entry_id, task_id)
    WHERE task_id IS NOT NULL;
CREATE UNIQUE INDEX journal_links_character_unique ON journal_links (entry_id, character_id)
    WHERE character_id IS NOT NULL;
