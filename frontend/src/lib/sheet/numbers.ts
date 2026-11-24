/**
 * Números que saem do nível e do dado de vida.
 *
 * É o pouco que a ficha já deriva hoje, e o começo da projeção por nível: PV
 * máximo pela média do livro e a dica do card de dados de vida. A regra de
 * quando aplicar (só em campo zerado, nunca sobre o que o jogador rolou) é de
 * quem chama, não daqui.
 */
import type { DndClass } from '../types';

/** Dado de vida da classe; `d8` quando o catálogo não traz nada. */
function hitDie(cls: DndClass): number {
  return cls.hit_die > 0 ? cls.hit_die : 8;
}

/**
 * PV máximo pela média do livro: dado cheio no nível 1 e média (`dado/2 + 1`)
 * por nível extra, somando o modificador de Constituição em cada nível.
 *
 * É a opção que o livro imprime ao lado do dado, não uma regra: rolar PV
 * continua valendo, e por isso quem preenche a ficha só usa isso em campo
 * zerado.
 */
export function hitPoints(cls: DndClass, level: number, conMod: number): number {
  const die = hitDie(cls);
  const levels = Math.max(1, Math.trunc(level) || 1);
  const average = Math.floor(die / 2) + 1;
  return Math.max(1, die + conMod + (levels - 1) * (average + conMod));
}

/** "d8 · média 5 + CON por nível": a dica do card de dados de vida. */
export function hitDieHint(cls: DndClass): string {
  const die = hitDie(cls);
  return `d${die} por nível · média ${Math.floor(die / 2) + 1} + Constituição`;
}
