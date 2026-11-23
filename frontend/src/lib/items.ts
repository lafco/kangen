/**
 * Vocabulário do catálogo de itens em português.
 *
 * O import guarda o que o livro imprime (raridade em inglês, preço em cobre,
 * peso em libras, tipo "Melee Weapon"); aqui ficam as tabelas de-para que o
 * card e o modal exibem. Nada de regra: só a conversão de unidade e o rótulo.
 */
import { pick } from './content.svelte.js';
import { fold } from './fuzzy.js';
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

// ---------------------------------------------------------------------------
// Equipamento inicial do livro
// ---------------------------------------------------------------------------

/** Parêntese que só remete ao resto do livro ("o mesmo acima", "qualquer"). */
const BOOK_REFERENCE =
  /\((?:[^)]*(?:mesmo|acima|qualquer|same as above|\bany\b|chosen for)[^)]*)\)$/i;

/**
 * Quantidade e nome de um item do equipamento inicial.
 *
 * O livro escreve a quantidade na frente ("4 Adagas", "2 Poções") ou entre
 * parênteses ("Flechas (20)", "Pergaminho (10 folhas)"). O parêntese que não é
 * número continua no nome — "Foco Arcano (cristal)" é a variante do foco, não
 * uma quantidade —, menos quando só remete a outra linha do livro ("Jogo (o
 * mesmo acima)").
 */
export function splitEquipmentItem(text: string): { name: string; quantity: number } {
  let name = text.trim();
  let quantity = 1;

  const leading = /^(\d+)\s+(.+)$/.exec(name);
  if (leading) {
    quantity = Number(leading[1]);
    name = leading[2].trim();
  } else {
    const trailing = /\s*\((\d+)(?:\s+\p{L}+)?\)$/u.exec(name);
    if (trailing) {
      quantity = Number(trailing[1]);
      name = name.slice(0, trailing.index).trim();
    }
  }

  name = name.replace(BOOK_REFERENCE, '').trim();
  return { name, quantity };
}

/**
 * Item do catálogo pelo nome do livro, para o equipamento inicial entrar na
 * ficha como o do modo manual (vinculado, abrindo a ficha do item).
 *
 * O casamento é pelo nome sem acento e sem caixa, ignorando a variante entre
 * parênteses ("Arrows (20)", "Arcane Focus (crystal)") e aceitando o plural do
 * livro. O que não casa (categorias como "Armas simples", escolhas como "um
 * Instrumento Musical à sua escolha") volta `null` e vira linha de texto.
 */
export function findCatalogItem(
  items: readonly DndItemSummary[],
  name: string,
): DndItemSummary | null {
  const base = fold(name.replace(/\s*\(.*\)$/, '').trim());
  if (base === '') return null;

  const same = (candidate: string) => fold(candidate) === base;
  const exact = items.find((item) => same(item.name) || same(itemName(item)));
  if (exact) return exact;

  // "Handaxes" (plural do livro) casa com o "Handaxe" do catálogo.
  const singular = base.replace(/s$/, '');
  if (singular === base) return null;
  return (
    items.find((item) => fold(item.name) === singular || fold(itemName(item)) === singular) ?? null
  );
}
