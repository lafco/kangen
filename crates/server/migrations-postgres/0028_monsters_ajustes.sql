-- Ajustes do bestiário descobertos no import do Monster Manual 2024.
--
-- 1. `size` precisa aceitar dois tamanhos: o livro imprime "Small or Medium"
--    em 62 monstros ("S/M"), e o import guarda a combinação.
-- 2. Parte dos monstros não tem CA numérica (os convocados do PHB 2024 têm
--    "11 + o nível da magia"): `ac` fica no valor neutro e o texto do livro
--    vai para `ac_note`, que o card mostra no lugar do número.

ALTER TABLE monsters DROP CONSTRAINT monsters_size_check;
ALTER TABLE monsters ADD CONSTRAINT monsters_size_check
    CHECK (size ~ '^([TSMLHG](/[TSMLHG])*)?$');

ALTER TABLE monsters ADD COLUMN ac_note text NOT NULL DEFAULT '';
