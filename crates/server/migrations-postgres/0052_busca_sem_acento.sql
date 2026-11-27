-- Busca das tarefas sem acento.
--
-- Quem digita na busca do board não põe acento ("regiao", "portao",
-- "pantanos") e, sem isto, a busca voltava vazia: a coluna gerada `search`
-- guardava os lexemas do texto com acento ('regiã') e o tsquery também, e os
-- dois nunca se encontram. Verificado: "regiao" dava 0 cards no Ghost of
-- Saltmarsh e "Região" dava 25.
--
-- A coluna gerada passa a guardar o texto sem acento (título + notas) e a
-- consulta usa o mesmo caminho. O fallback de substring (ILIKE) também fica
-- sem acento, então "portao" acha "Portão".

-- `unaccent(text)` é STABLE — depende do dicionário —, e coluna gerada só
-- aceita expressão IMMUTABLE. Daí o wrapper, o mesmo truque de sempre.
CREATE EXTENSION IF NOT EXISTS unaccent;

CREATE OR REPLACE FUNCTION public.kangen_unaccent(text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
STRICT
AS $$ SELECT public.unaccent('public.unaccent'::regdictionary, $1) $$;

COMMENT ON FUNCTION public.kangen_unaccent(text) IS
    'unaccent(text) marcado IMMUTABLE, para usar em coluna gerada e índice GIN.';

-- A coluna é gerada: recriar recomputa o texto de todas as tarefas.
ALTER TABLE tasks DROP COLUMN search;

ALTER TABLE tasks ADD COLUMN search tsvector
    GENERATED ALWAYS AS (
        to_tsvector(
            'portuguese',
            public.kangen_unaccent(coalesce(title, '') || ' ' || coalesce(notes, ''))
        )
    ) STORED;

CREATE INDEX tasks_search_idx ON tasks USING gin (search);
