import type { CreateJournalLink, JournalLink } from './types';

/**
 * Alvos que uma nota pode embutir no texto. O parser continua entendendo os
 * tipos que vieram do RPG (notas antigas seguem legíveis pelo rótulo), mas só
 * o card cria vínculo novo.
 */
export type NoteTargetKind =
  | 'card'
  | 'ficha'
  | 'monstro'
  | 'magia'
  | 'item'
  | 'classe'
  | 'especie'
  | 'antecedente'
  | 'talento';

/** Um token `![[card:<id>|Rótulo]]` encontrado no texto da nota. */
export interface NoteToken {
  kind: NoteTargetKind;
  id: string;
  /** Rótulo guardado no token (fallback quando o alvo não está carregado). */
  label: string;
  /** Posição do token no texto (a UI usa para apagar o embutido). */
  from: number;
  to: number;
  raw: string;
}

/**
 * `![[card:<uuid>|Nome]]` — o rótulo é opcional e serve só de fallback: a
 * exibição usa o título atual do alvo, então renomear não quebra o vínculo.
 */
const TOKEN_RE =
  /!\[\[(card|ficha|monstro|magia|item|classe|especie|antecedente|talento):([^|\]\n]+)(?:\|([^\]\n]*))?\]\]/g;

/** Todos os tokens de um texto, na ordem em que aparecem. */
export function parseNoteTokens(text: string): NoteToken[] {
  const tokens: NoteToken[] = [];
  for (const match of text.matchAll(TOKEN_RE)) {
    const index = match.index ?? 0;
    tokens.push({
      kind: match[1] as NoteTargetKind,
      id: match[2].trim(),
      label: (match[3] ?? '').trim(),
      from: index,
      to: index + match[0].length,
      raw: match[0],
    });
  }
  return tokens;
}

/** Texto sem os embutidos, para resumos (grade de notas, busca). */
export function stripNoteTokens(text: string): string {
  return text.replace(TOKEN_RE, '');
}


/** Chave estável de um alvo (para comparar tokens e vínculos). */
export function tokenKey(kind: NoteTargetKind, id: string): string {
  return `${kind}:${id}`;
}

/** Rótulo seguro para dentro do token: sem `|`, `]` nem quebra de linha. */
function safeLabel(label: string): string {
  return label.replace(/[|\]\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Monta o token a partir do alvo e do rótulo atual. */
export function noteToken(kind: NoteTargetKind, id: string, label: string): string {
  const text = safeLabel(label) || kindLabel(kind);
  return `![[${kind}:${id}|${text}]]`;
}

/** Corpo do vínculo que o servidor entende: só card, hoje. Token de outro
 * tipo não cria vínculo (o vertical de RPG saiu do produto). */
export function linkBodyFromTarget(kind: NoteTargetKind, id: string): CreateJournalLink {
  return kind === 'card' ? { task_id: id } : {};
}

/** Tipo do alvo de um vínculo existente (o servidor só guarda card). */
export function linkKind(link: JournalLink): NoteTargetKind | null {
  return link.task_id ? 'card' : null;
}

/** Id do alvo de um vínculo existente. */
export function linkTargetId(link: JournalLink): string {
  return link.task_id ?? '';
}

/** Rótulo que veio junto no join do servidor. */
export function linkLabel(link: JournalLink): string {
  return link.task_title ?? '';
}

/** Nome do tipo do alvo, usado no placeholder e no aviso do embutido. */
export function kindLabel(kind: NoteTargetKind): string {
  if (kind === 'card') return 'Card';
  if (kind === 'ficha') return 'Ficha';
  if (kind === 'monstro') return 'Monstro';
  if (kind === 'magia') return 'Magia';
  if (kind === 'item') return 'Item';
  if (kind === 'classe') return 'Classe';
  if (kind === 'especie') return 'Espécie';
  if (kind === 'antecedente') return 'Antecedente';
  return 'Talento';
}

/** Ícone do embutido (mesmos nomes do `Icon.svelte`). */
export function kindIcon(kind: NoteTargetKind):
  | 'card'
  | 'shield'
  | 'monster'
  | 'spell'
  | 'item'
  | 'book'
  | 'paw'
  | 'scroll'
  | 'award' {
  if (kind === 'card') return 'card';
  if (kind === 'ficha') return 'shield';
  if (kind === 'monstro') return 'monster';
  if (kind === 'magia') return 'spell';
  if (kind === 'item') return 'item';
  if (kind === 'classe') return 'book';
  if (kind === 'especie') return 'paw';
  if (kind === 'antecedente') return 'scroll';
  return 'award';
}
