-- O vertical de RPG saiu do kangen e virou o produto `hrpg`
-- (https://github.com/lafco/hrpg). Esta migração remove do banco do kangen o
-- que só ele usava: catálogos do PHB, fichas, NPCs, bestiário, magias, combate,
-- encontros e loot.
--
-- O que fica: projetos, seções, cards, categorias, checklist, comentários,
-- agenda/ICS, diário, canvas, plantas, uploads e auth. As tabelas de RPG
-- continuam no histórico de migração (0001_init.sql) para quem já tinha o
-- banco; instalações novas aplicam as duas e terminam sem elas.
--
-- Nada aqui apaga dado de núcleo. `journal_links` é recriada porque tinha FK
-- para as tabelas que caem: os vínculos de nota com card continuam (é o único
-- alvo que a SPA ainda cria); os vínculos antigos com catálogo, se existissem,
-- deixariam de apontar para uma tabela inexistente — o token na nota continua
-- legível pelo rótulo gravado no próprio texto.

CREATE TABLE journal_links_novo (
    id BLOB NOT NULL,
    entry_id BLOB NOT NULL,
    task_id BLOB NOT NULL,
    created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%f+00:00','now')) NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY (entry_id) REFERENCES journal_entries(id) ON DELETE CASCADE,
    FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
);

INSERT INTO journal_links_novo (id, entry_id, task_id, created_at)
SELECT id, entry_id, task_id, created_at FROM journal_links WHERE task_id IS NOT NULL;

DROP TABLE journal_links;
ALTER TABLE journal_links_novo RENAME TO journal_links;
CREATE INDEX journal_links_entry_idx ON journal_links (entry_id, created_at);
CREATE UNIQUE INDEX journal_links_task_unique ON journal_links (entry_id, task_id);

-- Filhas antes das mães: o SQLite recusa o DROP da tabela referenciada quando
-- ainda existe linha apontando para ela (foreign_keys=ON no boot).
DROP TABLE character_entries;
DROP TABLE combatants;
DROP TABLE npc_sheet_spells;
DROP TABLE encounter_monsters;
DROP TABLE loot_items;
DROP TABLE monster_spells;
DROP TABLE npc_sheets;
DROP TABLE combats;
DROP TABLE characters;
DROP TABLE monsters;
DROP TABLE spells;
DROP TABLE dnd_feats;
DROP TABLE dnd_items;
DROP TABLE dnd_species;
DROP TABLE dnd_classes;
DROP TABLE dnd_backgrounds;
