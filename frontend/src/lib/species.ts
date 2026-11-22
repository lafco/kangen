/**
 * Vocabulário do catálogo de espécies em português.
 *
 * O import guarda os códigos do livro (`humanoid`, `M`, pés); aqui ficam as
 * tabelas de-para e a conversão para metros que os cards exibem.
 */
import { KINDS, meters, sizeText } from './bestiary';
import { SKILLS } from './dnd';
import { mergeBlocks, pick } from './content.svelte.js';
import type { DndSpecies, DndSpeciesTrait, SpeciesTranslation } from './types';

/** Tipo de criatura em português ("humanoid" -> "Humanoide"). */
export function creatureTypeText(codes: string[]): string {
  return codes
    .map((code) => KINDS[code.trim().toLowerCase()] ?? code)
    .filter(Boolean)
    .join(', ');
}

/** Tamanho ("M" -> "Médio"; "S/M" -> "Pequeno ou Médio"). */
export function speciesSize(size: string): string {
  return sizeText(size);
}

/** Deslocamento em metros; vazio quando não há valor. */
export function speedLabel(feet: number): string {
  return feet > 0 ? meters(feet) : '';
}

/** Visão no escuro em metros; vazio quando a espécie não tem. */
export function darkvisionLabel(feet: number): string {
  return feet > 0 ? meters(feet) : '';
}

/** "Veneno", "Necrótico e Radiante" ou "à escolha (ácido, frio…)". */
export function resistanceText(species: DndSpecies): string {
  const fixed = species.resist.map(damageText);
  if (fixed.length > 0) return fixed.join(', ');
  if (species.resist_choices.length > 0) {
    return `à escolha (${species.resist_choices.map(damageText).join(', ')})`;
  }
  return '';
}

/** Nome do tipo de dano em português. */
export function damageText(key: string): string {
  const labels: Record<string, string> = {
    acid: 'ácido',
    bludgeoning: 'concussão',
    cold: 'frio',
    fire: 'fogo',
    force: 'energia',
    lightning: 'elétrico',
    necrotic: 'necrótico',
    piercing: 'perfurante',
    poison: 'veneno',
    psychic: 'psíquico',
    radiant: 'radiante',
    slashing: 'cortante',
    thunder: 'trovão',
  };
  return labels[key.trim().toLowerCase()] ?? key;
}

/** Perícias à escolha ("1 entre Intuição, Percepção, Sobrevivência"). */
export function skillChoiceText(species: DndSpecies): string {
  if (species.skill_count === 0) return '';
  if (species.skill_options.length === 0) return `${species.skill_count} à escolha`;
  const options = species.skill_options.map(
    (key) => SKILLS.find((skill) => skill.key === key)?.label ?? key,
  );
  return `${species.skill_count} entre ${options.join(', ')}`;
}

// ---------------------------------------------------------------------------
// Tradução
// ---------------------------------------------------------------------------

/** Nome da espécie em português quando já traduzida. */
export function speciesName(species: {
  name: string;
  translation?: SpeciesTranslation;
}): string {
  return pick(species.translation?.name, species.name);
}

/** Apresentação em português. */
export function speciesDescription(species: {
  description: string;
  translation?: SpeciesTranslation;
}): string {
  return pick(species.translation?.description, species.description);
}

/** Traços com nome e texto em português, na ordem do livro. */
export function speciesTraits(species: {
  traits: DndSpeciesTrait[];
  translation?: SpeciesTranslation;
}): DndSpeciesTrait[] {
  return mergeBlocks(species.traits, species.translation?.traits);
}
