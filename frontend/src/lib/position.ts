/**
 * Fractional indexing: calcula uma posição entre dois vizinhos, sem precisar
 * renumerar a lista inteira.
 *
 * `before` = posição do item acima (menor), `after` = do item abaixo (maior).
 */
export function positionBetween(before?: number, after?: number): number {
  if (before === undefined && after === undefined) return 1;
  if (before === undefined) return after! - 1;
  if (after === undefined) return before + 1;
  return (before + after) / 2;
}
