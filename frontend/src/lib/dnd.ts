/**
 * Aritmética da ficha de DnD 2024.
 *
 * Tudo aqui é derivado do que está guardado em `Character`: nenhum valor
 * calculado é persistido, para não existir ficha com número incoerente.
 * Não é um motor de regras: só o que a ficha oficial imprime a partir dos
 * valores preenchidos.
 */
import type {
  Ability,
  ArmorTraining,
  Character,
  CharacterEntry,
  CoinKey,
  EntryKind,
  SkillKey,
  SkillProficiency,
  SpellSlot,
} from './types';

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

/** Perícias agrupadas por atributo, na ordem da ficha. */
export const SKILL_GROUPS: { ability: Ability; label: string; skills: SkillOption[] }[] =
  ABILITIES.map((ability) => ({
    ability: ability.key,
    label: ability.label,
    skills: SKILLS.filter((skill) => skill.ability === ability.key),
  }));

/** Rótulo de um grau de proficiência. */
export function proficiencyLabel(degree: SkillProficiency | undefined): string {
  if (degree === 'expert') return 'especialista';
  if (degree === 'prof') return 'proficiente';
  return 'sem proficiência';
}

/** Próximo grau ao clicar: nenhum -> proficiente -> especialista -> nenhum. */
export function nextProficiency(degree: SkillProficiency | undefined): SkillProficiency {
  if (degree === 'prof') return 'expert';
  if (degree === 'expert') return 'none';
  return 'prof';
}

/** Categoria de treinamento de armadura, com rótulo. */
export const ARMOR_TRAINING_OPTIONS: { key: ArmorTraining; label: string }[] = [
  { key: 'light', label: 'Leves' },
  { key: 'medium', label: 'Médias' },
  { key: 'heavy', label: 'Pesadas' },
  { key: 'shield', label: 'Escudos' },
];

/** Moedas na ordem da ficha. */
export const COINS: { key: CoinKey; label: string }[] = [
  { key: 'cp', label: 'PC' },
  { key: 'sp', label: 'PP' },
  { key: 'ep', label: 'PE' },
  { key: 'gp', label: 'PO' },
  { key: 'pp', label: 'PL' },
];

/** Níveis de espaço de magia, de 1 a 9. */
export const SPELL_LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

/** Nome da habilidade de conjuração, vazio quando a ficha não conjura. */
export function spellcastingLabel(character: Character): string {
  return ABILITIES.find((ability) => ability.key === character.spellcasting_ability)?.label ?? '';
}

/** Modificador de conjuração (`null` quando a ficha não conjura). */
export function spellcastingModifier(character: Character): number | null {
  const ability = ABILITIES.find((a) => a.key === character.spellcasting_ability);
  return ability ? abilityMod(character, ability.key) : null;
}

/** DC para resistir às magias: 8 + proficiência + modificador. */
export function spellSaveDc(character: Character): number | null {
  const mod = spellcastingModifier(character);
  return mod === null ? null : 8 + proficiencyBonus(character) + mod;
}

/** Bônus de ataque de magia: proficiência + modificador. */
export function spellAttackBonus(character: Character): number | null {
  const mod = spellcastingModifier(character);
  return mod === null ? null : proficiencyBonus(character) + mod;
}

/** Espaço de um nível; ausente conta como zero. */
export function spellSlot(character: Character, level: number): SpellSlot {
  return character.spell_slots[String(level)] ?? { total: 0, expended: 0 };
}

/** Rótulo do nível de magia: "Truque", "Nível 3". */
export function spellLevelLabel(level: number | null): string {
  if (level === null || level === 0) return 'Truque';
  return `Nível ${level}`;
}

/** Grupos de blocos repetíveis, na ordem em que aparecem na ficha. */
export interface EntryGroup {
  kind: EntryKind;
  title: string;
  placeholder: string;
}

export const ENTRY_GROUPS: EntryGroup[] = [
  { kind: 'feature', title: 'Características de classe', placeholder: 'Nova característica' },
  { kind: 'trait', title: 'Traços de espécie', placeholder: 'Novo traço' },
  { kind: 'feat', title: 'Talentos', placeholder: 'Novo talento' },
  { kind: 'weapon', title: 'Armas e dano', placeholder: 'Nova arma' },
  { kind: 'spell', title: 'Truques e magias preparadas', placeholder: 'Nova magia' },
  { kind: 'attunement', title: 'Sintonia de itens mágicos', placeholder: 'Novo item sintonizado' },
];

/** Blocos de um tipo, na ordem da ficha. */
export function entriesOf(entries: CharacterEntry[], kind: EntryKind): CharacterEntry[] {
  return entries
    .filter((entry) => entry.kind === kind)
    .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name, 'pt-BR'));
}

// --- Combate ----------------------------------------------------------------

/** Condições do DnD 2024, na ordem alfabética do livro. */
export const CONDITIONS: { key: string; label: string }[] = [
  { key: 'blinded', label: 'Cego' },
  { key: 'charmed', label: 'Enfeitiçado' },
  { key: 'deafened', label: 'Surdo' },
  { key: 'exhaustion', label: 'Exaustão' },
  { key: 'frightened', label: 'Amedrontado' },
  { key: 'grappled', label: 'Agarrado' },
  { key: 'incapacitated', label: 'Incapacitado' },
  { key: 'invisible', label: 'Invisível' },
  { key: 'paralyzed', label: 'Paralisado' },
  { key: 'petrified', label: 'Petrificado' },
  { key: 'poisoned', label: 'Envenenado' },
  { key: 'prone', label: 'Caído' },
  { key: 'restrained', label: 'Contido' },
  { key: 'stunned', label: 'Atordoado' },
  { key: 'unconscious', label: 'Inconsciente' },
];

/** Rótulo da condição; a chave desconhecida aparece como veio. */
export function conditionLabel(key: string): string {
  return CONDITIONS.find((condition) => condition.key === key)?.label ?? key;
}

/** Rola um d20. O dado roda no cliente: o servidor só guarda o resultado. */
export function rollD20(): number {
  return Math.floor(Math.random() * 20) + 1;
}

/** Iniciativa rolada: d20 mais o bônus do combatente. */
export function rollInitiative(bonus: number): number {
  return rollD20() + num(bonus, 0);
}
