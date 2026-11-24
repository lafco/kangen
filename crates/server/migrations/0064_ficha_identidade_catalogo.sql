-- A ficha passa a apontar para o catálogo por id, não pelo texto.
--
-- Classe, subclasse, espécie e antecedente estão em `characters` como texto
-- livre desde `0021_dnd.sql`, e o preenchimento automático casava esse texto
-- com o catálogo por nome (sem acento e sem caixa, em português ou no nome do
-- livro). Funciona, mas o vínculo é frágil por desenho: renomear ou retraduzir
-- um item quebra silenciosamente a ficha que o usava, e duas entradas com o
-- mesmo nome traduzido ficam ambíguas. É a mesma razão pela qual a ficha de NPC
-- já guarda `class_id`/`species_id` (`0037_npc_origem.sql`).
--
-- O texto continua na ficha: é o que o jogador vê (e o que permite classe
-- caseira, fora do catálogo). O id é a identidade; o texto é a aparência.
-- Por isso ON DELETE SET NULL — apagar um item do catálogo transforma a ficha
-- em texto livre, nunca apaga a ficha.
--
-- `subclass_key` é o nome da subclasse no livro em inglês ("Path of the
-- Berserker"), não o traduzido: as subclasses moram dentro do JSONB da classe
-- (`dnd_classes.subclasses`), sem id próprio, e o nome do livro é o único
-- identificador estável à tradução. Vazio = sem subclasse.

ALTER TABLE characters
    ADD COLUMN class_id      uuid REFERENCES dnd_classes (id) ON DELETE SET NULL,
    ADD COLUMN subclass_key  text NOT NULL DEFAULT '',
    ADD COLUMN species_id    uuid REFERENCES dnd_species (id) ON DELETE SET NULL,
    ADD COLUMN background_id uuid REFERENCES dnd_backgrounds (id) ON DELETE SET NULL;

-- Consulta reversa: quantas fichas usam cada item do catálogo.
CREATE INDEX characters_class_idx ON characters (class_id) WHERE class_id IS NOT NULL;
CREATE INDEX characters_species_idx ON characters (species_id) WHERE species_id IS NOT NULL;
CREATE INDEX characters_background_idx ON characters (background_id)
    WHERE background_id IS NOT NULL;

-- --- Backfill ---------------------------------------------------------------
--
-- Casa o texto que já está na ficha com o nome do livro e com o traduzido, do
-- mesmo jeito que o frontend casa (sem acento, sem caixa, sem espaço sobrando),
-- usando o `kangen_unaccent` de `0052_busca_sem_acento.sql`.
--
-- Só preenche id nulo: ficha que já veio com id (importada, por exemplo) não é
-- tocada. Como o texto continua sendo a verdade da ficha, um casamento errado
-- não muda o que aparece — no máximo a próxima projeção pega o item errado, e é
-- por isso que a escolha é sempre a primeira entrada não arquivada por nome.

CREATE TEMP TABLE character_catalog_match ON COMMIT DROP AS
SELECT
    c.id AS character_id,
    (
        SELECT d.id
        FROM dnd_classes d
        WHERE lower(public.kangen_unaccent(btrim(d.name))) = n.class_needle
           OR lower(public.kangen_unaccent(btrim(d.translation ->> 'name'))) = n.class_needle
        ORDER BY d.archived, d.name
        LIMIT 1
    ) AS class_id,
    (
        SELECT d.id
        FROM dnd_species d
        WHERE lower(public.kangen_unaccent(btrim(d.name))) = n.species_needle
           OR lower(public.kangen_unaccent(btrim(d.translation ->> 'name'))) = n.species_needle
        ORDER BY d.archived, d.name
        LIMIT 1
    ) AS species_id,
    (
        SELECT d.id
        FROM dnd_backgrounds d
        WHERE lower(public.kangen_unaccent(btrim(d.name))) = n.background_needle
           OR lower(public.kangen_unaccent(btrim(d.translation ->> 'name'))) = n.background_needle
        ORDER BY d.archived, d.name
        LIMIT 1
    ) AS background_id
FROM characters c
CROSS JOIN LATERAL (
    SELECT
        nullif(lower(public.kangen_unaccent(btrim(c.class))), '') AS class_needle,
        nullif(lower(public.kangen_unaccent(btrim(c.species))), '') AS species_needle,
        nullif(lower(public.kangen_unaccent(btrim(c.background))), '') AS background_needle
) n;

UPDATE characters c
SET class_id = m.class_id,
    species_id = m.species_id,
    background_id = m.background_id
FROM character_catalog_match m
WHERE m.character_id = c.id;

-- Subclasse: casa o texto com o nome de cada subclasse da classe (ou de
-- qualquer classe, quando a ficha ainda não tem `class_id`), no original e na
-- tradução. A tradução casa por posição, como no resto do catálogo.
WITH candidates AS (
    SELECT
        c.id AS character_id,
        sub.elem ->> 'name' AS subclass_key,
        row_number() OVER (
            PARTITION BY c.id
            ORDER BY (c.class_id = d.id) DESC, d.archived, d.name
        ) AS rank
    FROM characters c
    JOIN dnd_classes d ON c.class_id IS NULL OR c.class_id = d.id
    CROSS JOIN LATERAL jsonb_array_elements(d.subclasses) WITH ORDINALITY AS sub(elem, ord)
    CROSS JOIN LATERAL (
        SELECT nullif(lower(public.kangen_unaccent(btrim(c.subclass))), '') AS needle
    ) n
    WHERE n.needle IS NOT NULL
      AND (
          lower(public.kangen_unaccent(btrim(sub.elem ->> 'name'))) = n.needle
          OR lower(
              public.kangen_unaccent(
                  btrim(d.translation -> 'subclasses' -> ((sub.ord - 1)::int) ->> 'name')
              )
          ) = n.needle
      )
)
UPDATE characters c
SET subclass_key = candidates.subclass_key
FROM candidates
WHERE candidates.character_id = c.id
  AND candidates.rank = 1
  AND c.subclass_key = '';
