-- O loot do encontro não é mais texto livre: virou itens do acervo
-- (`loot_items`) mais o ouro em `loot_gold`, na 0038. A coluna de texto ficou
-- sem uso e sai agora, para não existirem duas verdades sobre o mesmo loot.

ALTER TABLE tasks DROP COLUMN loot;
