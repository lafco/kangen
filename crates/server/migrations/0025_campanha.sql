-- Campanha de RPG (perfil `dnd`): sessão, cards de origem e mapas.
--
-- A sessão é onde se planeja a próxima noite e se guarda o histórico do que já
-- foi jogado. A nota de mundo (`kind = 'note'`) é o texto corrido da campanha,
-- sem data. As duas vivem em `journal_entries` com `project_id` (a campanha).

ALTER TABLE journal_entries ADD COLUMN kind text NOT NULL DEFAULT 'session'
    CHECK (kind IN ('session', 'note'));

-- Sessões existentes continuam sendo sessões; anotações diárias (sem
-- `project_id`) são notas.
UPDATE journal_entries SET kind = 'note' WHERE project_id IS NULL;

CREATE INDEX journal_entries_kind_idx ON journal_entries (project_id, kind);

-- Card criado a partir de uma sessão (origem do card), como `plant_id` nas
-- Plantas. A sessão lista o que foi criado nela.
ALTER TABLE tasks ADD COLUMN session_id uuid REFERENCES journal_entries (id) ON DELETE SET NULL;
CREATE INDEX tasks_session_idx ON tasks (session_id);

-- Mapa da campanha: até aqui o canvas só sabia a qual perfil pertencia, então
-- um mapa do mundo não tinha campanha.
ALTER TABLE canvases ADD COLUMN project_id uuid REFERENCES projects (id) ON DELETE CASCADE;
CREATE INDEX canvases_project_idx ON canvases (project_id, position);
