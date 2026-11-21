-- Mesa solta das campanhas: projeto interno, etiqueta de campanha e combate livre.
--
-- Até aqui PC, NPC e encontro só existiam dentro de uma campanha: a ficha
-- apontava para o projeto e os cards de NPC/encontro viviam nas colunas do
-- board da campanha. A Mesa passa a ter acervo próprio (o projeto interno
-- "Mesa"), e a campanha vira uma etiqueta opcional usada só como filtro.
--
-- O combate perde o projeto de vez: é uma luta em andamento no app inteiro,
-- sem checagem de "mesma campanha" para ficha, loot ou encontro.

-- ---------------------------------------------------------------------------
-- Projeto interno da Mesa
-- ---------------------------------------------------------------------------

ALTER TABLE projects ADD COLUMN is_mesa boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX projects_mesa_unique ON projects (is_mesa) WHERE is_mesa;

COMMENT ON COLUMN projects.is_mesa IS
    'Projeto interno da Mesa (NPCs e encontros). Fora da sidebar, do board e da Agenda.';

INSERT INTO projects (id, name, description, color, position, profile, is_mesa)
VALUES (gen_random_uuid(), 'Mesa', 'Acervo da Mesa: NPCs e encontros', '#8b93a1', 0, 'dnd', true);

INSERT INTO sections (id, project_id, name, position)
SELECT gen_random_uuid(), p.id, coluna.name, coluna.position
FROM projects p
CROSS JOIN (VALUES ('Encontros', 0.0), ('NPCs', 1.0)) AS coluna (name, position)
WHERE p.is_mesa;

-- ---------------------------------------------------------------------------
-- Campanha como etiqueta dos cards
-- ---------------------------------------------------------------------------

ALTER TABLE tasks ADD COLUMN campaign_id uuid REFERENCES projects (id) ON DELETE SET NULL;
CREATE INDEX tasks_campaign_idx ON tasks (campaign_id);

COMMENT ON COLUMN tasks.campaign_id IS
    'Campanha à qual o card está vinculado. Só filtro: o card vive no projeto dele.';

-- Os cards das colunas NPCs e Encontros saem da campanha e vão para a Mesa,
-- guardando a campanha de origem na etiqueta.
UPDATE tasks t
SET campaign_id = t.project_id,
    project_id = m.id,
    section_id = (
        SELECT destino.id
        FROM sections destino
        WHERE destino.project_id = m.id
          AND lower(btrim(destino.name)) = lower(btrim(origem.name))
        LIMIT 1
    )
FROM sections origem, projects m
WHERE origem.id = t.section_id
  AND m.is_mesa
  AND lower(btrim(origem.name)) IN ('npcs', 'encontros');

-- ---------------------------------------------------------------------------
-- Ficha de personagem: campanha opcional
-- ---------------------------------------------------------------------------

ALTER TABLE characters RENAME COLUMN project_id TO campaign_id;
ALTER TABLE characters ALTER COLUMN campaign_id DROP NOT NULL;
ALTER TABLE characters DROP CONSTRAINT characters_project_id_fkey;
ALTER TABLE characters
    ADD CONSTRAINT characters_campaign_id_fkey
    FOREIGN KEY (campaign_id) REFERENCES projects (id) ON DELETE SET NULL;

DROP INDEX characters_project_idx;
CREATE INDEX characters_campaign_idx ON characters (campaign_id, archived, position);

COMMENT ON COLUMN characters.campaign_id IS
    'Campanha da ficha. Opcional: a ficha vive na Mesa, a etiqueta só filtra.';

-- ---------------------------------------------------------------------------
-- Combate livre: uma luta ativa no app, sem projeto
-- ---------------------------------------------------------------------------

-- Só pode sobrar um combate ativo; o mais recente fica, os outros encerram.
UPDATE combats
SET status = 'finished',
    finished_at = COALESCE(finished_at, now())
WHERE status = 'active'
  AND id <> (
      SELECT id FROM combats WHERE status = 'active' ORDER BY started_at DESC LIMIT 1
  );

DROP INDEX combats_one_active_idx;
ALTER TABLE combats DROP COLUMN project_id;
CREATE UNIQUE INDEX combats_one_active_idx ON combats (status) WHERE status = 'active';

-- ---------------------------------------------------------------------------
-- Sessão arquivada
-- ---------------------------------------------------------------------------

ALTER TABLE journal_entries ADD COLUMN archived boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN journal_entries.archived IS
    'Sessão fora da lista; aparece só com o filtro de arquivadas.';
