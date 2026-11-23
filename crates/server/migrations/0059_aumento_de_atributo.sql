-- Aumento de atributo do antecedente: o que o jogador escolheu e onde.
--
-- O antecedente do PHB 2024 dá `+2/+1` ou `+1/+1/+1` entre três atributos, e a
-- escolha é do jogador — o catálogo só lista os blocos possíveis
-- (`dnd_backgrounds.abilities`). Até aqui a ficha mostrava isso como pendência
-- de texto ("preencher à mão") para sempre: os atributos são números soltos e
-- nada registrava que a escolha já tinha sido aplicada.
--
-- A coluna guarda a alocação feita (`{"con": 2, "wis": 1}`), não um booleano:
-- serve de marca de "já resolvido" para a pendência sair da lista e permite
-- desfazer devolvendo o mesmo tanto aos atributos. `{}` = ainda não escolhido.

ALTER TABLE characters
    ADD COLUMN ability_increase jsonb NOT NULL DEFAULT '{}'::jsonb;
