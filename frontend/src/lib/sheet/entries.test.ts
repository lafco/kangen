import { describe, expect, it } from 'vitest';
import {
  classFeatureKey,
  deriveEntries,
  featureBookText,
  parseOriginKey,
  planEntryReconcile,
  speciesTraitKey,
  subclassFeatureKey,
} from './entries';
import { BARBARIAN, CLERIC, DWARF, FIGHTER, WIZARD } from './fixtures';
import type { DndClass } from '../types';
import type { CharacterEntry, DerivedEntryInput } from '../types';

/** Linha da ficha como o servidor devolve. */
function entry(patch: Partial<CharacterEntry>): CharacterEntry {
  return {
    id: patch.id ?? crypto.randomUUID(),
    character_id: 'c1',
    kind: 'feature',
    name: '',
    spell_id: null,
    item_id: null,
    feat_id: null,
    species_id: null,
    origin: 'manual',
    origin_key: null,
    level: null,
    casting_time: null,
    range: null,
    concentration: false,
    ritual: false,
    material: false,
    atk_bonus: null,
    damage: null,
    quantity: null,
    notes: '',
    position: 0,
    created_at: '',
    updated_at: '',
    combat: [],
    ...patch,
  };
}

/** Projeção do Bárbaro no nível pedido (sem tradução, o nome do livro vale). */
function barbarian(level: number) {
  return deriveEntries({ cls: BARBARIAN, species: null, level, subclassKey: '' });
}

describe('deriveEntries: características por nível', () => {
  it('nível 1 traz as características iniciais do livro', () => {
    const expected = BARBARIAN.features.filter((item) => item.level <= 1).map((item) => item.name);
    expect(barbarian(1).rows.map((row) => row.name)).toEqual(expected);
    expect(expected.length).toBeGreaterThan(0);
  });

  it('cresce com o nível e nunca inclui o futuro', () => {
    const one = barbarian(1).rows;
    const five = barbarian(5).rows;
    expect(five.length).toBeGreaterThan(one.length);
    expect(five.length).toBe(BARBARIAN.features.filter((item) => item.level <= 5).length);
    const levels = new Set(five.map((row) => row.origin_key));
    expect(levels.size).toBe(five.length);
  });

  it('a chave é o nome do livro, e o nome é o traduzido', () => {
    const rows = deriveEntries({
      cls: BARBARIAN,
      species: null,
      level: 1,
      subclassKey: '',
      featureName: (cls, book) => `pt:${book}`,
    }).rows;
    const first = BARBARIAN.features[0];
    expect(rows[0].origin_key).toBe(classFeatureKey(BARBARIAN.id, first.name));
    expect(rows[0].name).toBe(`pt:${first.name}`);
    expect(rows[0].origin).toBe('class');
    expect(rows[0].kind).toBe('feature');
  });

  it('a subclasse escolhida entra, com a própria chave', () => {
    const subclass = BARBARIAN.subclasses[2];
    const withSub = deriveEntries({
      cls: BARBARIAN,
      species: null,
      level: 20,
      subclassKey: subclass.name,
    }).rows;
    const subclassRows = withSub.filter((row) => row.origin === 'subclass');
    expect(subclassRows.length).toBe(subclass.features.length);
    expect(subclassRows[0].origin_key).toBe(
      subclassFeatureKey(BARBARIAN.id, subclass.name, subclass.features[0].name),
    );
  });

  it('subclasse que não existe no catálogo não inventa linha', () => {
    const rows = deriveEntries({
      cls: BARBARIAN,
      species: null,
      level: 5,
      subclassKey: 'Caminho Inventado',
    }).rows;
    expect(rows.every((row) => row.origin === 'class')).toBe(true);
  });

  it('traço de espécie entra como trait, com o nome do livro na chave', () => {
    const rows = deriveEntries({ cls: null, species: DWARF, level: 1, subclassKey: '' }).rows;
    expect(rows).toHaveLength(DWARF.traits.length);
    expect(rows[0].kind).toBe('trait');
    expect(rows[0].origin).toBe('species');
    expect(rows[0].origin_key).toBe(speciesTraitKey(DWARF.id, DWARF.traits[0].name));
  });

  it('sem classe e sem espécie não há linha', () => {
    expect(deriveEntries({ cls: null, species: null, level: 3, subclassKey: '' }).rows).toEqual([]);
  });

  it('nível fora da faixa é limitado', () => {
    expect(deriveEntries({ cls: WIZARD, species: null, level: 99, subclassKey: '' }).rows.length).toBe(
      WIZARD.features.length,
    );
    expect(deriveEntries({ cls: WIZARD, species: null, level: 0, subclassKey: '' }).rows.length).toBe(
      WIZARD.features.filter((item) => item.level <= 1).length,
    );
  });
});

describe('planEntryReconcile: criar', () => {
  it('cria o que falta, na ordem do livro', () => {
    const desired = barbarian(2);
    const plan = planEntryReconcile([], desired, barbarian(20));
    expect(plan.remove).toEqual([]);
    expect(plan.upsert.map((row) => row.origin_key)).toEqual(desired.rows.map((row) => row.origin_key));
    expect(plan.upsert[0].position).toBe(0);
  });

  it('não cria o que já existe pela chave', () => {
    const desired = barbarian(2);
    const first = desired.rows[0];
    const existing = entry({
      kind: 'feature',
      name: first.name,
      origin: 'class',
      origin_key: first.origin_key,
    });
    const plan = planEntryReconcile([existing], desired, barbarian(20));
    expect(plan.upsert.some((row) => row.origin_key === first.origin_key)).toBe(false);
    expect(plan.upsert.length).toBe(desired.rows.length - 1);
  });

  it('não duplica característica digitada à mão com o mesmo nome', () => {
    const desired = deriveEntries({
      cls: BARBARIAN,
      species: null,
      level: 1,
      subclassKey: '',
      featureName: () => 'Fúria',
    });
    const manual = entry({ kind: 'feature', name: 'furia', origin: 'manual' });
    const plan = planEntryReconcile([manual], desired, desired);
    const keys = plan.upsert.map((row) => row.name);
    expect(keys).not.toContain('Fúria');
  });

  it('leva o texto do traço quando o chamador manda', () => {
    const desired = deriveEntries({ cls: null, species: DWARF, level: 1, subclassKey: '' });
    const plan = planEntryReconcile([], desired, desired, {
      notesFor: (row: DerivedEntryInput) => `texto de ${row.name}`,
    });
    expect(plan.upsert.every((row) => row.notes === `texto de ${row.name}`)).toBe(true);
  });
});

describe('planEntryReconcile: descer de nível e trocar de classe', () => {
  const catalog = barbarian(20);
  const level5 = barbarian(5);

  /** Ficha no nível 5, com todas as linhas criadas pela projeção. */
  const sheetAt5 = () =>
    level5.rows.map((row) =>
      entry({ kind: 'feature', name: row.name, origin: 'class', origin_key: row.origin_key }),
    );

  it('linha intocada de nível anterior é apagada', () => {
    const plan = planEntryReconcile(sheetAt5(), barbarian(2), catalog);
    const gone = plan.remove.length;
    expect(gone).toBe(level5.rows.length - barbarian(2).rows.length);
    expect(plan.stale).toEqual([]);
  });

  it('linha editada (nome) fica e é avisada', () => {
    const sheet = sheetAt5();
    const edited = sheet[sheet.length - 1];
    edited.name = 'Fúria melhorada';
    const plan = planEntryReconcile(sheet, barbarian(2), catalog);
    expect(plan.stale.map((row) => row.id)).toEqual([edited.id]);
    expect(plan.remove).not.toContain(edited.id);
  });

  it('linha com nota do jogador fica e é avisada', () => {
    const sheet = sheetAt5();
    // A última característica do nível 5 é a que sai ao voltar para o nível 2.
    const edited = sheet[sheet.length - 1];
    edited.notes = 'usar só contra o dragão';
    const plan = planEntryReconcile(sheet, barbarian(2), catalog);
    expect(plan.stale.map((row) => row.id)).toEqual([edited.id]);
  });

  it('linha de outra classe (chave desconhecida) não é apagada', () => {
    const foreign = entry({
      kind: 'feature',
      name: 'Fúria',
      origin: 'class',
      origin_key: 'class:outra-classe:Rage',
    });
    const plan = planEntryReconcile([foreign], barbarian(2), catalog);
    expect(plan.remove).toEqual([]);
    expect(plan.stale.map((row) => row.id)).toEqual([foreign.id]);
  });

  it('linha manual nunca é apagada nem contada como antiga', () => {
    const manual = entry({ kind: 'feature', name: 'Traço de casa', origin: 'manual' });
    const plan = planEntryReconcile([manual], barbarian(2), catalog);
    expect(plan.remove).toEqual([]);
    expect(plan.stale).toEqual([]);
  });
});

describe('parseOriginKey', () => {
  it('lê a chave de característica de classe', () => {
    expect(parseOriginKey(classFeatureKey(BARBARIAN.id, 'Rage'))).toEqual({
      origin: 'class',
      id: BARBARIAN.id,
      subclassKey: '',
      name: 'Rage',
    });
  });

  it('lê a chave de subclasse com o nome do livro', () => {
    expect(
      parseOriginKey(subclassFeatureKey(BARBARIAN.id, 'Path of the Berserker', 'Frenzy')),
    ).toEqual({
      origin: 'subclass',
      id: BARBARIAN.id,
      subclassKey: 'Path of the Berserker',
      name: 'Frenzy',
    });
  });

  it('nome com dois-pontos não quebra a leitura', () => {
    expect(parseOriginKey('class:abc:Ação: Bônus')?.name).toBe('Ação: Bônus');
  });

  it('chave de outro formato (magia, equipamento) ou lixo não vira origem', () => {
    expect(parseOriginKey('spell:abc:Life Domain:aid')).toBeNull();
    expect(parseOriginKey('equipment:class:A:0')).toBeNull();
    expect(parseOriginKey('class:abc')).toBeNull();
  });
});

describe('featureBookText', () => {
  /** Classe mínima com o texto do livro (a fixture é só nome e nível). */
  const cls = {
    ...BARBARIAN,
    features: [
      { level: 1, name: 'Rage', body: 'Você pode entrar em fúria.' },
      { level: 2, name: 'Reckless Attack', body: 'Ataque temerário.' },
    ],
    translation: { features: [{ name: 'Fúria' }, { name: 'Ataque Temerário' }] },
    subclasses: [
      {
        name: 'Path of the Berserker',
        short_name: 'Berserker',
        page: 1,
        description: '',
        features: [{ level: 3, name: 'Frenzy', body: 'Frenesi.' }],
      },
    ],
  } as unknown as DndClass;

  it('devolve o texto do livro na tradução, pelo nome da característica', () => {
    expect(featureBookText(cls, classFeatureKey(cls.id, 'Rage'))).toBe(
      'Você pode entrar em fúria.',
    );
    expect(featureBookText(cls, classFeatureKey(cls.id, 'Reckless Attack'))).toBe(
      'Ataque temerário.',
    );
  });

  it('acha a característica de subclasse pela chave', () => {
    expect(
      featureBookText(cls, subclassFeatureKey(cls.id, 'Path of the Berserker', 'Frenzy')),
    ).toBe('Frenesi.');
  });

  it('cai no nome da linha quando a chave não ajuda', () => {
    expect(featureBookText(cls, 'classe-antiga:xyz', 'Fúria')).toBe('Você pode entrar em fúria.');
    // Nome do livro também casa quando a linha veio sem chave.
    expect(featureBookText(cls, '', 'Frenzy')).toBe('Frenesi.');
  });

  it('linha escrita à mão, catálogo sem a característica ou sem classe devolve vazio', () => {
    expect(featureBookText(cls, '')).toBe('');
    expect(featureBookText(null, classFeatureKey(cls.id, 'Rage'))).toBe('');
    expect(featureBookText(cls, classFeatureKey(cls.id, 'Não Existe'))).toBe('');
  });

  it('fixture sem corpo devolve vazio: o botão só aparece quando há texto', () => {
    expect(featureBookText(WIZARD, classFeatureKey(WIZARD.id, WIZARD.features[0].name))).toBe('');
  });
});
