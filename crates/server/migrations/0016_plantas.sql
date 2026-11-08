-- Módulo Plantas: uma planta agrupa cards numa linha do tempo por dia.
-- Substitui o board (seções) do projeto fixo "Plantas"; os cards continuam
-- no projeto (Agenda/ICS intactos) e ganham um vínculo `plant_id`.

CREATE TABLE plantas (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name       text NOT NULL,
    notes      text NOT NULL DEFAULT '',
    -- Data de início informativa (rótulo "Dia +N" na timeline); não gera cards.
    start_date date,
    archived   boolean NOT NULL DEFAULT false,
    position   double precision NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX plantas_position_idx ON plantas (position);

ALTER TABLE tasks ADD COLUMN plant_id uuid REFERENCES plantas (id) ON DELETE CASCADE;

CREATE INDEX tasks_plant_idx ON tasks (plant_id);

-- --- Migração dos dados existentes ------------------------------------------
-- Hoje cada planta é um conjunto de cards no inbox do projeto "Plantas",
-- identificados pelo título (ex.: "Lírio", "Cannab"). Criamos uma planta por
-- título distinto (sem diferenciar maiúsculas) e vinculamos os cards a ela.
-- O nome adotado é o da grafia do card mais antigo de cada grupo.

INSERT INTO plantas (id, name, position, created_at, updated_at)
SELECT gen_random_uuid(), name, rn, now(), now()
FROM (
    SELECT
        (array_agg(trim(t.title) ORDER BY t.position, t.created_at))[1] AS name,
        row_number() OVER (ORDER BY min(t.position)) AS rn
    FROM tasks t
    JOIN projects p ON p.id = t.project_id
    WHERE lower(btrim(p.name)) = 'plantas'
    GROUP BY lower(trim(t.title))
) g;

UPDATE tasks t
SET plant_id = pl.id
FROM plantas pl, projects p
WHERE p.id = t.project_id
  AND lower(btrim(p.name)) = 'plantas'
  AND lower(btrim(t.title)) = lower(pl.name)
  AND t.plant_id IS NULL;

-- Cards sem planta identificável (título vazio, caso exista) caem numa planta
-- "Geral" para não sumirem do módulo.
INSERT INTO plantas (id, name, position)
SELECT gen_random_uuid(), 'Geral',
       COALESCE((SELECT MAX(position) FROM plantas), 0) + 1
WHERE EXISTS (
    SELECT 1
    FROM tasks t
    JOIN projects p ON p.id = t.project_id
    WHERE lower(btrim(p.name)) = 'plantas'
      AND t.plant_id IS NULL
);

UPDATE tasks t
SET plant_id = g.id
FROM (SELECT id FROM plantas WHERE name = 'Geral' ORDER BY created_at LIMIT 1) g
WHERE t.plant_id IS NULL
  AND t.project_id IN (SELECT id FROM projects WHERE lower(btrim(name)) = 'plantas');

-- O board do projeto "Plantas" deixa de existir: remove as seções do projeto
-- (os cards ficam sem seção, vinculados apenas à planta).
DELETE FROM sections
WHERE project_id IN (SELECT id FROM projects WHERE lower(btrim(name)) = 'plantas');
