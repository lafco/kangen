/**
 * O que a subclasse concede além das características.
 *
 * A ficha já cria as características de subclasse por nível (`entries.ts`).
 * Aqui ficam as outras três coisas que o livro estrutura dentro da subclasse:
 *
 * 1. **Magias concedidas** — domínio, juramento, patrono, círculo: são sempre
 *    preparadas (ou conhecidas) e entram na ficha como `kind = 'spell'`, com o
 *    vínculo ao catálogo resolvido pelo nome do livro. Quando a concessão depende
 *    de uma variante ("Arid Land"), a variante é uma escolha do jogador.
 * 2. **Conjuração própria** — Cavaleiro Arcano e Ladino Arcano conjuram sem a
 *    classe conjurar: o atributo e a tabela de espaços vêm da subclasse.
 * 3. **Recursos** — o par "… Die Size" / "… Die Number" das tabelas de
 *    subclasse (dado de energia do Guerreiro Psíquico e do Soulknife).
 *
 * Tudo lê o JSON que o import grava em `dnd_classes.subclasses[]`
 * (`scripts/import-classes.py`), que vem estruturado do livro.
 */
import { abilityOf } from './codes';
import type { Resource } from './resources';
import type { DerivedEntryInput, DndClass, DndSubclass, DndTableGroup } from '../types';
import type { PendingChoice } from './types';

/** Escolha de variante de magias concedidas, por subclasse (`choices.subclassSpells`). */
export interface SubclassPicks {
  /** `<classe>:<subclasse>` -> nome da variante ("Arid Land"). */
  [key: string]: string;
}

/** A subclasse escolhida na ficha, pelo nome do livro. */
export function subclassOf(cls: DndClass | null, subclassKey: string): DndSubclass | null {
  if (!cls) return null;
  const key = subclassKey.trim();
  if (key === '') return null;
  return cls.subclasses.find((item) => item.name === key) ?? null;
}

/** Chave da escolha de variante de uma subclasse. */
export function variantKey(cls: DndClass, subclass: DndSubclass): string {
  return `${cls.id}:${subclass.name}`;
}

/** Variações de magia concedida que a subclasse oferece (Círculo da Terra). */
function variantsOf(subclass: DndSubclass): string[] {
  return (subclass.spells ?? [])
    .map((block) => block.name)
    .filter((name): name is string => typeof name === 'string' && name.trim() !== '');
}

/**
 * Magias concedidas pela subclasse, até o nível da ficha.
 *
 * `name` sai como o nome do livro (é o servidor que resolve o catálogo e copia
 * nome traduzido, nível, tempo e marcadores); `origin_key` é estável à tradução.
 */
export function subclassSpellRows(
  cls: DndClass | null,
  subclassKey: string,
  level: number,
  picks: SubclassPicks = {},
): DerivedEntryInput[] {
  const subclass = subclassOf(cls, subclassKey);
  if (!cls || !subclass) return [];
  const upto = Number.isFinite(level) ? Math.min(20, Math.max(1, Math.trunc(level))) : 1;
  const variants = variantsOf(subclass);
  const chosen = variants.length > 0 ? picks[variantKey(cls, subclass)] : undefined;
  const rows: DerivedEntryInput[] = [];

  for (const block of subclass.spells ?? []) {
    // Bloco de variante só entra quando é o escolhido; enquanto não há escolha,
    // nenhuma magia de variante entra (o livro não diz qual é a sua).
    if (block.name && block.name !== chosen) continue;
    for (const kind of ['prepared', 'known'] as const) {
      const levels = block[kind] ?? {};
      for (const [spellLevel, names] of Object.entries(levels)) {
        if (Number(spellLevel) > upto) continue;
        for (const name of names) {
          const book = name.trim().toLowerCase();
          if (book === '') continue;
          rows.push({
            kind: 'spell',
            origin: 'subclass',
            origin_key: `spell:${cls.id}:${subclass.name}:${book}`,
            name: book,
            spell_name: book,
            notes:
              kind === 'prepared'
                ? `Concedida por ${subclass.short_name || subclass.name} (sempre preparada)`
                : `Concedida por ${subclass.short_name || subclass.name} (conhecida)`,
          });
        }
      }
    }
  }

  return rows;
}

/**
 * Pendência de escolha da variante de magias concedidas.
 *
 * Sem ela, o Círculo da Terra ficaria sem as magias do círculo: o livro deixa
 * escolher o tipo de terreno ("Arid Land", "Polar Land"…).
 */
export function subclassSpellPending(
  cls: DndClass | null,
  subclassKey: string,
  picks: SubclassPicks = {},
): PendingChoice | null {
  const subclass = subclassOf(cls, subclassKey);
  if (!cls || !subclass) return null;
  const variants = variantsOf(subclass);
  if (variants.length === 0) return null;
  const key = variantKey(cls, subclass);
  if (picks[key]) return null;
  return {
    id: 'subclass:spells',
    label: 'Magias da subclasse',
    detail: `escolha entre ${variants.join(', ')}`,
    source: 'class',
    variants: { key, options: variants },
  };
}

/**
 * Todas as magias que a subclasse pode conceder (todas as variantes, nível 20).
 *
 * É o "catálogo" da reconciliação: por ele se reconhece uma magia de variante
 * antiga como intocada quando o jogador troca o tipo de terreno.
 */
export function subclassSpellCatalog(cls: DndClass | null, subclassKey: string): DerivedEntryInput[] {
  const subclass = subclassOf(cls, subclassKey);
  if (!cls || !subclass) return [];
  const variants = variantsOf(subclass);
  if (variants.length === 0) return subclassSpellRows(cls, subclassKey, 20);
  return variants.flatMap((name) =>
    subclassSpellRows(cls, subclassKey, 20, { [variantKey(cls, subclass)]: name }),
  );
}

/**
 * Pendência de escolha da subclasse.
 *
 * O livro manda escolher a subclasse num nível (`subclass_levels[0]`, 3 no PHB
 * 2024): até lá não há o que escolher, e depois dela a ficha pede enquanto o
 * campo estiver vazio.
 */
export function subclassPending(
  cls: DndClass | null,
  level: number,
  subclassKey: string,
): PendingChoice | null {
  if (!cls || cls.subclass_levels.length === 0) return null;
  if (subclassKey.trim() !== '') return null;
  const from = Math.min(...cls.subclass_levels);
  if (level < from) return null;
  return {
    id: 'class:subclass',
    label: 'Subclasse',
    detail: `escolha uma das ${cls.subclasses.length} subclasses de ${cls.name} (a partir do nível ${from})`,
    source: 'class',
    options: cls.subclasses.map((item) => item.name),
  };
}

/**
 * Conjuração própria da subclasse (Cavaleiro Arcano, Ladino Arcano).
 *
 * Devolve o atributo de conjuração e os totais de espaço por nível de magia. A
 * ficha usa isso quando a classe não conjura: são 1/3 de conjurador, com tabela
 * de 4 níveis de magia em vez de 9.
 */
export function subclassCasting(
  cls: DndClass | null,
  subclassKey: string,
  level: number,
): { ability?: string; slots?: Record<string, number> } {
  const subclass = subclassOf(cls, subclassKey);
  if (!subclass?.caster) return {};
  const out: { ability?: string; slots?: Record<string, number> } = {};
  const ability = abilityOf(subclass.caster.ability);
  if (ability) out.ability = ability;
  const slots = slotTotals(subclass.tables?.groups ?? [], level);
  if (Object.keys(slots).length > 0) out.slots = slots;
  return out;
}

/** Grupo de colunas numéricas é tabela de espaços de magia (colunas 1, 2, 3…). */
function isSlotGroup(group: DndTableGroup): boolean {
  return (
    group.columns.length > 0 && group.columns.every((column) => /^\d+$/.test(column.trim()))
  );
}

/** Célula numérica da tabela; vazio quando não é número. */
function cellNumber(cell: string | undefined): number | null {
  const value = Number((cell ?? '').trim());
  return Number.isFinite(value) ? value : null;
}

/**
 * Totais de espaço por nível de magia de uma tabela, na linha do nível.
 *
 * Mesma leitura da tabela da classe: o grupo de colunas numéricas é a tabela de
 * espaços, e cada coluna é um nível de magia.
 */
export function slotTotals(groups: DndTableGroup[], level: number): Record<string, number> {
  const upto = Number.isFinite(level) ? Math.min(20, Math.max(1, Math.trunc(level))) : 1;
  const group = groups.find(isSlotGroup);
  if (!group) return {};
  const row = group.rows[upto - 1];
  if (!row) return {};
  const totals: Record<string, number> = {};
  group.columns.forEach((column, index) => {
    const value = cellNumber(row[index]);
    if (value !== null && value > 0) totals[column.trim()] = value;
  });
  return totals;
}

/** Rótulo da coluna sem o "Die Number"/"Die Size" do fim. */
function resourceLabel(column: string): string {
  return column
    .replace(/\s*(die\s+)?(number|size)\s*$/i, '')
    .trim();
}

/** "Psionic Energy" -> `psionic_energy`. */
function slug(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Recursos que a tabela da subclasse define como par "dado + número".
 *
 * É o formato dos dados de energia (Guerreiro Psíquico: `4d6`, `6d8`…): a coluna
 * de tamanho diz o dado, a de número diz quantos. O marcador na ficha usa o
 * número como teto e mostra o dado ao lado.
 */
export function subclassResources(
  cls: DndClass | null,
  subclassKey: string,
  level: number,
): Resource[] {
  const subclass = subclassOf(cls, subclassKey);
  const groups = subclass?.tables?.groups ?? [];
  const upto = Number.isFinite(level) ? Math.min(20, Math.max(1, Math.trunc(level))) : 1;
  const out: Resource[] = [];

  for (const group of groups) {
    if (isSlotGroup(group)) continue;
    const row = group.rows[upto - 1];
    if (!row) continue;
    group.columns.forEach((column, index) => {
      if (!/number\s*$/i.test(column)) return;
      const sizeIndex = group.columns.findIndex(
        (other, i) =>
          i !== index &&
          /size\s*$/i.test(other) &&
          resourceLabel(other).toLowerCase() === resourceLabel(column).toLowerCase(),
      );
      if (sizeIndex < 0) return;
      const max = cellNumber(row[index]);
      if (max === null || max <= 0) return;
      const die = (row[sizeIndex] ?? '').trim().toLowerCase().replace(/^d/, 'd');
      const label = resourceLabel(column) || subclass?.name || 'Recurso';
      out.push({
        key: slug(label),
        label,
        kind: 'uses',
        value: String(max),
        ...(die === '' ? {} : { die }),
      });
    });
  }

  return out;
}
