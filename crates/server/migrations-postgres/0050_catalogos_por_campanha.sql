-- Catálogos do livro por campanha.
--
-- As colunas Background, Species, Classes e Feats do board mostram o catálogo
-- global do PHB 2024 (0044-0046). Isso vale para a campanha do livro, mas não
-- para uma campanha com acervo próprio: no Ghost of Saltmarsh a coluna
-- Background tem os 17 antecedentes do livro e o catálogo aparecia por cima
-- deles, e a coluna Species mostrava as 10 espécies do PHB num livro que não
-- tem espécie nenhuma.
--
-- `show_catalogs` desliga o catálogo na campanha inteira: as colunas voltam a
-- mostrar só os cards dela. O padrão é ligado — campanha nova nasce com o
-- catálogo, e quem tem acervo próprio desliga no menu da campanha.

ALTER TABLE projects ADD COLUMN show_catalogs boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN projects.show_catalogs IS
    'Mostra o catálogo do livro (Background, Species, Classes, Feats) nas colunas do board. Falso em campanha com acervo próprio.';

-- Campanha que já tem card numa coluna de catálogo não precisa do catálogo por
-- cima: o acervo dela é o conteúdo do livro dela (Ghost of Saltmarsh). A
-- campanha do PHB 2024, com essas colunas vazias, fica com o catálogo ligado.
UPDATE projects p
   SET show_catalogs = false
 WHERE p.profile = 'dnd'
   AND EXISTS (
        SELECT 1
          FROM tasks t
          JOIN sections s ON s.id = t.section_id
         WHERE s.project_id = p.id
           AND lower(s.name) IN ('background', 'species', 'classes', 'feats')
   );

-- A coluna Species sai da campanha sem catálogo: o livro não tem espécie nova
-- e a coluna está vazia. Só se não houver card nela (card vai para o Inbox).
DELETE FROM sections
 WHERE lower(name) = 'species'
   AND project_id IN (
        SELECT id FROM projects WHERE profile = 'dnd' AND NOT show_catalogs
   )
   AND NOT EXISTS (SELECT 1 FROM tasks WHERE tasks.section_id = sections.id);
