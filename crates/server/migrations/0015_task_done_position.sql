-- Ordem manual dos cards concluídos na coluna virtual "Done" do board.
-- `position` continua controlando as colunas normais; `done_position` apenas a Done.

ALTER TABLE tasks ADD COLUMN done_position double precision NOT NULL DEFAULT 0;

-- Preserva uma ordem inicial nos concluídos já existentes: mais recentes no topo.
WITH ranked AS (
    SELECT id,
           (row_number() OVER (
               PARTITION BY project_id
               ORDER BY updated_at DESC, created_at DESC
           ))::double precision AS rn
    FROM tasks
    WHERE completed
)
UPDATE tasks t
SET done_position = ranked.rn
FROM ranked
WHERE t.id = ranked.id;

CREATE INDEX tasks_done_position_idx ON tasks (project_id, done_position) WHERE completed;
