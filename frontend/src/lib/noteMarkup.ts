import { parseNoteTokens } from './noteTokens';

/** Um trecho em negrito do texto da nota (`**texto**`). */
export interface BoldSpan {
  /** Conteúdo em negrito, sem os marcadores. */
  from: number;
  to: number;
  /** `**` de abertura e de fechamento (o que fica escondido na exibição). */
  openFrom: number;
  openTo: number;
  closeFrom: number;
  closeTo: number;
}

/**
 * `**texto**` numa linha só, sem espaço depois da abertura nem antes do
 * fechamento (senão `2 ** 3 ** 4` viraria negrito).
 */
const BOLD_RE = /\*\*(?!\s)([^\n]*?[^\s*])\*\*/g;

/**
 * Trechos em negrito do texto, na ordem em que aparecem. O que está dentro de
 * um embutido (`![[card:…|**Nome**]]`) fica de fora: ali o texto é o rótulo do
 * token, não formatação da nota.
 */
export function parseBold(text: string): BoldSpan[] {
  const tokens = parseNoteTokens(text);
  const spans: BoldSpan[] = [];
  for (const match of text.matchAll(BOLD_RE)) {
    const openFrom = match.index ?? 0;
    const openTo = openFrom + 2;
    const closeFrom = openTo + match[1].length;
    const closeTo = closeFrom + 2;
    if (tokens.some((token) => openFrom < token.to && closeTo > token.from)) continue;
    spans.push({ from: openTo, to: closeFrom, openFrom, openTo, closeFrom, closeTo });
  }
  return spans;
}

/** Texto sem os marcadores do negrito: resumos de card, títulos e bookmarks. */
export function stripBold(text: string): string {
  return text.replace(BOLD_RE, '$1');
}
