import { describe, expect, it } from 'vitest';
import { hitDieHint, hitPoints } from './numbers';
import { BARBARIAN, WIZARD, classWith } from './fixtures';

describe('hitPoints', () => {
  it('nível 1 é o dado cheio mais Constituição', () => {
    expect(hitPoints(BARBARIAN, 1, 2)).toBe(14);
    expect(hitPoints(WIZARD, 1, 0)).toBe(6);
    expect(hitPoints(WIZARD, 1, -1)).toBe(5);
  });

  it('cada nível extra soma a média do dado mais Constituição', () => {
    // d12: média 7. Nível 2 = 12 + 2 + (7 + 2) = 23.
    expect(hitPoints(BARBARIAN, 2, 2)).toBe(23);
    // d6: média 4. Nível 20 = 6 + 19 * 4 = 82.
    expect(hitPoints(WIZARD, 20, 0)).toBe(82);
    // Nível 3 com CON -1: 6 - 1 + (4 - 1) * 2 = 11.
    expect(hitPoints(WIZARD, 3, -1)).toBe(11);
  });

  it('nível inválido conta como 1 e o PV nunca desce de 1', () => {
    expect(hitPoints(WIZARD, 0, 0)).toBe(6);
    expect(hitPoints(WIZARD, -5, 0)).toBe(6);
    expect(hitPoints(WIZARD, 1, -20)).toBe(1);
  });

  it('classe sem dado de vida usa d8', () => {
    const broken = classWith(WIZARD, { hit_die: 0 });
    expect(hitPoints(broken, 1, 0)).toBe(8);
  });
});

describe('hitDieHint', () => {
  it('mostra o dado e a média do livro', () => {
    expect(hitDieHint(BARBARIAN)).toBe('d12 por nível · média 7 + Constituição');
    expect(hitDieHint(WIZARD)).toBe('d6 por nível · média 4 + Constituição');
    expect(hitDieHint(classWith(WIZARD, { hit_die: 0 }))).toBe(
      'd8 por nível · média 5 + Constituição',
    );
  });
});
