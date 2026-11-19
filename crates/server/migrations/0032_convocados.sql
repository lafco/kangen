-- Nível da magia dos convocados (Summon Aberration, Summon Fey, …).
--
-- O stat block dos convocados do PHB 2024 não imprime CA e PV: escreve
-- "11 + the spell's level" e "40 + 10 for each spell level above 4", e o dano
-- soma "summonSpellLevel". O valor é o nível do espaço gasto na conjuração,
-- então o combate guarda esse nível por combatente para resolver os três.
--
-- 0 = não é convocado (ou o mestre ainda não disse o nível); os monstros
-- comuns usam CA e PV do bestiário como sempre.

ALTER TABLE combatants ADD COLUMN summon_level integer NOT NULL DEFAULT 0
    CHECK (summon_level BETWEEN 0 AND 9);
