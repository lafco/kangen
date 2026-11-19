-- Catálogo de espécies do PHB 2024 (Mesa).
--
-- Mesmo desenho do catálogo de classes (`0034_classes.sql`): global, importado
-- do livro por `scripts/import-species.py`, com anotações do mestre por cima.
-- A coluna Species do board da campanha mostra este catálogo.
--
-- As linhagens (Drow, Alto Elfo, Legado Infernal…) vêm dentro dos traços: no
-- PHB 2024 elas são tabelas de opção da própria espécie, não fichas separadas.
-- Por isso não há tabela de subespécies: o texto e a tabela ficam em
-- `traits`, em Markdown, na ordem do livro.

CREATE TABLE dnd_species (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    source            text NOT NULL DEFAULT 'XPHB',
    name              text NOT NULL,
    source_page       integer,

    -- --- Traços fixos da espécie -------------------------------------------
    -- Tipo de criatura: {"humanoid"} hoje; lista porque o livro admite mais.
    creature_types    text[] NOT NULL DEFAULT '{}',
    -- Tamanho como o livro abrevia: "M", "S" ou a escolha "S/M".
    size              text NOT NULL DEFAULT '',
    -- Deslocamento em pés (o livro imprime 30, 35…).
    speed             integer NOT NULL DEFAULT 30 CHECK (speed >= 0),
    -- Alcance da visão no escuro em pés; 0 = sem visão no escuro.
    darkvision        integer NOT NULL DEFAULT 0 CHECK (darkvision >= 0),
    -- Resistências fixas a dano: {"poison"}, {"necrotic","radiant"}.
    resist            text[] NOT NULL DEFAULT '{}',
    -- Resistência à escolha (Draconato, Tiefling): os tipos possíveis.
    resist_choices    text[] NOT NULL DEFAULT '{}',
    -- Perícias à escolha: quantas e de qual lista (vazia = qualquer uma).
    skill_count       integer NOT NULL DEFAULT 0 CHECK (skill_count >= 0),
    skill_options     text[] NOT NULL DEFAULT '{}',

    -- --- Conteúdo -----------------------------------------------------------
    description       text NOT NULL DEFAULT '',
    -- Traços: [{name, body}] em Markdown, na ordem do livro.
    traits            jsonb NOT NULL DEFAULT '[]'::jsonb,

    -- --- Campos de mesa -----------------------------------------------------
    notes             text NOT NULL DEFAULT '',
    color             text NOT NULL DEFAULT '',
    position          double precision NOT NULL DEFAULT 0,
    archived          boolean NOT NULL DEFAULT false,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now()
);

-- Reimport idempotente: a espécie é única por livro e nome.
CREATE UNIQUE INDEX dnd_species_source_name_idx ON dnd_species (source, name);
CREATE INDEX dnd_species_name_lower_idx ON dnd_species (lower(name));
