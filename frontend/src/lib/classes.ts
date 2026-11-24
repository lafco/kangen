/**
 * Vocabulário do catálogo de classes em português.
 *
 * O import guarda os códigos do livro (`str`, `light`, `animal_handling`); aqui
 * ficam as tabelas de-para que o card e o modal exibem. Nada de regra: só o
 * que o PHB 2024 imprime, traduzido.
 */
import { ABILITIES, ARMOR_TRAINING_OPTIONS, SKILLS, abilityKeyOf } from './dnd';
import { mergeBlocks, pick } from './content.svelte.js';
import type {
  ClassTranslation,
  DndClass,
  DndFeature,
  DndSpellcasting,
  DndSubclass,
  DndTableGroup,
} from './types';

/** Sigla do atributo (`str` -> FOR), para caber na linha do card. */
export function abilityShort(code: string): string {
  const key = abilityKeyOf(code);
  if (!key) return code.toUpperCase();
  return ABILITIES.find((ability) => ability.key === key)?.short ?? code.toUpperCase();
}

/** Nome do atributo (`str` -> Força). */
export function abilityLabel(code: string): string {
  const key = abilityKeyOf(code);
  return key ? (ABILITIES.find((ability) => ability.key === key)?.label ?? code) : code;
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

// ---------------------------------------------------------------------------
// Tradução
// ---------------------------------------------------------------------------

/** Nome da classe em português quando já traduzida. */
export function className(cls: { name: string; translation?: ClassTranslation }): string {
  return pick(cls.translation?.name, cls.name);
}

/** Título da subclasse ("Subclasse de Bardo" no lugar de "Bard Subclass"). */
export function classSubclassTitle(cls: {
  subclass_title: string;
  translation?: ClassTranslation;
}): string {
  return pick(cls.translation?.subclass_title, cls.subclass_title);
}

/** Apresentação e equipamento inicial em português. */
export function classText(cls: {
  description: string;
  starting_equipment: string;
  translation?: ClassTranslation;
}) {
  return {
    description: pick(cls.translation?.description, cls.description),
    starting_equipment: pick(cls.translation?.starting_equipment, cls.starting_equipment),
  };
}

/**
 * Tabela de níveis com os cabeçalhos em português.
 *
 * Só `title` e `columns` são traduzidos: as 20 linhas de números ficam as do
 * livro, e a tradução casa por índice com os grupos do original.
 */
export function classTable(cls: { level_table: { groups: DndTableGroup[] }; translation?: ClassTranslation }): DndTableGroup[] {
  const translated = cls.translation?.level_table ?? [];
  return cls.level_table.groups.map((group, index) => {
    const head = translated[index];
    if (!head) return group;
    return {
      title: pick(head.title, group.title),
      columns: group.columns.map((column, i) => pick(head.columns?.[i], column)),
      rows: group.rows,
    };
  });
}

/** Características da classe em português, na ordem do livro. */
export function classFeatures(cls: {
  features: DndFeature[];
  translation?: ClassTranslation;
}): DndFeature[] {
  return mergeBlocks(cls.features, cls.translation?.features);
}

/** Subclasses com nome, apresentação e características em português. */
export function classSubclasses(cls: {
  subclasses: DndSubclass[];
  translation?: ClassTranslation;
}): DndSubclass[] {
  const translated = cls.translation?.subclasses ?? [];
  return cls.subclasses.map((subclass, index) => {
    const pt = translated[index];
    if (!pt) return subclass;
    return {
      ...subclass,
      name: pick(pt.name, subclass.name),
      description: pick(pt.description, subclass.description),
      features: mergeBlocks(subclass.features, pt.features),
    };
  });
}
