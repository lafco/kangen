-- Magias que cada ficha do bestiário conjura.
--
-- O bloco de conjuração do livro traz duas coisas diferentes na mesma caixa de
-- texto: o que é do monstro (atributo, CD, bônus de ataque, espaços por nível)
-- e o que é da magia (nome, nível, efeito). Aqui o segundo sai do texto e vira
-- vínculo: a magia mora em `spells` e o monstro guarda só a frequência com que
-- a usa. É o que evita "fireball" escrito por extenso em cinco fichas.
--
-- `usage` é o rótulo do livro em inglês ("At Will", "1/Day", "2/Day Each",
-- "Prepared"): a tradução desses rótulos é fixa e mora na UI, como o tipo e o
-- tamanho do monstro. `slots` é o número de espaços daquele nível, que o livro
-- imprime junto da lista de preparadas ("1st level (4 slots)"); nulo nas
-- conjurações inatas, que não gastam espaço.
--
-- O bloco de conjuração continua na ficha (traços/ações) com o cabeçalho — é
-- dele que saem a CD e o bônus de ataque, que são do monstro, não da magia.

CREATE TABLE monster_spells (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    monster_id uuid NOT NULL REFERENCES monsters (id) ON DELETE CASCADE,
    spell_id   uuid NOT NULL REFERENCES spells (id) ON DELETE CASCADE,
    -- "At Will", "1/Day", "2/Day Each", "After a Long Rest", "Prepared".
    usage      text NOT NULL DEFAULT '',
    -- Espaços do nível, quando a conjuração gasta espaço.
    slots      integer CHECK (slots IS NULL OR slots >= 0),
    -- Ordem em que aparecem no livro.
    position   double precision NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    -- A mesma magia pode aparecer em duas frequências ("At Will" e "1/Day").
    UNIQUE (monster_id, spell_id, usage)
);

CREATE INDEX monster_spells_monster_idx ON monster_spells (monster_id, position);
-- Consulta reversa: quem conjura esta magia.
CREATE INDEX monster_spells_spell_idx ON monster_spells (spell_id);

-- Cópia de um monstro do bestiário global para a campanha leva as magias dele
-- junto: `duplicate_monster` copia as linhas de `monster_spells` e as edições
-- da cópia não mexem no original.
