import { describe, expect, it } from 'vitest';
import {
  equipmentChoiceOf,
  equipmentIsChoice,
  equipmentOptionLetters,
  equipmentOptionRows,
  equipmentSources,
} from './equipment';
import { BARBARIAN, SOLDIER, classWith } from './fixtures';
import { splitEquipmentItem } from '../items';
import { classText } from '../classes';
import { backgroundText } from '../backgrounds';

const BARBARIAN_PT = classText(BARBARIAN).starting_equipment;
const BARBARIAN_EN = BARBARIAN.starting_equipment;

describe('equipmentChoiceOf', () => {
  it('lê as duas alternativas do texto em português', () => {
    const choice = equipmentChoiceOf(BARBARIAN_PT, 'Bárbaro', BARBARIAN_EN);
    expect(choice).not.toBeNull();
    expect(choice?.source).toBe('Bárbaro');
    expect(choice?.options.map((option) => option.label)).toEqual(['A', 'B']);

    const [a, b] = choice!.options;
    expect(a.items).toEqual(['Machado Grande', '4 Machados de Mão', 'Pacote de Explorador']);
    expect(a.coins).toEqual([{ key: 'gp', amount: 15 }]);
    // Alternativa que é só ouro não tem item.
    expect(b.items).toEqual([]);
    expect(b.coins).toEqual([{ key: 'gp', amount: 75 }]);
  });

  it('guarda os itens no original do livro, que é o nome que casa com o catálogo', () => {
    const choice = equipmentChoiceOf(BARBARIAN_PT, 'Bárbaro', BARBARIAN_EN);
    expect(choice?.options[0].altItems).toEqual([
      'Greataxe',
      '4 Handaxe',
      "Explorer's Pack",
    ]);
    expect(choice?.options[1].altItems).toEqual([]);
  });

  it('sem original, os itens ficam só na versão em português', () => {
    const choice = equipmentChoiceOf(BARBARIAN_PT, 'Bárbaro');
    expect(choice?.options[0].altItems).toBeUndefined();
  });

  it('texto que não é escolha não vira alternativa', () => {
    expect(equipmentChoiceOf('Machado Grande, Pacote de Explorador', 'Bárbaro')).toBeNull();
    expect(equipmentChoiceOf('', 'Bárbaro')).toBeNull();
  });

  it('lê o antecedente, que também tem A/B', () => {
    const pt = backgroundText(SOLDIER).equipment;
    const choice = equipmentChoiceOf(pt, 'Soldado', SOLDIER.equipment);
    expect(choice?.options.map((option) => option.label)).toEqual(['A', 'B']);
    expect(choice?.options[0].items).toContain('Kit de Curandeiro');
    expect(choice?.options[0].coins).toEqual([{ key: 'gp', amount: 14 }]);
    expect(choice?.options[1].coins).toEqual([{ key: 'gp', amount: 50 }]);
  });
});

describe('equipmentOptionLetters', () => {
  it('resume as marcas na linha da pendência', () => {
    const choice = equipmentChoiceOf(BARBARIAN_PT, 'Bárbaro', BARBARIAN_EN)!;
    expect(equipmentOptionLetters(choice)).toBe('A ou B');
    expect(equipmentOptionLetters({ ...choice, options: [choice.options[0]] })).toBe('A');
    expect(equipmentOptionLetters({ ...choice, options: [] })).toBe('');
  });
});

describe('equipmentSources', () => {
  it('lê a escolha da classe e do antecedente, com a chave de cada fonte', () => {
    const sources = equipmentSources(BARBARIAN, SOLDIER);
    expect(sources.map((source) => source.key)).toEqual(['class', 'background']);
    expect(sources[0].choice.source).toBe('Bárbaro');
    expect(sources[1].choice.source).toBe('Soldado');
    expect(sources[0].choice.options.map((option) => option.label)).toEqual(['A', 'B']);
  });

  it('fonte sem escolha A/B não vira fonte', () => {
    // Sem tradução e sem texto de escolha, não há alternativa para oferecer.
    expect(
      equipmentSources(
        classWith(BARBARIAN, { starting_equipment: 'Greataxe', translation: {} }),
        null,
      ),
    ).toEqual([]);
  });
});

describe('equipmentOptionRows', () => {
  const [barbarian] = equipmentSources(BARBARIAN, null);
  const optionA = barbarian.choice.options[0];

  it('cada item vira uma linha, com a quantidade e o item do catálogo', () => {
    const rows = equipmentOptionRows(barbarian, optionA, {
      itemId: (book) => (book === 'Greataxe' ? 'item-machado' : null),
      itemName: (book, fallback) => (book === 'Greataxe' ? 'Machado Grande' : fallback),
      split: splitEquipmentItem,
    });
    expect(rows.map((row) => row.origin_key)).toEqual([
      'equipment:class:A:0',
      'equipment:class:A:1',
      'equipment:class:A:2',
    ]);
    expect(rows[0]).toMatchObject({
      kind: 'equipment',
      origin: 'class',
      name: 'Machado Grande',
      quantity: 1,
      item_id: 'item-machado',
    });
    expect(rows[1]).toMatchObject({ quantity: 4, item_id: null });
    expect(rows.every((row) => row.name !== '')).toBe(true);
  });

  it('alternativa que é só ouro não cria item', () => {
    const rows = equipmentOptionRows(barbarian, barbarian.choice.options[1]);
    expect(rows).toEqual([]);
  });

  it('trocar de alternativa muda a chave, e o reconcile limpa a antiga', () => {
    const rowsA = equipmentOptionRows(barbarian, barbarian.choice.options[0]);
    const rowsB = equipmentOptionRows(
      { key: 'class', choice: { ...barbarian.choice, options: [barbarian.choice.options[1]] } },
      { label: 'B', items: ['75 PO'], coins: [] },
    );
    const keysA = new Set(rowsA.map((row) => row.origin_key));
    expect(rowsB.every((row) => !keysA.has(row.origin_key))).toBe(true);
  });
});

describe('equipmentIsChoice', () => {
  it('reconhece a escolha nos dois idiomas', () => {
    expect(equipmentIsChoice(BARBARIAN_PT)).toBe(true);
    expect(equipmentIsChoice(BARBARIAN_EN)).toBe(true);
    expect(equipmentIsChoice('Machado Grande')).toBe(false);
  });
});
