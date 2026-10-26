-- Ordem manual dos cards dentro de cada dia do calendário/Agenda.
-- `position` continua controlando a ordem no board (por seção); `due_position`
-- controla apenas a ordem dos cards que compartilham o mesmo vencimento.

ALTER TABLE tasks ADD COLUMN due_position double precision NOT NULL DEFAULT 0;

-- Preserva a ordem atual em cada dia (mesmo critério usado pela Agenda antes).
WITH ranked AS (
    SELECT id,
           (row_number() OVER (
               PARTITION BY due_date
               ORDER BY position, created_at
           ))::double precision AS rn
    FROM tasks
    WHERE due_date IS NOT NULL
)
UPDATE tasks t
SET due_position = ranked.rn
FROM ranked
WHERE t.id = ranked.id;

CREATE INDEX tasks_due_position_idx ON tasks (due_date, due_position);
