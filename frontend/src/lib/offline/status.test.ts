import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearCache, readMeta, readStore, writeMeta } from './db';
import type { Conflict } from './outbox';

/**
 * Trava uma gravação não vazia até o teste liberar, para provar que a fila de
 * persistência do caminho vivo (`status.svelte.ts`) impede uma limpeza de ser
 * sobrescrita por uma gravação anterior lenta.
 */
const heldWrite = vi.hoisted(() => ({
  enabled: false,
  release: null as null | (() => void),
}));

vi.mock('./db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./db')>();
  return {
    ...actual,
    writeMeta: async (key: string, value: unknown) => {
      if (heldWrite.enabled && value !== null) {
        await new Promise<void>((resolve) => {
          heldWrite.release = resolve;
        });
      }
      return actual.writeMeta(key, value);
    },
  };
});

/**
 * Estado persistente dos avisos do offline (conflitos e recusas 4xx): grava no
 * IndexedDB, hidrata num "novo boot" (módulos recarregados) e continua
 * funcionando em memória quando o IndexedDB não está disponível.
 */

/** Importa uma cópia zerada de `status.svelte.ts` (simula novo boot). */
async function freshStatus() {
  vi.resetModules();
  return await import('./status.svelte');
}

function conflict(over: Partial<Conflict> = {}): Conflict {
  return {
    entity: 'task',
    entityId: 't1',
    fields: ['title'],
    values: { title: { local: 'Nosso', server: 'Deles' } },
    ...over,
  };
}

async function storedDiscardEntries(): Promise<{ reason: string; at: string }[] | null> {
  const meta = await readStore<{ key: string; value: unknown }>('meta');
  const record = meta.find((entry) => entry.key === 'offline_discards');
  return record ? (record.value as { reason: string; at: string }[]) : null;
}

beforeEach(async () => {
  await clearCache();
});

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.resetModules();
  await clearCache();
});

describe('persistência de conflitos', () => {
  it('persiste no pull e reidrata num novo boot', async () => {
    const first = await freshStatus();
    await first.noteConflicts([conflict()]);

    expect(first.offlineStatus.conflicts).toEqual([conflict()]);

    const second = await freshStatus();
    expect(second.offlineStatus.conflicts).toEqual([]);
    await second.hydrateStatus();

    expect(second.offlineStatus.conflicts).toEqual([conflict()]);
  });

  it('conflito de delete persiste fields vazio e sem values', async () => {
    const deleteConflict: Conflict = { entity: 'task', entityId: 't1', fields: [] };
    const first = await freshStatus();
    await first.noteConflicts([deleteConflict]);

    const second = await freshStatus();
    await second.hydrateStatus();

    expect(second.offlineStatus.conflicts).toEqual([deleteConflict]);
    expect(second.offlineStatus.conflicts[0]).not.toHaveProperty('values');
  });

  it('deduplica por entity:entityId:fields dentro da sessão', async () => {
    const status = await freshStatus();
    await status.noteConflicts([conflict()]);
    await status.noteConflicts([conflict()]);

    expect(status.offlineStatus.conflicts).toHaveLength(1);
  });

  it('semeia a deduplicação com as chaves persistidas ao hidratar', async () => {
    const first = await freshStatus();
    await first.noteConflicts([conflict()]);

    const second = await freshStatus();
    await second.hydrateStatus();
    await second.noteConflicts([conflict()]);

    expect(second.offlineStatus.conflicts).toHaveLength(1);
  });

  it('clearConflicts limpa UI e persistido sem limpar a deduplicação da sessão', async () => {
    const status = await freshStatus();
    await status.noteConflicts([conflict()]);
    await status.clearConflicts();

    expect(status.offlineStatus.conflicts).toEqual([]);
    expect(await readMeta('offline_conflicts')).toBeNull();

    // O mesmo conflito já avisado nesta sessão não volta...
    await status.noteConflicts([conflict()]);
    expect(status.offlineStatus.conflicts).toEqual([]);

    // ...mas um conflito diferente continua sendo registrado.
    const outro = conflict({ entityId: 't2' });
    await status.noteConflicts([outro]);
    expect(status.offlineStatus.conflicts).toEqual([outro]);

    const boot = await freshStatus();
    await boot.hydrateStatus();
    expect(boot.offlineStatus.conflicts).toEqual([outro]);
  });

  it('sem nada gravado, a hidratação cai no estado vazio', async () => {
    const status = await freshStatus();
    await status.hydrateStatus();

    expect(status.offlineStatus.conflicts).toEqual([]);
    expect(status.offlineStatus.discarded).toBe(0);
    expect(status.offlineStatus.lastDiscard).toBeNull();
  });

  it('o boot pelo loadCache hidrata os avisos antes do mount', async () => {
    const first = await freshStatus();
    await first.noteConflicts([conflict()]);
    await first.discardNote('recusada');

    vi.resetModules();
    const [sync, status] = await Promise.all([import('./sync'), import('./status.svelte')]);
    await sync.loadCache();

    expect(status.offlineStatus.conflicts).toEqual([conflict()]);
    expect(status.offlineStatus.discarded).toBe(1);
    expect(status.offlineStatus.lastDiscard).toBe('recusada');
  });
});

describe('persistência de recusas 4xx', () => {
  it('discardNote grava {reason, at ISO} e reidrata contagem e último motivo', async () => {
    const first = await freshStatus();
    await first.discardNote('título é obrigatório');

    const entries = await storedDiscardEntries();
    expect(entries).not.toBeNull();
    const list = entries!;
    expect(list).toHaveLength(1);
    expect(list[0].reason).toBe('título é obrigatório');
    expect(list[0].at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(new Date(list[0].at).toISOString()).toBe(list[0].at);

    const second = await freshStatus();
    await second.hydrateStatus();
    expect(second.offlineStatus.discarded).toBe(1);
    expect(second.offlineStatus.lastDiscard).toBe('título é obrigatório');
  });

  it('uma recusa nova soma entrada e preserva as anteriores', async () => {
    const first = await freshStatus();
    await first.discardNote('primeira');
    await first.discardNote('segunda');

    expect(first.offlineStatus.discarded).toBe(2);
    expect(first.offlineStatus.lastDiscard).toBe('segunda');

    const second = await freshStatus();
    await second.hydrateStatus();
    expect(second.offlineStatus.discarded).toBe(2);
    expect(second.offlineStatus.lastDiscard).toBe('segunda');
  });

  it('clearDiscards limpa UI e persistido de vez', async () => {
    const status = await freshStatus();
    await status.discardNote('recusada');
    await status.clearDiscards();

    expect(status.offlineStatus.discarded).toBe(0);
    expect(status.offlineStatus.lastDiscard).toBeNull();
    expect(await storedDiscardEntries()).toBeNull();

    const boot = await freshStatus();
    await boot.hydrateStatus();
    expect(boot.offlineStatus.discarded).toBe(0);
    expect(boot.offlineStatus.lastDiscard).toBeNull();
  });
});

describe('falha do IndexedDB', () => {
  it('mantém o estado em memória e permite limpar sem derrubar o app', async () => {
    vi.stubGlobal('indexedDB', undefined);
    const status = await freshStatus();

    await status.noteConflicts([conflict()]);
    await status.discardNote('sem banco');

    expect(status.offlineStatus.conflicts).toEqual([conflict()]);
    expect(status.offlineStatus.discarded).toBe(1);
    expect(status.offlineStatus.lastDiscard).toBe('sem banco');

    await status.clearConflicts();
    await status.clearDiscards();

    expect(status.offlineStatus.conflicts).toEqual([]);
    expect(status.offlineStatus.discarded).toBe(0);
    expect(status.offlineStatus.lastDiscard).toBeNull();
  });

  it('hidratar sem banco equivale a estado vazio', async () => {
    vi.stubGlobal('indexedDB', undefined);
    const status = await freshStatus();
    await status.hydrateStatus();

    expect(status.offlineStatus.conflicts).toEqual([]);
    expect(status.offlineStatus.discarded).toBe(0);
    expect(status.offlineStatus.lastDiscard).toBeNull();
  });
});

describe('serialização das gravações no caminho vivo', () => {
  afterEach(() => {
    heldWrite.enabled = false;
    heldWrite.release = null;
  });

  async function waitForHeldWrite(): Promise<void> {
    for (let i = 0; i < 100 && heldWrite.release === null; i++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    expect(heldWrite.release).not.toBeNull();
  }

  it('limpeza de conflitos não é ressuscitada por gravação anterior lenta', async () => {
    const status = await freshStatus();
    heldWrite.enabled = true;
    heldWrite.release = null;

    const note = status.noteConflicts([conflict()]);
    await waitForHeldWrite();
    const clear = status.clearConflicts();
    // Sem a fila, a limpeza gravaria `null` agora e a gravação presa a
    // sobrescreveria ao ser liberada.
    await new Promise((resolve) => setTimeout(resolve, 0));
    heldWrite.release!();
    heldWrite.enabled = false;
    await Promise.all([note, clear]);

    expect(await readMeta('offline_conflicts')).toBeNull();
    const boot = await freshStatus();
    await boot.hydrateStatus();
    expect(boot.offlineStatus.conflicts).toEqual([]);
  });

  it('limpeza de recusas não é ressuscitada por gravação anterior lenta', async () => {
    const status = await freshStatus();
    heldWrite.enabled = true;
    heldWrite.release = null;

    const discard = status.discardNote('recusada');
    await waitForHeldWrite();
    const clear = status.clearDiscards();
    await new Promise((resolve) => setTimeout(resolve, 0));
    heldWrite.release!();
    heldWrite.enabled = false;
    await Promise.all([discard, clear]);

    expect(await readMeta('offline_discards')).toBeNull();
    const boot = await freshStatus();
    await boot.hydrateStatus();
    expect(boot.offlineStatus.discarded).toBe(0);
    expect(boot.offlineStatus.lastDiscard).toBeNull();
  });
});

describe('dados corrompidos no IndexedDB', () => {
  it('ignora entradas inválidas e mantém as válidas', async () => {
    await writeMeta('offline_conflicts', [
      { entity: 'task', entityId: 't1', fields: null },
      { entity: 'desconhecida', entityId: 't2', fields: [] },
      conflict(),
    ]);
    await writeMeta('offline_discards', [
      { reason: 42, at: 'x' },
      { reason: 'válida', at: '2026-01-01T00:00:00.000Z' },
    ]);

    const status = await freshStatus();
    await status.hydrateStatus();

    expect(status.offlineStatus.conflicts).toEqual([conflict()]);
    expect(status.offlineStatus.discarded).toBe(1);
    expect(status.offlineStatus.lastDiscard).toBe('válida');
  });
});
