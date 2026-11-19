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
  Monster,
  MonsterEntry,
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

/**
 * Condições do DnD 2024, na ordem alfabética do livro.
 *
 * `color` é a cor do chip no combate: cada condição tem a sua para o mestre
 * reconhecer de relance quem está caído, envenenado ou atordoado.
 */
export const CONDITIONS: { key: string; label: string; color: string }[] = [
  { key: 'blinded', label: 'Cego', color: '#9ca3af' },
  { key: 'charmed', label: 'Enfeitiçado', color: '#f472b6' },
  { key: 'deafened', label: 'Surdo', color: '#a8a29e' },
  { key: 'exhaustion', label: 'Exaustão', color: '#fbbf24' },
  { key: 'frightened', label: 'Amedrontado', color: '#c084fc' },
  { key: 'grappled', label: 'Agarrado', color: '#fb923c' },
  { key: 'incapacitated', label: 'Incapacitado', color: '#ef4444' },
  { key: 'invisible', label: 'Invisível', color: '#38bdf8' },
  { key: 'paralyzed', label: 'Paralisado', color: '#a78bfa' },
  { key: 'petrified', label: 'Petrificado', color: '#918273' },
  { key: 'poisoned', label: 'Envenenado', color: '#4ade80' },
  { key: 'prone', label: 'Caído', color: '#facc15' },
  { key: 'restrained', label: 'Contido', color: '#f97316' },
  { key: 'stunned', label: 'Atordoado', color: '#eab308' },
  { key: 'unconscious', label: 'Inconsciente', color: '#64748b' },
];

/** Rótulo da condição; a chave desconhecida aparece como veio. */
export function conditionLabel(key: string): string {
  return CONDITIONS.find((condition) => condition.key === key)?.label ?? key;
}

/** Cor da condição (chip e botão de escolha no combate). */
export function conditionColor(key: string): string {
  return CONDITIONS.find((condition) => condition.key === key)?.color ?? '#9ca3af';
}

/** Rola um d20. O dado roda no cliente: o servidor só guarda o resultado. */
export function rollD20(): number {
  return Math.floor(Math.random() * 20) + 1;
}

/** Iniciativa rolada: d20 mais o bônus do combatente. */
export function rollInitiative(bonus: number): number {
  return rollD20() + num(bonus, 0);
}

/** Blocos do stat block com a tradução no lugar, quando ela existir. */
export function monsterEntries(
  monster: Monster,
  key: 'traits' | 'actions' | 'bonus_actions' | 'reactions' | 'legendary_actions',
): MonsterEntry[] {
  const source = monster[key] ?? [];
  const translated = monster.translation?.[key] ?? [];
  return source.map((entry, index) => translated[index] ?? entry);
}

/** Um ataque do monstro, reduzido ao que o mestre lê no meio do turno. */
export interface AttackSummary {
  name: string;
  /** Bônus de ataque ("+5"); vazio quando o livro não imprime um número. */
  hit: string;
  /** Dados de dano ("1d8+3 + 2d10"), na ordem em que o livro imprime. */
  damage: string;
}

/** Marcas de que a ação rola ataque, em inglês e nas traduções já vistas. */
const ATTACK_MARKER = /(?:Attack Roll|Rolagem de Ataque|Teste de Ataque|Jogada de Ataque)[^:.!]*:/i;

/** Onde começa o efeito em caso de acerto ("Hit:"/"Acerto:"). */
const HIT_MARKER = /(?:Hit|Acerto)\s*:/i;

/**
 * Variáveis que o livro escreve no dano dos convocados do PHB.
 *
 * `summonSpellLevel` é o nível do espaço gasto na conjuração ("1d10 + 3 + o
 * nível da magia"). Com o nível informado no combate, o resumo mostra o número;
 * sem ele, mostra o rótulo em vez do identificador em inglês.
 */
function damageVariables(summonLevel: number): Record<string, string> {
  return {
    summonSpellLevel: summonLevel > 0 ? String(summonLevel) : 'nível da magia',
  };
}

/**
 * Soma as constantes vizinhas de uma expressão de dano.
 *
 * Com o nível do convocado já substituído, `1d10 + 3 + 6` vira `1d10 + 9`; o
 * mestre não precisa fazer a conta na mesa. Termos que não são número puro
 * (dados, rótulos) ficam como estão, então `2d10 + 2 + 1d8` não muda.
 */
function foldConstants(damage: string): string {
  const terms = damage.split(' + ');
  const folded: string[] = [];
  for (const term of terms) {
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

/**
 * Dados de dano de um trecho do stat block.
 *
 * O livro tem dois jeitos de escrever: com média e dados entre parênteses
 * ("7 (1d8 + 3) Slashing damage") e só os dados, direto no texto
 * ("1d10 + 3 + summonSpellLevel Slashing damage"). O primeiro tem prioridade;
 * o segundo cobre os convocados do PHB, que usam variáveis de nível.
 */
function damageDice(tail: string, summonLevel: number): string {
  const grouped = [...tail.matchAll(/\(([^)]*?\d*d\d+[^)]*)\)/gi)].map((match) => match[1]);
  const inline =
    grouped.length > 0
      ? []
      : [...tail.matchAll(/\d+d\d+(?:\s*[+-]\s*[0-9A-Za-z.]+)*/gi)].map((match) => match[0]);
  return foldConstants(
    [...grouped, ...inline]
    .slice(0, 3)
    .map((value) =>
      value
        .replace(/\s+/g, ' ')
        .trim()
        .replace(
          /\b([A-Za-z][A-Za-z0-9]*)\b/g,
          (name) => damageVariables(summonLevel)[name] ?? name,
        ),
    )
    .join(' + '),
  );
}

/** CA e PV de um convocado; `null` quando a fórmula do livro não é simples. */
export interface SummonStats {
  ac: number | null;
  hp: number | null;
}

/**
 * Convocado: o stat block do PHB 2024 não imprime CA e PV, escreve a fórmula
 * ("11 + the spell's level", "40 + 10 for each spell level above 4"). O valor
 * depende do nível do espaço usado na conjuração, que o combate guarda por
 * combatente.
 */
export function isSummon(monster: Monster): boolean {
  return (
    /spell'?s? level|per spell level/i.test(monster.ac_note ?? '') ||
    /spell level/i.test(monster.hp_formula)
  );
}

/**
 * CA e PV do convocado para um nível de magia.
 *
 * Só resolve as fórmulas sem alternativa (o caso comum): quando o livro oferece
 * variantes ("20 (Air only) or 30 (Land and Water only)"), usa a primeira e o
 * mestre ajusta o número na linha.
 */
export function summonStats(monster: Monster, level: number): SummonStats {
  const ac = /^(\d+) \+ (?:the spell'?s level|1 per spell level)/i.exec(
    (monster.ac_note ?? '').trim(),
  );
  const hp = /^(\d+)(?:\s*\([^)]*\))?(?:\s+or\s+\d+\s*\([^)]*\))?\s*\+\s*(\d+) for each spell level above (\d+)/i.exec(
    monster.hp_formula.trim(),
  );
  return {
    ac: ac ? Number(ac[1]) + level : null,
    hp: hp ? Number(hp[1]) + Number(hp[2]) * (level - Number(hp[3])) : null,
  };
}

/**
 * Resumo dos ataques do monstro (ações e ações bônus que rolam ataque).
 *
 * O livro imprime o texto corrido ("Melee Attack Roll: +5 … Hit: 7 (1d8 + 3)
 * Bludgeoning damage"); aqui só se extrai bônus e dados, que é o que se
 * consulta durante a luta — o texto inteiro fica a um clique, no stat block.
 * Funciona com o original em inglês e com a tradução (Attack Roll/Rolagem de
 * Ataque, Hit/Acerto) e com ataques sem bônus numérico ("Bonus equals your
 * spell attack modifier"), que aparecem só com os dados.
 */
export function attackSummaries(monster: Monster, summonLevel = 0): AttackSummary[] {
  const entries = [...monsterEntries(monster, 'actions'), ...monsterEntries(monster, 'bonus_actions')];
  return entries.flatMap((entry) => {
    const marker = ATTACK_MARKER.exec(entry.body);
    const hitAt = entry.body.search(HIT_MARKER);
    // Sem o marcador de ataque, ainda vale como ataque quem tem "Hit:/Acerto:"
    // com dados de dano: a tradução muda o vocabulário ("Teste de Ataque") e
    // a próxima variação não pode fazer a linha desaparecer.
    const damage = hitAt >= 0 ? damageDice(entry.body.slice(hitAt), summonLevel) : '';
    if (!marker && !damage) return [];
    // O bônus, quando existe, vem logo depois do marcador: "+4, reach 5 ft.".
    const bonus = marker
      ? /([+-]\d+)/.exec(entry.body.slice(marker.index + marker[0].length))
      : null;
    return [{ name: entry.name, hit: bonus?.[1] ?? '', damage }];
  });
}
