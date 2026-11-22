-- O loot do encontro sai do board e passa a apontar para o catálogo de itens.
--
-- Com o fim da coluna `Equipment` (0055), o item do loot não é mais um card de
-- tarefa: é a ficha do catálogo (`dnd_items`), a mesma que a aba Itens mostra.
-- A tabela está vazia neste banco, então não há linha a converter; a chave
-- estrangeira troca de alvo e o resto do desenho fica igual (quantidade,
-- posição, total cacheado em `tasks.loot_count`).

ALTER TABLE loot_items DROP CONSTRAINT loot_items_item_id_fkey;
ALTER TABLE loot_items
    ADD CONSTRAINT loot_items_item_id_fkey
    FOREIGN KEY (item_id) REFERENCES dnd_items (id) ON DELETE CASCADE;

COMMENT ON COLUMN loot_items.item_id IS
    'Item do catálogo da Mesa (`dnd_items`), não um card: o equipamento é o item.';
