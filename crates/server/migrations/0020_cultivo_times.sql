-- Cultivo: repetição "por vezes" e fase atual da planta.
--
-- A recorrência dos itens deixa de ser por frequência (daily/weekly/…)
-- e passa a ser por quantidade: o item gera `recurrence_count` cards no
-- total, espaçados por `recurrence_interval` dias (1 = ocorrência única).
-- Itens legados recorrentes ganham contagem alta para manter a geração
-- contínua até o usuário ajustar.
--
-- `plantas.current_fase_id` marca a fase atual do cultivo: itens de fases
-- anteriores à fase atual não geram mais cards futuros (ex.: os cards de
-- regar da fase muda somem quando a planta entra na fase seguinte).

ALTER TABLE planta_cultivos ADD COLUMN recurrence_count int NOT NULL DEFAULT 1;

-- Legado: frequência vira dias (aproximação para semanal/mensal/anual).
UPDATE planta_cultivos
SET recurrence_interval = CASE recurrence_freq
        WHEN 'weekly'  THEN recurrence_interval * 7
        WHEN 'monthly' THEN recurrence_interval * 30
        WHEN 'yearly'  THEN recurrence_interval * 365
        ELSE recurrence_interval
    END,
    recurrence_count = 366
WHERE recurrence_freq IS NOT NULL;

ALTER TABLE planta_cultivos DROP COLUMN recurrence_freq;

ALTER TABLE plantas ADD COLUMN current_fase_id uuid REFERENCES planta_fases (id) ON DELETE SET NULL;

CREATE INDEX plantas_current_fase_idx ON plantas (current_fase_id);
