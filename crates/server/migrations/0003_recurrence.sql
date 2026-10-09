-- Recorrência de tarefas (Fase 6).
-- Modelo "avança ao concluir": uma única tarefa cuja due_date é recalculada
-- quando é marcada como concluída.

ALTER TABLE tasks
    ADD COLUMN recurrence_freq text,
    ADD COLUMN recurrence_interval integer NOT NULL DEFAULT 1;

ALTER TABLE tasks
    ADD CONSTRAINT tasks_recurrence_freq_check
    CHECK (
        recurrence_freq IS NULL
        OR recurrence_freq IN ('daily', 'weekly', 'monthly', 'yearly')
    );

ALTER TABLE tasks
    ADD CONSTRAINT tasks_recurrence_interval_check CHECK (recurrence_interval >= 1);

-- Ajuda a listar/ordenar tarefas recorrentes.
CREATE INDEX tasks_recurrence_idx ON tasks (recurrence_freq)
    WHERE recurrence_freq IS NOT NULL;
