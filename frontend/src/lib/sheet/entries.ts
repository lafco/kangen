/**
 * Blocos da ficha que o livro cria sozinho, conforme o nível.
 *
 * Características de classe e de subclasse (`dnd_classes.features` e
 * `subclasses[].features`) e traços de espécie (`dnd_species.traits`) não são
 * campos de texto: são linhas de `character_entries`. A projeção calcula o
 * conjunto que o nível pede, e o reconcile transforma a diferença em `upsert`
 * e `remove` para o endpoint transacional do servidor.
 *
 * Três regras, todas para não perder o que o jogador escreveu:
 *
 * 1. **Chave estável**: `origin_key` é o nome do livro em inglês, que sobrevive
 *    à tradução (`class:<uuid>:Rage`).
 * 2. **Nome já na ficha não duplica**: linha digitada à mão com o mesmo nome
 *    conta como a característica, e nada é criado por cima.
 * 3. **Só o intocado sai**: ao descer de nível, a linha derivada que o livro
 *    não pede mais é apagada apenas se ninguém mexeu nela (nome e texto iguais
 *    aos que o livro manda); editada, fica e é reportada em `stale`.
 */
import { entriesOf } from '../dnd';
import { classFeatures, classSubclasses } from '../classes';
import type { CharacterEntry, DerivedEntryInput, DndClass, DndSpecies } from '../types';

/** O que a ficha precisa ter de derivado, na ordem em que aparece. */
export interface DesiredEntries {
  rows: DerivedEntryInput[];
}

/** O diff a mandar para o servidor, e o que ficou editado de níveis passados. */
export interface EntryPlan {
  upsert: DerivedEntryInput[];
  remove: string[];
  /** Linhas derivadas fora da projeção, mantidas por terem sido editadas. */
  stale: CharacterEntry[];
}

/**
 * Comparação de nome para "esta característica já está na ficha".
 *
 * Sem acento e sem caixa, como o resto do catálogo: "Visao no Escuro" digitado
 * à mão fecha a mesma característica de "Visão no Escuro".
 */
function foldName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

/** Chave da característica de classe: `class:<uuid>:<nome do livro>`. */
export function classFeatureKey(classId: string, bookName: string): string {
  return `class:${classId}:${bookName}`;
}

/** Chave da característica de subclasse: leva a subclasse junto. */
export function subclassFeatureKey(classId: string, subclassKey: string, bookName: string): string {
  return `subclass:${classId}:${subclassKey}:${bookName}`;
}

/** Chave do traço de espécie: `species:<uuid>:<nome do livro>`. */
export function speciesTraitKey(speciesId: string, bookName: string): string {
  return `species:${speciesId}:${bookName}`;
}

/**
 * Características de classe e de subclasse até o nível da ficha.
 *
 * O nome vai traduzido (é o que a ficha mostra) e a chave, no original do livro
 * (é o que sobrevive a uma nova tradução). A subclasse entra depois da classe,
 * como no livro.
 */
function classRows(
  cls: DndClass,
  level: number,
  subclassKey: string,
  nameOf: (book: string) => string,
): DerivedEntryInput[] {
  const rows: DerivedEntryInput[] = [];
  const upto = Math.min(20, Math.max(1, Math.trunc(level) || 1));

  for (const feature of cls.features) {
    if (feature.level > upto) continue;
    rows.push({
      kind: 'feature',
      origin: 'class',
      origin_key: classFeatureKey(cls.id, feature.name),
      name: nameOf(feature.name),
    });
  }

  const subclass = cls.subclasses.find((item) => item.name === subclassKey);
  if (subclass) {
    for (const feature of subclass.features) {
      if (feature.level > upto) continue;
      rows.push({
        kind: 'feature',
        origin: 'subclass',
        origin_key: subclassFeatureKey(cls.id, subclass.name, feature.name),
        name: nameOf(feature.name),
      });
    }
  }

  return rows;
}

/**
 * O conjunto que o livro pede para esta ficha, até `level`.
 *
 * `featureName`/`traitName` são passados pelo chamador porque a tradução dos
 * nomes vive em `classes.ts`/`species.ts` (com o idioma do conteúdo): este
 * módulo fica com a regra, sem depender de estado global.
 *
 * Com `level: 20` sai o catálogo inteiro da classe/subclasse/espécie — é o que
 * permite reconhecer uma linha de nível anterior como intocada ao descer de
 * nível.
 */
export function deriveEntries(inputs: {
  cls: DndClass | null;
  species: DndSpecies | null;
  level: number;
  subclassKey: string;
  /** Nome traduzido de uma característica de classe (`feature.name` no livro). */
  featureName?: (cls: DndClass, bookName: string) => string;
  /** Nome traduzido de um traço de espécie. */
  traitName?: (species: DndSpecies, bookName: string) => string;
}): DesiredEntries {
  const rows: DerivedEntryInput[] = [];

  if (inputs.cls) {
    const nameOf = (book: string) => inputs.featureName?.(inputs.cls as DndClass, book) ?? book;
    rows.push(...classRows(inputs.cls, inputs.level, inputs.subclassKey, nameOf));
  }

  if (inputs.species) {
    const nameOf = (book: string) => inputs.traitName?.(inputs.species as DndSpecies, book) ?? book;
    for (const trait of inputs.species.traits) {
      rows.push({
        kind: 'trait',
        origin: 'species',
        origin_key: speciesTraitKey(inputs.species.id, trait.name),
        name: nameOf(trait.name),
      });
    }
  }

  return { rows };
}

/**
 * O que fazer para a ficha chegar no conjunto desejado.
 *
 * `catalog` é o conjunto do livro inteiro (nível 20): é dele que sai o nome e o
 * texto que uma linha derivada deveria ter, e portanto a resposta a "o jogador
 * mexeu nesta linha?".
 *
 * `notesFor` é o texto que a projeção criaria na linha (o corpo do traço, no
 * caso de espécie; vazio em característica, que o plano manda trazer só o nome).
 */
export function planEntryReconcile(
  entries: CharacterEntry[],
  desired: DesiredEntries,
  catalog: DesiredEntries,
  options: {
    /** Texto que a linha criada deveria ter (traço traz o corpo do livro). */
    notesFor?: (row: DerivedEntryInput) => string;
  } = {},
): EntryPlan {
  const derived = entries.filter((entry) => entry.origin_key !== null);
  const byKey = new Map(derived.map((entry) => [entry.origin_key as string, entry]));
  const takenNames = new Set(entries.map((entry) => foldName(entry.name)));
  const expected = new Map(catalog.rows.map((row) => [row.origin_key, row]));

  const upsert: DerivedEntryInput[] = [];
  const wanted = new Set<string>();
  desired.rows.forEach((row, index) => {
    wanted.add(row.origin_key);
    if (byKey.has(row.origin_key)) return;
    // Característica que já está na ficha (digitada à mão, ou derivada com a
    // chave de antes) não é criada de novo.
    if (takenNames.has(foldName(row.name))) return;
    upsert.push({
      ...row,
      notes: options.notesFor?.(row) ?? '',
      position: index,
    });
  });

  const remove: string[] = [];
  const stale: CharacterEntry[] = [];
  for (const entry of derived) {
    const key = entry.origin_key as string;
    if (wanted.has(key)) continue;
    // Fora da projeção (nível que desceu, classe que trocou): sai se ninguém
    // mexeu; editada, fica e é avisada. Chave que sumiu do catálogo (reimport
    // que renomeou a característica) não dá para comparar: fica.
    const row = expected.get(key);
    const notes = row ? (options.notesFor?.(row) ?? '') : null;
    const untouched =
      row !== undefined && row.name === entry.name && (notes ?? '').trim() === entry.notes.trim();
    if (untouched) remove.push(entry.id);
    else stale.push(entry);
  }

  return { upsert, remove, stale };
}

/** De onde uma linha derivada veio, lido da `origin_key`. */
export interface OriginRef {
  origin: 'class' | 'subclass' | 'species';
  /** Id da classe/espécie no catálogo. */
  id: string;
  /** Subclasse (só em `subclass:`), pelo nome do livro. */
  subclassKey: string;
  /** Nome da característica/traço/magia/a no livro. */
  name: string;
}

/**
 * Lê `origin_key` sem inventar: chave de formato desconhecido devolve `null`.
 *
 * `class:<uuid>:Rage`, `subclass:<uuid>:Path of the Berserker:Rage`,
 * `species:<uuid>:Darkvision`, `spell:<uuid>:<subclasse>:cure wounds`.
 * UUID não tem dois-pontos, então o nome (que pode ter) fica com o resto.
 */
export function parseOriginKey(key: string): OriginRef | null {
  const parts = key.split(':');
  if (parts.length < 3) return null;
  const [origin, id] = parts;
  if (origin === 'class') {
    return { origin: 'class', id, subclassKey: '', name: parts.slice(2).join(':') };
  }
  if (origin === 'subclass') {
    if (parts.length < 4) return null;
    return { origin: 'subclass', id, subclassKey: parts[2], name: parts.slice(3).join(':') };
  }
  if (origin === 'species') {
    return { origin: 'species', id, subclassKey: '', name: parts.slice(2).join(':') };
  }
  return null;
}

/**
 * Texto do livro da característica que a linha derivada representa.
 *
 * É o que o botão "trazer o texto do livro" escreve nas notas da ficha. Vazio
 * quando a linha é escrita à mão, quando a classe não é a da ficha ou quando o
 * catálogo não tem mais aquela característica (reimport que renomeou).
 */
export function featureBookText(
  cls: DndClass | null,
  originKey: string,
  /** Nome da linha na ficha; casa pelo nome do livro quando a chave não serve. */
  fallbackName = '',
): string {
  if (!cls) return '';
  const ref = parseOriginKey(originKey);
  const name = ref?.name ?? fallbackName.trim();
  if (name === '') return '';

  // Nome traduzido (o que a ficha mostra) ou nome do livro (o da chave): a
  // característica é achada pelos dois, e o texto sai sempre na tradução.
  const bodyOf = (items: { name: string; body: string }[], raw: { name: string }[]): string => {
    const translated = items.find((item) => item.name === name);
    if (translated) return translated.body;
    const index = raw.findIndex((item) => item.name === name);
    return index >= 0 ? (items[index]?.body ?? '') : '';
  };

  if (ref?.origin === 'subclass') {
    const index = cls.subclasses.findIndex((item) => item.name === ref.subclassKey);
    if (index < 0) return '';
    return bodyOf(
      classSubclasses(cls)[index]?.features ?? [],
      cls.subclasses[index].features,
    );
  }

  const own = bodyOf(classFeatures(cls), cls.features);
  if (own !== '') return own;
  // Chave sem origem legível (ficha antiga): procura o nome nas subclasses.
  for (const [index, subclass] of cls.subclasses.entries()) {
    const body = bodyOf(classSubclasses(cls)[index]?.features ?? [], subclass.features);
    if (body !== '') return body;
  }
  return '';
}

/** Linhas derivadas de um tipo, para a ficha marcar o que veio do livro. */
export function derivedEntriesOf(entries: CharacterEntry[], kind: 'feature' | 'trait'): CharacterEntry[] {
  return entriesOf(entries, kind).filter((entry) => entry.origin_key !== null);
}
