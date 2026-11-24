/**
 * Projeção da ficha a partir do catálogo.
 *
 * A regra do módulo é ser **puro e idempotente**: `derive(derive(x))` é igual a
 * `derive(x)`, e nada aqui guarda estado entre chamadas. Tudo o que a ficha
 * mostra do livro sai de `(classe, nível, subclasse, espécie, antecedente,
 * atributos)`, então subir de nível, trocar de classe ou mudar Constituição
 * recalcula do zero em vez de "acrescentar" — é o que evita a ficha ficar com
 * sobras da escolha anterior.
 *
 * O que o livro deixa para o jogador (perícia, equipamento A/B, aumento de
 * atributo, talento, traços) continua saindo como **pendência**, nunca como
 * valor adivinhado.
 *
 * Quem decide o que sobrescrever é o `apply.ts`: aqui só se diz o que o livro
 * quer, sem olhar para o que a ficha tem.
 */
import { backgroundAutofill, classAutofill, speciesAutofill } from './sources';
import { subclassPending } from './subclass';
import { hitPoints } from './numbers';
import { damageText } from '../species';
import { slotTotals, subclassCasting } from './subclass';
import { classTable } from '../classes';
import type { DndBackground, DndClass, DndSpecies } from '../types';
import type { HpMode, PendingChoice, SheetDerived } from './types';

/** Entradas da projeção: o que é do jogador e o que vem do catálogo. */
export interface SheetInputs {
  cls: DndClass | null;
  species: DndSpecies | null;
  background: DndBackground | null;
  /** Nível na classe (1-20). */
  level: number;
  /** Subclasse escolhida, pelo nome do livro (vazio = sem subclasse). */
  subclassKey?: string;
  /** Modificador de Constituição, que entra em cada dado de vida. */
  conMod: number;
  /** `average` = média do livro; `rolled` = o jogador rolou, não mexer em PV. */
  hpMode: HpMode;
}

/** Uma linha do resumo da tabela da classe no nível atual ("Fúria 3"). */
export interface SheetHint {
  label: string;
  value: string;
}

/** O que o livro dá nesta ficha, e o que ele deixa para o jogador. */
export interface SheetProjection {
  derived: SheetDerived;
  /** O que o livro deixa para o jogador (as pendências da ficha). */
  pending: PendingChoice[];
  /** Colunas da tabela da classe no nível atual, fora os espaços de magia. */
  table: SheetHint[];
  /** O que não tem campo na ficha e não pode virar número (magia de pacto). */
  notes: SheetHint[];
}

/** Células vazias da tabela do livro ("—") não viram dica. */
function cellValue(cell: string | undefined): string {
  return (cell ?? '').trim();
}

/** A célula diz alguma coisa? Traço e vazio não dizem. */
function hasValue(cell: string): boolean {
  return cell !== '' && cell !== '—' && cell !== '-';
}

/**
 * Índice do grupo de espaços de magia na tabela da classe.
 *
 * É o grupo cujas colunas são só números (1, 2, 3…): o livro imprime uma coluna
 * por nível de magia. Detectar pelo formato, e não pelo título traduzido,
 * mantém a leitura válida em português, em inglês e em classe sem tradução.
 */
function slotGroupIndex(cls: DndClass): number {
  return cls.level_table.groups.findIndex(
    (group) =>
      group.columns.length > 0 && group.columns.every((column) => /^\d+$/.test(column.trim())),
  );
}

/** Coluna da tabela do livro pelo nome em inglês (`Spell Slots`, `Slot Level`). */
function columnIndex(cls: DndClass, name: string): { group: number; column: number } | null {
  for (const [group, item] of cls.level_table.groups.entries()) {
    const column = item.columns.findIndex((label) => label.trim().toLowerCase() === name);
    if (column >= 0) return { group, column };
  }
  return null;
}

/** "1 espaço de nível 3", "2 espaços de nível 5" — o aviso do Bruxo. */
function pactNote(cls: DndClass, level: number): SheetHint | null {
  const slots = columnIndex(cls, 'spell slots');
  const slotLevel = columnIndex(cls, 'slot level');
  if (!slots || !slotLevel || slots.group !== slotLevel.group) return null;
  const row = cls.level_table.groups[slots.group].rows[level - 1];
  if (!row) return null;
  const count = Number(cellValue(row[slots.column]));
  const spellLevel = Number(cellValue(row[slotLevel.column]));
  if (!Number.isFinite(count) || !Number.isFinite(spellLevel) || count <= 0) return null;
  const detail = `${count} espaço${count > 1 ? 's' : ''} de nível ${spellLevel}, recuperado${count > 1 ? 's' : ''} em descanso curto`;
  return { label: 'Magia de pacto', value: detail };
}

/**
 * Resumo da tabela da classe no nível atual.
 *
 * Cada coluna ("Fúrias", "Truques", "Invocações"…) vira uma linha, com o nome
 * traduzido da tabela e o número do livro naquele nível. Coluna desconhecida
 * aparece com o próprio nome: classe nova ou campanha com acervo próprio não
 * quebra nada.
 */
function tableHints(cls: DndClass, level: number): SheetHint[] {
  const book = cls.level_table.groups;
  const translated = classTable(cls);
  const slotIndex = slotGroupIndex(cls);
  const hints: SheetHint[] = [];
  book.forEach((group, index) => {
    if (index === slotIndex) return;
    const row = group.rows[level - 1];
    if (!row) return;
    const labels = translated[index]?.columns ?? group.columns;
    group.columns.forEach((column, i) => {
      const value = cellValue(row[i]);
      if (!hasValue(value)) return;
      hints.push({ label: (labels[i] ?? column).trim(), value });
    });
  });
  return hints;
}

/** Nível válido para a tabela do livro. */
function clampLevel(level: number): number {
  if (!Number.isFinite(level)) return 1;
  return Math.min(20, Math.max(1, Math.trunc(level)));
}

/** Lista sem repetição, na ordem em que aparece. */
function unique(values: string[]): string[] {
  return [...new Set(values)];
}

/**
 * O que o livro quer nesta ficha, no nível e nas escolhas de agora.
 *
 * `equipment` fica fora da projeção de propósito: o equipamento inicial é
 * escolha A/B do jogador e o campo é texto livre (fase 5 do plano troca isso
 * por linhas com `item_id`).
 */
export function deriveSheet(inputs: SheetInputs): SheetProjection {
  const level = clampLevel(inputs.level);
  const derived: SheetDerived = {};
  const pending: PendingChoice[] = [];
  const table: SheetHint[] = [];
  const notes: SheetHint[] = [];

  const cls = inputs.cls;
  if (cls) {
    const source = classAutofill(cls);
    pending.push(...source.pending);
    if (source.patch.saving_throws) derived.saving_throws = source.patch.saving_throws;
    if (source.patch.armor_training) derived.armor_training = source.patch.armor_training;
    if (source.patch.weapon_profs) derived.weapon_profs = source.patch.weapon_profs;
    if (source.patch.tool_profs) derived.tool_profs = source.patch.tool_profs;
    if (source.patch.spellcasting_ability) {
      derived.spellcasting_ability = source.patch.spellcasting_ability;
    }

    derived.hit_dice_max = level;
    if (inputs.hpMode === 'average') {
      derived.hp_max = hitPoints(cls, level, inputs.conMod);
    }
    // Tabela sem espaços neste nível (nenhuma célula positiva) não projeta
    // nada: projetar `{}` faria o reconcile zerar os espaços da ficha.
    const slots = slotTotals(cls.level_table.groups, level);
    if (Object.keys(slots).length > 0) derived.spell_slots = slots;

    // Subclasse que conjura sem a classe conjurar (Cavaleiro Arcano, Ladino
    // Arcano): atributo e tabela de espaços vêm da subclasse. A classe manda
    // quando ela própria conjura.
    const casting = subclassCasting(cls, inputs.subclassKey ?? '', level);
    if (!derived.spellcasting_ability && casting.ability) {
      derived.spellcasting_ability = casting.ability;
    }
    if (!derived.spell_slots && casting.slots) derived.spell_slots = casting.slots;
    const pact = pactNote(cls, level);
    if (pact) notes.push(pact);
    table.push(...tableHints(cls, level));
  }

  const background = inputs.background;
  if (background) {
    const source = backgroundAutofill(background);
    pending.push(...source.pending);
    if (source.patch.skills) derived.skills = source.patch.skills;
    // Ferramentas do antecedente somam às da classe: as duas fontes são fixas.
    if (source.patch.tool_profs) {
      derived.tool_profs = unique(
        [...(derived.tool_profs ?? '').split(','), ...source.patch.tool_profs.split(',')]
          .map((item) => item.trim())
          .filter((item) => item !== ''),
      ).join(', ');
    }
  }

  const species = inputs.species;
  if (species) {
    const source = speciesAutofill(species);
    pending.push(...source.pending);
    if (source.patch.size) derived.size = source.patch.size;
    if (source.patch.speed) derived.speed = source.patch.speed;
    // Resistência fixa do livro ("veneno"); a que é à escolha fica como
    // pendência e o jogador escreve no campo.
    if (species.resist.length > 0) {
      derived.resistances = species.resist.map(damageText).join(', ');
    }
  }

  const subclass = subclassPending(cls, level, inputs.subclassKey ?? '');
  if (subclass) pending.push(subclass);

  return { derived, pending, table, notes };
}
