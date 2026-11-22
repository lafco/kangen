-- NPCs e Encontros saem do board da campanha.
--
-- Desde a `0051` os cards desses dois tipos vivem no projeto interno da Mesa
-- (seções `NPCs` e `Encontros` de lá) e a campanha virou etiqueta. As colunas
-- continuavam nascendo junto com uma campanha nova (`DND_SECTION_NAMES`), e a
-- campanha nova ficava com duas colunas vazias que nada lia: a aba da Mesa
-- procura a seção no projeto dela, não na campanha.
--
-- A coluna só sai se estiver vazia; card que sobrar mantém a coluna de pé (vai
-- para o Inbox se a coluna sumir, e ninguém perde card no escuro).

DELETE FROM sections s
USING projects p
WHERE p.id = s.project_id
  AND p.profile = 'dnd'
  AND NOT p.is_mesa
  AND lower(btrim(s.name)) IN ('npcs', 'encontros')
  AND NOT EXISTS (SELECT 1 FROM tasks t WHERE t.section_id = s.id);
