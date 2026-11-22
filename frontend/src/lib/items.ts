/**
 * Vocabulário do catálogo de itens em português.
 *
 * O import guarda o que o livro imprime (raridade em inglês, preço em cobre,
 * peso em libras, tipo "Melee Weapon"); aqui ficam as tabelas de-para que o
 * card e o modal exibem. Nada de regra: só a conversão de unidade e o rótulo.
 */
import { pick } from './content.svelte.js';
import type { DndItemSummary, ItemTranslation, ItemKind } from './types';

/** Libras -> quilos, como no resto do app (pés -> metros no bestiário). */
const POUNDS_IN_KILOGRAMS = 0.4536;

/** Raridades do livro, na ordem de poder. */
export const ITEM_RARITIES = [
  'common',
  'uncommon',
  'rare',
  'very rare',
  'legendary',
  'artifact',
] as const;

const RARITY_LABELS: Record<string, string> = {
  common: 'comum',
  uncommon: 'incomum',
  rare: 'raro',
  'very rare': 'muito raro',
  legendary: 'lendário',
  artifact: 'artefato',
};

/** Tipo do livro -> português; o que não está aqui fica como o livro imprime. */
const TYPE_LABELS: Record<string, string> = {
  Ammunition: 'Munição',
  'Adventuring Gear': 'Equipamento de aventura',
  "Artisan's Tools": 'Ferramentas de artesão',
  Explosive: 'Explosivo',
  'Food and Drink': 'Comida e bebida',
  'Gaming Set': 'Jogo',
  'Heavy Armor': 'Armadura pesada',
  Instrument: 'Instrumento',
  'Light Armor': 'Armadura leve',
  'Medium Armor': 'Armadura média',
  'Melee Weapon': 'Arma corpo a corpo',
  'Ranged Weapon': 'Arma à distância',
  Mount: 'Montaria',
  Other: 'Outro',
  Potion: 'Poção',
  Ring: 'Anel',
  Rod: 'Bastão',
  Scroll: 'Pergaminho',
  Shield: 'Escudo',
  'Spellcasting Focus': 'Foco de conjuração',
  'Tack and Harness': 'Arreio',
  Tool: 'Ferramenta',
  'Trade Bar': 'Barra de troca',
  'Trade Good': 'Bem de troca',
  'Vehicle (Air)': 'Veículo (ar)',
  'Vehicle (Land)': 'Veículo (terra)',
  'Vehicle (Water)': 'Veículo (água)',
  Wand: 'Varinha',
  'Wondrous Item': 'Item maravilhoso',
};

export function rarityLabel(rarity: string): string {
  const key = (rarity ?? '').trim().toLowerCase();
  return RARITY_LABELS[key] ?? key;
}

/**
 * Cor da raridade na borda do card, no mesmo esquema do resto da interface:
 * o cinza do mundano, azul do incomum, roxo do raro, laranja do muito raro,
 * dourado do lendário e vermelho do artefato.
 */
export function rarityColor(rarity: string): string {
  switch ((rarity ?? '').trim().toLowerCase()) {
    case 'common':
      return 'var(--muted)';
    case 'uncommon':
      return '#3f9d5a';
    case 'rare':
      return '#3b73c4';
    case 'very rare':
      return '#8a5bc4';
    case 'legendary':
      return '#b8862b';
    case 'artifact':
      return '#b3423a';
    default:
      return 'var(--border)';
  }
}

export function kindLabel(kind: ItemKind): string {
  return kind === 'magic' ? 'Item mágico' : 'Equipamento';
}

export function typeLabel(itemType: string): string {
  return TYPE_LABELS[itemType] ?? itemType;
}

/**
 * Preço em moedas de cobre como o livro imprime: 1500 -> "15 PO", 500 -> "5 PP",
 * 50 -> "5 PC". O que não fecha em moeda inteira cai em cobre.
 */
export function priceText(cp: number | null): string {
  if (cp === null || Number.isNaN(cp)) return '';
  if (cp === 0) return '—';
  if (cp % 100 === 0) return `${cp / 100} PO`;
  if (cp % 10 === 0) return `${cp / 10} PP`;
  return `${cp} PC`;
}

/** "3 lb (1,4 kg)": o livro imprime libras, a mesa pensa em quilos. */
export function weightText(pounds: number | null): string {
  if (pounds === null || Number.isNaN(pounds)) return '';
  const kilos = pounds * POUNDS_IN_KILOGRAMS;
  const rounded = Math.round(kilos * 10) / 10;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace('.', ',');
  return `${pounds} lb (${text} kg)`;
}

/** "1d8 cortante (1d10 versátil)": traduz o tipo de dano do livro. */
const DAMAGE_LABELS: Record<string, string> = {
  bludgeoning: 'concussão',
  piercing: 'perfurante',
  slashing: 'cortante',
};

export function damageText(damage: string): string {
  return (damage ?? '').replace(
    /\b(bludgeoning|piercing|slashing|versatile)\b/g,
    (word) => DAMAGE_LABELS[word] ?? 'versátil',
  );
}

/** Propriedades e maestria em português, como o livro de 2024 imprime. */
const PROPERTY_LABELS: Record<string, string> = {
  Ammunition: 'Munição',
  Finesse: 'Acuidade',
  Heavy: 'Pesada',
  Light: 'Leve',
  Loading: 'Recarga',
  Range: 'Alcance',
  Reach: 'Alcance maior',
  Special: 'Especial',
  'Two-Handed': 'Duas mãos',
  Versatile: 'Versátil',
};

const MASTERY_LABELS: Record<string, string> = {
  Cleave: 'Rasgar',
  Graze: 'Roçar',
  Nick: 'Talhar',
  Push: 'Empurrar',
  Sap: 'Enfraquecer',
  Slow: 'Retardar',
  Topple: 'Derrubar',
  Vex: 'Atormentar',
};

export function propertyLabel(property: string): string {
  return PROPERTY_LABELS[property] ?? property;
}

export function masteryLabel(mastery: string): string {
  return MASTERY_LABELS[mastery] ?? mastery;
}

/** CA da armadura com o modificador de Destreza traduzido. */
export function armorClassText(armorClass: string): string {
  return (armorClass ?? '').replace('Dex modifier', 'mod. Destreza');
}

/**
 * Linha de números do item: o que a mesa consulta sem abrir a ficha.
 *
 * Arma: dano e propriedades; armadura: CA; o resto: peso e preço, que vêm em
 * `detailText`. Cada peça só aparece quando o livro imprime.
 */
export function statsLine(item: DndItemSummary): string[] {
  const parts: string[] = [];
  if (item.damage) parts.push(damageText(item.damage));
  if (item.armor_class) parts.push(`CA ${armorClassText(item.armor_class)}`);
  if (item.range) parts.push(`alc. ${item.range.replace(/ feet$/, ' pés')}`);
  if (item.strength_req !== null) parts.push(`For ${item.strength_req}`);
  if (item.properties.length > 0) {
    parts.push(item.properties.map(propertyLabel).join(', '));
  }
  return parts;
}

/** "5 lb (2,3 kg) · 15 PO" — o rodapé de todo card. */
export function detailText(item: DndItemSummary): string {
  return [weightText(item.weight), priceText(item.value_cp)].filter(Boolean).join(' · ');
}

/** "sintonização" quando o item pede; o detalhe do livro fica no title. */
export function attunementShort(attunement: string): string {
  return attunement ? 'sintonização' : '';
}

/**
 * Nome do item em português quando já traduzido.
 *
 * A lista já traz `translated_name` resolvido pelo servidor (o texto não vem
 * no card); a ficha traz a `translation` inteira.
 */
export function itemName(item: {
  name: string;
  translated_name?: string | null;
  translation?: ItemTranslation;
}): string {
  return pick(item.translation?.name ?? item.translated_name, item.name);
}

/** Texto do livro em português (cai no inglês quando ainda não traduzido). */
export function itemBody(item: { body: string; translation?: ItemTranslation }): string {
  return pick(item.translation?.body, item.body);
}

/** Sintonização impressa em português ("Requer Sintonização por um Conjurador"). */
export function itemAttunement(item: {
  attunement: string;
  translation?: ItemTranslation;
}): string {
  return pick(item.translation?.attunement, item.attunement);
}
