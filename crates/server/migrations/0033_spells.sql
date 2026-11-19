-- Catálogo de magias da Mesa: a ficha da magia num lugar só, referenciada pelo
-- bestiário (fichas que conjuram) e pelos cards da campanha (NPCs, encontros).
--
-- Mesma forma do bestiário (0027): `project_id` nulo é o catálogo global,
-- importado do Player's Handbook; preenchido, é magia de casa da campanha. A
-- leitura de uma campanha é global + as próprias, e "usar nesta campanha"
-- copia a global para poder editar.
--
-- Dois catálogos convivem por `source` — `XPHB` (2024) e `PHB` (2014) —, mas
-- não há duas fichas do mesmo nome: o índice único por nome garante uma só, e
-- o import coloca a versão de 2024 quando as duas existem. É o que evita o
-- problema que criou esta tabela: "fireball" escrito em cinco lugares.
--
-- `body` e `higher_level` são Markdown na ordem do livro; a tradução pt-BR é
-- sob demanda, como no bestiário.

CREATE TABLE spells (
    id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    -- NULL = catálogo global; preenchido = magia de casa da campanha.
    project_id            uuid REFERENCES projects (id) ON DELETE CASCADE,

    -- --- Identidade ---------------------------------------------------------
    name                  text NOT NULL,
    -- Livro de origem: `XPHB` (PHB 2024) ou `PHB` (PHB 2014).
    source                text NOT NULL DEFAULT '',
    source_page           integer,
    -- 0 = truque; 1 a 9 = nível da magia.
    level                 integer NOT NULL DEFAULT 0 CHECK (level BETWEEN 0 AND 9),
    -- Escola como código do livro: A abjuração, C conjuração, D adivinhação,
    -- E encantamento, I ilusão, N necromancia, T transmutação, V evocação.
    school                text NOT NULL DEFAULT ''
        CHECK (school IN ('', 'A', 'C', 'D', 'E', 'I', 'N', 'T', 'V')),

    -- --- Ficha --------------------------------------------------------------
    -- Tempo de conjuração como o livro imprime ("1 action", "1 reaction,
    -- which you take when…"): é texto, não número, porque a reação tem
    -- condição junto.
    casting_time          text NOT NULL DEFAULT '',
    -- Alcance em texto: "Self", "Touch", "150 feet" (em pés, como no livro; a
    -- exibição converte, como no bestiário).
    range                 text NOT NULL DEFAULT '',
    -- Componentes impressos: "V, S, M (a ball of bat guano and sulfur)".
    components            text NOT NULL DEFAULT '',
    -- Só o texto do material, para a linha de foco/bolsa.
    material              text NOT NULL DEFAULT '',
    duration              text NOT NULL DEFAULT '',
    concentration         boolean NOT NULL DEFAULT false,
    ritual                boolean NOT NULL DEFAULT false,

    -- --- Consulta rápida na mesa -------------------------------------------
    -- `{'ranged'}`/`{'melee'}` quando a magia pede teste de ataque.
    attack                text[] NOT NULL DEFAULT '{}',
    -- Atributos do teste de resistência: {'dexterity'}.
    saving_throw          text[] NOT NULL DEFAULT '{}',
    damage_types          text[] NOT NULL DEFAULT '{}',
    conditions            text[] NOT NULL DEFAULT '{}',
    -- Classes que têm a magia na lista. O 5e.tools não publica mais essa
    -- lista nos JSON de magia, então o import deixa vazio; fica para o
    -- homebrew e para quando houver fonte.
    classes               text[] NOT NULL DEFAULT '{}',

    -- --- Texto --------------------------------------------------------------
    body                  text NOT NULL DEFAULT '',
    -- "Using a Higher-Level Spell Slot": o parágrafo do nível superior.
    higher_level          text NOT NULL DEFAULT '',

    -- --- Tradução sob demanda ----------------------------------------------
    -- `{name, body, higher_level}` nos campos já traduzidos; ausente cai no
    -- inglês. `translated_at` nulo = nada traduzido ainda.
    translation           jsonb NOT NULL DEFAULT '{}'::jsonb,
    translated_at         timestamptz,

    -- --- Campos de mesa -----------------------------------------------------
    notes                 text NOT NULL DEFAULT '',
    color                 text NOT NULL DEFAULT '',
    position              double precision NOT NULL DEFAULT 0,
    archived              boolean NOT NULL DEFAULT false,
    created_at            timestamptz NOT NULL DEFAULT now(),
    updated_at            timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX spells_project_idx ON spells (project_id, archived, position);
-- Reimport idempotente: uma ficha por nome no catálogo global.
CREATE UNIQUE INDEX spells_global_name_idx ON spells (source, name) WHERE project_id IS NULL;
CREATE UNIQUE INDEX spells_global_one_per_name_idx ON spells (lower(name)) WHERE project_id IS NULL;
CREATE INDEX spells_level_idx ON spells (level);
CREATE INDEX spells_school_idx ON spells (school);
CREATE INDEX spells_name_lower_idx ON spells (lower(name));
CREATE INDEX spells_damage_idx ON spells USING GIN (damage_types);
CREATE INDEX spells_classes_idx ON spells USING GIN (classes);

-- A coluna Spells do board sai de cena: a magia passa a morar na aba Magias
-- da Mesa, com filtro por nível e escola (393 fichas numa coluna do board
-- eram uma lista sem busca). Só sai a coluna vazia: card nela fica onde está.
DELETE FROM sections
 WHERE name = 'Spells'
   AND project_id IN (SELECT id FROM projects WHERE profile = 'dnd')
   AND NOT EXISTS (SELECT 1 FROM tasks WHERE tasks.section_id = sections.id);
