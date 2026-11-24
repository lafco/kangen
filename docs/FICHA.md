# Ficha derivada do catálogo

Como a ficha de PC é preenchida a partir do catálogo do livro, e o que fazer
para mexer nisso sem quebrar o que o jogador já escreveu. O plano e o histórico
de decisões estão em `~/epics/ficha-autofill/plan.md`.

## A ideia em uma frase

A ficha é **estado do jogador** + **projeção do catálogo**, reconciliadas por um
merge de três vias. Nada é "preenchido uma vez": tudo é reprojetado a cada
mudança de classe, nível, subclasse, espécie, antecedente ou Constituição.

```
estado (ficha)                    projeção (livro)         reconcile
classe, nível, subclasse,    ->   deriveSheet(...)     ->   (atual, derivado, applied)
espécie, antecedente, CON,        deriveEntries(...)        -> patch + applied + overrides
escolhas (autofill.choices)       deriveResources(...)
```

## Arquivos

| arquivo | papel |
| --- | --- |
| `frontend/src/lib/sheet/types.ts` | formas que circulam entre os módulos (`SheetPatch`, `PendingChoice`, `SheetDerived`, `AppliedSnapshot`) |
| `frontend/src/lib/sheet/codes.ts` | código do livro -> chave da ficha (`str` -> `strength`, `light` -> treinamento, "Herbalism Kit" -> português) |
| `frontend/src/lib/sheet/sources.ts` | o que classe, antecedente e espécie **fixam** e o que deixam como **pendência** |
| `frontend/src/lib/sheet/derive.ts` | projeção por nível: campos, PV, dados de vida, espaços, resumo da tabela, magia de pacto |
| `frontend/src/lib/sheet/apply.ts` | merge de três vias; é o único lugar que decide sobrescrever ou respeitar |
| `frontend/src/lib/sheet/entries.ts` | características/traços por nível e o diff para o servidor |
| `frontend/src/lib/sheet/resources.ts` | recursos que se gastam (Fúrias, Focus, Invocações) lidos da tabela do nível |
| `frontend/src/lib/sheet/subclass.ts` | magias concedidas, conjuração própria e recursos da subclasse |
| `frontend/src/lib/sheet/equipment.ts` | equipamento inicial: alternativas, itens com `item_id`, chaves estáveis |
| `frontend/src/lib/sheet/numbers.ts`, `labels.ts` | PV pela média e textos curtos |
| `frontend/src/lib/autofill.ts` | barril: os componentes importam daqui |
| `frontend/src/lib/components/CharacterModal.svelte` | liga tudo: catálogo da ficha, efeitos, pendências e a UI |

## Onde cada dado mora

| dado | coluna | dono |
| --- | --- | --- |
| campos derivados (resistências, treinamento, proficiências, tamanho, deslocamento, PV, espaços) | colunas de `characters` | reconciliação: livro se intocado, jogador se editado |
| último valor derivado por campo | `characters.autofill.applied` | reconciliação |
| modo de PV (`average`/`rolled`) | `characters.autofill.hp_mode` | jogador |
| escolhas (equipamento A/B, perícia de classe, talento) | `characters.autofill.choices` | jogador |
| usos gastos de recursos de classe | `characters.resources` | jogador (o teto é derivado) |
| resistência a dano | `characters.resistances` | livro preenche a fixa da espécie; a escolhida é do jogador |
| avisos marcados como resolvidos | `characters.autofill.choices.dismissed` | jogador |
| variante de magias da subclasse (terreno) | `characters.autofill.choices.subclassSpells` | jogador |
| características, traços e equipamento inicial | `character_entries` | livro cria/apaga as intocadas (`origin_key`), jogador edita |

## Invariantes (o que os testes protegem)

1. **Projeção pura e idempotente.** `derive(x)` duas vezes é igual. Nada de
   acumular, nada de depender de ordem de eventos.
2. **Nada é apagado sem pedir.** Campo editado à mão nunca é sobrescrito pelo
   recálculo; ele aparece como divergência e o "Usar o livro" é explícito (e
   desfazível).
3. **Fonte que não resolveu não é limpa.** Classe caseira, item apagado do
   catálogo ou catálogo ainda carregando não podem virar "o livro deixou de
   dizer" — aí a ficha perderia os campos.
4. **Chave estável, nome traduzível.** `origin_key` e `resources` usam o nome do
   livro em inglês; o que o jogador lê vem de `translation`.
5. **Linha derivada é retrato.** O servidor nunca sobrescreve nome/texto de uma
   linha existente; editar a linha é do jogador.
6. **Só o intocado sai.** Descer de nível apaga a característica que o livro não
   pede mais apenas se ninguém mexeu nela.

## Subclasse

O import (`scripts/import-classes.py`) grava, dentro de `dnd_classes.subclasses`:

- `features`: as características por nível (já usadas desde a fase 4);
- `spells`: `additionalSpells` do livro em forma normalizada (`prepared`,
  `known`, `expanded`, com `name` quando a concessão é por variante);
- `tables`: `subclassTableGroups` (espaços do Cavaleiro Arcano/Ladino Arcano,
  dados de energia do Guerreiro Psíquico e do Soulknife);
- `caster`: `{ability, progression}` de quem conjura sem a classe conjurar.

A ficha usa isso em `sheet/subclass.ts`: magias concedidas viram linhas de magia
vinculadas (o servidor resolve o catálogo pelo `spell_name` do livro), o atributo
e os espaços da subclasse entram quando a classe não conjura, e o par
"… Die Size"/"… Die Number" vira recurso com pips e dado. A escolha da subclasse
aparece como aviso no nível em que o livro manda escolher.

## Linhas derivadas na ficha

Cada característica de classe/subclasse entra só com o nome (o texto inteiro de
20 e poucas características pesaria em toda abertura). Na linha:

- **livro** — "trazer o texto do livro": copia o corpo da característica para as
  notas daquela linha (pede confirmação se você já escreveu algo). O texto vem de
  `featureBookText` em `sheet/entries.ts`, casando o nome traduzido ou o do livro;
- **card** — abre o catálogo: magia no card da magia, talento no do talento,
  traço na espécie, e característica de classe/subclasse no `ClassModal` já
  rolado e destacado naquela característica (`store.openClass(id, subclasse,
  característica)`).

## Avisos

Cada aviso tem `id` estável (`class:tools`, `species:resist`, `subclass:spells`).
O que o jogador resolve por fora entra em `choices.dismissed` e sai da lista, com
"N resolvidos" para reabrir. Trocar classe/espécie/antecedente/subclasse descarta
as dispensas daquela fonte — a fonte nova não herda "resolvido" da antiga.

## Como estender

**Campo novo derivado do livro** (ex.: `languages`):
1. `SheetPatch` em `sheet/types.ts` ganha o campo.
2. `sources.ts` preenche quando o livro fixa.
3. `derive.ts` copia para `SheetDerived`.
4. `apply.ts`: adicione em `TEXT_FIELDS`/`NUMBER_FIELDS`/mapa, e em
   `FIELD_SOURCE` (de qual fonte ele vem).
5. `CharacterModal`: entre na `Draft` (se ainda não estiver) — nada mais.
6. Teste em `derive.test.ts` + `apply.test.ts` (preenchido, editado, limpo).

**Coluna nova da tabela de níveis que se gasta** (ex.: um recurso de classe nova):
1. `resourceKinds` em `sheet/resources.ts`: rótulo do livro -> `uses`/`die`/`bonus`.
2. Teste em `resources.test.ts` com uma classe fixture.
Não precisa de migração: `characters.resources` é um mapa aberto.

**Fonte nova de blocos** (ex.: antecedente que dá característica):
1. `deriveEntries` ganha a fonte, com `origin_key` = `fonte:<id>:<nome do livro>`.
2. `deriveEntries` devolve `notesFor` quando a linha deve nascer com texto.
3. O endpoint `POST /characters/{id}/entries/reconcile` já é genérico (aceita
   `item_id`, `quantity` e `spell_name` para equipamento e magia).

**Aviso novo**: dê um `id` estável em `sources.ts`/`subclass.ts`. Sem id ele não
pode ser marcado como resolvido.

## Desenvolvimento

```sh
cd frontend
npm test          # vitest: sheet/ (puro) + classes/CH codes
npx svelte-check --tsconfig ./tsconfig.json
npm run build
```

As fixtures de `frontend/src/lib/sheet/__fixtures__/` são linhas reais do banco,
reduzidas ao que as fontes leem (sem os textos longos). Para atualizar depois de
um reimport do livro, repita o `select to_jsonb(...) | jq` que está no plano
(seção "Base sem mudar comportamento").

## O que ainda não está coberto

- Battle Master (Superioridade de Batalha) e proficiências de subclasse: o livro
  imprime em texto corrido, então ficam como dica e o aviso pode ser marcado como
  resolvido — sem regex em prosa.
- Multiclasse: o schema (`class_id` + `level`) é o caso de uma linha de uma
  futura `character_classes`; a projeção assume uma classe só.
- Integração de `CharacterModal.svelte` (pendências e efeitos) não tem teste
  unitário: só as partes puras de `sheet/` têm.
