import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { readSnapshot, saveBundle } from './db';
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
