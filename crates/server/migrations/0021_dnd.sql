-- Módulo Mesa (DnD): perfil próprio e fichas de personagem.
--
-- O perfil `dnd` reusa `projects.profile`: um projeto do perfil dnd é uma
-- campanha. No perfil dnd a sidebar mostra a aba Mesa, que lista as fichas
-- de personagem da campanha em exibição.
--
-- `characters` cobre a página 1 da ficha oficial de 2024
-- (https://media.dndbeyond.com/compendium-images/free-rules/downloads/2024-character-sheet.pdf).
-- Listas repetíveis (armas, magias, características, talentos, equipamento)
-- ficam em `character_entries`, criada junto do módulo.

ALTER TABLE projects DROP CONSTRAINT projects_profile_check;
ALTER TABLE projects ADD CONSTRAINT projects_profile_check
    CHECK (profile IN ('me', 'her', 'shared', 'dnd'));

CREATE TABLE characters (
    id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    -- Campanha (projeto do perfil dnd) à qual a ficha pertence.
    project_id             uuid NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    name                   text NOT NULL,
    class                  text NOT NULL DEFAULT '',
    level                  integer NOT NULL DEFAULT 1 CHECK (level BETWEEN 1 AND 20),
    subclass               text NOT NULL DEFAULT '',
    species                text NOT NULL DEFAULT '',
    background             text NOT NULL DEFAULT '',
    xp                     integer NOT NULL DEFAULT 0,
    size                   text NOT NULL DEFAULT '',
    -- Texto livre: "9 m", "9 m, voo 18 m".
    speed                  text NOT NULL DEFAULT '',
    -- CA final informada na ficha; `shield_bonus` é somado na exibição.
    ac                     integer NOT NULL DEFAULT 10,
    shield_bonus           integer NOT NULL DEFAULT 0,
    hp_current             integer NOT NULL DEFAULT 0,
    hp_max                 integer NOT NULL DEFAULT 0,
    hp_temp                integer NOT NULL DEFAULT 0,
    hit_dice_spent         integer NOT NULL DEFAULT 0,
    hit_dice_max           integer NOT NULL DEFAULT 0,
    death_saves_successes  integer NOT NULL DEFAULT 0 CHECK (death_saves_successes BETWEEN 0 AND 3),
    death_saves_failures   integer NOT NULL DEFAULT 0 CHECK (death_saves_failures BETWEEN 0 AND 3),
    heroic_inspiration     boolean NOT NULL DEFAULT false,
    -- Bônus de proficiência manual; nulo usa o cálculo por nível.
    proficiency_bonus      integer,
    initiative_bonus       integer NOT NULL DEFAULT 0,
    strength               integer NOT NULL DEFAULT 10,
    dexterity              integer NOT NULL DEFAULT 10,
    constitution           integer NOT NULL DEFAULT 10,
    intelligence           integer NOT NULL DEFAULT 10,
    wisdom                 integer NOT NULL DEFAULT 10,
    charisma               integer NOT NULL DEFAULT 10,
    -- Mapas keyed: resistências {strength: bool}, perícias {athletics:
    -- "none"|"prof"|"expert"}, treinamento de armadura {light,med,heavy,shield}.
    saving_throws          jsonb NOT NULL DEFAULT '{}'::jsonb,
    skills                 jsonb NOT NULL DEFAULT '{}'::jsonb,
    armor_training         jsonb NOT NULL DEFAULT '{}'::jsonb,
    weapon_profs           text NOT NULL DEFAULT '',
    tool_profs             text NOT NULL DEFAULT '',
    languages              text NOT NULL DEFAULT '',
    appearance             text NOT NULL DEFAULT '',
    backstory              text NOT NULL DEFAULT '',
    alignment              text NOT NULL DEFAULT '',
    equipment              text NOT NULL DEFAULT '',
    coins                  jsonb NOT NULL DEFAULT '{}'::jsonb,
    spellcasting_ability   text NOT NULL DEFAULT '',
    -- Espaços de magia {level: {total, expended}} (página 2 da ficha).
    spell_slots            jsonb NOT NULL DEFAULT '{}'::jsonb,
    notes                  text NOT NULL DEFAULT '',
    portrait_url           text NOT NULL DEFAULT '',
    color                  text NOT NULL DEFAULT '',
    position               double precision NOT NULL DEFAULT 0,
    archived               boolean NOT NULL DEFAULT false,
    created_at             timestamptz NOT NULL DEFAULT now(),
    updated_at             timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX characters_project_idx ON characters (project_id, archived, position);

-- Blocos repetíveis da ficha: características de classe, traços de espécie,
-- talentos, armas, magias, equipamento e itens sintonizados. Uma tabela só
-- porque a ficha é uma coleção de tabelas de linhas nomeadas; `kind` diz
-- quais colunas do tipo valem.
CREATE TABLE character_entries (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    character_id  uuid NOT NULL REFERENCES characters (id) ON DELETE CASCADE,
    kind          text NOT NULL CHECK (
        kind IN ('feature', 'trait', 'feat', 'weapon', 'spell', 'equipment', 'attunement')
    ),
    name          text NOT NULL DEFAULT '',
    -- Magias: nível (0 = truque), tempo de conjuração, alcance.
    level         integer,
    casting_time  text,
    range         text,
    concentration boolean NOT NULL DEFAULT false,
    ritual        boolean NOT NULL DEFAULT false,
    material      boolean NOT NULL DEFAULT false,
    -- Armas: bônus de ataque/DC e dano com tipo.
    atk_bonus     text,
    damage        text,
    -- Equipamento: quantidade.
    quantity      integer,
    notes         text NOT NULL DEFAULT '',
    position      integer NOT NULL DEFAULT 0,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX character_entries_character_idx ON character_entries (character_id, kind, position);
