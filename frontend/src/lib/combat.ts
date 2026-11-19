/**
 * Vocabulário de combate na tela.
 *
 * O resumo vem pronto do servidor (bônus, dados, tipo, alcance e resistência),
 * no mesmo formato para monstro, magia e arma; aqui só ficam as palavras em
 * português e a conta que depende do nível da magia — que só existe no combate.
 */

import { DAMAGE_TYPES } from './bestiary.js';
import { meters, rangeText, savingThrowText } from './spells.js';
import type { CombatRange, CombatStat } from './types';

/** Cor de cada tipo de dano, para o chip não virar mais uma palavra cinza. */
const DAMAGE_COLORS: Record<string, string> = {
  acid: '#84cc16',
  bludgeoning: '#94a3b8',
  cold: '#38bdf8',
  fire: '#f97316',
  force: '#a78bfa',
  lightning: '#facc15',
  necrotic: '#65a30d',
  piercing: '#cbd5e1',
  poison: '#22c55e',
  psychic: '#e879f9',
  radiant: '#fde68a',
  slashing: '#e2e8f0',
  thunder: '#60a5fa',
};

/** "fogo", "cortante": o tipo de dano como a tradução oficial imprime. */
export function damageTypeText(kind: string): string {
  return DAMAGE_TYPES[kind] ?? kind;
}

/** Cor do tipo de dano (chip); cinza no que não estiver no livro. */
export function damageTypeColor(kind: string): string {
  return DAMAGE_COLORS[kind] ?? '#9ca3af';
}

/**
 * Distância do golpe: "1,5 m", "24/72 m", "Toque", "Pessoal (cone de 18 m)".
 *
 * O que o livro imprime em pés já vem reduzido a número; o que não reduz
 * ("Self (60-foot Cone)", "Touch") sai pelo mesmo `rangeText` da ficha de
 * magia, então as duas telas escrevem alcance do mesmo jeito.
 */
export function combatRangeText(range: CombatRange | null | undefined): string {
  if (!range) return '';
  if (typeof range.feet === 'number') {
    const short = meters(range.feet);
    return typeof range.long_feet === 'number'
      ? `${short}/${meters(range.long_feet)}`
      : short;
  }
  return rangeText(range.note ?? '');
}

/**
 * "+5", "CD 15 · destreza", "resist. destreza": a rolagem que a ação pede.
 *
 * A CD anda junto do atributo porque "CD 15" sozinho não diz o que rolar; na
 * magia não há CD (quem conjura define), então fica só o atributo.
 */
export function combatCheckText(stat: CombatStat): string {
  if (stat.attack) return stat.attack;
  const save = savingThrowText(stat.save);
  if (typeof stat.dc === 'number') {
    return [`CD ${stat.dc}`, save].filter(Boolean).join(' · ');
  }
  return save ? `resist. ${save}` : '';
}

/**
 * Dados de dano de um convocado no nível do espaço usado.
 *
 * O livro escreve "1d10 + 3 + summonSpellLevel"; o nível mora no combatente,
 * não na ficha, então a substituição acontece aqui. As constantes vizinhas
 * somam para o mestre não fazer a conta na mesa.
 */
export function resolveDamage(damage: string, summonLevel = 0): string {
  if (!damage.includes('summonSpellLevel')) return damage;
  if (summonLevel <= 0) return damage.replace(/summonSpellLevel/g, 'nível da magia');
  const resolved = damage.replace(/summonSpellLevel/g, String(summonLevel));
  return foldConstants(resolved);
}

/** Soma termos numéricos vizinhos: "1d10 + 3 + 6" vira "1d10 + 9". */
function foldConstants(damage: string): string {
  const folded: string[] = [];
  for (const term of damage.split(' + ')) {
    const previous = folded[folded.length - 1];
    const isNumber = /^\d+$/.test(term);
    if (isNumber && previous !== undefined && /^\d+$/.test(previous)) {
      folded[folded.length - 1] = String(Number(previous) + Number(term));
    } else {
      folded.push(term);
    }
  }
  return folded.join(' + ');
}
