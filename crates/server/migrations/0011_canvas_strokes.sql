-- Traços livres desenhados com o lápis no canvas.
-- `points` é uma lista achatada de coordenadas do mundo: [x0, y0, x1, y1, ...].

CREATE TABLE canvas_strokes (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    canvas_id  uuid NOT NULL REFERENCES canvases (id) ON DELETE CASCADE,
    points     double precision[] NOT NULL,
    color      text NOT NULL DEFAULT '',
    width      double precision NOT NULL DEFAULT 2,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX canvas_strokes_canvas_idx ON canvas_strokes (canvas_id);
