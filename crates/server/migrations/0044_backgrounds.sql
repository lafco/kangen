-- Catálogo de antecedentes do PHB 2024 (Mesa).
--
-- Mesmo desenho do catálogo de espécies (`0036_species.sql`): global,
-- importado do livro por `scripts/import-backgrounds.py`, com anotações do
-- mestre por cima. A coluna Background do board da campanha mostra este
-- catálogo.
--
-- Os 16 antecedentes do livro são uma ficha só cada um: aumentos de atributo
-- (com a opção de +2/+1 ou +1/+1/+1), talento de origem, perícias,
-- ferramentas e o equipamento inicial nas opções A/B. O texto do livro fica
-- em Markdown em `body`; as colunas de lista existem para o card filtrar sem
-- ler o Markdown.

CREATE TABLE dnd_backgrounds (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    source            text NOT NULL DEFAULT 'XPHB',
    name              text NOT NULL,
    source_page       integer,

    -- --- Traços do antecedente ---------------------------------------------
    -- Aumentos de atributo como o livro imprime:
    -- `[{from: ["int","wis","cha"], weights: [2,1]}, …]`.
    abilities         jsonb NOT NULL DEFAULT '[]'::jsonb,
    -- União dos atributos possíveis, para busca ("o que dá Int?").
    ability_options   text[] NOT NULL DEFAULT '{}',
    -- Talento de origem, com a escolha entre parênteses:
    -- "Magic Initiate (Cleric)".
    feat              text NOT NULL DEFAULT '',
    -- Perícias e ferramentas fixas do antecedente.
    skills            text[] NOT NULL DEFAULT '{}',
    tools             text[] NOT NULL DEFAULT '{}',
    -- Equipamento inicial em Markdown, com as opções A/B do livro.
    equipment         text NOT NULL DEFAULT '',

    -- --- Conteúdo -----------------------------------------------------------
    -- Texto de apresentação (o "fluff" do livro).
    description       text NOT NULL DEFAULT '',
    -- A lista de traços do livro (atributos, talento, perícias, ferramentas,
    -- equipamento) em Markdown, na ordem impressa.
    body              text NOT NULL DEFAULT '',

    -- --- Campos de mesa -----------------------------------------------------
    notes             text NOT NULL DEFAULT '',
    color             text NOT NULL DEFAULT '',
    position          double precision NOT NULL DEFAULT 0,
    archived          boolean NOT NULL DEFAULT false,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now()
);

-- Reimport idempotente: o antecedente é único por livro e nome.
CREATE UNIQUE INDEX dnd_backgrounds_source_name_idx ON dnd_backgrounds (source, name);
CREATE INDEX dnd_backgrounds_name_lower_idx ON dnd_backgrounds (lower(name));
CREATE INDEX dnd_backgrounds_abilities_idx ON dnd_backgrounds USING GIN (ability_options);
