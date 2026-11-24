/**
 * Recursos de classe que se gastam na mesa: Fúrias, Focus Points, Sorcery
 * Points, Channel Divinity, Wild Shape, Second Wind, Invocations.
 *
 * O livro imprime o máximo na tabela de níveis, ao lado do nível; o quanto foi
 * gasto é do jogador e vive em `characters.resources`. Só o **máximo** é
 * derivado — e é por isso que ele não é gravado: subir de nível muda o teto de
 * todo mundo na hora, sem migração e sem ficha com número velho.
 *
 * O mapa é por rótulo do livro em inglês, como o resto da projeção: a tradução
 * pode mudar de nome à vontade que a coluna continua sendo reconhecida.
 *
 *   "Rages"          -> usos (pips clicáveis)
 *   "Focus Points"   -> usos
 *   "Bardic Die"     -> dado (mostrado, não gasto)
 *   "Sneak Attack"   -> dado
 *   "Rage Damage"    -> bônus
 *
 * Coluna fora do mapa continua aparecendo no resumo da tabela do nível
 * (`deriveSheet.table`), mas não vira recurso: adivinhar que "Cantrips 3" é
 * gastável seria pior do que não oferecer.
 */
import { classTable } from '../classes';
import type { DndClass } from '../types';

/** Como o valor da coluna se comporta na mesa. */
export type ResourceKind = 'uses' | 'die' | 'bonus';

/** Uma coluna da tabela do nível que vale mostrar na ficha. */
export interface Resource {
  /** Chave estável em `characters.resources` (`rage`, `focus_points`…). */
  key: string;
  /** Nome traduzido ("Fúrias", "Dado de Bardo"). */
  label: string;
  kind: ResourceKind;
  /** Valor do livro no nível ("3", "1d6", "+2"). */
  value: string;
  /**
   * Dado do recurso, quando o livro dá os dois ("4d6" de energia psíquica):
   * o número é o teto de usos e o dado vai ao lado do marcador.
   */
  die?: string;
}

/**
 * Colunas da tabela que são recurso, por rótulo do livro.
 *
 * `uses` é o que se marca e se gasta; `die`/`bonus` só aparecem (o dado muda de
 * tamanho com o nível, e um contador não faz sentido).
 */
const RESOURCE_KINDS: Record<string, ResourceKind> = {
  rages: 'uses',
  'focus points': 'uses',
  'sorcery points': 'uses',
  'channel divinity': 'uses',
  'wild shape': 'uses',
  'second wind': 'uses',
  invocations: 'uses',
  'bardic die': 'die',
  'martial arts': 'die',
  'sneak attack': 'die',
  'rage damage': 'bonus',
};

/** "Focus Points" -> `focus_points`, "Wild Shape" -> `wild_shape`. */
function keyOf(label: string): string {
  return label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/** Célula vazia do livro ("—") não é recurso. */
function cell(cell: string | undefined): string {
  const value = (cell ?? '').trim();
  return value === '—' || value === '-' ? '' : value;
}

/**
 * Recursos da classe no nível, na ordem do livro.
 *
 * A tabela de espaços de magia fica de fora: ela é `spell_slots` na ficha, com
 * os pips próprios. Nível inválido cai em 1, como no resto da projeção.
 */
export function deriveResources(cls: DndClass | null, level: number): Resource[] {
  if (!cls) return [];
  const upto = Number.isFinite(level) ? Math.min(20, Math.max(1, Math.trunc(level))) : 1;
  const book = cls.level_table.groups;
  const translated = classTable(cls);
  const resources: Resource[] = [];

  book.forEach((group, index) => {
    // Grupo só de números é a tabela de espaços de magia (1º a 9º).
    if (group.columns.length > 0 && group.columns.every((column) => /^\d+$/.test(column.trim()))) {
      return;
    }
    const row = group.rows[upto - 1];
    if (!row) return;
    const labels = translated[index]?.columns ?? group.columns;
    group.columns.forEach((column, i) => {
      const kind = RESOURCE_KINDS[column.trim().toLowerCase()];
      if (!kind) return;
      const value = cell(row[i]);
      if (value === '') return;
      resources.push({
        key: keyOf(column),
        label: (labels[i] ?? column).trim(),
        kind,
        value,
      });
    });
  });

  return resources;
}

/** Número de usos de um recurso ("3" -> 3); `null` quando não é contador. */
export function resourceMax(resource: Resource): number | null {
  if (resource.kind !== 'uses') return null;
  const value = Number(resource.value);
  return Number.isFinite(value) && value >= 0 ? Math.trunc(value) : null;
}

/**
 * Usos gastos, limitados ao teto de agora.
 *
 * O teto encolhe quando o nível desce (ou a classe troca): o valor gravado pode
 * passar dele, e a ficha mostra o limite em vez de um "5/3" impossível. O
 * valor gravado não é reescrito por causa disso — se o teto voltar a subir, o
 * jogador recupera o que tinha marcado.
 */
export function usedOf(used: number | undefined, max: number | null): number {
  if (max === null) return 0;
  const value = Number.isFinite(used) ? Math.trunc(used as number) : 0;
  return Math.min(max, Math.max(0, value));
}
