import { describe, expect, it } from 'vitest';
import { chunkWeeks, mesDaMaioria } from './calendarLayout';

const dias = (n: number) => Array.from({ length: n }, (_, i) => `dia-${i + 1}`);

describe('chunkWeeks', () => {
  it('agrupa de 7 em 7 com fins de semana à mostra', () => {
    const semanas = chunkWeeks(dias(35), 7);
    expect(semanas).toHaveLength(5);
    expect(semanas[0]).toEqual(['dia-1', 'dia-2', 'dia-3', 'dia-4', 'dia-5', 'dia-6', 'dia-7']);
    expect(semanas[4]).toEqual([
      'dia-29',
      'dia-30',
      'dia-31',
      'dia-32',
      'dia-33',
      'dia-34',
      'dia-35',
    ]);
  });

  it('agrupa de 5 em 5 sem fins de semana', () => {
    const semanas = chunkWeeks(dias(20), 5);
    expect(semanas).toHaveLength(4);
    expect(semanas[0]).toEqual(['dia-1', 'dia-2', 'dia-3', 'dia-4', 'dia-5']);
  });

  it('aceita último grupo incompleto (mês que termina no meio da semana)', () => {
    const semanas = chunkWeeks(dias(9), 7);
    expect(semanas).toHaveLength(2);
    expect(semanas[1]).toEqual(['dia-8', 'dia-9']);
  });

  it('preserva a ordem dos dias', () => {
    expect(chunkWeeks(dias(8), 7).flat()).toEqual(dias(8));
  });

  it('não inventa grupo sem itens', () => {
    expect(chunkWeeks([], 7)).toEqual([]);
    expect(chunkWeeks(dias(4), 0)).toEqual([]);
  });
});

describe('mesDaMaioria', () => {
  const semana = (inicio: string) =>
    Array.from({ length: 7 }, (_, i) => {
      const d = new Date(`${inicio}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + i);
      return d.toISOString().slice(0, 10);
    });

  it('semana que começa no mês anterior pertence ao mês novo quando ele tem mais dias', () => {
    // 26/01 a 01/02: seis dias de janeiro, um de fevereiro.
    expect(mesDaMaioria(semana('2026-01-26'))).toEqual({ year: 2026, month: 0 });
  });

  it('semana da virada com mais dias no mês novo', () => {
    // 30/01 a 05/02: dois de janeiro, cinco de fevereiro.
    expect(mesDaMaioria(semana('2026-01-30'))).toEqual({ year: 2026, month: 1 });
  });

  it('semana inteira no mesmo mês', () => {
    expect(mesDaMaioria(semana('2026-03-08'))).toEqual({ year: 2026, month: 2 });
  });

  it('vira o ano', () => {
    // 29/12/2025 a 04/01/2026: três dias de dezembro, quatro de janeiro.
    expect(mesDaMaioria(semana('2025-12-29'))).toEqual({ year: 2026, month: 0 });
    // 28/12/2025 a 03/01/2026: quatro de dezembro, três de janeiro.
    expect(mesDaMaioria(semana('2025-12-28'))).toEqual({ year: 2025, month: 11 });
  });

  it('sem dias devolve null', () => {
    expect(mesDaMaioria([])).toBeNull();
  });
});
