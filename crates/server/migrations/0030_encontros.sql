-- Encontro de combate (cards da coluna Encontros da campanha).
--
-- O encontro é um card do acervo com os campos do combate: quantos monstros
-- entram na iniciativa e o loot que ele rende. O título é o nome do encontro e
-- as notas são a descrição; o resto dos campos de tarefa não se aplica.
--
-- A numeração salta de 0028 para 0030 de propósito: o bestiário (0027 e 0028)
-- foi escrito em paralelo, em outro ramo.

ALTER TABLE tasks ADD COLUMN monster_count integer NOT NULL DEFAULT 0
    CHECK (monster_count >= 0);
ALTER TABLE tasks ADD COLUMN loot text NOT NULL DEFAULT '';
