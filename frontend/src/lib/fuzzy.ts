/**
 * Busca "fuzzy" leve, sem dependências: casa os caracteres da consulta como
 * subsequência do texto (ignorando acentos e caixa) e pontua cada resultado
 * para ordenar os mais relevantes primeiro.
 *
 * O custo é O(nº de itens × tamanho do título), o que é desprezível para a
 * quantidade de cards de um projeto — por isso não há índice nem cache.
 */

const DIACRITICS = /\p{Diacritic}/gu;

/** Minúsculas e sem acentos, usado nas comparações. */
export function fold(text: string): string {
  return text.normalize('NFD').replace(DIACRITICS, '').toLowerCase();
}

export interface FuzzyMatch<T> {
  item: T;
  /** Pontuação (quanto maior, melhor). */
  score: number;
  /** Índices, no texto original, dos caracteres que casaram (para destacar). */
  indices: number[];
}

/**
 * Opção de um campo "fuzzy" ligado a um id (item do catálogo, card, monstro).
 *
 * `meta` é o contexto à direita: a raridade de um item, a quantidade que já
 * está na lista, o CR de um monstro.
 */
export interface FuzzyOption {
  id: string;
  label: string;
  meta?: string;
}

/**
 * Linha pronta para a lista suspensa (`FuzzyMenu`).
 *
 * Os campos "fuzzy" do app têm regras de escolha diferentes (o `FuzzySelect`
 * devolve um id, o `FuzzyField` escreve texto), mas desenham a mesma lista:
 * cada um monta as suas `FuzzyRow` e o componente cuida do realce e do clique.
 */
export interface FuzzyRow {
  /** Identificador único da linha (chave do `{#each}`). */
  key: string;
  /** Texto que casa a busca e recebe o realce. */
  label: string;
  /** Índices, no `label`, dos caracteres que casaram. */
  hits: number[];
  /** Contexto à direita (raridade, "3 no loot"…). */
  meta?: string;
  /**
   * Ação em vez de opção (criar card, usar o texto digitado): o rótulo é este
   * texto, sem realce.
   */
  action?: string;
}

/**
 * Pontua `query` contra `text`. Retorna `null` se `query` não for uma
 * subsequência de `text` (ou seja, nem todos os caracteres aparecem em ordem).
 */
export function fuzzyScore(
  query: string,
  text: string,
): { score: number; indices: number[] } | null {
  const q = fold(query).replace(/\s+/g, '');
  if (q === '') return { score: 0, indices: [] };

  // Comparar caractere a caractere (via `Array.from`) permite devolver os
  // índices no texto original mesmo com acentos, que mudam de tamanho ao serem
  // normalizados.
  const chars = Array.from(text);
  const folded = chars.map(fold);

  const indices: number[] = [];
  let score = 0;
  let from = 0;
  let prev = -2;

  for (const ch of q) {
    let found = -1;
    for (let i = from; i < folded.length; i++) {
      if (folded[i] === ch) {
        found = i;
        break;
      }
    }
    if (found === -1) return null;

    score += 1;
    if (found === prev + 1) score += 6; // casou em sequência
    if (found === 0) score += 10; // começo do texto
    else if (!/[\p{L}\p{N}]/u.test(folded[found - 1])) score += 8; // começo de palavra
    score -= Math.min(found - prev - 1, 12) * 0.5; // penaliza o salto

    indices.push(found);
    prev = found;
    from = found + 1;
  }

  score -= folded.length * 0.01; // leve preferência por títulos curtos
  return { score, indices };
}

/**
 * Filtra e ordena `items` pelo quão bem casam com `query`.
 *
 * - Consulta vazia devolve os itens na ordem original (para "navegar" pela
 *   lista ao focar o campo).
 * - `limit > 0` corta a saída nos melhores N resultados.
 * - `getAlt` é o nome alternativo (o do livro em inglês, quando o card mostra
 *   o português): casa a busca, mas volta sem `indices`, porque o realce é
 *   calculado sobre outro texto.
 */
export function rankFuzzy<T>(
  query: string,
  items: readonly T[],
  getText: (item: T) => string,
  limit = 0,
  getAlt?: (item: T) => string | null | undefined,
): FuzzyMatch<T>[] {
  if (query.trim() === '') {
    const all: FuzzyMatch<T>[] = items.map((item) => ({ item, score: 0, indices: [] }));
    return limit > 0 ? all.slice(0, limit) : all;
  }

  const results: FuzzyMatch<T>[] = [];
  for (const item of items) {
    const match = fuzzyScore(query, getText(item));
    if (match) {
      results.push({ item, score: match.score, indices: match.indices });
      continue;
    }
    const alt = getAlt?.(item);
    if (!alt) continue;
    const fallback = fuzzyScore(query, alt);
    if (fallback) results.push({ item, score: fallback.score, indices: [] });
  }
  results.sort((a, b) => b.score - a.score);
  return limit > 0 ? results.slice(0, limit) : results;
}
