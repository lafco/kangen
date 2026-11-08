-- Remove as notas das plantas: o campo foi descartado da interface, então
-- a coluna deixa de existir no modelo (nome + timeline são o suficiente).
ALTER TABLE plantas DROP COLUMN notes;
