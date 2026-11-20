-- Catálogo de talentos do PHB 2024 (Mesa).
--
-- Mesmo desenho dos catálogos de classe e espécie (`0034`, `0036`): global,
-- importado do livro por `scripts/import-feats.py`, com anotações do mestre
-- por cima. A coluna Feats do board da campanha mostra este catálogo.
--
-- São 77 talentos em quatro categorias do livro: origem (`O`), geral (`G`),
-- estilo de luta (`FS`) e dádiva épica (`EB`). O pré-requisito vem impresso
-- como texto ("Level 4, Charisma 13"), porque muda de forma a cada talento.

CREATE TABLE dnd_feats (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    source            text NOT NULL DEFAULT 'XPHB',
    name              text NOT NULL,
    source_page       integer,

    -- Categoria do livro, no código dele: O origem, G geral, FS estilo de
    -- luta, EB dádiva épica. Vazio em talento de casa ainda não classificado.
    category          text NOT NULL DEFAULT ''
        CHECK (category IN ('', 'O', 'G', 'FS', 'EB')),
    -- Pré-requisito como o livro imprime ("Level 4, Charisma 13"); vazio nos
    -- talentos de origem, que não pedem nada.
    prerequisite      text NOT NULL DEFAULT '',
    -- "Repeatable": pode ser escolhido mais de uma vez.
    repeatable        boolean NOT NULL DEFAULT false,

    -- --- Conteúdo -----------------------------------------------------------
    -- Benefícios do talento em Markdown, na ordem do livro.
    body              text NOT NULL DEFAULT '',

    -- --- Campos de mesa -----------------------------------------------------
    notes             text NOT NULL DEFAULT '',
    color             text NOT NULL DEFAULT '',
    position          double precision NOT NULL DEFAULT 0,
    archived          boolean NOT NULL DEFAULT false,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now()
);

-- Reimport idempotente: o talento é único por livro e nome.
CREATE UNIQUE INDEX dnd_feats_source_name_idx ON dnd_feats (source, name);
CREATE INDEX dnd_feats_name_lower_idx ON dnd_feats (lower(name));
CREATE INDEX dnd_feats_category_idx ON dnd_feats (category);
