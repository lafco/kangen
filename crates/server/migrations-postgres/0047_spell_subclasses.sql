-- Lista de classes e subclasses de cada magia (PHB 2024).
--
-- A coluna `classes` nasceu vazia na `0033_spells.sql`: o 5e.tools não publica
-- mais a lista de classes nos JSON de magia. A fonte agora é
-- `data/generated/gendata-spell-source-lookup.json`, que traz classe e
-- subclasse por magia e por livro, e o import é
-- `scripts/import-spell-classes.py`.
--
-- O valor é o texto do livro, em inglês como o resto do catálogo: `classes`
-- guarda `{"Wizard", "Sorcerer"}` e `subclasses` guarda
-- `{"Fighter (Eldritch Knight)"}` — a subclasse leva a classe junto porque
-- "Eldritch Knight" sozinho não diz de quem é.
--
-- Só entram as subclasses definidas no mesmo livro da magia (XPHB em 2024):
-- as listas de subclasse de outros livros (domínios de PSA, por exemplo) não
-- têm ficha no catálogo de classes e poluiriam o filtro.

ALTER TABLE spells ADD COLUMN subclasses text[] NOT NULL DEFAULT '{}';

CREATE INDEX spells_subclasses_idx ON spells USING GIN (subclasses);

COMMENT ON COLUMN spells.classes IS
    'Classes com a magia na lista, como o livro as nomeia ("Wizard"); vazio na magia de casa não classificada.';
COMMENT ON COLUMN spells.subclasses IS
    'Subclasses com a magia na lista, com a classe junto ("Fighter (Eldritch Knight)").';
