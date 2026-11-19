-- O tempo de conjuração dos "smite" de 2024 veio com a marcação do 5e.tools
-- dentro: "1 bonus action, which you take immediately after hitting a target
-- with a Melee weapon or an {@variantrule Unarmed Strike|XPHB}". O import
-- (`scripts/import-spells.py`) passou a converter a condição com `render()` e
-- esta correção tira a marcação do que já está gravado — o card da magia
-- mostrava o texto cru.
--
-- A regra é a do livro, `{@tag texto|fonte|exibição}`: a exibição vence, e sem
-- ela o livro imprime o texto. São três passadas porque o `regexp_replace` não
-- escolhe entre grupos que podem não casar.

UPDATE spells
SET casting_time = regexp_replace(
        regexp_replace(
            regexp_replace(
                casting_time,
                '\{@\w+ [^{}|]+\|[^{}|]+\|([^{}]*)\}',
                '\1',
                'g'
            ),
            '\{@\w+ ([^{}|]+)\|[^{}]*\}',
            '\1',
            'g'
        ),
        '\{@\w+ ([^{}]*)\}',
        '\1',
        'g'
    ),
    updated_at = now()
WHERE casting_time LIKE '%{@%';
