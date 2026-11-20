-- Catálogo de itens da Mesa: equipamento do PHB 2024 e itens mágicos do DMG
-- 2024 no mesmo lugar.
--
-- Mesmo desenho dos outros catálogos (`0034`, `0036`, `0033`): global,
-- importado do livro por `scripts/import-items.py`, com anotações do mestre
-- por cima. Como o catálogo de magias, ele aparece na aba Itens da Mesa; a
-- coluna Equipment do board continua sendo o acervo da campanha (loot,
-- achados, itens de casa).
--
-- Equipamento e item mágico dividem a tabela porque a ficha é a mesma: nome,
-- tipo, raridade, peso, preço e o texto do livro. `kind` separa os dois
-- (`gear` para o equipamento do PHB, `magic` para o item do DMG), e `rarity`
-- é o que o livro imprime — vazio no equipamento mundano.
--
-- Os números de arma e armadura (dano, CA, propriedades, maestria) ficam em
-- colunas: o card da mesa precisa deles sem ler o Markdown.

CREATE TABLE dnd_items (
    id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    source                text NOT NULL DEFAULT 'XPHB',
    name                  text NOT NULL,
    source_page           integer,

    -- --- Classificação ------------------------------------------------------
    -- `gear` = equipamento do PHB 2024; `magic` = item mágico do DMG 2024.
    kind                  text NOT NULL DEFAULT 'gear' CHECK (kind IN ('gear', 'magic')),
    -- Código do livro (`M` arma corpo a corpo, `MA` armadura média, `WD`
    -- varinha, `RG` anel, `P` poção…) e o rótulo por extenso.
    type_code             text NOT NULL DEFAULT '',
    item_type             text NOT NULL DEFAULT '',
    -- Raridade como o livro imprime: vazio no mundano, depois `common`,
    -- `uncommon`, `rare`, `very rare`, `legendary`, `artifact`.
    rarity                text NOT NULL DEFAULT '',
    -- Detalhe da sintonização ("", "by a spellcaster"); vazio = não pede.
    attunement            text NOT NULL DEFAULT '',

    -- --- Números de mesa ----------------------------------------------------
    -- Peso em libras e preço em moedas de cobre (como o 5e.tools publica).
    -- Nulos quando o livro não imprime (item mágico sem preço).
    weight                double precision,
    value_cp              integer,
    -- Dano da arma: "1d8 slashing" (com "1d10 versatile" quando há).
    damage                text NOT NULL DEFAULT '',
    -- Alcance da arma à distância: "150/600 feet".
    range                 text NOT NULL DEFAULT '',
    -- Propriedades da arma por extenso: Finesse, Light, Two-Handed…
    properties            text[] NOT NULL DEFAULT '{}',
    -- Maestria de arma do PHB 2024: Cleave, Graze, Nick, Push, Sap…
    mastery               text[] NOT NULL DEFAULT '{}',
    -- CA da armadura/escudo como o livro imprime: "11 + Dex modifier",
    -- "16", "+2".
    armor_class           text NOT NULL DEFAULT '',
    -- Força mínima da armadura pesada (13, 15) e desvantagem em Furtividade.
    strength_req          integer,
    stealth_disadvantage  boolean NOT NULL DEFAULT false,

    -- --- Conteúdo -----------------------------------------------------------
    -- Texto do livro em Markdown (o que o item faz, usos, variantes).
    body                  text NOT NULL DEFAULT '',

    -- --- Campos de mesa -----------------------------------------------------
    notes                 text NOT NULL DEFAULT '',
    color                 text NOT NULL DEFAULT '',
    position              double precision NOT NULL DEFAULT 0,
    archived              boolean NOT NULL DEFAULT false,
    created_at            timestamptz NOT NULL DEFAULT now(),
    updated_at            timestamptz NOT NULL DEFAULT now()
);

-- Reimport idempotente: o item é único por livro e nome.
CREATE UNIQUE INDEX dnd_items_source_name_idx ON dnd_items (source, name);
-- Uma ficha por nome no catálogo: o equipamento do PHB vence o do DMG
-- (os dois livros reimprimem a mesma lista de equipamento).
CREATE UNIQUE INDEX dnd_items_one_per_name_idx ON dnd_items (lower(name));
CREATE INDEX dnd_items_name_lower_idx ON dnd_items (lower(name));
CREATE INDEX dnd_items_kind_idx ON dnd_items (kind);
CREATE INDEX dnd_items_rarity_idx ON dnd_items (rarity);
CREATE INDEX dnd_items_type_idx ON dnd_items (item_type);
