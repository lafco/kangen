import { describe, expect, it } from 'vitest';
import { abilityLabel, abilityShort } from './classes';
import { abilityKeyOf } from './dnd';

/**
 * Os cards e a ficha recebem o código do livro (`str`, `dex`, `int`), não a
 * chave da ficha. Antes desta tradução, quatro dos seis atributos apareciam
 * como "STR", "DEX", "WIS", "CHA" e o atributo de conjuração como "int".
 */
describe('abilityKeyOf', () => {
  it('traduz o código do livro, a chave da ficha e a sigla em português', () => {
    expect(abilityKeyOf('str')).toBe('strength');
    expect(abilityKeyOf('wis')).toBe('wisdom');
    expect(abilityKeyOf('strength')).toBe('strength');
    expect(abilityKeyOf('SAB')).toBe('wisdom');
    expect(abilityKeyOf('')).toBeNull();
    expect(abilityKeyOf('luck')).toBeNull();
  });
});

describe('abilityShort', () => {
  it('mostra a sigla em português a partir do código do livro', () => {
    expect(['str', 'dex', 'con', 'int', 'wis', 'cha'].map(abilityShort)).toEqual([
      'FOR',
      'DES',
      'CON',
      'INT',
      'SAB',
      'CAR',
    ]);
  });

  it('código desconhecido aparece como veio, em caixa alta', () => {
    expect(abilityShort('luck')).toBe('LUCK');
  });
});

describe('abilityLabel', () => {
  it('mostra o atributo em português a partir do código do livro', () => {
    expect(abilityLabel('int')).toBe('Inteligência');
    expect(abilityLabel('str')).toBe('Força');
    expect(abilityLabel('luck')).toBe('luck');
  });
});
