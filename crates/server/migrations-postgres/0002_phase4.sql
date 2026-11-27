-- Fase 4: etiquetas, comentários, checklist, histórico e busca em tarefas.

-- Etiquetas por projeto ------------------------------------------------------
CREATE TABLE labels (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id uuid NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    name       text NOT NULL,
    color      text NOT NULL DEFAULT '#4f8cff',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX labels_project_idx ON labels (project_id);
CREATE UNIQUE INDEX labels_project_name_key ON labels (project_id, lower(name));

-- N:N tarefas <-> etiquetas ---------------------------------------------------
CREATE TABLE task_labels (
    task_id  uuid NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
    label_id uuid NOT NULL REFERENCES labels (id) ON DELETE CASCADE,
    PRIMARY KEY (task_id, label_id)
);

CREATE INDEX task_labels_label_idx ON task_labels (label_id);

-- Comentários ----------------------------------------------------------------
CREATE TABLE comments (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id    uuid NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
    body       text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX comments_task_idx ON comments (task_id, created_at);

-- Checklist ------------------------------------------------------------------
CREATE TABLE checklist_items (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id    uuid NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
    content    text NOT NULL,
    done       boolean NOT NULL DEFAULT false,
    position   double precision NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX checklist_items_task_idx ON checklist_items (task_id, position);

-- Histórico / atividade ------------------------------------------------------
CREATE TABLE activities (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id    uuid NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
    project_id uuid NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    kind       text NOT NULL,
    detail     text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX activities_task_idx ON activities (task_id, created_at DESC);
CREATE INDEX activities_project_idx ON activities (project_id, created_at DESC);

-- Busca full-text em tarefas -------------------------------------------------
-- Coluna gerada (precisa de config explícita para ser imutável).
ALTER TABLE tasks ADD COLUMN search tsvector
    GENERATED ALWAYS AS (
        to_tsvector('portuguese', coalesce(title, '') || ' ' || coalesce(notes, ''))
    ) STORED;

CREATE INDEX tasks_search_idx ON tasks USING gin (search);
