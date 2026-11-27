-- Canvas separado por perfil.
--
-- Os mapas existentes são pessoais (`me`). A visibilidade segue a mesma regra
-- dos projetos: `shared` vale entre os perfis pessoais e não aparece no perfil
-- `dnd`; `dnd` só aparece no perfil Mesa.

ALTER TABLE canvases ADD COLUMN profile text NOT NULL DEFAULT 'me'
    CHECK (profile IN ('me', 'her', 'shared', 'dnd'));

CREATE INDEX canvases_profile_idx ON canvases (profile, position);
