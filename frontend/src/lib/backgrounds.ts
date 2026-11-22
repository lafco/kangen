/**
 * Vocabulário do catálogo de antecedentes em português.
 *
 * O import guarda os aumentos de atributo no formato do livro
 * (`[{from: ["int","wis","cha"], weights: [2,1]}]`); aqui viram a frase que o
 * card mostra: "+2/+1 em Int, Sab, Car".
 */
import { abilityShort } from './classes';
import { pick } from './content.svelte.js';
import type { BackgroundTranslation, DndAbilityBlock } from './types';

/** "+2/+1 em Int, Sab, Car" a partir dos blocos do livro. */
export function abilityBlockText(block: DndAbilityBlock): string {
  const weights = block.weights.map((weight) => `+${weight}`).join('/');
  const names = block.from.map(abilityShort).join(', ');
  return `${weights} em ${names}`;
}

/**
 * Os dois blocos do livro numa linha: "+2/+1 ou +1/+1/+1 em Int, Sab, Car".
 *
 * Quando todos os blocos escolhem os mesmos atributos, a lista aparece uma vez
 * só; quando não, cada bloco leva a própria lista.
 */
export function abilitiesText(blocks: DndAbilityBlock[]): string {
  if (blocks.length === 0) return '';
  const sameList = blocks.every((block) => block.from.join() === blocks[0].from.join());
  if (sameList) {
    const weights = blocks
      .map((block) => block.weights.map((weight) => `+${weight}`).join('/'))
      .join(' ou ');
    return `${weights} em ${blocks[0].from.map(abilityShort).join(', ')}`;
  }
  return blocks.map(abilityBlockText).join(' ou ');
}

/** Nome do antecedente em português quando já traduzido. */
export function backgroundName(background: {
  name: string;
  translation?: BackgroundTranslation;
}): string {
  return pick(background.translation?.name, background.name);
}

/** Talento de origem em português ("Iniciado em Magia (Clérigo)"). */
export function backgroundFeat(background: {
  feat: string;
  translation?: BackgroundTranslation;
}): string {
  return pick(background.translation?.feat, background.feat);
}

/** Apresentação, traços e equipamento em português. */
export function backgroundText(background: {
  name: string;
  feat: string;
  description: string;
  body: string;
  equipment: string;
  translation?: BackgroundTranslation;
}) {
  const translation = background.translation;
  return {
    name: backgroundName(background),
    feat: backgroundFeat(background),
    description: pick(translation?.description, background.description),
    body: pick(translation?.body, background.body),
    equipment: pick(translation?.equipment, background.equipment),
  };
}
