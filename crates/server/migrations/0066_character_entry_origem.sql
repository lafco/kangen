-- Procedência dos blocos da ficha: linha derivada do catálogo ou escrita à mão.
--
-- A ficha vai passar a criar as características de classe/subclasse e os traços
-- de espécie sozinha, conforme o nível (`~/epics/ficha-autofill/plan.md`, fase
-- de projeção). Para isso a linha precisa dizer de onde veio, senão o recálculo
-- não consegue distinguir "linha que o livro criou" de "linha que o jogador
-- digitou" — e apagar a primeira apagaria a segunda.
--
-- `origin` diz a fonte (`manual` em tudo o que existe hoje, inclusive o que veio
-- de catálogo antes desta migração); `origin_key` é a identidade estável da
-- característica: o nome do livro em inglês, que não muda quando a tradução muda.
--
--     class:<uuid da classe>:<nome do livro>                  "class:…:Rage"
--     subclass:<uuid da classe>:<nome do livro da subclasse>:<nome do livro>
--     species:<uuid da espécie>:<nome do livro do traço>
--
-- O índice único por `(character_id, origin_key)` é o que impede a projeção de
-- duplicar a mesma característica em duas aberturas de ficha; o `ON CONFLICT`
-- do endpoint de reconciliação depende dele. `manual` fica de fora (`origin_key`
-- nulo) e nunca é tocado pelo recálculo.
--
-- Nada é convertido aqui: linha antiga de traço de espécie continua `manual` e
-- o recálculo a reconhece pelo nome. Converter em massa exigiria adivinhar a
-- chave a partir do texto traduzido, e chute em chave de linha é o que esta
-- coluna existe para evitar.

ALTER TABLE character_entries
    ADD COLUMN origin     text NOT NULL DEFAULT 'manual',
    ADD COLUMN origin_key text;

ALTER TABLE character_entries
    ADD CONSTRAINT character_entries_origin_check
    CHECK (origin IN ('manual', 'class', 'subclass', 'species', 'background'));

CREATE UNIQUE INDEX character_entries_origin_key_idx
    ON character_entries (character_id, origin_key)
    WHERE origin_key IS NOT NULL;
