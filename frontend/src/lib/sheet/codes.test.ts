import { describe, expect, it } from 'vitest';
import {
  ANY_SKILL,
  abilityOf,
  armorOf,
  coinOf,
  isChoice,
  skillKeysOf,
  skillOf,
  toolChoiceText,
  toolText,
  weaponText,
} from './codes';

describe('abilityOf', () => {
  it('lê os seis códigos do livro, que só coincidem em dois com o português', () => {
    expect(abilityOf('str')).toBe('strength');
    expect(abilityOf('dex')).toBe('dexterity');
    expect(abilityOf('con')).toBe('constitution');
    expect(abilityOf('int')).toBe('intelligence');
    expect(abilityOf('wis')).toBe('wisdom');
    expect(abilityOf('cha')).toBe('charisma');
  });

  it('aceita a chave da ficha e a sigla em português', () => {
    expect(abilityOf('strength')).toBe('strength');
    expect(abilityOf('SAB')).toBe('wisdom');
    expect(abilityOf(' DES ')).toBe('dexterity');
  });

  it('vazio, desconhecido ou ausente não viram atributo', () => {
    expect(abilityOf('')).toBeNull();
    expect(abilityOf(undefined)).toBeNull();
    expect(abilityOf('luck')).toBeNull();
  });
});

describe('armorOf', () => {
  it('só aceita código que a ficha conhece', () => {
    expect(armorOf('light')).toBe('light');
    expect(armorOf('shield')).toBe('shield');
    expect(armorOf('Light')).toBeNull();
  });
});

describe('skillOf', () => {
  it('casa o nome do livro em qualquer caixa e com espaço, hífen ou apóstrofo', () => {
    expect(skillOf('sleight of hand')).toBe('sleight_of_hand');
    expect(skillOf('Animal Handling')).toBe('animal_handling');
    expect(skillOf('athletics')).toBe('athletics');
  });

  it('nome fora da lista devolve null', () => {
    expect(skillOf('run fast')).toBeNull();
  });
});

describe('skillKeysOf', () => {
  it('descarta o que não é perícia e mantém a ordem do livro', () => {
    expect(skillKeysOf(['arcana', 'nope', 'history'])).toEqual(['arcana', 'history']);
  });

  it('ANY_SKILL tem as perícias da ficha', () => {
    expect(ANY_SKILL).toContain('perception');
    expect(ANY_SKILL).toHaveLength(18);
  });
});

describe('weapon, tool e escolha', () => {
  it('arma e ferramenta saem em português quando há tabela', () => {
    expect(weaponText('simple')).toBe('Armas simples');
    expect(weaponText('martial')).toBe('Armas marciais');
    expect(weaponText('martial weapons that have the light property')).toBe(
      'martial weapons that have the light property',
    );
    expect(toolText("Thieves' Tools")).toBe('Ferramentas de Ladrão');
    expect(toolText('Weaver’s Tools')).toBe('Weaver’s Tools');
  });

  it('"choose" é escolha do jogador, não proficiência fixa', () => {
    expect(isChoice('Choose three Musical Instrument')).toBe(true);
    expect(isChoice('Herbalism Kit')).toBe(false);
    expect(toolChoiceText('Choose three Musical Instrument')).toBe(
      'escolha três instrumentos musicais',
    );
  });
});

describe('coinOf', () => {
  it('lê a moeda em português', () => {
    expect(coinOf('15 PO', true)).toEqual({ key: 'gp', amount: 15 });
    expect(coinOf('20 PC', true)).toEqual({ key: 'cp', amount: 20 });
    expect(coinOf('5 PE', true)).toEqual({ key: 'ep', amount: 5 });
  });

  it('a mesma sigla muda de moeda entre os idiomas (PP)', () => {
    expect(coinOf('10 PP', true)).toEqual({ key: 'sp', amount: 10 });
    expect(coinOf('10 PP', false)).toEqual({ key: 'pp', amount: 10 });
    expect(coinOf('15 GP', false)).toEqual({ key: 'gp', amount: 15 });
  });

  it('item que não é dinheiro devolve null', () => {
    expect(coinOf('1d6', true)).toBeNull();
    expect(coinOf('Machado Grande', true)).toBeNull();
    expect(coinOf('15 XX', true)).toBeNull();
  });
});
