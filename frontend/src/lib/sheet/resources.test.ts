import { describe, expect, it } from 'vitest';
import { deriveResources, resourceMax, usedOf } from './resources';
import { BARBARIAN, WIZARD, WARLOCK, classWith } from './fixtures';

describe('deriveResources', () => {
  it('lê os usos da tabela do nível, com o nome traduzido', () => {
    const resources = deriveResources(BARBARIAN, 1);
    expect(resources).toEqual([
      { key: 'rages', label: 'Fúrias', kind: 'uses', value: '2' },
      { key: 'rage_damage', label: 'Dano de Fúria', kind: 'bonus', value: '+2' },
    ]);
  });

  it('acompanha o nível', () => {
    const at1 = deriveResources(BARBARIAN, 1);
    const at5 = deriveResources(BARBARIAN, 5);
    const at20 = deriveResources(BARBARIAN, 20);
    expect(resourceMax(at1[0])).toBe(2);
    expect(resourceMax(at5[0])).toBe(3);
    expect(resourceMax(at20[0])).toBe(6);
  });

  it('classe sem recurso gastável não inventa contador', () => {
    // Mago: Truques e Magias Preparadas são contagens, não recursos.
    expect(deriveResources(WIZARD, 5)).toEqual([]);
  });

  it('invocação do Bruxo é uso; os espaços de magia ficam de fora', () => {
    const resources = deriveResources(WARLOCK, 5);
    expect(resources.map((resource) => resource.key)).toEqual(['invocations']);
    expect(resourceMax(resources[0])).toBe(5);
    // "Espaços de Magia" e "Nível do Espaço" são da tabela de pacto, não recurso.
    expect(resources.some((resource) => resource.key === 'spell_slots')).toBe(false);
  });

  it('coluna fora do mapa não vira recurso (mas o resumo da tabela mostra)', () => {
    const cls = classWith(BARBARIAN, {
      level_table: {
        groups: [{ title: '', columns: ['Surto de Glória'], rows: [['7'], ['8']] }],
      },
      translation: {},
    });
    expect(deriveResources(cls, 2)).toEqual([]);
  });

  it('dado que cresce com o nível entra como dado, não como contador', () => {
    const cls = classWith(BARBARIAN, {
      level_table: {
        groups: [{ title: '', columns: ['Martial Arts'], rows: [['1d6'], ['1d8']] }],
      },
      translation: {},
    });
    const resources = deriveResources(cls, 2);
    expect(resources[0]).toMatchObject({ key: 'martial_arts', kind: 'die', value: '1d8' });
    expect(resourceMax(resources[0])).toBeNull();
  });

  it('célula vazia e nível inválido não quebram a leitura', () => {
    const cls = classWith(BARBARIAN, {
      level_table: { groups: [{ title: '', columns: ['Rages'], rows: [['—'], ['2']] }] },
      translation: {},
    });
    expect(deriveResources(cls, 1)).toEqual([]);
    // Nível inválido cai em 1 — e o nível 1 desta tabela é traço, sem recurso.
    expect(deriveResources(cls, 0)).toEqual([]);
    expect(deriveResources(cls, Number.NaN)).toEqual([]);
  });

  it('sem classe não há recurso', () => {
    expect(deriveResources(null, 5)).toEqual([]);
  });
});

describe('usedOf', () => {
  it('limita ao teto de agora, sem reescrever o valor gravado', () => {
    expect(usedOf(2, 3)).toBe(2);
    expect(usedOf(5, 3)).toBe(3);
    expect(usedOf(undefined, 3)).toBe(0);
    expect(usedOf(-2, 3)).toBe(0);
    expect(usedOf(2, null)).toBe(0);
  });
});
