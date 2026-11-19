-- Combate: a execução de um encontro na mesa.
--
-- O card do encontro (`tasks` da coluna Encontros) é o PLANO: quais monstros
-- entram, quantos, e o loot. O combate é a EXECUÇÃO: iniciativa rolada, PV de
-- cada criatura, de quem é o turno, quantas rodadas já passaram. Separar os dois
-- é o que permite reusar o mesmo encontro ("3 goblins na estrada") em noites
-- diferentes sem perder o planejado.
--
-- Cada monstro do encontro vira uma linha de `combatants` por criatura
-- (quantidade 3 = Goblin 1, Goblin 2, Goblin 3): PV é individual, dividir uma
-- barra só entre três goblins é o erro clássico de rastreador de iniciativa.
--
-- Fichas (PCs) também são combatentes, mas o PV delas mora em `characters`: o
-- combatente do PC é uma janela para a ficha, e qualquer dano aqui é escrito
-- lá (fase 1). Monstros não têm ficha viva, então o PV deles mora aqui mesmo.
--
-- `turn_combatant_id` fica sem FOREIGN KEY de propósito: apagar um combatente
-- não deve arrastar o combate junto, e o turno inválido é corrigido no próximo
-- "próximo" (o servidor só ordena; quem escolhe o próximo é o cliente).

CREATE TABLE combats (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id         uuid NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    -- Sessão em que o combate aconteceu (a mesma dos vínculos do encontro).
    session_id         uuid REFERENCES journal_entries (id) ON DELETE SET NULL,
    -- Card do encontro que originou o combate.
    encounter_id       uuid REFERENCES tasks (id) ON DELETE SET NULL,
    name               text NOT NULL DEFAULT '',
    round              integer NOT NULL DEFAULT 1 CHECK (round >= 1),
    turn_combatant_id  uuid,
    status             text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'finished')),
    started_at         timestamptz NOT NULL DEFAULT now(),
    finished_at        timestamptz,
    created_at         timestamptz NOT NULL DEFAULT now(),
    updated_at         timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX combats_project_idx ON combats (project_id, status, started_at);
-- Um combate ativo por campanha: dois ao mesmo tempo não existem na mesa, e a
-- tela só tem um painel.
CREATE UNIQUE INDEX combats_one_active_idx ON combats (project_id) WHERE status = 'active';

CREATE TABLE combatants (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    combat_id         uuid NOT NULL REFERENCES combats (id) ON DELETE CASCADE,
    -- PC: a ficha é a dona do PV (qualquer dano aqui volta para ela).
    character_id      uuid REFERENCES characters (id) ON DELETE CASCADE,
    -- Monstro: referência ao bestiário, só para abrir o stat block.
    monster_id        uuid REFERENCES monsters (id) ON DELETE SET NULL,
    -- `pc` (ficha), `monster` (bestiário) ou `npc` (criatura avulsa).
    kind              text NOT NULL DEFAULT 'npc' CHECK (kind IN ('pc', 'monster', 'npc')),
    name              text NOT NULL,
    initiative        integer NOT NULL DEFAULT 0,
    initiative_bonus  integer NOT NULL DEFAULT 0,
    hp_current        integer NOT NULL DEFAULT 0,
    hp_max            integer NOT NULL DEFAULT 0,
    hp_temp           integer NOT NULL DEFAULT 0 CHECK (hp_temp >= 0),
    ac                integer NOT NULL DEFAULT 10,
    -- Condições ativas: [{"key": "prone", "rounds": 2}]. `rounds` nulo = até o
    -- mestre tirar (a fase 2 automatiza a contagem).
    conditions        jsonb NOT NULL DEFAULT '[]'::jsonb,
    -- Concentração: nome da magia; vazio = não está concentrando.
    concentrating     text NOT NULL DEFAULT '',
    notes             text NOT NULL DEFAULT '',
    position          double precision NOT NULL DEFAULT 0,
    -- Fora do combate: morto, caído ou fugiu. Continua na lista (riscado) para
    -- o mestre poder voltar atrás.
    defeated          boolean NOT NULL DEFAULT false,
    -- XP que a criatura vale, somado no resumo do fim do combate.
    xp                integer NOT NULL DEFAULT 0,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX combatants_combat_idx ON combatants (combat_id, position);
CREATE INDEX combatants_character_idx ON combatants (character_id);
