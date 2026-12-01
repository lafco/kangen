import { describe, expect, it } from 'vitest';
import type { JournalLink } from './types';
import {
  linkBodyFromTarget,
  linkKind,
  linkLabel,
  linkTargetId,
  parseNoteTokens,
} from './noteTokens';

/** Vínculo como o servidor devolve hoje: só card. */
function link(overrides: Partial<JournalLink> = {}): JournalLink {
  return {
    id: 'l1',
    entry_id: 'e1',
    task_id: 't1',
    task_title: 'Card',
    task_project_id: 'p1',
    created_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('vínculo de nota', () => {
  it('só o card cria vínculo', () => {
    expect(linkBodyFromTarget('card', 't1')).toEqual({ task_id: 't1' });
    expect(linkBodyFromTarget('monstro', 'm1')).toEqual({});
    expect(linkBodyFromTarget('ficha', 'c1')).toEqual({});
  });

  it('lê o vínculo que o servidor guarda', () => {
    expect(linkKind(link())).toBe('card');
    expect(linkTargetId(link())).toBe('t1');
    expect(linkLabel(link())).toBe('Card');
  });

  it('token antigo de catálogo continua no parser (nota legível)', () => {
    const tokens = parseNoteTokens('![[monstro:m1|Goblin]] e ![[card:t1|Card]]');
    expect(tokens.map((token) => [token.kind, token.id, token.label])).toEqual([
      ['monstro', 'm1', 'Goblin'],
      ['card', 't1', 'Card'],
    ]);
  });
});
