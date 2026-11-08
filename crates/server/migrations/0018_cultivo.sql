-- Módulo Cultivo: um template por planta que gera cards automaticamente.
--
-- Cada planta ganha fases (padrão: plantar, germinar, florescer, colher) e
-- itens de cultivo. Um item define um card a ser criado `offset_days` dias
-- após o início da planta, opcionalmente repetido (recorrência). Os cards
-- gerados são tasks normais no projeto "Plantas", marcados com a fase e a
-- origem `cultivo` (os cards criados à mão continuam com origem `cuidado`).
--
-- A geração nunca olha para trás: só cria cards de hoje em diante. O job
-- diário do servidor mantém um horizonte à frente para itens recorrentes.

CREATE TABLE planta_fases (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    planta_id  uuid NOT NULL REFERENCES plantas (id) ON DELETE CASCADE,
    name       text NOT NULL,
    position   int NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX planta_fases_planta_idx ON planta_fases (planta_id);

CREATE TABLE planta_cultivos (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    planta_id           uuid NOT NULL REFERENCES plantas (id) ON DELETE CASCADE,
    -- Fase do card gerado (início, meio, fim…).
    fase_id             uuid NOT NULL REFERENCES planta_fases (id) ON DELETE CASCADE,
    title               text NOT NULL,
    notes               text NOT NULL DEFAULT '',
    -- Dias após o início da planta (rótulo "Dia +N" da timeline).
    offset_days         int NOT NULL DEFAULT 0,
    -- Recorrência do card gerado; NULL = ocorrência única. Mesmas
    -- frequências aceitas em tasks (daily/weekly/monthly/yearly).
    recurrence_freq     text,
    recurrence_interval int NOT NULL DEFAULT 1,
    position            int NOT NULL DEFAULT 0,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX planta_cultivos_planta_idx ON planta_cultivos (planta_id);

-- Fases padrão para as plantas existentes.
INSERT INTO planta_fases (planta_id, name, position)
SELECT p.id, f.name, f.position
FROM plantas p
CROSS JOIN (VALUES
    ('plantar', 0),
    ('germinar', 1),
    ('florescer', 2),
    ('colher', 3)
) AS f(name, position);

-- Marcas nos cards gerados pelo cultivo.
ALTER TABLE tasks ADD COLUMN plant_fase_id uuid REFERENCES planta_fases (id) ON DELETE SET NULL;
ALTER TABLE tasks ADD COLUMN plant_origin text NOT NULL DEFAULT 'cuidado';
ALTER TABLE tasks ADD COLUMN cultivo_item_id uuid REFERENCES planta_cultivos (id) ON DELETE SET NULL;

CREATE INDEX tasks_cultivo_item_idx ON tasks (cultivo_item_id);
