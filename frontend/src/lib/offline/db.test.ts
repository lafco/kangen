import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  readMeta,
  readSnapshot,
  readStore,
  replaceStore,
  saveBundle,
  writeMeta,
} from './db';
import type { SyncBundle } from './types';

/**
 * Persistência do cache offline. `fake-indexeddb/auto` instala os globais que
 * `db.ts` usa, então o teste roda no node como os demais.
 */

const ISO = '2026-01-01T00:00:00+00:00';

function bundle(over: Partial<SyncBundle> = {}): SyncBundle {
  return {
    schema_version: 1,
    server_time: ISO,
    projects: [],
    sections: [],
    tasks: [],
    checklist_items: [],
    categories: [],
    task_categories: [],
    plantas: [],
    planta_fases: [],
    planta_cultivos: [],
    ...over,
  };
}

const projeto = {
  id: 'p1',
  name: 'Casa',
  description: '',
  color: '#4f8cff',
  position: 0,
  archived: false,
  is_journal: false,
  is_mesa: false,
  profile: 'me' as const,
  show_catalogs: true,
  created_at: ISO,
  updated_at: ISO,
};

describe('cache offline', () => {
  it('grava e lê o bundle com os nomes locais', async () => {
    const saved = await saveBundle(
      bundle({
        projects: [projeto],
        checklist_items: [
          { id: 'c1', task_id: 't1', content: 'passo', done: false, position: 0, created_at: ISO, updated_at: ISO },
        ],
        task_categories: [{ task_id: 't1', category_id: 'cat1' }],
      }),
    );
    expect(saved).toBe(true);

    const snapshot = await readSnapshot();
    expect(snapshot).not.toBeNull();
    expect(snapshot!.serverTime).toBe(ISO);
    expect(snapshot!.projects.map((p) => p.id)).toEqual(['p1']);
    // `checklist_items` do servidor vira `checklist` no snapshot.
    expect(snapshot!.checklist.map((c) => c.id)).toEqual(['c1']);
    // Chave composta (card, categoria) gravada e lida sem perder as colunas.
    expect(snapshot!.task_categories).toEqual([{ task_id: 't1', category_id: 'cat1' }]);
  });

  it('regrava por cima, sem duplicar nem deixar resto do bundle anterior', async () => {
    await saveBundle(bundle({ projects: [projeto] }));
    await saveBundle(bundle({ projects: [{ ...projeto, name: 'Casa nova' }] }));
    const snapshot = await readSnapshot();
    expect(snapshot!.projects.map((p) => p.name)).toEqual(['Casa nova']);
  });

  it('descarta o cache de um formato que este build não entende', async () => {
    await saveBundle(bundle({ schema_version: 99 }));
    expect(await readSnapshot()).toBeNull();
  });
});

describe('metadados do cache offline', () => {
  const conflitoComValores = {
    entity: 'task',
    entityId: 't1',
    fields: ['title'],
    values: { title: { local: 'novo', server: 'antigo' } },
  };
  const recusa = { reason: '400: título inválido', at: ISO };

  afterEach(async () => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    await writeMeta('offline_conflicts', null);
    await writeMeta('offline_discards', null);
  });

  it('grava e lê valores do meta, preservando bundle e fila', async () => {
    await saveBundle(bundle({ projects: [projeto] }));
    await replaceStore('outbox', [
      { id: 'o1', entity: 'task', action: 'patch', entityId: 't1', payload: {} },
    ]);

    expect(await writeMeta('offline_conflicts', [conflitoComValores])).toBe(true);
    expect(await writeMeta('offline_discards', [recusa])).toBe(true);

    expect(await readMeta('offline_conflicts')).toEqual([conflitoComValores]);
    expect(await readMeta('offline_discards')).toEqual([recusa]);

    // Limpar um aviso (valor `null` apaga a chave) não mexe no outro, no
    // bundle nem na fila.
    expect(await writeMeta('offline_conflicts', null)).toBe(true);
    expect(await readMeta('offline_conflicts')).toBeNull();
    expect(await readMeta('offline_discards')).toEqual([recusa]);

    const snapshot = await readSnapshot();
    expect(snapshot).not.toBeNull();
    expect(snapshot!.serverTime).toBe(ISO);
    expect(snapshot!.projects.map((p) => p.id)).toEqual(['p1']);
    expect(await readStore('outbox')).toHaveLength(1);
  });

  it('falha do IndexedDB retorna vazio/false com aviso, sem lançar', async () => {
    vi.stubGlobal('indexedDB', undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    await expect(readMeta('offline_conflicts')).resolves.toBeNull();
    await expect(writeMeta('offline_conflicts', [conflitoComValores])).resolves.toBe(false);
    expect(warn).toHaveBeenCalled();
  });
});
