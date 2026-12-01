/**
 * Layout do calendário: agrupa os dias visíveis em semanas.
 *
 * A visão "semanas com rolagem" mostra uma semana por vez e encaixa a rolagem
 * em cada grupo; a grade do mês usa os mesmos grupos só para posicionar. Como
 * os fins de semana podem ser escondidos (5 colunas), o passo vem do chamador
 * em vez de ser fixo em 7.
 */
export function chunkWeeks<T>(items: T[], columns: number): T[][] {
  if (columns <= 0) return [];
  const weeks: T[][] = [];
  for (let i = 0; i < items.length; i += columns) {
    weeks.push(items.slice(i, i + columns));
  }
  return weeks;
}

/**
 * Mês com mais dias numa semana (a semana da virada pertence aos dois meses).
 * Recebe as chaves `YYYY-MM-DD` e devolve `{ year, month }` (mês 0-11), ou
 * `null` sem dias. É o que decide qual mês o cabeçalho mostra quando a rolagem
 * atravessa a fronteira.
 */
export function mesDaMaioria(dias: string[]): { year: number; month: number } | null {
  const contagem = new Map<string, number>();
  for (const dia of dias) {
    const [ano, mes] = dia.split('-').map(Number);
    if (!Number.isFinite(ano) || !Number.isFinite(mes)) continue;
    const chave = `${ano}-${mes}`;
    contagem.set(chave, (contagem.get(chave) ?? 0) + 1);
  }
  let escolhido: string | null = null;
  let maior = 0;
  for (const [chave, total] of contagem) {
    if (total > maior) {
      maior = total;
      escolhido = chave;
    }
  }
  if (!escolhido) return null;
  const [ano, mes] = escolhido.split('-').map(Number);
  return { year: ano, month: mes - 1 };
}
