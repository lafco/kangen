// Layout compartilhado da linha do tempo horizontal (desktop e mobile).
import type { Task } from './types';

/** Largura (px) de cada dia na linha. */
export const LINE_DAY_W = 190;
/** Até quantos dias vazios seguidos continuam no mesmo trecho (sem comprimir). */
export const LINE_GAP_MAX = 7;
/** Largura de um vão comprimido entre trechos. */
export const LINE_GAP_W = 150;
/** Dias vazios acrescentados no fim para criar cards futuros. */
export const LINE_END_PAD = 4;

export interface LineDay {
  key: string;
  x: number;
  tasks: Task[];
  isToday: boolean;
}

export interface LineGap {
  key: string;
  x: number;
  days: number;
}

export type LineItem = { kind: 'day'; day: LineDay } | { kind: 'gap'; gap: LineGap };

export interface TimelineLayout {
  items: LineItem[];
  width: number;
}

export interface TimelineOptions {
  /** Espaço (px) entre colunas (flex gap); incluído no cálculo do `x`. */
  gapPx?: number;
}

function dateOf(key: string): number {
  return new Date(`${key}T00:00:00Z`).getTime();
}

function addDaysKey(key: string, days: number): string {
  return new Date(dateOf(key) + days * 86_400_000).toISOString().slice(0, 10);
}

function dayDiff(a: string, b: string): number {
  return Math.round((dateOf(b) - dateOf(a)) / 86_400_000);
}

/**
 * Colunas da linha horizontal: cada dia com cards vira um ponto; dias vazios
 * aparecem como tracinhos dentro do mesmo trecho e os vãos grandes são
 * comprimidos ("N dias"). O cursor avança igual no SVG e no flex, então os
 * pontos da linha batem com as colunas.
 */
export function buildTimeline(
  tasks: Task[],
  todayKey: string,
  options: TimelineOptions = {},
): TimelineLayout {
  const gapPx = options.gapPx ?? 0;
  const byDay = new Map<string, Task[]>();
  for (const t of tasks) {
    if (!t.due_date) continue;
    const list = byDay.get(t.due_date);
    if (list) list.push(t);
    else byDay.set(t.due_date, [t]);
  }
  const keys = [...byDay.keys()].sort();
  if (!keys.includes(todayKey)) {
    keys.push(todayKey);
    keys.sort();
  }
  const items: LineItem[] = [];
  if (keys.length === 0) return { items, width: 0 };

  const segments: [string, string][] = [];
  let segStart = keys[0];
  let segEnd = keys[0];
  for (let i = 1; i < keys.length; i++) {
    if (dayDiff(segEnd, keys[i]) <= LINE_GAP_MAX) {
      segEnd = keys[i];
    } else {
      segments.push([segStart, segEnd]);
      segStart = keys[i];
      segEnd = keys[i];
    }
  }
  segments.push([segStart, segEnd]);

  let cursor = 0;
  for (let s = 0; s < segments.length; s++) {
    let [a, b] = segments[s];
    if (s === segments.length - 1) b = addDaysKey(b, LINE_END_PAD);
    if (s > 0) {
      const skipped = dayDiff(segments[s - 1][1], a) - 1;
      if (skipped > 0) {
        items.push({ kind: 'gap', gap: { key: `gap-${s}`, x: cursor, days: skipped } });
      }
      cursor += LINE_GAP_W + gapPx;
    }
    const span = dayDiff(a, b);
    for (let i = 0; i <= span; i++) {
      const key = addDaysKey(a, i);
      items.push({
        kind: 'day',
        day: { key, x: cursor, tasks: byDay.get(key) ?? [], isToday: key === todayKey },
      });
      cursor += LINE_DAY_W + gapPx;
    }
  }
  return { items, width: cursor + 40 };
}

/** Rótulo curto do dia na coluna (ex.: "8" / "dom"). */
export function lineDayLabel(key: string, weekdays: string[]): { day: string; week: string } {
  const [year, month, day] = key.split('-').map(Number);
  const week = weekdays[new Date(year, month - 1, day).getDay()].slice(0, 3);
  return { day: String(day), week };
}
