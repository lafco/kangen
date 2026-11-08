-- Prioridade saiu do produto: o campo nunca teve utilidade real e foi
-- removido do código (shared, API e frontend). `IF EXISTS` mantém a migração
-- segura para bancos recém-criados a partir do 0001 já sem a coluna.
ALTER TABLE tasks DROP COLUMN IF EXISTS priority;
