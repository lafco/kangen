-- Vínculo entre cards: um card pode ter um card "pai" (e, assim, cards filhos).
-- Ao remover o pai, os filhos são removidos junto (cascata).

ALTER TABLE tasks ADD COLUMN parent_id uuid REFERENCES tasks (id) ON DELETE CASCADE;
CREATE INDEX tasks_parent_idx ON tasks (parent_id);
