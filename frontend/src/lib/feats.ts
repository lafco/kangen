/**
 * Vocabulário do catálogo de talentos em português.
 *
 * O import guarda a categoria no código do livro (`O`, `G`, `FS`, `EB`) e o
 * pré-requisito no inglês impresso; aqui ficam o rótulo da categoria e a
 * tradução dos termos fixos do pré-requisito ("Level 4" -> "Nível 4").
 */
import { fold } from './fuzzy.js';
import { pick } from './content.svelte.js';
import type { DndFeat, FeatCategory, FeatTranslation } from './types';

export const FEAT_CATEGORIES: { code: FeatCategory; label: string }[] = [
  { code: 'O', label: 'Origem' },
  { code: 'G', label: 'Geral' },
  { code: 'FS', label: 'Estilo de luta' },
  { code: 'EB', label: 'Dádiva épica' },
];

export function featCategoryLabel(code: string): string {
  return FEAT_CATEGORIES.find((category) => category.code === code)?.label ?? '';
}

/**
 * Cor da categoria no chip do card: origem no tom da campanha, geral neutro,
 * estilo de luta no verde e dádiva épica no dourado.
 */
export function featCategoryColor(code: string): string {
  switch (code) {
    case 'O':
      return 'var(--accent)';
    case 'FS':
      return '#3f9d5a';
    case 'EB':
      return '#b8862b';
    default:
      return 'var(--muted)';
  }
}

/** Pré-requisito em português: "Nível 4, Carisma 13". */
const PREREQUISITE_LABELS: Record<string, string> = {
  Level: 'Nível',
  Strength: 'Força',
  Dexterity: 'Destreza',
  Constitution: 'Constituição',
  Intelligence: 'Inteligência',
  Wisdom: 'Sabedoria',
  Charisma: 'Carisma',
  'Light armor': 'Armadura leve',
  'Medium armor': 'Armadura média',
  'Heavy armor': 'Armadura pesada',
  Shield: 'Escudo',
  'Simple weapon': 'Arma simples',
  'Martial weapon': 'Arma marcial',
  'Spellcasting or Pact Magic feature': 'Conjuração ou Magia de Pacto',
  'Spellcasting feature': 'Conjuração',
  'Fighting Style feature': 'Estilo de luta',
};

export function prerequisiteText(prerequisite: string): string {
  let text = prerequisite ?? '';
  // Termos longos primeiro: "Fighting Style feature" antes de "feature".
  for (const [english, portuguese] of Object.entries(PREREQUISITE_LABELS).sort(
    (a, b) => b[0].length - a[0].length,
  )) {
    text = text.split(english).join(portuguese);
  }
  return text.replace(/\bfeature\b/g, 'característica').replace(/ proficiency/g, '');
}

/** Nome do talento em português quando já traduzido. */
export function featName(feat: { name: string; translation?: FeatTranslation }): string {
  return pick(feat.translation?.name, feat.name);
}

/**
 * Nome sem a variante entre parênteses.
 *
 * O livro lista a escolha junto do talento ("Magic Initiate (Cleric)",
 * "Iniciado em Magia (Clérigo)") e o catálogo guarda só o talento — é o
 * parêntese que sai para os dois lados se encontrarem.
 */
export function featBaseName(name: string): string {
  return name.replace(/\s*\([^)]*\)\s*$/, '').trim();
}

/**
 * Talento do catálogo para o nome que o antecedente imprime.
 *
 * Compara sem acento, sem caixa e sem o parêntese da variante, no nome
 * traduzido e no original do livro. `null` = o talento não está no catálogo
 * (antecedente de outra fonte): a ficha cria a linha só com o texto.
 */
export function featForName(name: string, feats: DndFeat[]): DndFeat | null {
  const needle = fold(featBaseName(name));
  if (needle === '') return null;
  return (
    feats.find((feat) => fold(featBaseName(featName(feat))) === needle) ??
    feats.find((feat) => fold(featBaseName(feat.name)) === needle) ??
    null
  );
}

/** Pré-requisito em português; sem tradução, vale a tabela de termos fixos. */
export function featPrerequisite(feat: {
  prerequisite: string;
  translation?: FeatTranslation;
}): string {
  return pick(feat.translation?.prerequisite, prerequisiteText(feat.prerequisite));
}

/** Benefícios do talento em português (cai no inglês quando não traduzido). */
export function featBody(feat: { body: string; translation?: FeatTranslation }): string {
  return pick(feat.translation?.body, feat.body);
}

/** A ficha inteira com o texto já resolvido, para o modal renderizar. */
export function featText(feat: DndFeat) {
  return { name: featName(feat), prerequisite: featPrerequisite(feat), body: featBody(feat) };
}
