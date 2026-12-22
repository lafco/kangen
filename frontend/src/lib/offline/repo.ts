import { api } from '../api';
import type {
  Category,
  ChecklistItem,
  CreateChecklistItem,
  CreatePlanta,
  CreateTask,
  Planta,
  PlantaCultivo,
  PlantaFase,
  Project,
  Section,
  Task,
  TaskCategory,
  UpdatePlanta,
  UpdateTask,
  UpdateChecklistItem,
} from '../types';
import { applyOp, enqueue, taskFromCreate } from './outbox';
import type { OutboxItem } from './outbox';
import { emptySnapshot } from './types';
import type { Snapshot } from './types';

/**
 * Leituras da Agenda a partir do snapshot local (IndexedDB → memória).
 *
 * Só as listas que o `/mobile` usa são respondidas daqui. Escritas, notas,
 * canvas e upload continuam indo para o servidor: a fila de escrita offline é
 * a fase 2 (`docs/PLANO-MOBILE-OFFLINE.md`).
 *
 * O snapshot inteiro vive em memória (o banco tem centenas de cards); as
 * funções abaixo filtram e ordenam esse array, na mesma ordem em que o
 * servidor devolve as listagens, para a tela não mudar de layout conforme a
 * origem dos dados.
 */

let snapshot: Snapshot = emptySnapshot();

/** Substitui o snapshot em memória (chamado no boot e a cada pull). */
export function setSnapshot(next: Snapshot): void {
  snapshot = next;
}

/** Troca um card do snapshot pela versão que o servidor devolveu. */
export function upsertTask(task: Task): void {
  const index = snapshot.tasks.findIndex((entry) => entry.id === task.id);
  if (index >= 0) snapshot.tasks[index] = task;
  else snapshot.tasks.push(task);
}

/** Troca um item de checklist do snapshot pela versão do servidor. */
export function upsertChecklistItem(item: ChecklistItem): void {
  const index = snapshot.checklist.findIndex((entry) => entry.id === item.id);
  if (index >= 0) snapshot.checklist[index] = item;
  else snapshot.checklist.push(item);
}

/** Troca uma planta do snapshot pela versão do servidor. */
export function upsertPlanta(planta: Planta): void {
  const index = snapshot.plantas.findIndex((entry) => entry.id === planta.id);
  if (index >= 0) snapshot.plantas[index] = planta;
  else snapshot.plantas.push(planta);
}

export function getSnapshot(): Snapshot {
  return snapshot;
}

/** Mesma ordem do servidor: `position`, depois `created_at`. */
function byPosition<T extends { position: number; created_at: string }>(a: T, b: T): number {
  return a.position - b.position || a.created_at.localeCompare(b.created_at);
}

/** Ordem da Agenda: `due_date` nulo por último, depois `due_position`. */
function byDueDate<T extends Task>(a: T, b: T): number {
  const aNull = a.due_date === null ? 1 : 0;
  const bNull = b.due_date === null ? 1 : 0;
  if (aNull !== bNull) return aNull - bNull;
  if (a.due_date !== b.due_date) return (a.due_date ?? '').localeCompare(b.due_date ?? '');
  return a.due_position - b.due_position || a.created_at.localeCompare(b.created_at);
}

/**
 * Cards do projeto na ordem do board: sem seção primeiro (como o
 * `NULLS FIRST` do servidor), depois `position` dentro de cada seção.
 */
function orderedTasks(projectId: string): Task[] {
  const sectionPosition = new Map(snapshot.sections.map((s) => [s.id, s.position]));
  const sectionOf = (task: Task): number =>
    task.section_id ? (sectionPosition.get(task.section_id) ?? -Infinity) : -Infinity;
  return snapshot.tasks.filter((t) => t.project_id === projectId).sort((a, b) => {
    const sa = sectionOf(a);
    const sb = sectionOf(b);
    if (sa !== sb) return sa < sb ? -1 : 1;
    return byPosition(a, b);
  });
}

function checklistOfProject(projectId: string): ChecklistItem[] {
  const taskIds = new Set(
    snapshot.tasks.filter((t) => t.project_id === projectId).map((t) => t.id),
  );
  return snapshot.checklist.filter((c) => taskIds.has(c.task_id));
}

/** Filtro local equivalente ao `?q=`/`?completed=` do servidor. */
function filterTasks(tasks: Task[], query: string): Task[] {
  const params = new URLSearchParams(query.startsWith('?') ? query.slice(1) : query);
  const completed = params.get('completed');
  const term = (params.get('q') ?? '').trim().toLowerCase();

  return tasks.filter((task) => {
    if (completed !== null && task.completed !== (completed === 'true')) return false;
    if (!term) return true;
    // O servidor compara sem caixa (`lower(...) LIKE`); aqui é o equivalente
    // aproximado. A busca do board mobile não usa este caminho.
    return (
      task.title.toLowerCase().includes(term) || task.notes.toLowerCase().includes(term)
    );
  });
}

/**
 * Leitores locais, na mesma forma de `api`. O que não está aqui (escritas,
 * notas, canvas, upload) segue para o servidor.
 */
export function localReads(): Partial<typeof api> {
  return {
    listProjects: async (): Promise<Project[]> =>
      [...snapshot.projects].sort(
        (a, b) =>
          Number(a.archived) - Number(b.archived) ||
          byPosition(a, b),
      ),

    listSections: async (projectId: string): Promise<Section[]> =>
      snapshot.sections.filter((s) => s.project_id === projectId).sort(byPosition),

    listTasks: async (projectId: string, query = ''): Promise<Task[]> =>
      filterTasks(orderedTasks(projectId), query),

    listAllTasks: async (): Promise<Task[]> => [...snapshot.tasks].sort(byDueDate),

    listChecklist: async (taskId: string): Promise<ChecklistItem[]> =>
      snapshot.checklist.filter((c) => c.task_id === taskId).sort(byPosition),

    listProjectChecklist: async (projectId: string): Promise<ChecklistItem[]> =>
      checklistOfProject(projectId).sort(byPosition),

    listAllChecklist: async (): Promise<ChecklistItem[]> =>
      [...snapshot.checklist].sort(
        (a, b) => a.task_id.localeCompare(b.task_id) || byPosition(a, b),
      ),

    listCategories: async (): Promise<Category[]> =>
      [...snapshot.categories].sort(
        (a, b) => a.project_id.localeCompare(b.project_id) || a.name.localeCompare(b.name),
      ),

    listProjectCategories: async (projectId: string): Promise<Category[]> =>
      snapshot.categories
        .filter((c) => c.project_id === projectId)
        .sort((a, b) => a.name.localeCompare(b.name)),

    listTaskCategories: async (): Promise<TaskCategory[]> => [...snapshot.task_categories],

    listPlantas: async (): Promise<Planta[]> =>
      [...snapshot.plantas].sort(
        (a, b) => Number(a.archived) - Number(b.archived) || byPosition(a, b),
      ),

    listFases: async (plantaId: string): Promise<PlantaFase[]> =>
      snapshot.fases.filter((f) => f.planta_id === plantaId).sort(byPosition),

    listCultivos: async (plantaId: string): Promise<PlantaCultivo[]> =>
      snapshot.cultivos.filter((c) => c.planta_id === plantaId).sort(byPosition),

    // O mobile não tem tela de canvas: devolver vazio evita o erro de rede que
    // o `store.initialize()` mostraria no banner ao abrir sem conexão.
    listCanvases: async () => [],
  };
}

// ---------------------------------------------------------------------------
// Escrita (fase 2: as três operações do calendário)
// ---------------------------------------------------------------------------

/** UUID v4 do cliente. `randomUUID` exige contexto seguro; a PWA está em HTTPS. */
function uuid(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Mesma conta do servidor: fim da coluna (`MAX(position) + 1`). */
function nextPosition(projectId: string, sectionId: string | null): number {
  let max = 0;
  for (const task of snapshot.tasks) {
    if (task.project_id === projectId && task.section_id === sectionId) {
      max = Math.max(max, task.position);
    }
  }
  return max + 1;
}

/** Mesma conta do servidor: fim do dia (`MAX(due_position) + 1`). */
function nextDuePosition(dueDate: string | null): number {
  if (!dueDate) return 0;
  let max = 0;
  for (const task of snapshot.tasks) {
    if (task.due_date === dueDate) max = Math.max(max, task.due_position);
  }
  return max + 1;
}

/** Payload do PATCH sem as chaves `undefined` (não sobrescrevem nada). */
function definedOnly(patch: object): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) out[key] = value;
  }
  return out;
}

/** Item da fila pronto (o `id` é da fila, não do registro). */
function queueItem(
  entity: OutboxItem['entity'],
  action: OutboxItem['action'],
  entityId: string,
  payload: Record<string, unknown>,
  baseUpdatedAt: string | null = null,
  baseValues: Record<string, unknown> | null = null,
): OutboxItem {
  return {
    id: uuid(),
    entity,
    action,
    entityId,
    payload,
    baseUpdatedAt,
    baseValues,
    createdAt: Date.now(),
    attempts: 0,
    lastError: null,
  };
}

/**
 * Valor atual (antes da edição) dos campos que o patch vai mandar. É a base da
 * comparação em três vias que detecta sobrescrita no pull.
 */
function baseValuesOf(
  record: Record<string, unknown> | undefined,
  payload: Record<string, unknown>,
): Record<string, unknown> {
  const base: Record<string, unknown> = {};
  for (const key of Object.keys(payload)) base[key] = record?.[key] ?? null;
  return base;
}

/** Fila primeiro, tela depois: se o app morrer no meio, o envio está garantido. */
async function enqueueAndApply(item: OutboxItem): Promise<void> {
  await enqueue(item);
  applyOp(snapshot, item);
}

/** Fim do checklist do card (`MAX(position) + 1`, como o servidor). */
function nextChecklistPosition(taskId: string): number {
  let max = 0;
  for (const entry of snapshot.checklist) {
    if (entry.task_id === taskId) max = Math.max(max, entry.position);
  }
  return max + 1;
}

/** Fim da lista de plantas ativas (`MAX(position) + 1`, como o servidor). */
function nextPlantaPosition(): number {
  let max = 0;
  for (const planta of snapshot.plantas) {
    if (!planta.archived) max = Math.max(max, planta.position);
  }
  return max + 1;
}

/** Chave do vínculo card ↔ categoria na fila. */
export function taskCategoryKey(taskId: string, categoryId: string): string {
  return `${taskId}:${categoryId}`;
}

/**
 * Escritas locais: aplicam no snapshot na hora e enfileiram para o servidor.
 *
 * A promessa devolve o objeto já com o resultado, como `api.*` fazia — por
 * isso o `store` não muda: ele continua atualizando as listas com o retorno.
 * Sem rede, a alteração fica na fila e o envio acontece quando o `online`
 * chegar (`sync.ts`).
 */
export function localWrites(): Partial<typeof api> {
  return {
    createTask: async (projectId: string, body: CreateTask): Promise<Task> => {
      const id = uuid();
      const payload: Record<string, unknown> = {
        project_id: projectId,
        title: body.title,
        notes: body.notes ?? '',
        campaign_id: body.campaign_id ?? null,
        section_id: body.section_id ?? null,
        due_date: body.due_date ?? null,
        recurrence_freq: body.recurrence_freq ?? null,
        recurrence_interval: body.recurrence_interval ?? 1,
        parent_id: body.parent_id ?? null,
        plant_id: body.plant_id ?? null,
        position: body.position ?? nextPosition(projectId, body.section_id ?? null),
        due_position: body.due_position ?? nextDuePosition(body.due_date ?? null),
        monster_count: body.monster_count ?? 0,
        place_id: body.place_id ?? null,
        loot_gold: body.loot_gold ?? 0,
      };
      const item = queueItem('task', 'create', id, payload);
      await enqueueAndApply(item);
      return taskFromCreate(id, payload);
    },

    updateTask: async (id: string, patch: UpdateTask): Promise<Task> => {
      const current = snapshot.tasks.find((task) => task.id === id);
      const payload = definedOnly(patch);
      await enqueueAndApply(
        queueItem(
          'task',
          'patch',
          id,
          payload,
          current?.updated_at ?? null,
          baseValuesOf(current as Record<string, unknown> | undefined, payload),
        ),
      );
      const updated = snapshot.tasks.find((task) => task.id === id);
      if (!updated) throw new Error('card não está no cache do aparelho');
      return updated;
    },

    deleteTask: async (id: string): Promise<void> => {
      await enqueueAndApply(queueItem('task', 'delete', id, {}));
    },

    createChecklistItem: async (
      taskId: string,
      body: CreateChecklistItem,
    ): Promise<ChecklistItem> => {
      const id = uuid();
      const payload: Record<string, unknown> = {
        task_id: taskId,
        content: body.content,
        position: body.position ?? nextChecklistPosition(taskId),
      };
      await enqueueAndApply(queueItem('checklist', 'create', id, payload));
      const created = snapshot.checklist.find((entry) => entry.id === id);
      if (!created) throw new Error('item de checklist não entrou no cache do aparelho');
      return created;
    },

    updateChecklistItem: async (
      id: string,
      patch: UpdateChecklistItem,
    ): Promise<ChecklistItem> => {
      const current = snapshot.checklist.find((entry) => entry.id === id);
      const payload = definedOnly(patch);
      await enqueueAndApply(
        queueItem(
          'checklist',
          'patch',
          id,
          payload,
          current?.updated_at ?? null,
          baseValuesOf(current as Record<string, unknown> | undefined, payload),
        ),
      );
      const updated = snapshot.checklist.find((entry) => entry.id === id);
      if (!updated) throw new Error('item de checklist não está no cache do aparelho');
      return updated;
    },

    deleteChecklistItem: async (id: string): Promise<void> => {
      await enqueueAndApply(queueItem('checklist', 'delete', id, {}));
    },

    // Vínculo card ↔ categoria. `PUT`/`DELETE` já são idempotentes no servidor,
    // então o replay pode repetir sem efeito colateral.
    attachCategory: async (taskId: string, categoryId: string): Promise<void> => {
      await enqueueAndApply(
        queueItem('task_category', 'create', taskCategoryKey(taskId, categoryId), {
          task_id: taskId,
          category_id: categoryId,
        }),
      );
    },

    detachCategory: async (taskId: string, categoryId: string): Promise<void> => {
      await enqueueAndApply(
        queueItem('task_category', 'delete', taskCategoryKey(taskId, categoryId), {
          task_id: taskId,
          category_id: categoryId,
        }),
      );
    },

    createPlanta: async (body: CreatePlanta): Promise<Planta> => {
      const id = uuid();
      const payload: Record<string, unknown> = {
        name: body.name,
        start_date: body.start_date ?? null,
        position: body.position ?? nextPlantaPosition(),
      };
      await enqueueAndApply(queueItem('planta', 'create', id, payload));
      const created = snapshot.plantas.find((planta) => planta.id === id);
      if (!created) throw new Error('planta não entrou no cache do aparelho');
      return created;
    },

    updatePlanta: async (id: string, patch: UpdatePlanta): Promise<Planta> => {
      const current = snapshot.plantas.find((planta) => planta.id === id);
      const payload = definedOnly(patch);
      await enqueueAndApply(
        queueItem(
          'planta',
          'patch',
          id,
          payload,
          current?.updated_at ?? null,
          baseValuesOf(current as Record<string, unknown> | undefined, payload),
        ),
      );
      const updated = snapshot.plantas.find((planta) => planta.id === id);
      if (!updated) throw new Error('planta não está no cache do aparelho');
      return updated;
    },

    deletePlanta: async (id: string): Promise<void> => {
      await enqueueAndApply(queueItem('planta', 'delete', id, {}));
    },
  };
}
