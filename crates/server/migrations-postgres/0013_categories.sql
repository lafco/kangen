-- Categorias por projeto (substituem as antigas etiquetas).
-- Cada categoria pertence a um único projeto e é aplicável aos cards dele.

CREATE TABLE categories (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id uuid NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    name       text NOT NULL,
    color      text NOT NULL DEFAULT '#4f8cff',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX categories_project_idx ON categories (project_id);
CREATE UNIQUE INDEX categories_project_name_key ON categories (project_id, lower(name));

-- N:N cards <-> categorias.
CREATE TABLE task_categories (
    task_id     uuid NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
    category_id uuid NOT NULL REFERENCES categories (id) ON DELETE CASCADE,
    PRIMARY KEY (task_id, category_id)
);

CREATE INDEX task_categories_category_idx ON task_categories (category_id);
