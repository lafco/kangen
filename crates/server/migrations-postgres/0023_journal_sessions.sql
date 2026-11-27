-- Notas de sessão das campanhas (módulo Mesa).
--
-- A mesma tabela das anotações diárias ganha `title` e `project_id`. Nota com
-- `project_id` é uma sessão da campanha e não tem data; nota sem `project_id`
-- continua sendo a anotação do dia (essas têm `entry_date`).

ALTER TABLE journal_entries ALTER COLUMN entry_date DROP NOT NULL;
ALTER TABLE journal_entries ADD COLUMN title text NOT NULL DEFAULT '';
ALTER TABLE journal_entries ADD COLUMN project_id uuid REFERENCES projects (id) ON DELETE CASCADE;

CREATE INDEX journal_entries_project_idx ON journal_entries (project_id, position, created_at);
