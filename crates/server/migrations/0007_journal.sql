-- Notas/Diário: um projeto-container para os cards criados nas anotações,
-- mais as anotações (markdown) por dia.

-- Projeto especial (sem visão de Kanban) que guarda os cards das anotações.
ALTER TABLE projects ADD COLUMN is_journal boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX projects_journal_unique ON projects (is_journal) WHERE is_journal;

INSERT INTO projects (id, name, description, color, position, is_journal)
VALUES (gen_random_uuid(), 'Notas', 'Cards criados nas anotações do dia', '#8b93a1', 0, true);

-- Anotações: várias por data, na ordem de `position`.
CREATE TABLE journal_entries (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    entry_date date NOT NULL,
    position   double precision NOT NULL DEFAULT 0,
    content    text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX journal_entries_date_idx ON journal_entries (entry_date, position);
