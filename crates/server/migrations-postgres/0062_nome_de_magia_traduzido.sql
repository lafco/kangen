-- Nome das magias já na ficha passa para o português.
--
-- A ficha guardava o nome do livro em inglês ("Fireball") porque a linha de
-- magia copiava `spells.name`. Agora a linha nasce com o nome traduzido, como a
-- aba Magias e a ficha do NPC. Esta passada acerta as linhas antigas — só as que
-- ainda têm o nome do catálogo, ou seja, as que ninguém renomeou à mão.

UPDATE character_entries ce
   SET name = COALESCE(NULLIF(s.translation ->> 'name', ''), ce.name),
       updated_at = now()
  FROM spells s
 WHERE ce.spell_id = s.id
   AND ce.kind = 'spell'
   AND ce.name = s.name
   AND COALESCE(s.translation ->> 'name', '') <> '';
