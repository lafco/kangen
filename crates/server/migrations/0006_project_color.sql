-- Cor do projeto: diferencia os cards de cada projeto na Agenda (calendário global).

ALTER TABLE projects ADD COLUMN color text NOT NULL DEFAULT '#4f8cff';

-- Distribui cores distintas pelos projetos já existentes (por ordem de posição),
-- para que a Agenda já mostre os cards separados por cor.
WITH palette(idx, color) AS (
    VALUES
        (0, '#4f8cff'),
        (1, '#22c55e'),
        (2, '#f59e0b'),
        (3, '#ef4444'),
        (4, '#a855f7'),
        (5, '#14b8a6'),
        (6, '#ec4899'),
        (7, '#eab308')
),
ranked AS (
    SELECT id, (row_number() OVER (ORDER BY position, created_at))::int - 1 AS rn
    FROM projects
)
UPDATE projects p
SET color = pal.color
FROM ranked r
JOIN palette pal ON pal.idx = r.rn % 8
WHERE p.id = r.id;
