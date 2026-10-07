-- Fase 0: esquema inicial (projetos, seções, tarefas).
-- Ordenação por "fractional index": position é um double; inserir entre dois
-- itens usa a média das posições vizinhas.

CREATE TABLE projects (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name        text NOT NULL,
    description text NOT NULL DEFAULT '',
    position    double precision NOT NULL DEFAULT 0,
    archived    boolean NOT NULL DEFAULT false,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sections (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id uuid NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    name       text NOT NULL,
    position   double precision NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX sections_project_position_idx ON sections (project_id, position);

CREATE TABLE tasks (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id uuid NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    -- Coluna/seção atual. NULL = inbox/backlog.
    section_id uuid REFERENCES sections (id) ON DELETE SET NULL,
    -- Subtarefa: aponta para a tarefa-mãe.
    parent_id  uuid REFERENCES tasks (id) ON DELETE CASCADE,
    title      text NOT NULL,
    notes      text NOT NULL DEFAULT '',
    completed  boolean NOT NULL DEFAULT false,
    priority   smallint NOT NULL DEFAULT 0,
    due_date   date,
    position   double precision NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX tasks_project_idx ON tasks (project_id);
CREATE INDEX tasks_section_position_idx ON tasks (section_id, position);
CREATE INDEX tasks_parent_idx ON tasks (parent_id);
