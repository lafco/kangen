-- Módulo Mesa: bestiário de monstros (MM 2024) e monstros de casa.
--
-- `project_id` nulo é o bestiário global, importado do Monster Manual 2024
-- (fonte `XMM`); com `project_id` preenchido, o monstro é homebrew daquela
-- campanha. A leitura de uma campanha é global + os próprios, e o botão
-- "usar nesta campanha" copia o global para a campanha poder editar.
--
-- Os números do stat block ficam em colunas (CA, PV, CR, tipo, tamanho) para
-- filtrar e ordenar sem abrir o JSON; só o que é lista ou texto corrido vai
-- para `jsonb`/`text`, na ordem em que aparece no livro.
--
-- Distâncias são guardadas em PÉS (unidade do livro) e convertidas para metros
-- na exibição, como na tradução oficial.

CREATE TABLE monsters (
    id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    -- NULL = bestiário global; preenchido = homebrew da campanha.
    project_id            uuid REFERENCES projects (id) ON DELETE CASCADE,

    -- --- Identidade ---------------------------------------------------------
    name                  text NOT NULL,
    -- Tamanho: T (miúdo), S (pequeno), M (médio), L (grande), H (enorme),
    -- G (gigante); vazio em homebrew ainda não classificado.
    size                  text NOT NULL DEFAULT '' CHECK (size IN ('', 'T', 'S', 'M', 'L', 'H', 'G')),
    -- Tipo do livro: humanoid, dragon, fiend, ooze… (vazio em homebrew).
    kind                  text NOT NULL DEFAULT '',
    -- Subtipo: {"goblinoid"}, {"demon"}, {"chromatic"}, {"lycanthrope"}.
    type_tags             text[] NOT NULL DEFAULT '{}',
    -- Alinhamento como códigos: {"C","E"}, {"N"}, {"U"} (sem alinhamento).
    alignment             text[] NOT NULL DEFAULT '{}',
    -- Família que agrupa as variantes ("Goblins", "Chromatic Dragons").
    family                text NOT NULL DEFAULT '',
    -- Procedência: `XMM` (Monster Manual 2024) ou `XPHB` (Player's Handbook
    -- 2024) e a página do livro, para conferir o original.
    source                text NOT NULL DEFAULT '',
    source_page           integer,

    -- --- Combate ------------------------------------------------------------
    -- Nível de desafio como o livro imprime ("1/8", "17").
    cr                    text NOT NULL DEFAULT '',
    -- Mesmo valor em número, só para ordenar e filtrar faixa de CR.
    cr_value              double precision NOT NULL DEFAULT 0,
    xp                    integer NOT NULL DEFAULT 0,
    -- XP no covil, quando difere do XP normal (36 monstros do MM).
    xp_lair               integer,
    proficiency_bonus     integer NOT NULL DEFAULT 2,
    ac                    integer NOT NULL DEFAULT 10,
    hp_average            integer NOT NULL DEFAULT 0,
    -- Dado de vida ("19d12 + 133"): é o que se rola de verdade.
    hp_formula            text NOT NULL DEFAULT '',
    initiative_bonus      integer NOT NULL DEFAULT 0,
    -- Deslocamento em pés: {walk, fly, swim, climb, burrow, hover, note}.
    speed                 jsonb NOT NULL DEFAULT '{}'::jsonb,

    strength              integer NOT NULL DEFAULT 10,
    dexterity             integer NOT NULL DEFAULT 10,
    constitution          integer NOT NULL DEFAULT 10,
    intelligence          integer NOT NULL DEFAULT 10,
    wisdom                integer NOT NULL DEFAULT 10,
    charisma              integer NOT NULL DEFAULT 10,

    -- Bônus de resistência só dos atributos proficientes: {"dex": 6}.
    saves                 jsonb NOT NULL DEFAULT '{}'::jsonb,
    -- Bônus de perícia só das treinadas: {"perception": 13}.
    skills                jsonb NOT NULL DEFAULT '{}'::jsonb,
    -- Percepção passiva, o número mais consultado da mesa.
    passive_perception    integer NOT NULL DEFAULT 10,

    -- --- Defesas, sentidos e afins -----------------------------------------
    -- Listas de {kind, note}: resistência com exceção ("piercing de armas
    -- sob Bless") não cabe num texto só.
    resistances           jsonb NOT NULL DEFAULT '[]'::jsonb,
    immunities            jsonb NOT NULL DEFAULT '[]'::jsonb,
    vulnerabilities       jsonb NOT NULL DEFAULT '[]'::jsonb,
    condition_immunities  jsonb NOT NULL DEFAULT '[]'::jsonb,
    -- [{type, range, note}] com range em pés (blindsight, darkvision…).
    senses                jsonb NOT NULL DEFAULT '[]'::jsonb,
    languages             text[] NOT NULL DEFAULT '{}',
    -- Equipamento que o monstro carrega e pode largar.
    gear                  text[] NOT NULL DEFAULT '{}',
    -- Onde aparece e o que guarda no tesouro (para montar encontro por bioma).
    environment           text[] NOT NULL DEFAULT '{}',
    treasure              text[] NOT NULL DEFAULT '{}',

    -- --- Blocos de texto, na ordem do stat block ---------------------------
    -- Cada bloco é [{name, body}] com `body` em Markdown (a marcação do
    -- livro — {@hit}, {@damage}, {@dc} — já convertida no import).
    traits                jsonb NOT NULL DEFAULT '[]'::jsonb,
    actions               jsonb NOT NULL DEFAULT '[]'::jsonb,
    bonus_actions         jsonb NOT NULL DEFAULT '[]'::jsonb,
    reactions             jsonb NOT NULL DEFAULT '[]'::jsonb,
    legendary_actions     jsonb NOT NULL DEFAULT '[]'::jsonb,
    -- Usos de ação lendária por rodada (0 = não tem).
    legendary_uses        integer NOT NULL DEFAULT 0,
    -- Usos no covil; 0 = igual a `legendary_uses`.
    legendary_uses_lair   integer NOT NULL DEFAULT 0,
    -- Covil e região não têm itens nomeados: texto corrido em Markdown.
    lair_actions          text NOT NULL DEFAULT '',
    regional_effects      text NOT NULL DEFAULT '',

    -- --- Tradução sob demanda ----------------------------------------------
    -- Mesma forma dos blocos acima, só nos campos já traduzidos; campo ausente
    -- cai no inglês. `translated_at` nulo = nada traduzido ainda.
    translation           jsonb NOT NULL DEFAULT '{}'::jsonb,
    translated_at         timestamptz,

    -- --- Campos de mesa -----------------------------------------------------
    notes                 text NOT NULL DEFAULT '',
    portrait_url          text NOT NULL DEFAULT '',
    color                 text NOT NULL DEFAULT '',
    position              double precision NOT NULL DEFAULT 0,
    archived              boolean NOT NULL DEFAULT false,
    created_at            timestamptz NOT NULL DEFAULT now(),
    updated_at            timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX monsters_project_idx ON monsters (project_id, archived, position);
-- Import idempotente: reimportar o livro atualiza em vez de duplicar.
CREATE UNIQUE INDEX monsters_global_name_idx ON monsters (source, name) WHERE project_id IS NULL;
CREATE INDEX monsters_name_lower_idx ON monsters (lower(name));
CREATE INDEX monsters_cr_idx ON monsters (cr_value);
CREATE INDEX monsters_kind_idx ON monsters (kind);
CREATE INDEX monsters_environment_idx ON monsters USING GIN (environment);
CREATE INDEX monsters_type_tags_idx ON monsters USING GIN (type_tags);
