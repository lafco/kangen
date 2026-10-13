-- Mapa mental: quadros livres onde se posicionam cards (tarefas) e notas,
-- ligados por conexões (arestas).

CREATE TABLE canvases (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name       text NOT NULL,
    position   double precision NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- Cada nó é um card (referência a uma tarefa) ou uma nota (texto livre).
-- Posição (x, y) em coordenadas do mundo do canvas.
CREATE TABLE canvas_nodes (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    canvas_id  uuid NOT NULL REFERENCES canvases (id) ON DELETE CASCADE,
    kind       text NOT NULL,
    task_id    uuid REFERENCES tasks (id) ON DELETE CASCADE,
    text       text NOT NULL DEFAULT '',
    color      text NOT NULL DEFAULT '',
    x          double precision NOT NULL DEFAULT 0,
    y          double precision NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT canvas_nodes_kind CHECK (
        (kind = 'card' AND task_id IS NOT NULL) OR
        (kind = 'note' AND task_id IS NULL)
    )
);

CREATE INDEX canvas_nodes_canvas_idx ON canvas_nodes (canvas_id);

-- Conexões dirigidas entre nós do mesmo canvas.
CREATE TABLE canvas_edges (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    canvas_id    uuid NOT NULL REFERENCES canvases (id) ON DELETE CASCADE,
    from_node_id uuid NOT NULL REFERENCES canvas_nodes (id) ON DELETE CASCADE,
    to_node_id   uuid NOT NULL REFERENCES canvas_nodes (id) ON DELETE CASCADE,
    label        text NOT NULL DEFAULT '',
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT canvas_edges_distinct CHECK (from_node_id <> to_node_id)
);

CREATE INDEX canvas_edges_canvas_idx ON canvas_edges (canvas_id);
CREATE UNIQUE INDEX canvas_edges_unique ON canvas_edges (canvas_id, from_node_id, to_node_id);
