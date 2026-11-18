/**
 * Aritmética da ficha de DnD 2024.
 *
 * Tudo aqui é derivado do que está guardado em `Character`: nenhum valor
 * calculado é persistido, para não existir ficha com número incoerente.
 * Não é um motor de regras: só o que a ficha oficial imprime a partir dos
 * valores preenchidos.
 */
import type { Ability, Character, SkillKey, SkillProficiency } from './types';

export interface AbilityOption {
  key: Ability;
  label: string;
  short: string;
}

/** Atributos na ordem da ficha. */
export const ABILITIES: AbilityOption[] = [
  { key: 'strength', label: 'Força', short: 'FOR' },
  { key: 'dexterity', label: 'Destreza', short: 'DES' },
  { key: 'constitution', label: 'Constituição', short: 'CON' },
  { key: 'intelligence', label: 'Inteligência', short: 'INT' },
  { key: 'wisdom', label: 'Sabedoria', short: 'SAB' },
  { key: 'charisma', label: 'Carisma', short: 'CAR' },
];

export interface SkillOption {
  key: SkillKey;
  label: string;
  ability: Ability;
}

/** As 18 perícias, agrupadas por atributo como na ficha. */
export const SKILLS: SkillOption[] = [
  { key: 'athletics', label: 'Atletismo', ability: 'strength' },
  { key: 'acrobatics', label: 'Acrobacia', ability: 'dexterity' },
  { key: 'sleight_of_hand', label: 'Prestidigitação', ability: 'dexterity' },
  { key: 'stealth', label: 'Furtividade', ability: 'dexterity' },
  { key: 'arcana', label: 'Arcanismo', ability: 'intelligence' },
  { key: 'history', label: 'História', ability: 'intelligence' },
  { key: 'investigation', label: 'Investigação', ability: 'intelligence' },
  { key: 'nature', label: 'Natureza', ability: 'intelligence' },
  { key: 'religion', label: 'Religião', ability: 'intelligence' },
  { key: 'animal_handling', label: 'Adestrar Animais', ability: 'wisdom' },
  { key: 'insight', label: 'Intuição', ability: 'wisdom' },
  { key: 'medicine', label: 'Medicina', ability: 'wisdom' },
  { key: 'perception', label: 'Percepção', ability: 'wisdom' },
  { key: 'survival', label: 'Sobrevivência', ability: 'wisdom' },
  { key: 'deception', label: 'Enganação', ability: 'charisma' },
  { key: 'intimidation', label: 'Intimidação', ability: 'charisma' },
  { key: 'performance', label: 'Atuação', ability: 'charisma' },
  { key: 'persuasion', label: 'Persuasão', ability: 'charisma' },
];

const SKILL_BY_KEY = new Map(SKILLS.map((skill) => [skill.key, skill]));

/**
 * Valor numérico da ficha. Um campo de número vazio vira `undefined` no
 * rascunho do formulário; aqui ele conta como o valor neutro, para a ficha
 * não exibir `NaN` enquanto o usuário digita.
 */
function num(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

/** Modificador de um valor de atributo. */
export function abilityModifier(score: number): number {
  return Math.floor((score - 10) / 2);
}

/** Modificador do atributo da ficha. */
export function abilityMod(character: Character, ability: Ability): number {
  return abilityModifier(num(character[ability], 10));
}

/**
 * Bônus de proficiência: 2 + 1 a cada 4 níveis a partir do 1, ou o valor
 * manual quando a ficha traz um.
 */
export function proficiencyBonus(character: Character): number {
  if (typeof character.proficiency_bonus === 'number') return character.proficiency_bonus;
  return 2 + Math.floor((num(character.level, 1) - 1) / 4);
}

/** Modificador de resistência (teste de resistência) de um atributo. */
export function savingThrowMod(character: Character, ability: Ability): number {
  const mod = abilityMod(character, ability);
  return character.saving_throws[ability] ? mod + proficiencyBonus(character) : mod;
}

/** Modificador de uma perícia, incluindo especialização (dobra o bônus). */
export function skillMod(character: Character, key: SkillKey): number {
  const skill = SKILL_BY_KEY.get(key);
  const mod = abilityMod(character, skill?.ability ?? 'strength');
  const degree: SkillProficiency = character.skills[key] ?? 'none';
  const proficiency = proficiencyBonus(character);
  if (degree === 'expert') return mod + proficiency * 2;
  if (degree === 'prof') return mod + proficiency;
  return mod;
}

/** Percepção passiva (10 + modificador de Percepção). */
export function passivePerception(character: Character): number {
  return 10 + skillMod(character, 'perception');
}

/** Iniciativa: Destreza mais o bônus que a ficha declarar. */
export function initiative(character: Character): number {
  return abilityMod(character, 'dexterity') + num(character.initiative_bonus, 0);
}

/** CA exibida: a informada mais o bônus de escudo. */
export function armorClass(character: Character): number {
  return num(character.ac, 10) + num(character.shield_bonus, 0);
}

/** Rótulo com sinal (`+3`, `-1`, `0`). */
export function signed(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

/** "Mago 3", "Mago", "Nível 3" ou vazio quando a ficha não tem classe. */
export function classLabel(character: Character): string {
  const className = character.class.trim();
  const level = num(character.level, 1);
  if (!className) return `Nível ${level}`;
  return `${className} ${level}`;
}
