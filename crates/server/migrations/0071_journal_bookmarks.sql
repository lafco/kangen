-- Pontos de retorno marcados na nota: posições em caracteres no texto.
-- Ficam no servidor para a mesma nota abrir com os mesmos bookmarks no
-- navegador, no app desktop e no celular.
ALTER TABLE journal_entries ADD COLUMN bookmarks jsonb NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN journal_entries.bookmarks IS
    'Posições (em caracteres) dos bookmarks da nota, em ordem de leitura.';
