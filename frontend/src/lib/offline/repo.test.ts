import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { clearCache } from './db';
import { loadQueue } from './outbox';
import { localReads, localWrites, setSnapshot } from './repo';
import { emptySnapshot } from './types';
import type { Snapshot } from './types';
import type { ChecklistItem, Planta, Task } from '../types';

/**
 * Camada local da Agenda offline: leituras (fase 1) e escritas otimistas com
 * fila de saída (fase 2). As leituras têm de bater com a ordem do servidor e as
 * escritas têm de sobreviver a um reload (snapshot + outbox no IndexedDB).
 */

const ISO = '2026-01-01T00:00:00+00:00';

function task(over: Partial<Task> & { id: string }): Task {
  return {
    project_id: 'p1',
    campaign_id: null,
    section_id: null,
    title: 'card',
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
    position: 0,
    monster_count: 0,
    encounter_summary: '',
    place_id: null,
    loot_gold: 0,
    loot_count: 0,
    due_position: 0,
    done_position: 0,
    created_at: ISO,
    updated_at: ISO,
    ...over,
  } as Task;
}

function checklist(over: Partial<ChecklistItem> & { id: string; task_id: string }): ChecklistItem {
  return {
    content: 'item',
    done: false,
    position: 0,
    created_at: ISO,
    updated_at: ISO,
    ...over,
  } as ChecklistItem;
}

function snapshotWith(over: Partial<Snapshot>): Snapshot {
  return { ...emptySnapshot(), ...over };
}

function planta(over: Partial<Planta> & { id: string }): Planta {
  return {
    name: 'planta',
    start_date: null,
    current_fase_id: null,
    has_cultivo: false,
    archived: false,
    position: 0,
    created_at: ISO,
    updated_at: ISO,
    ...over,
  };
}

beforeEach(async () => {
  setSnapshot(emptySnapshot());
  await clearCache();
});

describe('listTasks', () => {
  it('põe cards sem seção primeiro, como o NULLS FIRST do servidor', async () => {
    setSnapshot(
      snapshotWith({
        sections: [
          { id: 's1', project_id: 'p1', name: 'Fazendo', position: 0, created_at: ISO, updated_at: ISO },
        ],
        tasks: [
          task({ id: 'com-secao', section_id: 's1', position: 0 }),
          task({ id: 'inbox', section_id: null, position: 5 }),
        ],
      }),
    );
    const tasks = await localReads().listTasks!('p1');
    expect(tasks.map((t) => t.id)).toEqual(['inbox', 'com-secao']);
  });

  it('ordena por posição dentro da seção', async () => {
    setSnapshot(
      snapshotWith({
        sections: [
          { id: 's1', project_id: 'p1', name: 'A', position: 0, created_at: ISO, updated_at: ISO },
        ],
        tasks: [
          task({ id: 'b', section_id: 's1', position: 2 }),
          task({ id: 'a', section_id: 's1', position: 1 }),
        ],
      }),
    );
    const tasks = await localReads().listTasks!('p1');
    expect(tasks.map((t) => t.id)).toEqual(['a', 'b']);
  });

  it('aplica os filtros de busca e conclusão da query string', async () => {
    setSnapshot(
      snapshotWith({
        tasks: [
          task({ id: 'aberto', title: 'Regar as plantas' }),
          task({ id: 'feito', title: 'Comprar terra', completed: true }),
          task({ id: 'nota', title: 'Outra', notes: 'regar a samambaia' }),
        ],
      }),
    );
    const reads = localReads();
    expect((await reads.listTasks!('p1', '?completed=true')).map((t) => t.id)).toEqual(['feito']);
    expect((await reads.listTasks!('p1', '?q=regar')).map((t) => t.id)).toEqual([
      'aberto',
      'nota',
    ]);
    expect((await reads.listTasks!('p1', '?q=regar&completed=false')).map((t) => t.id)).toEqual([
      'aberto',
      'nota',
    ]);
  });
});

describe('listAllTasks', () => {
  it('ordena por vencimento, nulos por último', async () => {
    setSnapshot(
      snapshotWith({
        tasks: [
          task({ id: 'sem-data' }),
          task({ id: 'dezembro', due_date: '2026-12-01' }),
          task({ id: 'janeiro', due_date: '2026-01-01' }),
        ],
      }),
    );
    const tasks = await localReads().listAllTasks!();
    expect(tasks.map((t) => t.id)).toEqual(['janeiro', 'dezembro', 'sem-data']);
  });
});

describe('checklist', () => {
  it('filtra o checklist do projeto pelos cards dele', async () => {
    setSnapshot(
      snapshotWith({
        tasks: [
          task({ id: 'a', project_id: 'p1' }),
          task({ id: 'b', project_id: 'p2' }),
        ],
        checklist: [checklist({ id: 'c1', task_id: 'a' }), checklist({ id: 'c2', task_id: 'b' })],
      }),
    );
    const reads = localReads();
    expect((await reads.listProjectChecklist!('p1')).map((c) => c.id)).toEqual(['c1']);
    expect((await reads.listAllChecklist!()).map((c) => c.id)).toEqual(['c1', 'c2']);
  });
});

describe('listPlantas', () => {
  it('arquivadas por último, na ordem da linha do tempo', async () => {
    setSnapshot(
      snapshotWith({
        plantas: [
          planta({ id: 'velha', name: 'Velha', archived: true }),
          planta({ id: 'b', name: 'B', position: 2 }),
          planta({ id: 'a', name: 'A', position: 1 }),
        ],
      }),
    );
    const plantas = await localReads().listPlantas!();
    expect(plantas.map((p) => p.id)).toEqual(['a', 'b', 'velha']);
  });
});

describe('escrita', () => {
  it('não é interceptada na fase 1 (só leitura é local)', () => {
    const reads = localReads() as Record<string, unknown>;
    for (const write of ['createTask', 'updateTask', 'deleteTask', 'createPlanta']) {
      expect(reads[write]).toBeUndefined();
    }
  });
});

describe('escrita otimista', () => {
  it('cria o card na hora e enfileira um create com o id do cliente', async () => {
    setSnapshot(snapshotWith({ projects: [] }));

    const created = await localWrites().createTask!('p1', {
      title: 'Novo card',
      section_id: null,
      due_date: '2026-03-01',
    });

    expect(created.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    // A tela já enxerga o card...
    expect((await localReads().listAllTasks!()).map((t) => t.id)).toEqual([created.id]);

    // ...e a fila guarda o create com o mesmo id, para o servidor aceitar o
    // reenvio sem duplicar.
    const queue = await loadQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0].action).toBe('create');
    expect(queue[0].entityId).toBe(created.id);
    expect(queue[0].payload).toMatchObject({
      project_id: 'p1',
      title: 'Novo card',
      due_date: '2026-03-01',
      due_position: 1,
    });
  });

  it('concluir offline muda o card e enfileira um patch', async () => {
    setSnapshot(snapshotWith({ tasks: [task({ id: 't1', title: 'Regar' })] }));

    const updated = await localWrites().updateTask!('t1', { completed: true });

    expect(updated.completed).toBe(true);
    expect((await localReads().listAllTasks!())[0].completed).toBe(true);

    const queue = await loadQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0].action).toBe('patch');
    expect(queue[0].payload).toEqual({ completed: true });
    expect(queue[0].baseUpdatedAt).toBe(ISO);
  });

  it('concluir e reabrir antes de sincronizar vira um patch só', async () => {
    setSnapshot(snapshotWith({ tasks: [task({ id: 't1' })] }));
    const writes = localWrites();

    await writes.updateTask!('t1', { completed: true });
    await writes.updateTask!('t1', { completed: false });

    const queue = await loadQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0].payload).toEqual({ completed: false });
  });

  it('criar e mover o card antes de sincronizar vira um create com o dia final', async () => {
    setSnapshot(snapshotWith({}));
    const writes = localWrites();

    const created = await writes.createTask!('p1', { title: 'Novo', section_id: null });
    await writes.updateTask!(created.id, { due_date: '2026-03-05', due_position: 1 });

    const queue = await loadQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0].action).toBe('create');
    expect(queue[0].payload).toMatchObject({ due_date: '2026-03-05', due_position: 1 });
  });
});

describe('escrita offline do resto do mobile', () => {
  it('apagar card enfileira o delete e leva os filhos junto', async () => {
    setSnapshot(
      snapshotWith({
        tasks: [
          task({ id: 'pai' }),
          task({ id: 'filho', parent_id: 'pai' }),
          task({ id: 'outro' }),
        ],
      }),
    );

    await localWrites().deleteTask!('pai');

    expect((await localReads().listAllTasks!()).map((t) => t.id)).toEqual(['outro']);
    const queue = await loadQueue();
    expect(queue).toEqual([expect.objectContaining({ entity: 'task', action: 'delete', entityId: 'pai' })]);
  });

  it('item de checklist criado offline vai para o fim da lista do card', async () => {
    setSnapshot(
      snapshotWith({
        tasks: [task({ id: 't1' })],
        checklist: [checklist({ id: 'c1', task_id: 't1', position: 1 })],
      }),
    );

    const created = await localWrites().createChecklistItem!('t1', { content: 'passo 2' });

    expect(created).toMatchObject({ task_id: 't1', content: 'passo 2', done: false, position: 2 });
    const queue = await loadQueue();
    expect(queue[0]).toMatchObject({ entity: 'checklist', action: 'create', entityId: created.id });
  });

  it('apagar planta enfileira e leva os cards dela', async () => {
    setSnapshot(
      snapshotWith({
        plantas: [planta({ id: 'pl1', name: 'Alface' })],
        tasks: [
          task({ id: 't1', plant_id: 'pl1' }),
          task({ id: 't2' }),
        ],
      }),
    );

    await localWrites().deletePlanta!('pl1');

    expect(await localReads().listPlantas!()).toEqual([]);
    expect((await localReads().listAllTasks!()).map((t) => t.id)).toEqual(['t2']);
    expect((await loadQueue())[0]).toMatchObject({ entity: 'planta', action: 'delete' });
  });
});
