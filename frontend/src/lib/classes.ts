/**
 * Vocabulário do catálogo de classes em português.
 *
 * O import guarda os códigos do livro (`str`, `light`, `animal_handling`); aqui
 * ficam as tabelas de-para que o card e o modal exibem. Nada de regra: só o
 * que o PHB 2024 imprime, traduzido.
 */
import { ABILITIES, ARMOR_TRAINING_OPTIONS, SKILLS } from './dnd';
import type { DndClass, DndSpellcasting } from './types';

/** Sigla do atributo (`str` -> FOR), para caber na linha do card. */
export function abilityShort(code: string): string {
  return ABILITIES.find((ability) => ability.key === code)?.short ?? code.toUpperCase();
}

/** Nome do atributo (`str` -> Força). */
export function abilityLabel(code: string): string {
  return ABILITIES.find((ability) => ability.key === code)?.label ?? code;
}

/** "Força, Destreza" a partir dos códigos. */
export function abilitiesText(codes: string[], short = false): string {
  return codes
    .map((code) => (short ? abilityShort(code) : abilityLabel(code)))
    .join(', ');
}

/** Rótulo de uma perícia pela chave da ficha (`animal_handling`). */
export function skillLabel(key: string): string {
  return SKILLS.find((skill) => skill.key === key)?.label ?? key;
}

export function skillsText(keys: string[]): string {
  return keys.map(skillLabel).join(', ');
}

/** "Leves, Médias, Escudos" a partir dos códigos do livro. */
export function armorText(codes: string[]): string {
  return codes
    .map((code) => ARMOR_TRAINING_OPTIONS.find((option) => option.key === code)?.label ?? code)
    .join(', ');
}

/** Atributo de conjuração ("Carisma"), vazio quando a classe não conjura. */
export function spellcastingText(spellcasting: DndSpellcasting): string {
  return spellcasting.ability ? abilityLabel(spellcasting.ability) : '';
}

/** Progressão de conjuração como o livro descreve. */
export function progressionText(spellcasting: DndSpellcasting): string {
  switch (spellcasting.progression) {
    case 'full':
      return 'conjurador pleno';
    case 'pact':
      return 'magia de pacto';
    case 'artificer':
      return 'meio conjurador';
    default:
      return '';
  }
}

/** "Primal Path · níveis 3, 6, 10, 14". */
export function subclassText(cls: DndClass): string {
  if (!cls.subclass_title) return '';
  const levels = cls.subclass_levels.join(', ');
  return levels ? `${cls.subclass_title} · níveis ${levels}` : cls.subclass_title;
}

/** Tabela 1-20 achatada no par (nível, linha), para o modal. */
export function levelRows(rows: string[][]): { level: number; cells: string[] }[] {
  return rows.map((cells, index) => ({ level: index + 1, cells }));
}
