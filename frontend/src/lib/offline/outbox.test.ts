import { describe, expect, it } from 'vitest';
import { ApiError } from '../api';
import {
  applyOp,
  applyPending,
  classifyFailure,
  coalesce,
  detectConflicts,
  orderForReplay,
  taskFromCreate,
} from './outbox';
import type { OutboxItem } from './outbox';
import type { Task } from '../types';
import { emptySnapshot } from './types';

/**
 * Fila de saída: coalescência, ordem e classificação de falha.
 * Tudo puro — sem DOM, sem IndexedDB, sem rede.
 */

let clock = 1_000;

function item(over: Partial<OutboxItem> & { entityId: string }): OutboxItem {
  clock += 1;
  return {
    id: `q${clock}`,
    entity: 'task',
    action: 'patch',
    payload: {},
    baseUpdatedAt: null,
    baseValues: null,
    createdAt: clock,
    attempts: 0,
    lastError: null,
    ...over,
  };
}

describe('coalesce', () => {
  it('junta create + patch num create com o estado final', () => {
    const queue = coalesce([
      item({ entityId: 't1', action: 'create', payload: { title: 'Card' } }),
      item({ entityId: 't1', action: 'patch', payload: { due_date: '2026-03-01' } }),
      item({ entityId: 't1', action: 'patch', payload: { completed: true } }),
    ]);

    expect(queue).toHaveLength(1);
    expect(queue[0].action).toBe('create');
    expect(queue[0].payload).toEqual({ title: 'Card', due_date: '2026-03-01', completed: true });
  });

  it('junta patches do mesmo card, último valor vence', () => {
    const queue = coalesce([
      item({ entityId: 't1', payload: { completed: true } }),
      item({ entityId: 't1', payload: { completed: false, due_date: null } }),
    ]);

    expect(queue).toHaveLength(1);
    expect(queue[0].action).toBe('patch');
    expect(queue[0].payload).toEqual({ completed: false, due_date: null });
  });

  it('não mistura cards diferentes', () => {
    const queue = coalesce([
      item({ entityId: 't1', payload: { completed: true } }),
      item({ entityId: 't2', payload: { completed: true } }),
    ]);
    expect(queue.map((entry) => entry.entityId)).toEqual(['t1', 't2']);
  });

  it('criar e apagar offline não gera envio nenhum', () => {
    const queue = coalesce([
      item({ entityId: 't1', action: 'create', payload: { title: 'Card' } }),
      item({ entityId: 't1', action: 'delete' }),
    ]);
    expect(queue).toEqual([]);
  });

  it('apagar um card que veio do servidor deixa só o delete', () => {
    const queue = coalesce([
      item({ entityId: 't1', payload: { completed: true } }),
      item({ entityId: 't1', action: 'delete' }),
      item({ entityId: 't1', action: 'patch', payload: { title: 'depois' } }),
    ]);

    expect(queue).toHaveLength(1);
    expect(queue[0].action).toBe('delete');
    expect(queue[0].payload).toEqual({});
  });
});

describe('coalesce de vínculo com categoria', () => {
  it('vincular e desvincular offline não envia nada', () => {
    const queue = coalesce([
      item({ entity: 'task_category', entityId: 't1:cat1', action: 'create', payload: { task_id: 't1', category_id: 'cat1' } }),
      item({ entity: 'task_category', entityId: 't1:cat1', action: 'delete', payload: { task_id: 't1', category_id: 'cat1' } }),
    ]);
    expect(queue).toEqual([]);
  });

  it('desvincular e vincular de novo fica com o vínculo', () => {
    const queue = coalesce([
      item({ entity: 'task_category', entityId: 't1:cat1', action: 'delete', payload: { task_id: 't1', category_id: 'cat1' } }),
      item({ entity: 'task_category', entityId: 't1:cat1', action: 'create', payload: { task_id: 't1', category_id: 'cat1' } }),
    ]);
    expect(queue).toHaveLength(1);
    expect(queue[0].action).toBe('create');
  });
});

describe('coalesce da base de conflito', () => {
  it('guarda a base da primeira edição de cada campo', () => {
    const queue = coalesce([
      item({ entityId: 't1', payload: { completed: true }, baseValues: { completed: false } }),
      item({ entityId: 't1', payload: { title: 'Novo' }, baseValues: { title: 'Regar' } }),
      // Mesmo campo editado de novo: a base continua sendo a da primeira vez.
      item({ entityId: 't1', payload: { title: 'Novo 2' }, baseValues: { title: 'Novo' } }),
    ]);

    expect(queue).toHaveLength(1);
    expect(queue[0].payload).toEqual({ completed: true, title: 'Novo 2' });
    expect(queue[0].baseValues).toEqual({ completed: false, title: 'Regar' });
  });
});

describe('orderForReplay', () => {
  it('põe o card pai antes do filho', () => {
    const filho = item({ entityId: 'filho', action: 'create', payload: { parent_id: 'pai' } });
    const pai = item({ entityId: 'pai', action: 'create', payload: {} });

    // O filho foi criado antes do pai na fila de propósito.
    expect(orderForReplay([filho, pai]).map((entry) => entry.entityId)).toEqual(['pai', 'filho']);
  });

  it('respeita dois níveis de pai', () => {
    const neto = item({ entityId: 'neto', action: 'create', payload: { parent_id: 'filho' } });
    const filho = item({ entityId: 'filho', action: 'create', payload: { parent_id: 'pai' } });
    const pai = item({ entityId: 'pai', action: 'create', payload: {} });

    expect(orderForReplay([neto, filho, pai]).map((entry) => entry.entityId)).toEqual([
      'pai',
      'filho',
      'neto',
    ]);
  });

  it('planta → card → checklist → categoria', () => {
    const categoria = item({ entity: 'task_category', entityId: 't1:cat1', action: 'create', payload: { task_id: 't1', category_id: 'cat1' } });
    const checklist = item({ entity: 'checklist', entityId: 'c1', action: 'create', payload: { task_id: 't1' } });
    const card = item({ entity: 'task', entityId: 't1', action: 'create', payload: {} });
    const planta = item({ entity: 'planta', entityId: 'pl1', action: 'create', payload: {} });

    expect(orderForReplay([categoria, checklist, card, planta]).map((entry) => entry.entity)).toEqual([
      'planta',
      'task',
      'checklist',
      'task_category',
    ]);
  });

  it('criações antes dos patches', () => {
    const patch = item({ entityId: 'velho', payload: { completed: true } });
    const create = item({ entityId: 'novo', action: 'create', payload: {} });

    expect(orderForReplay([patch, create]).map((entry) => entry.action)).toEqual([
      'create',
      'patch',
    ]);
  });
});

describe('classifyFailure', () => {
  it('recusa do servidor não se repete', () => {
    expect(classifyFailure(new ApiError('título é obrigatório', 400))).toBe('discard');
    expect(classifyFailure(new ApiError('id já usado por outro card', 409))).toBe('discard');
    expect(classifyFailure(new ApiError('não encontrado', 404))).toBe('discard');
  });

  it('5xx, 408 e 429 valem nova tentativa', () => {
    expect(classifyFailure(new ApiError('erro interno', 500))).toBe('retry');
    expect(classifyFailure(new ApiError('tarde demais', 408))).toBe('retry');
    expect(classifyFailure(new ApiError('calma', 429))).toBe('retry');
  });

  it('queda de rede (sem status) tenta de novo', () => {
    expect(classifyFailure(new TypeError('Failed to fetch'))).toBe('retry');
    expect(classifyFailure(new Error('Tempo esgotado ao falar com o servidor'))).toBe('retry');
  });
});

describe('aplicar no snapshot', () => {
  const created = item({
    entityId: 't1',
    action: 'create',
    payload: { project_id: 'p1', title: 'Novo', due_date: '2026-03-01' },
  });

  it('create entra na Agenda com os campos ausentes nos padrões do servidor', () => {
    const snapshot = emptySnapshot();
    applyOp(snapshot, created);

    expect(snapshot.tasks).toHaveLength(1);
    const task = snapshot.tasks[0];
    expect(task.id).toBe('t1');
    expect(task.project_id).toBe('p1');
    expect(task.title).toBe('Novo');
    expect(task.completed).toBe(false);
    expect(task.notes).toBe('');
    expect(task.recurrence_interval).toBe(1);
    expect(task.plant_origin).toBe('cuidado');
  });

  it('patch troca só os campos enviados', () => {
    const snapshot = emptySnapshot();
    snapshot.tasks.push(taskFromCreate('t1', created.payload));
    applyOp(snapshot, item({ entityId: 't1', payload: { completed: true } }));

    expect(snapshot.tasks[0].completed).toBe(true);
    expect(snapshot.tasks[0].title).toBe('Novo');
    expect(snapshot.tasks[0].due_date).toBe('2026-03-01');
  });

  it('delete tira o card do snapshot', () => {
    const snapshot = emptySnapshot();
    snapshot.tasks.push(taskFromCreate('t1', created.payload));
    applyOp(snapshot, item({ entityId: 't1', action: 'delete' }));
    expect(snapshot.tasks).toEqual([]);
  });

  it('applyPending aplica na ordem de envio (create antes do patch)', () => {
    const snapshot = emptySnapshot();
    applyPending(snapshot, [
      item({ entityId: 't1', payload: { completed: true } }),
      item({ entityId: 't1', action: 'create', payload: { project_id: 'p1', title: 'Novo' } }),
    ]);

    expect(snapshot.tasks).toHaveLength(1);
    expect(snapshot.tasks[0].completed).toBe(true);
  });

  it('aplicar duas vezes dá o mesmo resultado (rebase sobre bundle novo)', () => {
    const snapshot = emptySnapshot();
    const queue = [
      item({ entityId: 't1', action: 'create', payload: { project_id: 'p1', title: 'Novo' } }),
      item({ entityId: 't1', payload: { completed: true } }),
    ];
    applyPending(snapshot, queue);
    const first = { ...snapshot.tasks[0] };
    applyPending(snapshot, queue);

    expect(snapshot.tasks).toHaveLength(1);
    expect(snapshot.tasks[0].completed).toBe(first.completed);
    expect(snapshot.tasks[0].title).toBe(first.title);
  });
});

describe('aplicar checklist, categoria e planta', () => {
  it('item de checklist entra, é marcado e sai', () => {
    const snapshot = emptySnapshot();
    applyOp(snapshot, item({
      entity: 'checklist',
      entityId: 'c1',
      action: 'create',
      payload: { task_id: 't1', content: 'passo' },
    }));
    expect(snapshot.checklist).toHaveLength(1);
    expect(snapshot.checklist[0]).toMatchObject({ task_id: 't1', content: 'passo', done: false });

    applyOp(snapshot, item({ entity: 'checklist', entityId: 'c1', payload: { done: true } }));
    expect(snapshot.checklist[0].done).toBe(true);

    applyOp(snapshot, item({ entity: 'checklist', entityId: 'c1', action: 'delete' }));
    expect(snapshot.checklist).toEqual([]);
  });

  it('vínculo entra uma vez só, mesmo aplicando duas vezes', () => {
    const snapshot = emptySnapshot();
    const attach = item({
      entity: 'task_category',
      entityId: 't1:cat1',
      action: 'create',
      payload: { task_id: 't1', category_id: 'cat1' },
    });
    applyOp(snapshot, attach);
    applyOp(snapshot, attach);
    expect(snapshot.task_categories).toEqual([{ task_id: 't1', category_id: 'cat1' }]);
  });

  it('apagar um card leva filhos, checklist e vínculos (cascade)', () => {
    const snapshot = emptySnapshot();
    snapshot.tasks = [
      taskFromCreate('pai', { project_id: 'p1', title: 'Pai' }),
      taskFromCreate('filho', { project_id: 'p1', title: 'Filho', parent_id: 'pai' }),
      taskFromCreate('neto', { project_id: 'p1', title: 'Neto', parent_id: 'filho' }),
      taskFromCreate('outro', { project_id: 'p1', title: 'Outro' }),
    ];
    snapshot.checklist = [
      { id: 'c1', task_id: 'neto', content: 'x', done: false, position: 0, created_at: 'iso', updated_at: 'iso' },
      { id: 'c2', task_id: 'outro', content: 'y', done: false, position: 0, created_at: 'iso', updated_at: 'iso' },
    ];
    snapshot.task_categories = [
      { task_id: 'filho', category_id: 'cat1' },
      { task_id: 'outro', category_id: 'cat1' },
    ];

    applyOp(snapshot, item({ entityId: 'pai', action: 'delete' }));

    expect(snapshot.tasks.map((entry) => entry.id)).toEqual(['outro']);
    expect(snapshot.checklist.map((entry) => entry.id)).toEqual(['c2']);
    expect(snapshot.task_categories).toEqual([{ task_id: 'outro', category_id: 'cat1' }]);
  });

  it('apagar uma planta leva os cards, fases e cultivos dela', () => {
    const snapshot = emptySnapshot();
    snapshot.plantas = [
      { id: 'pl1', name: 'Alface', start_date: null, current_fase_id: null, has_cultivo: false, archived: false, position: 0, created_at: 'iso', updated_at: 'iso' },
      { id: 'pl2', name: 'Tomate', start_date: null, current_fase_id: null, has_cultivo: false, archived: false, position: 1, created_at: 'iso', updated_at: 'iso' },
    ];
    snapshot.tasks = [
      taskFromCreate('t1', { project_id: 'p1', title: 'Regar', plant_id: 'pl1' }),
      taskFromCreate('t2', { project_id: 'p1', title: 'Regar', plant_id: 'pl2' }),
      taskFromCreate('t3', { project_id: 'p1', title: 'Solto' }),
    ];

    applyOp(snapshot, item({ entity: 'planta', entityId: 'pl1', action: 'delete' }));

    expect(snapshot.plantas.map((entry) => entry.id)).toEqual(['pl2']);
    expect(snapshot.tasks.map((entry) => entry.id)).toEqual(['t2', 't3']);
  });

  it('planta criada offline já aparece na lista', () => {
    const snapshot = emptySnapshot();
    applyOp(snapshot, item({
      entity: 'planta',
      entityId: 'pl1',
      action: 'create',
      payload: { name: 'Alface', position: 1 },
    }));
    expect(snapshot.plantas[0]).toMatchObject({ id: 'pl1', name: 'Alface', archived: false });
  });
});

describe('detectConflicts (last-write-wins avisado)', () => {
  const base = '2026-01-01T00:00:00+00:00';
  const novoServidor = '2026-01-02T00:00:00+00:00';

  function snapshotDoServidor(over: Partial<Task> = {}) {
    const snapshot = emptySnapshot();
    snapshot.tasks = [taskFromCreate('t1', { project_id: 'p1', title: 'Regar' })];
    snapshot.tasks[0].updated_at = base;
    Object.assign(snapshot.tasks[0], over);
    return snapshot;
  }

  it('servidor intocado desde a base: nada a avisar', () => {
    const fila = [
      item({
        entityId: 't1',
        payload: { title: 'Regar as plantas' },
        baseUpdatedAt: base,
        baseValues: { title: 'Regar' },
      }),
    ];
    expect(detectConflicts(snapshotDoServidor(), fila)).toEqual([]);
  });

  it('mesmo campo com valor diferente virou conflito', () => {
    const fila = [
      item({
        entityId: 't1',
        payload: { title: 'Regar as plantas' },
        baseUpdatedAt: base,
        baseValues: { title: 'Regar' },
      }),
    ];
    const servidor = snapshotDoServidor({ title: 'Regado', updated_at: novoServidor });
    expect(detectConflicts(servidor, fila)).toEqual([
      {
        entity: 'task',
        entityId: 't1',
        fields: ['title'],
        values: { title: { local: 'Regar as plantas', server: 'Regado' } },
      },
    ]);
  });

  it('guarda os valores local/servidor só dos campos em conflito', () => {
    const fila = [
      item({
        entityId: 't1',
        payload: { title: 'Nosso título', due_date: '2026-03-01', notes: 'nota local' },
        baseUpdatedAt: base,
        baseValues: { title: 'Regar', due_date: null, notes: '' },
      }),
    ];
    const servidor = snapshotDoServidor({
      title: 'Título do desktop',
      due_date: '2026-03-02',
      notes: '',
      updated_at: novoServidor,
    });
    expect(detectConflicts(servidor, fila)).toEqual([
      {
        entity: 'task',
        entityId: 't1',
        fields: ['title', 'due_date'],
        values: {
          title: { local: 'Nosso título', server: 'Título do desktop' },
          due_date: { local: '2026-03-01', server: '2026-03-02' },
        },
      },
    ]);
  });

  it('desktop e celular escreveram o mesmo valor: não é conflito', () => {
    const fila = [
      item({
        entityId: 't1',
        payload: { completed: true },
        baseUpdatedAt: base,
        baseValues: { completed: false },
      }),
    ];
    const servidor = snapshotDoServidor({ completed: true, updated_at: novoServidor });
    expect(detectConflicts(servidor, fila)).toEqual([]);
  });

  it('campo diferente do nosso não é conflito', () => {
    const fila = [
      item({
        entityId: 't1',
        payload: { completed: true },
        baseUpdatedAt: base,
        baseValues: { completed: false },
      }),
    ];
    const servidor = snapshotDoServidor({ title: 'Outro título', updated_at: novoServidor });
    expect(detectConflicts(servidor, fila)).toEqual([]);
  });

  it('create nunca conflita', () => {
    const fila = [
      item({ entityId: 't1', action: 'create', payload: { title: 'x' }, baseUpdatedAt: base }),
    ];
    const servidor = snapshotDoServidor({ title: 'y', updated_at: novoServidor });
    expect(detectConflicts(servidor, fila)).toEqual([]);
  });

  it('card apagado no servidor não conflita: o replay recebe 404', () => {
    const fila = [
      item({
        entityId: 'sumiu',
        payload: { title: 'x' },
        baseUpdatedAt: base,
        baseValues: { title: 'Regar' },
      }),
    ];
    expect(detectConflicts(snapshotDoServidor(), fila)).toEqual([]);
  });

  it('apagar um card que o desktop editou avisa', () => {
    const fila = [item({ entityId: 't1', action: 'delete', payload: {}, baseUpdatedAt: base })];
    const servidor = snapshotDoServidor({ title: 'Editado', updated_at: novoServidor });
    const conflitos = detectConflicts(servidor, fila);
    expect(conflitos).toEqual([{ entity: 'task', entityId: 't1', fields: [] }]);
    // Conflito de remoção não tem valor por campo para comparar.
    expect(conflitos[0]).not.toHaveProperty('values');
  });

  it('vínculo de categoria nunca conflita (não tem updated_at)', () => {
    const fila = [
      item({
        entity: 'task_category',
        entityId: 't1:cat1',
        action: 'delete',
        payload: { task_id: 't1', category_id: 'cat1' },
        baseUpdatedAt: null,
      }),
    ];
    expect(detectConflicts(snapshotDoServidor({ updated_at: novoServidor }), fila)).toEqual([]);
  });
});
