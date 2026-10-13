-- Remove as etiquetas por projeto (feature descontinuada).
-- Os índices de `labels` e `task_labels` caem junto com as tabelas.

DROP TABLE IF EXISTS task_labels;
DROP TABLE IF EXISTS labels;
