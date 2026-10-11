-- Fase 6: remove o conceito de subtarefa.
-- A decomposição de uma tarefa passa a ser feita apenas pelo checklist.

DROP INDEX IF EXISTS tasks_parent_idx;

ALTER TABLE tasks
    DROP COLUMN IF EXISTS parent_id;
