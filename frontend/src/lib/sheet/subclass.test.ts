import { describe, expect, it } from 'vitest';
import {
  slotTotals,
  subclassCasting,
  subclassOf,
  subclassPending,
  subclassResources,
  subclassSpellCatalog,
  subclassSpellPending,
  subclassSpellRows,
  variantKey,
} from './subclass';
import { CLERIC, FIGHTER, WIZARD } from './fixtures';

const LIFE = 'Life Domain';
const ELDRITCH = 'Eldritch Knight';
const PSI = 'Psi Warrior';

describe('subclassOf', () => {
  it('acha a subclasse pelo nome do livro', () => {
    expect(subclassOf(CLERIC, LIFE)?.short_name).toBe('Life');
    expect(subclassOf(CLERIC, 'Life')).toBeNull();
    expect(subclassOf(CLERIC, '')).toBeNull();
    expect(subclassOf(null, LIFE)).toBeNull();
  });
});

describe('subclassPending', () => {
  it('pede a subclasse a partir do nível em que o livro manda escolher', () => {
    expect(subclassPending(CLERIC, 2, '')).toBeNull();
    const pending = subclassPending(CLERIC, 3, '');
    expect(pending?.id).toBe('class:subclass');
    expect(pending?.options).toEqual([
      'Life Domain',
      'Light Domain',
      'Trickery Domain',
      'War Domain',
    ]);
  });

  it('some quando já há subclasse escolhida', () => {
    expect(subclassPending(CLERIC, 3, LIFE)).toBeNull();
  });

  it('classe sem subclasse não pede nada', () => {
    expect(subclassPending({ ...WIZARD, subclass_levels: [] }, 5, '')).toBeNull();
  });
});

describe('subclassSpellRows', () => {
  it('traz as magias concedidas até o nível da ficha', () => {
    const rows = subclassSpellRows(CLERIC, LIFE, 3);
    expect(rows.map((row) => row.spell_name)).toEqual([
      'aid',
      'bless',
      'cure wounds',
      'lesser restoration',
    ]);
    expect(rows[0]).toMatchObject({
      kind: 'spell',
      origin: 'subclass',
      origin_key: `spell:${CLERIC.id}:${LIFE}:aid`,
    });
    expect(rows[0].notes).toContain('sempre preparada');
  });

  it('cresce com o nível e para no que o livro dá', () => {
    expect(subclassSpellRows(CLERIC, LIFE, 5)).toHaveLength(6);
    expect(subclassSpellRows(CLERIC, LIFE, 20)).toHaveLength(10);
    // Nível 1 ainda não tem subclasse: nenhuma magia de domínio.
    expect(subclassSpellRows(CLERIC, LIFE, 1)).toEqual([]);
  });

  it('subclasse sem magia concedida não cria linha', () => {
    expect(subclassSpellRows(FIGHTER, 'Champion', 10)).toEqual([]);
  });

  it('variante sem escolha não entra; com escolha, só a dela entra', () => {
    // O fixture do clérigo não tem variante; o Círculo da Terra, no druida,
    // tem quatro blocos nomeados. Aqui simulamos a mesma forma.
    const druid = {
      ...CLERIC,
      subclasses: [
        {
          name: 'Circle of the Land',
          short_name: 'Land',
          page: 1,
          description: '',
          features: [],
          spells: [
            { name: 'Arid Land', prepared: { '3': ['blur', 'burning hands'] } },
            { name: 'Polar Land', prepared: { '3': ['fog cloud'] } },
          ],
        },
      ],
    };
    expect(subclassSpellRows(druid, 'Circle of the Land', 3)).toEqual([]);

    const picks = { [variantKey(druid, druid.subclasses[0])]: 'Arid Land' };
    const rows = subclassSpellRows(druid, 'Circle of the Land', 3, picks);
    expect(rows.map((row) => row.spell_name)).toEqual(['blur', 'burning hands']);
  });

  it('o catálogo da reconciliação tem todas as variantes', () => {
    const druid = {
      ...CLERIC,
      subclasses: [
        {
          name: 'Circle of the Land',
          short_name: 'Land',
          page: 1,
          description: '',
          features: [],
          spells: [
            { name: 'Arid Land', prepared: { '3': ['blur'] } },
            { name: 'Polar Land', prepared: { '3': ['fog cloud'] } },
          ],
        },
      ],
    };
    const catalog = subclassSpellCatalog(druid, 'Circle of the Land');
    expect(catalog.map((row) => row.spell_name)).toEqual(['blur', 'fog cloud']);
  });
});

describe('subclassSpellPending', () => {
  it('pede a variante e some quando escolhida', () => {
    const druid = {
      ...CLERIC,
      subclasses: [
        {
          name: 'Circle of the Land',
          short_name: 'Land',
          page: 1,
          description: '',
          features: [],
          spells: [
            { name: 'Arid Land', prepared: { '3': ['blur'] } },
            { name: 'Polar Land', prepared: { '3': ['fog cloud'] } },
          ],
        },
      ],
    };
    const pending = subclassSpellPending(druid, 'Circle of the Land');
    expect(pending?.id).toBe('subclass:spells');
    expect(pending?.variants?.options).toEqual(['Arid Land', 'Polar Land']);

    const picks = { [pending!.variants!.key]: 'Polar Land' };
    expect(subclassSpellPending(druid, 'Circle of the Land', picks)).toBeNull();
  });

  it('subclasse sem variante não pede nada', () => {
    expect(subclassSpellPending(CLERIC, LIFE)).toBeNull();
  });
});

describe('subclassCasting', () => {
  it('Cavaleiro Arcano conjura com INT e tem espaços próprios', () => {
    const casting = subclassCasting(FIGHTER, ELDRITCH, 7);
    expect(casting.ability).toBe('intelligence');
    // Nível 7 do EK: 4 espaços de 1º, 2 de 2º.
    expect(casting.slots).toEqual({ '1': 4, '2': 2 });
  });

  it('subclasse sem conjuração própria não devolve nada', () => {
    expect(subclassCasting(FIGHTER, 'Champion', 10)).toEqual({});
    expect(subclassCasting(CLERIC, LIFE, 5)).toEqual({});
  });

  it('antes do nível da subclasse a tabela do livro é zero', () => {
    expect(subclassCasting(FIGHTER, ELDRITCH, 2).slots).toBeUndefined();
  });
});

describe('slotTotals', () => {
  it('lê o grupo de colunas numéricas na linha do nível', () => {
    const groups = FIGHTER.subclasses.find((item) => item.name === ELDRITCH)!.tables!.groups;
    expect(slotTotals(groups, 3)).toEqual({ '1': 2 });
    expect(slotTotals(groups, 20)).toEqual({ '1': 4, '2': 3, '3': 3, '4': 1 });
  });

  it('tabela sem coluna numérica não tem espaço', () => {
    const groups = FIGHTER.subclasses.find((item) => item.name === PSI)!.tables!.groups;
    expect(slotTotals(groups, 5)).toEqual({});
  });
});

describe('subclassResources', () => {
  it('dado de energia vira recurso com o dado ao lado', () => {
    expect(subclassResources(FIGHTER, PSI, 3)).toEqual([
      { key: 'psionic_energy', label: 'Psionic Energy', kind: 'uses', value: '4', die: 'd6' },
    ]);
    // Nível 5: 6 dados de d8.
    expect(subclassResources(FIGHTER, PSI, 5)[0]).toMatchObject({ value: '6', die: 'd8' });
  });

  it('antes do nível da subclasse não há recurso', () => {
    expect(subclassResources(FIGHTER, PSI, 2)).toEqual([]);
  });

  it('subclasse sem tabela de par não inventa recurso', () => {
    expect(subclassResources(CLERIC, LIFE, 10)).toEqual([]);
    expect(subclassResources(FIGHTER, ELDRITCH, 10)).toEqual([]);
  });
});
