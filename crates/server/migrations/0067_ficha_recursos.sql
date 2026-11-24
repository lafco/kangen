-- Recursos de classe que se gastam na mesa: Fúrias, Focus Points, Sorcery
-- Points, Channel Divinity, Wild Shape, Second Wind, Invocations.
--
-- O **teto** de cada recurso está no livro (tabela de níveis da classe, ao lado
-- do nível) e por isso não é gravado: a projeção lê de `dnd_classes.level_table`
-- e a coluna guarda só o que é do jogador.
--
--     {"rage": 2, "focus_points": 0}   -- quantos usos já foram gastos
--
-- A chave é o rótulo da coluna do livro em inglês, normalizado (`Rages` ->
-- `rage` de `Rages`/`Rage`, `Focus Points` -> `focus_points`): traduzir a tabela
-- não muda a chave, e a contagem sobrevive a uma retradução.
--
-- Máximo que encolhe (descer de nível, trocar de classe) não reescreve o valor:
-- a ficha mostra o limite de agora e, se o teto voltar a subir, o jogador
-- recupera o que tinha marcado. `{}` = nenhum uso gasto.

ALTER TABLE characters
    ADD COLUMN resources jsonb NOT NULL DEFAULT '{}'::jsonb;
