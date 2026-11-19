-- Lugar e facção do NPC como vínculo a cards, no lugar de texto livre.
--
-- `place_id` segue o mesmo formato do local do encontro (`tasks.place_id`): um
-- card da coluna "Locais e regiões" da campanha. A região vem do pai desse card.
-- `faction_id` aponta para um card do acervo (hoje, a coluna Misc guarda as
-- facções: "Facção: Tradicionalistas", "Facção: Legalistas"…).
--
-- `ON DELETE SET NULL` porque apagar o local ou a facção não pode apagar o NPC.
--
-- Os textos antigos são migrados aqui mesmo, antes de as colunas saírem: o
-- "(N)" de `location` vira o card `Local NN: …` da mesma campanha, e `faction`
-- casa com o título `Facção: <nome>` da coluna Misc. Quem tem mais de um lugar
-- no texto fica com o primeiro e guarda a linha original nos ganchos, para não
-- perder o segundo endereço.

ALTER TABLE npc_sheets
    ADD COLUMN place_id uuid REFERENCES tasks (id) ON DELETE SET NULL;
ALTER TABLE npc_sheets
    ADD COLUMN faction_id uuid REFERENCES tasks (id) ON DELETE SET NULL;

CREATE INDEX npc_sheets_place_idx ON npc_sheets (place_id);
CREATE INDEX npc_sheets_faction_idx ON npc_sheets (faction_id);

-- Local: o número entre parênteses casa com o prefixo do card de locais.
UPDATE npc_sheets AS s
SET place_id = (
    SELECT local.id
    FROM tasks AS local
    JOIN tasks AS card ON card.id = s.task_id
    JOIN sections AS secao ON secao.id = local.section_id
    WHERE local.project_id = card.project_id
      AND lower(secao.name) LIKE 'locais%'
      AND local.title LIKE
          'Local ' || lpad(substring(s.location FROM '\((\d+)\)'), 2, '0') || ':%'
    ORDER BY local.position
    LIMIT 1
)
WHERE substring(s.location FROM '\((\d+)\)') IS NOT NULL;

-- Segundo (ou terceiro) lugar do texto: fica nos ganchos, onde o mestre lê.
UPDATE npc_sheets AS s
SET hooks = CASE
        WHEN btrim(s.hooks) = '' THEN 'Onde é encontrado: ' || btrim(s.location)
        ELSE btrim(s.hooks) || E'\n\nOnde é encontrado: ' || btrim(s.location)
    END
WHERE (length(s.location) - length(replace(s.location, '(', ''))) > 1;

-- Facção: casa com o card `Facção: <nome>` da coluna Misc da mesma campanha.
UPDATE npc_sheets AS s
SET faction_id = (
    SELECT faccao.id
    FROM tasks AS faccao
    JOIN tasks AS card ON card.id = s.task_id
    JOIN sections AS secao ON secao.id = faccao.section_id
    WHERE faccao.project_id = card.project_id
      AND lower(secao.name) = 'misc'
      AND lower(btrim(faccao.title)) = lower('Facção: ' || btrim(s.faction))
    ORDER BY faccao.position
    LIMIT 1
)
WHERE btrim(s.faction) <> '';

ALTER TABLE npc_sheets DROP COLUMN location;
ALTER TABLE npc_sheets DROP COLUMN faction;
