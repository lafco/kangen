import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearCache, readStore } from './db';
import { loadQueue } from './outbox';
import { getSnapshot, localWrites, setSnapshot } from './repo';
import { offlineStatus } from './status.svelte';
import { flush, pull, cancelRetry } from './sync';
import { emptySnapshot } from './types';
import type { SyncBundle } from './types';
import type { Task } from '../types';

/**
 * Motor de sincronização da fase 2, com a API inteira trocada por um `fetch`
 * de mentira: reenvio do create, fila que sobrevive à queda de rede, recusa do
 * servidor e rebase do bundle por cima da fila.
 */

const ISO = '2026-01-01T00:00:00+00:00';
const CLI = '';

/** Servidor de mentira: registra as chamadas e responde pelo roteador dado. */
function fakeFetch(router: (url: string, init: RequestInit) => Response): RequestInfo[] {
  const calls: { url: string; method: string; body?: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = String(input);
      calls.push({
        url,
        method: (init.method as string) ?? 'GET',
        body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
      });
      return router(url, init);
    }),
  );
  return calls as unknown as RequestInfo[];
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function serverTask(over: Partial<Task> = {}): Task {
  return {
    id: 'shared-id',
    project_id: 'p1',
    campaign_id: null,
    section_id: null,
    title: 'Regar',
    notes: '',
    completed: false,
    due_date: null,
    recurrence_freq: null,
    recurrence_interval: 1,
    parent_id: null,
    plant_id: null,
    plant_fase_id: null,
    plant_origin: 'cuidado',
    cultivo_item_id: null,
    monster_count: 0,
    encounter_summary: '',
    place_id: null,
    loot_gold: 0,
    loot_count: 0,
    position: 1,
    due_position: 0,
    done_position: 0,
    created_at: ISO,
    updated_at: ISO,
    ...over,
  };
}

function bundle(tasks: Task[]): SyncBundle {
  return {
    schema_version: 1,
    server_time: ISO,
    projects: [],
    sections: [],
    tasks,
    checklist_items: [],
    categories: [],
    task_categories: [],
    plantas: [],
    planta_fases: [],
    planta_cultivos: [],
  };
}

beforeEach(async () => {
  setSnapshot(emptySnapshot());
  offlineStatus.online = true;
  offlineStatus.pending = 0;
  offlineStatus.discarded = 0;
  offlineStatus.lastDiscard = null;
  offlineStatus.conflicts = [];
  await clearCache();
});

afterEach(() => {
  cancelRetry();
  vi.unstubAllGlobals();
});

describe('flush', () => {
  it('envia o create com o id do cliente e depois puxa o bundle', async () => {
    const calls = fakeFetch((url, init) => {
      if (url.endsWith('/sync/bundle')) return json(bundle([serverTaskT1]));
      if (init.method === 'POST' && url.endsWith('/projects/p1/tasks')) {
        const body = JSON.parse(String(init.body));
        return json(serverTask({ id: body.id, title: body.title, updated_at: ISO }), 201);
      }
      return json({ error: 'rota inesperada' }, 404);
    });

    const created = await localWrites().createTask!('p1', {
      title: 'Novo card',
      section_id: null,
      due_date: '2026-03-01',
    });
    expect(await loadQueue()).toHaveLength(1);

    await flush();

    // 1) POST com o mesmo id que a tela já está usando.
    const post = calls[0] as unknown as { url: string; method: string; body: Record<string, unknown> };
    expect(post.method).toBe('POST');
    expect(post.url).toBe('/api/v1/projects/p1/tasks');
    expect(post.body['id']).toBe(created.id);
    // 2) A fila esvaziou e o bundle veio atrás.
    expect(await loadQueue()).toEqual([]);
    expect(offlineStatus.pending).toBe(0);
    expect((calls as unknown as { url: string }[]).some((c) => c.url.endsWith('/sync/bundle'))).toBe(
      true,
    );
  });

  it('sem rede a alteração fica na fila e o motivo aparece', async () => {
    fakeFetch(() => {
      throw new TypeError('Failed to fetch');
    });

    setSnapshot({ ...emptySnapshot(), tasks: [serverTask()] });
    await localWrites().updateTask!('shared-id', { completed: true });

    await flush();

    const queue = await loadQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0].attempts).toBe(1);
    expect(queue[0].lastError).toContain('Failed to fetch');
    expect(offlineStatus.pending).toBe(1);
    expect(offlineStatus.online).toBe(false);
    // A alteração continua na tela: offline não desfaz o que o usuário fez.
    expect(getSnapshot().tasks[0].completed).toBe(true);
  });

  it('recusa do servidor descarta o item e tira o card otimista da tela', async () => {
    fakeFetch((url, init) => {
      if (init.method === 'POST') return json({ error: 'título é obrigatório' }, 400);
      return json(bundle([]));
    });

    const created = await localWrites().createTask!('p1', { title: 'x', section_id: null });
    expect(getSnapshot().tasks.map((t) => t.id)).toEqual([created.id]);

    await flush();

    expect(await loadQueue()).toEqual([]);
    expect(offlineStatus.discarded).toBe(1);
    expect(offlineStatus.lastDiscard).toBe('título é obrigatório');
    // O servidor não tem esse card: some da tela também.
    expect(getSnapshot().tasks).toEqual([]);
  });

  it('próximo item da fila não é travado por um item recusado', async () => {
    const sent: string[] = [];
    fakeFetch((url, init) => {
      if (init.method === 'POST' || init.method === 'PATCH') {
        sent.push(url);
        // O primeiro card é recusado, o segundo passa.
        if (sent.length === 1) return json({ error: 'inválido' }, 400);
        return json(serverTask({ id: 'segundo' }));
      }
      return json(bundle([]));
    });

    await localWrites().createTask!('p1', { title: 'um', section_id: null });
    await localWrites().createTask!('p1', { title: 'dois', section_id: null });

    await flush();

    expect(sent).toHaveLength(2);
    expect(await loadQueue()).toEqual([]);
  });
});

describe('pull', () => {
  it('avisa quando a fila sobrescreve uma edição do outro aparelho', async () => {
    fakeFetch((url) => {
      if (url.endsWith('/sync/bundle')) {
        return json(
          bundle([serverTask({ title: 'editado no desktop', updated_at: '2026-01-02T00:00:00+00:00' })]),
        );
      }
      return json({}, 204);
    });

    setSnapshot({ ...emptySnapshot(), tasks: [serverTask({ title: 'Regar' })] });
    await localWrites().updateTask!('shared-id', { title: 'editado no celular' });

    await pull();

    // O local venceu (last-write-wins)...
    expect(getSnapshot().tasks[0].title).toBe('editado no celular');
    // ...mas o conflito não passou em silêncio.
    expect(offlineStatus.conflicts).toHaveLength(1);
    expect(offlineStatus.conflicts[0]).toMatchObject({
      entity: 'task',
      entityId: 'shared-id',
      fields: ['title'],
    });
  });

  it('reaplica a fila por cima do bundle (a alteração offline não some)', async () => {
    fakeFetch((url) => {
      if (url.endsWith('/sync/bundle')) return json(bundle([serverTask({ title: 'do servidor' })]));
      return json({}, 204);
    });

    setSnapshot({ ...emptySnapshot(), tasks: [serverTask({ title: 'do servidor' })] });
    await localWrites().updateTask!('shared-id', { completed: true });

    await pull();

    const task = getSnapshot().tasks[0];
    expect(task.title).toBe('do servidor');
    expect(task.completed).toBe(true);
  });

  it('LWW por campo: mudança do servidor em outro campo não vira conflito', async () => {
    fakeFetch((url) => {
      if (url.endsWith('/sync/bundle')) {
        return json(
          bundle([
            serverTask({
              id: 'lww-id',
              title: 'outro aparelho renomeou',
              updated_at: '2026-01-02T00:00:00+00:00',
            }),
          ]),
        );
      }
      return json({}, 204);
    });

    setSnapshot({
      ...emptySnapshot(),
      tasks: [serverTask({ id: 'lww-id', title: 'Regar', completed: false })],
    });
    await localWrites().updateTask!('lww-id', { completed: true });

    await pull();

    expect(offlineStatus.conflicts).toEqual([]);
    const task = getSnapshot().tasks.find((entry) => entry.id === 'lww-id')!;
    expect(task.title).toBe('outro aparelho renomeou');
    expect(task.completed).toBe(true);
  });

  it('pull sem rede mantém fila e pending, e marca offline com lastError', async () => {
    let fail = true;
    fakeFetch((url) => {
      if (url.endsWith('/sync/bundle')) {
        if (fail) throw new TypeError('Failed to fetch');
        return json(bundle([serverTask()]));
      }
      return json({}, 204);
    });

    setSnapshot({ ...emptySnapshot(), tasks: [serverTask()] });
    await localWrites().updateTask!('shared-id', { completed: true });
    expect(offlineStatus.pending).toBe(1);

    await pull();

    expect(offlineStatus.online).toBe(false);
    expect(offlineStatus.lastError).toContain('Failed to fetch');
    expect(offlineStatus.pending).toBe(1);
    expect(await loadQueue()).toHaveLength(1);
    expect(offlineStatus.discarded).toBe(0);

    fail = false;
    await pull();

    expect(offlineStatus.online).toBe(true);
    expect(offlineStatus.lastError).toBeNull();
    expect(offlineStatus.pending).toBe(1);
  });
});

describe('retry não registra recusa', () => {
  it.each([
    ['rede', () => { throw new TypeError('Failed to fetch'); }],
    ['500', () => json({ error: 'falhou' }, 500)],
    ['408', () => json({ error: 'timeout' }, 408)],
    ['429', () => json({ error: 'muitas tentativas' }, 429)],
  ] as const)('%s mantém o item na fila sem chamar discardNote', async (_label, respond) => {
    fakeFetch((url) => {
      if (url.endsWith('/sync/bundle')) return json(bundle([]));
      return respond();
    });

    setSnapshot({ ...emptySnapshot(), tasks: [serverTask()] });
    await localWrites().updateTask!('shared-id', { completed: true });

    await flush();

    const queue = await loadQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0].attempts).toBe(1);
    expect(offlineStatus.pending).toBe(1);
    expect(offlineStatus.online).toBe(false);
    expect(offlineStatus.lastError).not.toBeNull();
    expect(offlineStatus.discarded).toBe(0);
    expect(offlineStatus.lastDiscard).toBeNull();
    const meta = await readStore<{ key: string; value: unknown }>('meta');
    expect(meta.some((record) => record.key === 'offline_discards')).toBe(false);
  });
});

describe('diagnóstico persistente entre boots', () => {
  it('loadCache hidrata conflitos e recusas mesmo sem cache nem fila', async () => {
    const first = await freshOffline();
    await first.noteConflicts([
      {
        entity: 'task',
        entityId: 'persist-id',
        fields: ['title'],
        values: { title: { local: 'Nosso', server: 'Deles' } },
      },
    ]);
    await first.discardNote('título é obrigatório');

    const boot = await freshOffline();
    const loaded = await boot.loadCache();

    expect(loaded).toBe(false);
    expect(boot.offlineStatus.conflicts).toEqual([
      {
        entity: 'task',
        entityId: 'persist-id',
        fields: ['title'],
        values: { title: { local: 'Nosso', server: 'Deles' } },
      },
    ]);
    expect(boot.offlineStatus.discarded).toBe(1);
    expect(boot.offlineStatus.lastDiscard).toBe('título é obrigatório');
  });

  it('installOffline aguarda a hidratação antes de retornar', async () => {
    const first = await freshOffline();
    await first.noteConflicts([{ entity: 'task', entityId: 'boot-id', fields: ['title'] }]);
    await first.discardNote('recusada no boot');

    vi.resetModules();
    vi.stubGlobal('navigator', { storage: { persist: async () => true } });
    const status = await import('./status.svelte');
    const index = await import('./index');

    await index.installOffline();

    expect(status.offlineStatus.conflicts).toHaveLength(1);
    expect(status.offlineStatus.discarded).toBe(1);
    expect(status.offlineStatus.lastDiscard).toBe('recusada no boot');
  });

  it('falha do IndexedDB não impede o boot nem a hidratação', async () => {
    vi.stubGlobal('indexedDB', {
      open() {
        throw new Error('IndexedDB bloqueado');
      },
    });

    const boot = await freshOffline();
    await expect(boot.loadCache()).resolves.toBe(false);
    expect(boot.offlineStatus.conflicts).toEqual([]);
    expect(boot.offlineStatus.discarded).toBe(0);
    expect(boot.offlineStatus.lastDiscard).toBeNull();
  });

  it('reload com conflito pendente mantém o aviso e pulls iguais não duplicam', async () => {
    const serverTitle = 'editado no desktop';
    fakeFetch((url) => {
      if (url.endsWith('/sync/bundle')) {
        return json(
          bundle([
            serverTask({
              title: serverTitle,
              updated_at: '2026-01-02T00:00:00+00:00',
            }),
          ]),
        );
      }
      return json({}, 204);
    });

    const first = await freshOffline();
    first.setSnapshot({ ...emptySnapshot(), tasks: [serverTask({ title: 'Regar' })] });
    await first.localWrites().updateTask!('shared-id', { title: 'editado no celular' });
    await first.pull();
    await first.pull();
    expect(first.offlineStatus.conflicts).toHaveLength(1);
    expect(first.offlineStatus.conflicts[0]).toMatchObject({
      entity: 'task',
      entityId: 'shared-id',
      fields: ['title'],
      values: { title: { local: 'editado no celular', server: serverTitle } },
    });

    const boot = await freshOffline();
    await boot.loadCache();
    expect(boot.offlineStatus.conflicts).toHaveLength(1);

    await boot.pull();
    await boot.pull();
    expect(boot.offlineStatus.conflicts).toHaveLength(1);
  });

  it('reload com recusa pendente mantém a contagem e o último motivo', async () => {
    fakeFetch((url, init) => {
      if (init.method === 'POST') return json({ error: 'inválido' }, 400);
      return json(bundle([]));
    });

    const first = await freshOffline();
    await first.localWrites().createTask!('p1', { title: 'um', section_id: null });
    await first.localWrites().createTask!('p1', { title: 'dois', section_id: null });
    await first.flush();
    // O pull disparado ao esvaziar a fila termina em segundo plano.
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(first.offlineStatus.discarded).toBe(2);
    expect(first.offlineStatus.lastDiscard).toBe('inválido');

    const boot = await freshOffline();
    await boot.loadCache();

    expect(boot.offlineStatus.discarded).toBe(2);
    expect(boot.offlineStatus.lastDiscard).toBe('inválido');
  });

  it('404 remove o otimista e registra a recusa', async () => {
    fakeFetch((url, init) => {
      if (init.method === 'PATCH') return json({ error: 'sumiu' }, 404);
      return json(bundle([]));
    });

    const first = await freshOffline();
    first.setSnapshot({ ...emptySnapshot(), tasks: [serverTask({ id: 'some-id' })] });
    await first.localWrites().updateTask!('some-id', { completed: true });

    await first.flush();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(first.getSnapshot().tasks).toEqual([]);
    expect(first.offlineStatus.discarded).toBe(1);
    expect(first.offlineStatus.lastDiscard).toBe('sumiu');
  });

  it('limpeza + reload sem novo evento não restaura avisos', async () => {
    const first = await freshOffline();
    await first.noteConflicts([{ entity: 'task', entityId: 'clear-id', fields: ['title'] }]);
    await first.discardNote('vai sumir');
    await first.clearConflicts();
    await first.clearDiscards();

    expect(first.offlineStatus.conflicts).toEqual([]);
    expect(first.offlineStatus.discarded).toBe(0);

    const boot = await freshOffline();
    await boot.loadCache();

    expect(boot.offlineStatus.conflicts).toEqual([]);
    expect(boot.offlineStatus.discarded).toBe(0);
    expect(boot.offlineStatus.lastDiscard).toBeNull();
  });
});

/** Módulos zerados, como num novo boot da PWA. */
async function freshOffline() {
  vi.resetModules();
  const db = await import('./db');
  const outbox = await import('./outbox');
  const repo = await import('./repo');
  const status = await import('./status.svelte');
  const sync = await import('./sync');
  return { ...db, ...outbox, ...repo, ...status, ...sync };
}

const serverTaskT1 = serverTask({ id: 't1', title: 'Novo card', due_date: '2026-03-01' });
