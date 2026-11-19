-- Catálogo de classes do PHB 2024 (Mesa).
--
-- Como o bestiário, é global: as 12 classes vêm do livro pelo import
-- (`scripts/import-classes.py`) e a campanha não as edita — só acrescenta
-- anotações (`notes`), cor e ordem. O NPC continua sendo um card da coluna
-- NPCs; o vínculo dele com a classe entra na migração do catálogo de espécies,
-- junto com os vínculos de espécie, para não deixar coluna sem uso.
--
-- Subclasses, características e a tabela de níveis 1-20 ficam em `jsonb`:
-- o card abre com tudo junto e nada é filtrado por dentro deles. Os números
-- que a lista precisa (dado de vida, atributos, resistências) ficam em
-- colunas, para não ler JSON em toda classe.

CREATE TABLE dnd_classes (
    id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    -- Livro de origem; hoje só o PHB 2024.
    source                text NOT NULL DEFAULT 'XPHB',
    name                  text NOT NULL,
    source_page           integer,

    -- --- Traços da classe (o "Core Traits" do livro) ------------------------
    -- Dado de vida: d6, d8, d10 ou d12.
    hit_die               integer NOT NULL DEFAULT 8 CHECK (hit_die BETWEEN 4 AND 12),
    -- Atributos principais como códigos: {"str"}, {"dex","wis"}.
    primary_abilities     text[] NOT NULL DEFAULT '{}',
    -- Resistências em que a classe é proficiente: {"str","con"}.
    saving_throws         text[] NOT NULL DEFAULT '{}',
    -- Treinamento de armadura: light, medium, heavy, shield.
    armor_training        text[] NOT NULL DEFAULT '{}',
    -- Armas como o livro imprime ("simple", "martial", "Martial weapons that
    -- have the Light property"). Texto, porque nem toda classe cabe num código.
    weapon_proficiencies  text[] NOT NULL DEFAULT '{}',
    tool_proficiencies    text[] NOT NULL DEFAULT '{}',
    -- Perícias à escolha: quantas e de qual lista (vazia = qualquer uma).
    skill_count           integer NOT NULL DEFAULT 0 CHECK (skill_count >= 0),
    skill_options         text[] NOT NULL DEFAULT '{}',
    -- Equipamento inicial em Markdown, com as opções A/B do livro.
    starting_equipment    text NOT NULL DEFAULT '',
    -- Conjuração, quando a classe conjura: {ability: "cha", progression: "full"}.
    spellcasting          jsonb NOT NULL DEFAULT '{}'::jsonb,

    -- --- Subclasse ----------------------------------------------------------
    -- Título do livro ("Primal Path", "Wizard Subclass").
    subclass_title        text NOT NULL DEFAULT '',
    -- Níveis em que a subclasse dá característica: {3,6,10,14}.
    subclass_levels       integer[] NOT NULL DEFAULT '{}',

    -- --- Conteúdo -----------------------------------------------------------
    description           text NOT NULL DEFAULT '',
    -- Tabela 1-20: {groups: [{title, columns, rows}]}. Os conjuradores têm um
    -- segundo grupo com os espaços de magia por nível.
    level_table           jsonb NOT NULL DEFAULT '{"groups": []}'::jsonb,
    -- Características de classe: [{level, name, body}] em Markdown.
    features              jsonb NOT NULL DEFAULT '[]'::jsonb,
    -- Subclasses: [{name, short_name, page, description, features}].
    subclasses            jsonb NOT NULL DEFAULT '[]'::jsonb,

    -- --- Campos de mesa -----------------------------------------------------
    notes                 text NOT NULL DEFAULT '',
    color                 text NOT NULL DEFAULT '',
    position              double precision NOT NULL DEFAULT 0,
    archived              boolean NOT NULL DEFAULT false,
    created_at            timestamptz NOT NULL DEFAULT now(),
    updated_at            timestamptz NOT NULL DEFAULT now()
);

-- Reimport idempotente: a classe é única por livro e nome.
CREATE UNIQUE INDEX dnd_classes_source_name_idx ON dnd_classes (source, name);
CREATE INDEX dnd_classes_name_lower_idx ON dnd_classes (lower(name));
