import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api';
import { store } from '../store.svelte';
import { clearCache } from './db';
import { loadQueue } from './outbox';
import { localReads, localWrites, setSnapshot } from './repo';
import { emptySnapshot } from './types';
import type { Task } from '../types';

/**
 * O `store` conversando com a camada offline, como no celular: `api` trocada
 * pelos leitores/escritores locais e nenhuma rede. Cobre a fiação que os
 * testes de módulo não veem — o store atualiza as listas com o que a escrita
 * local devolve.
 */

const ISO = '2026-01-01T00:00:00+00:00';

function task(over: Partial<Task> = {}): Task {
  return {
    id: 't1',
    project_id: 'p1',
    campaign_id: null,
    section_id: null,
    title: 'Regar',
    notes: '',
    completed: false,
    due_date: '2026-03-01',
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
    due_position: 1,
    done_position: 0,
    created_at: ISO,
    updated_at: ISO,
    ...over,
  };
}

beforeEach(async () => {
  // Sem WebSocket no node: o store pula a conexão em vez de tentar reconectar.
  vi.stubGlobal('WebSocket', undefined);
  await clearCache();
  setSnapshot({
    ...emptySnapshot(),
    projects: [
      {
        id: 'p1',
        name: 'Casa',
        description: '',
        color: '#4f8cff',
        position: 0,
        archived: false,
        is_journal: false,
        is_mesa: false,
        profile: 'me',
        show_catalogs: true,
        created_at: ISO,
        updated_at: ISO,
      },
    ],
    tasks: [task()],
    categories: [
      {
        id: 'cat1',
        project_id: 'p1',
        name: 'Casa',
        color: '#4f8cff',
        created_at: ISO,
        updated_at: ISO,
      },
    ],
  });
  // Mesma troca que o `installOffline()` faz no aparelho.
  Object.assign(api, localReads(), localWrites());
  await store.initialize();
});

describe('store sobre a camada offline', () => {
  it('abre com os cards do snapshot', () => {
    expect(store.projects.map((p) => p.id)).toEqual(['p1']);
    expect(store.calendarTasks.map((t) => t.id)).toEqual(['t1']);
  });

  it('concluir atualiza a tela e enfileira o patch', async () => {
    await store.toggleComplete(store.calendarTasks[0]);

    expect(store.calendarTasks[0].completed).toBe(true);
    const queue = await loadQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0].action).toBe('patch');
    expect(queue[0].payload).toEqual({ completed: true });
  });

  it('mover de dia calcula a posição como a tela espera', async () => {
    await store.moveTaskToDay('t1', '2026-03-09', null);

    expect(store.calendarTasks[0].due_date).toBe('2026-03-09');
    const queue = await loadQueue();
    expect(queue[0].payload).toMatchObject({ due_date: '2026-03-09' });
    // Primeiro card do dia novo: posição 1, igual ao `MAX+1` do servidor.
    expect(queue[0].payload['due_position']).toBe(1);
  });

  it('criar card devolve um card utilizável na hora', async () => {
    const created = await store.createTaskInProject('p1', {
      title: 'Novo',
      section_id: null,
      due_date: '2026-03-02',
    });

    expect(created).not.toBeNull();
    expect(store.calendarTasks.some((t) => t.id === created!.id)).toBe(true);

    const queue = await loadQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0].action).toBe('create');
    expect(queue[0].entityId).toBe(created!.id);
  });

  it('criar e concluir antes de sincronizar vira um create só', async () => {
    const created = await store.createTaskInProject('p1', {
      title: 'Novo',
      section_id: null,
    });
    await store.toggleComplete(store.calendarTasks.find((t) => t.id === created!.id)!);

    const queue = await loadQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0].action).toBe('create');
    expect(queue[0].payload['completed']).toBe(true);
  });
});

describe('checklist, categoria e planta offline', () => {
  it('item de checklist entra na tela e na fila', async () => {
    await store.addChecklistItem('t1', 'passo 1');

    expect(store.checklistItems.map((item) => item.content)).toEqual(['passo 1']);
    const queue = await loadQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0].entity).toBe('checklist');
    expect(queue[0].action).toBe('create');
    expect(queue[0].payload).toMatchObject({ task_id: 't1', content: 'passo 1' });
  });

  it('marcar e desmarcar categoria offline não envia nada', async () => {
    await store.toggleTaskCategory('t1', 'cat1');
    expect(store.hasCategory('t1', 'cat1')).toBe(true);
    expect((await loadQueue())[0].entity).toBe('task_category');

    await store.toggleTaskCategory('t1', 'cat1');
    expect(store.hasCategory('t1', 'cat1')).toBe(false);
    expect(await loadQueue()).toEqual([]);
  });

  it('planta criada offline aparece na lista', async () => {
    const planta = await store.createPlanta('Alface');

    expect(planta).toBeDefined();
    expect(store.plantas.map((entry) => entry.name)).toEqual(['Alface']);
    const queue = await loadQueue();
    expect(queue[0].entity).toBe('planta');
    expect(queue[0].entityId).toBe(planta!.id);
  });
});
