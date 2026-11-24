/**
 * Códigos do livro -> chaves da ficha.
 *
 * O import guarda o que o livro imprime: atributos em inglês (`str`, `dex`),
 * armaduras (`light`, `medium`), armas (`simple`), ferramentas
 * ("Herbalism Kit") e perícias (`animal_handling`). A ficha usa outros nomes
 * (`strength`, `leather`…) e mostra tudo em português, então cada conversão
 * mora aqui — não espalhada pelas fontes.
 *
 * As tabelas são explícitas de propósito: comparar com o rótulo traduzido
 * perderia itens em silêncio quando a tradução mudasse.
 */
import { ARMOR_TRAINING_OPTIONS, SKILLS, abilityKeyOf } from '../dnd';
import { fold } from '../fuzzy';
import type { Ability, ArmorTraining, CoinKey, SkillKey } from '../types';

/** Armamento do livro como a ficha escreve em português. */
const WEAPON_TEXT: Record<string, string> = {
  simple: 'Armas simples',
  martial: 'Armas marciais',
  'Martial weapons that have the Light property': 'Armas marciais com a propriedade Leve',
  'Martial weapons that have the Finesse or Light property':
    'Armas marciais com as propriedades Acuidade ou Leve',
};

/** Ferramentas que o livro nomeia e a ficha mostra em português. */
const TOOL_TEXT: Record<string, string> = {
  "Calligrapher's Supplies": 'Suprimentos de Calígrafo',
  "Carpenter's Tools": 'Ferramentas de Carpinteiro',
  "Cartographer's Tools": 'Ferramentas de Cartógrafo',
  'Forgery Kit': 'Kit de Falsificação',
  'Herbalism Kit': 'Kit de Herbalismo',
  "Navigator's Tools": 'Ferramentas de Navegador',
  "Thieves' Tools": 'Ferramentas de Ladrão',
};

/** Escolha de ferramenta que a classe imprime em inglês. */
const TOOL_CHOICE_TEXT: Record<string, string> = {
  'Choose three Musical Instrument': 'escolha três instrumentos musicais',
  "Choose one type of Artisan's Tools or Musical Instrument":
    'escolha um tipo de ferramentas de artesão ou instrumento musical',
};

/**
 * Moedas do livro em código de duas letras (`PO`, `GP`) na chave da ficha.
 *
 * A tabela depende do idioma do texto: `PP` é prata em português e platina no
 * livro em inglês, e o equipamento inicial só usa PE/PO em pt-BR.
 */
const COIN_CODES: Record<'pt' | 'en', Record<string, CoinKey>> = {
  pt: { pc: 'cp', pp: 'sp', pe: 'ep', po: 'gp', pl: 'pp' },
  en: { cp: 'cp', sp: 'sp', ep: 'ep', gp: 'gp', pp: 'pp' },
};

/** Código do atributo (`str`, `dex`, `strength`, `SAB`) como chave da ficha. */
export function abilityOf(code: string | undefined): Ability | null {
  return abilityKeyOf(code);
}

/** Código de armadura do livro (`light`) como chave da ficha. */
export function armorOf(code: string): ArmorTraining | null {
  return ARMOR_TRAINING_OPTIONS.find((option) => option.key === code)?.key ?? null;
}

/** Perícia do antecedente ("sleight of hand") como chave da ficha. */
export function skillOf(name: string): SkillKey | null {
  const needle = fold(name)
    .replace(/[\s'-]+/g, '_')
    .replace(/_+$/, '');
  return SKILLS.find((skill) => skill.key === needle)?.key ?? null;
}

/** Todas as perícias da ficha, para a escolha "à vontade". */
export const ANY_SKILL: SkillKey[] = SKILLS.map((skill) => skill.key);

/** Chaves de perícia de uma lista do livro (`animal_handling`, "sleight of hand"). */
export function skillKeysOf(names: string[]): SkillKey[] {
  return names.map(skillOf).filter((key): key is SkillKey => key !== null);
}

/** Armamento do livro como a ficha escreve. */
export function weaponText(code: string): string {
  return WEAPON_TEXT[code] ?? code;
}

/** Ferramenta do livro como a ficha escreve. */
export function toolText(name: string): string {
  return TOOL_TEXT[name] ?? name;
}

/** "Choose three Musical Instrument": escolha do jogador, não proficiência. */
export function isChoice(text: string): boolean {
  return /^choose/i.test(text.trim());
}

/** Texto da escolha de ferramenta em português. */
export function toolChoiceText(text: string): string {
  return TOOL_CHOICE_TEXT[text.trim()] ?? text;
}

/** "15 PO" como moeda da ficha; `null` quando o item não é dinheiro. */
export function coinOf(item: string, pt: boolean): { key: CoinKey; amount: number } | null {
  const match = /^(\d+)\s*([a-z]{2})$/i.exec(item.trim());
  if (!match) return null;
  const key = COIN_CODES[pt ? 'pt' : 'en'][match[2].toLowerCase()];
  if (!key) return null;
  return { key, amount: Number(match[1]) };
}
