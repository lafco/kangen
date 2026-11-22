-- Tradução dos catálogos que ainda estavam só em inglês: itens, talentos,
-- classes, espécies e antecedentes.
--
-- O desenho é o mesmo das magias (0033) e do bestiário (0027): a linha guarda
-- o texto do livro em inglês, como o import gravou, e `translation` guarda o
-- que a IA devolveu, com a mesma forma do original (mesmas chaves, mesmas
-- listas). A tela mescla os dois: o que estiver traduzido vence o inglês.
--
-- `translated_at` nulo = nada traduzido ainda. A linha pode ter só parte
-- traduzida (o nome, por exemplo), e é o `translated_at` que diz se o corpo
-- já passou pela tradução.
--
-- Nada de coluna nova em `notes`: nota é do mestre, não do livro.

ALTER TABLE dnd_items
    ADD COLUMN translation jsonb NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN translated_at timestamptz;

ALTER TABLE dnd_feats
    ADD COLUMN translation jsonb NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN translated_at timestamptz;

ALTER TABLE dnd_classes
    ADD COLUMN translation jsonb NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN translated_at timestamptz;

ALTER TABLE dnd_species
    ADD COLUMN translation jsonb NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN translated_at timestamptz;

ALTER TABLE dnd_backgrounds
    ADD COLUMN translation jsonb NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN translated_at timestamptz;

COMMENT ON COLUMN dnd_items.translation IS
    'Tradução pt-BR: {name, body}. O que faltar cai no inglês do import.';
COMMENT ON COLUMN dnd_feats.translation IS
    'Tradução pt-BR: {name, prerequisite, body}.';
COMMENT ON COLUMN dnd_classes.translation IS
    'Tradução pt-BR: {name, description, starting_equipment, subclass_title, '
    'columns, features, subclasses}.';
COMMENT ON COLUMN dnd_species.translation IS
    'Tradução pt-BR: {name, description, traits: [{name, body}]}.';
COMMENT ON COLUMN dnd_backgrounds.translation IS
    'Tradução pt-BR: {name, description, body, equipment}.';
