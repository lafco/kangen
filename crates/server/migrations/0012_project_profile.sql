-- Separação por perfil (ex.: duas pessoas usando a mesma instância).
-- 'me'     = perfil principal
-- 'her'    = segundo perfil
-- 'shared' = visível nos dois perfis
--
-- Projetos existentes ficam no perfil principal; o container de Notas é
-- compartilhado para continuar acessível independentemente do perfil ativo.

ALTER TABLE projects
    ADD COLUMN profile text NOT NULL DEFAULT 'me'
    CHECK (profile IN ('me', 'her', 'shared'));

UPDATE projects SET profile = 'shared' WHERE is_journal = true;

CREATE INDEX projects_profile_idx ON projects (profile);
