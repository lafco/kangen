/**
 * Equipamento inicial: o texto do livro, a escolha A/B e as linhas da ficha.
 *
 * O import guarda a escolha como o livro imprime ("Escolha A ou B: (A) … ; ou
 * (B) 90 PO"). Aqui esse texto vira alternativas com itens e moedas; a escolha
 * feita é um dado (`autofill.choices.equipment`) e os itens viram linhas de
 * equipamento com `item_id`, como se o jogador os tivesse adicionado à mão.
 *
 * Nada mais é escrito por cima do campo de equipamento: ele é prosa do jogador
 * desde que a ficha passou a derivar equipamento de verdade.
 */
import { equipmentLines } from '../dnd';
import { splitEquipmentItem } from '../items';
import { pick } from '../content.svelte.js';
import { coinOf } from './codes';
import type { CoinKey, DerivedEntryInput, DndBackground, DndClass } from '../types';
import type { EquipmentChoice, EquipmentOption } from './types';

/** O trecho do livro é uma escolha? */
export function equipmentIsChoice(text: string): boolean {
  return /escolha|choose/i.test(text);
}

/**
 * Alternativas do equipamento inicial, lidas do texto do livro.
 *
 * Cada marcador `(A)`/`(B)` é uma alternativa, e o que é moeda (`15 PO`) sai
 * dos itens para a carteira.
 *
 * Quando o texto original do livro é passado (`original`), os itens de cada
 * alternativa são copiados para `altItems`: é o nome em inglês que casa com o
 * catálogo de itens.
 */
export function equipmentChoiceOf(
  text: string,
  source: string,
  original = '',
  key: EquipmentChoice['key'] = 'class',
): EquipmentChoice | null {
  const book = text.trim();
  if (book === '' || !equipmentIsChoice(book)) return null;
  const options = equipmentOptionsOf(book);
  if (options.length === 0) return null;

  // O nome do livro é o que casa com o catálogo: guarda a alternativa original
  // junto da traduzida, pela marca (A, B, C) que é a mesma nos dois textos.
  const alt = original.trim();
  if (alt !== '' && alt !== book) {
    for (const option of options) {
      const match = equipmentOptionsOf(alt).find((item) => item.label === option.label);
      if (match) option.altItems = match.items;
    }
  }

  return { key, text: book, source, options };
}

/** Alternativas de um trecho do livro, na ordem em que aparecem. */
function equipmentOptionsOf(book: string): EquipmentOption[] {
  const pt = /escolha/i.test(book);
  const options: EquipmentOption[] = [];
  for (const line of equipmentLines(book)) {
    for (const group of line.groups) {
      // Lista sem marcador não é alternativa: é o equipamento que o livro fixa.
      if (group.label === '') continue;
      const items: string[] = [];
      const coins: { key: CoinKey; amount: number }[] = [];
      for (const item of group.items) {
        const coin = coinOf(item, pt);
        if (coin) coins.push(coin);
        else items.push(item);
      }
      if (items.length === 0 && coins.length === 0) continue;
      options.push({ label: group.label, items, coins });
    }
  }
  return options;
}

/** "A ou B" — as marcas das alternativas, para a linha da pendência. */
export function equipmentOptionLetters(choice: EquipmentChoice): string {
  const letters = choice.options.map((option) => option.label);
  if (letters.length < 2) return letters.join('');
  return `${letters.slice(0, -1).join(', ')} ou ${letters[letters.length - 1]}`;
}

/** Fonte do equipamento inicial: a classe ou o antecedente. */
export interface EquipmentSource {
  key: EquipmentChoice['key'];
  choice: EquipmentChoice;
}

/**
 * Escolhas de equipamento que a ficha tem agora.
 *
 * As duas fontes do livro que dão equipamento são a classe e o antecedente; cada
 * uma com a própria lista A/B. A ordem é a da ficha: classe, depois antecedente.
 */
export function equipmentSources(
  cls: Pick<DndClass, 'name' | 'starting_equipment' | 'translation'> | null,
  background:
    | Pick<DndBackground, 'name' | 'equipment' | 'translation'>
    | null,
): EquipmentSource[] {
  const sources: EquipmentSource[] = [];
  if (cls) {
    const translated = pick(cls.translation?.starting_equipment, cls.starting_equipment);
    const name = pick(cls.translation?.name, cls.name);
    const choice = equipmentChoiceOf(translated, name, cls.starting_equipment, 'class');
    if (choice) sources.push({ key: 'class', choice });
  }
  if (background) {
    const translated = pick(background.translation?.equipment, background.equipment);
    const name = pick(background.translation?.name, background.name);
    const choice = equipmentChoiceOf(translated, name, background.equipment, 'background');
    if (choice) sources.push({ key: 'background', choice });
  }
  return sources;
}

/** Uma alternativa como as linhas de equipamento da ficha. */
export function equipmentOptionRows(
  source: EquipmentSource,
  option: EquipmentOption,
  options: {
    /** Item do catálogo pelo nome do livro (nulo quando não casa). */
    itemId?: (bookName: string) => string | null;
    /** Nome traduzido do item, como a ficha escreve. */
    itemName?: (bookName: string, fallback: string) => string;
    /** Quantidade e nome a partir do texto do livro ("4 Handaxe"). */
    split?: (text: string) => { name: string; quantity: number };
  } = {},
): DerivedEntryInput[] {
  const split = options.split ?? splitEquipmentItem;
  const rows: DerivedEntryInput[] = [];
  const alt = option.altItems ?? option.items;

  option.items.forEach((label, index) => {
    const book = split(alt[index] ?? label);
    if (book.name === '') return;
    const name = options.itemName?.(book.name, label) ?? label;
    rows.push({
      kind: 'equipment',
      origin: source.key,
      // A alternativa entra na chave: trocar A por B deixa as chaves de A
      // livres, e o reconcile apaga as linhas intocadas da escolha antiga.
      origin_key: `equipment:${source.key}:${option.label}:${index}`,
      name,
      quantity: book.quantity,
      item_id: options.itemId?.(book.name) ?? null,
    });
  });

  return rows;
}
