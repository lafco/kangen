-- Resistência a dano da ficha.
--
-- A espécie do PHB 2024 dá resistência fixa (Anão: veneno) ou à escolha
-- (Draconato: um tipo entre vários), e a ficha não tinha onde guardar nenhuma
-- das duas: a escolha ficava como aviso amarelo para sempre, sem campo que a
-- resolvesse.
--
-- Texto livre, como `languages` e `weapon_profs`: o livro imprime a resistência
-- em frase ("Resistência a dano de Veneno") e a ficha mostra o que o jogador
-- escreveu. A projeção preenche a resistência **fixa** da espécie; a escolha é
-- do jogador no campo.

ALTER TABLE characters
    ADD COLUMN resistances text NOT NULL DEFAULT '';
