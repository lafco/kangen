import { ApiError } from '../api';
import type {
  ChecklistItem,
  CreateChecklistItem,
  CreatePlanta,
  CreateTask,
  Planta,
  Task,
  TaskCategory,
} from '../types';
import { readStore, replaceStore } from './db';
import { setPending } from './status.svelte';
import { emptySnapshot } from './types';
import type { Snapshot } from './types';

/**
 * Fila de saída do celular (`outbox`): as alterações feitas offline, na ordem
 * em que precisam chegar ao servidor.
 *
 * A parte de cima do arquivo é lógica pura — coalescência, ordem e
 * classificação de falha — testável sem DOM nem IndexedDB. A parte de baixo só
 * grava e lê essa lista no IndexedDB. Quem envia é `sync.ts`.
 *
 * Fase 2 do plano (`docs/PLANO-MOBILE-OFFLINE.md`): cards apenas — concluir,
 * mover de dia e criar.
 */

const QUEUE_STORE = 'outbox';

/**
 * Entidades que a fila sabe reenviar.
 *
 * `task_category` é o vínculo card ↔ categoria (POST/DELETE de
 * `/tasks/{id}/categories/{id}`): `create` = vincular, `delete` = desvincular.
 */
export type OutboxEntity = 'task' | 'checklist' | 'task_category' | 'planta';
export type OutboxAction = 'create' | 'patch' | 'delete';

export interface OutboxItem {
  /** Id do item na fila (não é o id do registro). */
  id: string;
  entity: OutboxEntity;
  action: OutboxAction;
  /** Registro afetado (o mesmo id que o cliente gerou, no caso de `create`). */
  entityId: string;
  /**
   * Corpo do `POST` (com `project_id` junto) ou do `PATCH`. Ganha o merge das
   * edições posteriores do mesmo registro.
   */
  payload: Record<string, unknown>;
  /**
   * `updated_at` da cópia local quando a edição começou. Serve para detectar
   * sobrescrita (last-write-wins avisado).
   */
  baseUpdatedAt: string | null;
  /**
   * Valor dos campos editados **antes** da edição. É o que permite comparar em
   * três vias no pull: se o servidor tem um valor diferente tanto da base
   * quanto do nosso, os dois lados escreveram ali.
   */
  baseValues: Record<string, unknown> | null;
  createdAt: number;
  attempts: number;
  lastError: string | null;
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function byCreatedAt(a: OutboxItem, b: OutboxItem): number {
  return a.createdAt - b.createdAt;
}

/**
 * Junta as edições do mesmo registro num item só.
 *
 * - `create` + `patch` viram um `create` com o payload final (o servidor nunca
 *   viu o card, então só interessa o estado final)
 * - dois `patch` no mesmo registro viram um `patch` com o merge dos campos;
 *   campo repetido fica com o último valor, que é o que a tela mostra
 * - `create` + `delete` somem os dois: nada a enviar
 * - `patch` + `delete` fica só o `delete`
 */
export function coalesce(items: OutboxItem[]): OutboxItem[] {
  const merged = new Map<string, OutboxItem>();

  for (const item of [...items].sort(byCreatedAt)) {
    const key = `${item.entity}:${item.entityId}`;
    const existing = merged.get(key);

    if (!existing) {
      merged.set(key, { ...item, payload: { ...item.payload } });
      continue;
    }

    if (item.action === 'patch') {
      // `delete` na frente: o patch não tem o que fazer.
      if (existing.action === 'delete') continue;
      // A base de cada campo é a da primeira edição dele: é com essa versão
      // que o pull vai comparar o que o servidor tem.
      const base = { ...(existing.baseValues ?? {}) };
      for (const key of Object.keys(item.payload)) {
        if (!(key in base)) base[key] = item.baseValues?.[key] ?? null;
      }
      existing.baseValues = base;
      existing.payload = { ...existing.payload, ...item.payload };
      continue;
    }

    if (item.action === 'delete') {
      if (existing.action === 'create') {
        merged.delete(key);
      } else {
        merged.set(key, { ...item, payload: {} });
      }
      continue;
    }

    // `create` depois de `delete`: desvinculou e vinculou de novo (categoria),
    // ou apagou e recriou com o mesmo id. Vale o create.
    if (existing.action === 'delete') {
      merged.set(key, { ...item, payload: { ...item.payload } });
      continue;
    }

    // Dois `create` do mesmo id é bug do cliente: fica o primeiro.
  }

  return [...merged.values()].sort(byCreatedAt);
}

/**
 * Nível de dependência de cada `create`: a planta vem antes do card, que vem
 * antes do item de checklist, que vem antes do vínculo com a categoria.
 */
const CREATE_LEVEL: Record<OutboxEntity, number> = {
  planta: 0,
  task: 1,
  checklist: 2,
  task_category: 3,
};

/**
 * Ordem de envio: `create` antes de `patch`; entre os creates, por dependência
 * (planta → card → checklist → categoria) e, dentro dos cards, pai antes de
 * filho (o servidor recusa `parent_id` que ainda não existe). Patches e
 * remoções vão no fim, na ordem em que foram feitos.
 */
export function orderForReplay(items: OutboxItem[]): OutboxItem[] {
  const creates = items.filter((item) => item.action === 'create');
  const rest = items.filter((item) => item.action !== 'create');

  const createsById = new Map(creates.map((item) => [item.entityId, item]));

  const depth = (item: OutboxItem): number => {
    let level = 0;
    const seen = new Set<string>([item.entityId]);
    let parent = item.payload['parent_id'];
    while (typeof parent === 'string' && !seen.has(parent)) {
      const next = createsById.get(parent);
      if (!next) break;
      seen.add(parent);
      level += 1;
      parent = next.payload['parent_id'];
    }
    return level;
  };

  return [
    ...creates.sort(
      (a, b) =>
        CREATE_LEVEL[a.entity] - CREATE_LEVEL[b.entity] || depth(a) - depth(b) || byCreatedAt(a, b),
    ),
    ...rest.sort(byCreatedAt),
  ];
}

/**
 * `retry`: falha de rede, timeout ou 5xx — vale tentar de novo.
 * `discard`: o servidor recusou (4xx) — repetir daria o mesmo erro.
 */
export function classifyFailure(err: unknown): 'retry' | 'discard' {
  if (err instanceof ApiError) {
    const transient = err.status >= 500 || err.status === 408 || err.status === 429;
    return transient ? 'retry' : 'discard';
  }
  // Sem status: fetch caiu, timeout do `request`, DNS, túnel do Tailscale.
  return 'retry';
}

/** Monta o card que a tela mostra antes de o servidor responder. */
export function taskFromCreate(id: string, payload: Record<string, unknown>): Task {
  const body = payload as unknown as { project_id: string } & CreateTask;
  const now = new Date().toISOString();
  return {
    id,
    project_id: body.project_id,
    campaign_id: body.campaign_id ?? null,
    section_id: body.section_id ?? null,
    title: body.title,
    notes: body.notes ?? '',
    completed: false,
    due_date: body.due_date ?? null,
    recurrence_freq: body.recurrence_freq ?? null,
    recurrence_interval: body.recurrence_interval ?? 1,
    parent_id: body.parent_id ?? null,
    plant_id: body.plant_id ?? null,
    plant_fase_id: null,
    plant_origin: 'cuidado',
    cultivo_item_id: null,
    position: body.position ?? 0,
    monster_count: body.monster_count ?? 0,
    encounter_summary: '',
    place_id: body.place_id ?? null,
    loot_gold: body.loot_gold ?? 0,
    loot_count: 0,
    due_position: body.due_position ?? 0,
    done_position: 0,
    created_at: now,
    updated_at: now,
  };
}

/** Monta o item de checklist que a tela mostra antes do servidor responder. */
export function checklistFromCreate(
  id: string,
  payload: Record<string, unknown>,
): ChecklistItem {
  const body = payload as unknown as { task_id: string } & CreateChecklistItem;
  const now = new Date().toISOString();
  return {
    id,
    task_id: body.task_id,
    content: body.content,
    done: false,
    position: body.position ?? 0,
    created_at: now,
    updated_at: now,
  };
}

/** Monta a planta que a tela mostra antes do servidor responder. */
export function plantaFromCreate(id: string, payload: Record<string, unknown>): Planta {
  const body = payload as unknown as CreatePlanta;
  const now = new Date().toISOString();
  return {
    id,
    name: body.name,
    start_date: body.start_date ?? null,
    current_fase_id: null,
    has_cultivo: false,
    archived: false,
    position: body.position ?? 0,
    created_at: now,
    updated_at: now,
  };
}

/**
 * Remove um card do snapshot com o que o servidor apaga junto (`ON DELETE
 * CASCADE`): filhos, itens de checklist e vínculos com categorias.
 */
function removeTaskCascade(snapshot: Snapshot, id: string): void {
  const doomed = new Set<string>([id]);
  // Profundidade não importa: repete até não achar mais filho órfão.
  let grew = true;
  while (grew) {
    grew = false;
    for (const task of snapshot.tasks) {
      if (!doomed.has(task.id) && task.parent_id && doomed.has(task.parent_id)) {
        doomed.add(task.id);
        grew = true;
      }
    }
  }
  snapshot.tasks = snapshot.tasks.filter((task) => !doomed.has(task.id));
  snapshot.checklist = snapshot.checklist.filter((item) => !doomed.has(item.task_id));
  snapshot.task_categories = snapshot.task_categories.filter((link) => !doomed.has(link.task_id));
}

function applyTask(snapshot: Snapshot, item: OutboxItem): void {
  if (item.action === 'delete') {
    removeTaskCascade(snapshot, item.entityId);
    return;
  }

  const index = snapshot.tasks.findIndex((task) => task.id === item.entityId);

  if (item.action === 'create') {
    const task = taskFromCreate(item.entityId, item.payload);
    if (index >= 0) snapshot.tasks[index] = task;
    else snapshot.tasks.push(task);
    return;
  }

  // Patch: as chaves do `UpdateTask` são as mesmas colunas do `Task`.
  if (index >= 0) {
    snapshot.tasks[index] = {
      ...snapshot.tasks[index],
      ...item.payload,
      updated_at: new Date().toISOString(),
    };
  }
}

function applyChecklist(snapshot: Snapshot, item: OutboxItem): void {
  if (item.action === 'delete') {
    snapshot.checklist = snapshot.checklist.filter((entry) => entry.id !== item.entityId);
    return;
  }

  const index = snapshot.checklist.findIndex((entry) => entry.id === item.entityId);

  if (item.action === 'create') {
    const created = checklistFromCreate(item.entityId, item.payload);
    if (index >= 0) snapshot.checklist[index] = created;
    else snapshot.checklist.push(created);
    return;
  }

  if (index >= 0) {
    snapshot.checklist[index] = {
      ...snapshot.checklist[index],
      ...item.payload,
      updated_at: new Date().toISOString(),
    };
  }
}

function applyTaskCategory(snapshot: Snapshot, item: OutboxItem): void {
  const link = item.payload as unknown as TaskCategory;
  if (item.action === 'delete') {
    snapshot.task_categories = snapshot.task_categories.filter(
      (entry) => !(entry.task_id === link.task_id && entry.category_id === link.category_id),
    );
    return;
  }
  if (item.action === 'create') {
    const exists = snapshot.task_categories.some(
      (entry) => entry.task_id === link.task_id && entry.category_id === link.category_id,
    );
    if (!exists) snapshot.task_categories.push({ ...link });
  }
}

function applyPlanta(snapshot: Snapshot, item: OutboxItem): void {
  if (item.action === 'delete') {
    snapshot.plantas = snapshot.plantas.filter((planta) => planta.id !== item.entityId);
    // A planta leva os cards dela junto (cascade do banco).
    const doomed = snapshot.tasks.filter((task) => task.plant_id === item.entityId);
    for (const task of doomed) removeTaskCascade(snapshot, task.id);
    snapshot.fases = snapshot.fases.filter((fase) => fase.planta_id !== item.entityId);
    snapshot.cultivos = snapshot.cultivos.filter((c) => c.planta_id !== item.entityId);
    return;
  }

  const index = snapshot.plantas.findIndex((planta) => planta.id === item.entityId);

  if (item.action === 'create') {
    const created = plantaFromCreate(item.entityId, item.payload);
    if (index >= 0) snapshot.plantas[index] = created;
    else snapshot.plantas.push(created);
    return;
  }

  if (index >= 0) {
    snapshot.plantas[index] = {
      ...snapshot.plantas[index],
      ...item.payload,
      updated_at: new Date().toISOString(),
    };
  }
}

/**
 * Aplica um item da fila no snapshot local.
 *
 * É o mesmo caminho usado para montar a tela agora (escrita otimista) e para
 * reaplicar a fila sobre um bundle recém-baixado: as chaves dos `Update*` são
 * as mesmas colunas das entidades, e aplicar duas vezes dá o mesmo resultado
 * (os patches carregam valor absoluto, nunca "alternar").
 */
export function applyOp(snapshot: Snapshot, item: OutboxItem): void {
  switch (item.entity) {
    case 'task':
      applyTask(snapshot, item);
      return;
    case 'checklist':
      applyChecklist(snapshot, item);
      return;
    case 'task_category':
      applyTaskCategory(snapshot, item);
      return;
    case 'planta':
      applyPlanta(snapshot, item);
      return;
  }
}

/** Reaplica a fila inteira sobre um snapshot (na ordem em que vai ser enviada). */
export function applyPending(snapshot: Snapshot, items: OutboxItem[]): Snapshot {
  for (const item of orderForReplay(items)) applyOp(snapshot, item);
  return snapshot;
}

// ---------------------------------------------------------------------------
// Persistência e aviso
// ---------------------------------------------------------------------------

let wakeUp: (() => void) | null = null;

/** `sync.ts` registra aqui o `flush()`; a fila avisa a cada item novo. */
export function setWakeup(fn: () => void): void {
  wakeUp = fn;
}

/** Fila pronta para envio: coalescida, ordenada e sem itens já descartados. */
export async function loadQueue(): Promise<OutboxItem[]> {
  return orderForReplay(coalesce(await readStore<OutboxItem>(QUEUE_STORE)));
}

/** Grava um item novo e acorda o envio. Devolve a fila resultante. */
export async function enqueue(item: OutboxItem): Promise<OutboxItem[]> {
  const queue = coalesce([...(await readStore<OutboxItem>(QUEUE_STORE)), item]);
  await replaceStore(QUEUE_STORE, queue);
  setPending(queue.length);
  wakeUp?.();
  return queue;
}

/** Tira o item da fila (enviado, ou recusado pelo servidor). */
export async function removeItem(id: string): Promise<void> {
  const queue = (await readStore<OutboxItem>(QUEUE_STORE)).filter((item) => item.id !== id);
  await replaceStore(QUEUE_STORE, queue);
  setPending(queue.length);
}

/** Registra a tentativa que falhou (contagem e motivo aparecem no banner). */
export async function markAttempt(item: OutboxItem, err: unknown): Promise<void> {
  const queue = await readStore<OutboxItem>(QUEUE_STORE);
  await replaceStore(
    QUEUE_STORE,
    queue.map((entry) =>
      entry.id === item.id
        ? { ...entry, attempts: entry.attempts + 1, lastError: messageOf(err) }
        : entry,
    ),
  );
}

/** Snapshot vazio para quando não há cache mas há fila (caso raro). */
export function snapshotOrEmpty(snapshot: Snapshot | null): Snapshot {
  return snapshot ?? emptySnapshot();
}

// ---------------------------------------------------------------------------
// Conflito (last-write-wins avisado)
// ---------------------------------------------------------------------------

/**
 * Registro que existia no servidor na versão em que a edição offline se
 * baseou, mas mudou desde então e vai ser sobrescrito pelo que está na fila.
 *
 * O local vence (é o que o usuário acabou de fazer), mas o conflito entra na
 * lista para o banner avisar — sem isso, a edição feita no desktop sumiria em
 * silêncio.
 */
export interface Conflict {
  entity: OutboxEntity;
  entityId: string;
  /** Campos em que os dois lados escreveram valores diferentes. */
  fields: string[];
  /**
   * Valores em disputa por campo (só em conflito de comparação por campo):
   * `local` é o que a fila vai enviar, `server` é o que veio no bundle cru.
   */
  values?: Record<string, { local: unknown; server: unknown }>;
}

/** Linha equivalente no bundle que o servidor acabou de devolver. */
function serverRecord(
  snapshot: Snapshot,
  entity: OutboxEntity,
  entityId: string,
): Record<string, unknown> | null {
  const collection: { id?: string }[] =
    entity === 'task'
      ? snapshot.tasks
      : entity === 'checklist'
        ? snapshot.checklist
        : entity === 'planta'
          ? snapshot.plantas
          : [];
  const found = collection.find((entry) => entry.id === entityId);
  return (found as Record<string, unknown> | undefined) ?? null;
}

/**
 * Detecta o que a fila vai sobrescrever.
 *
 * Chame com o bundle **cru** do servidor (antes de reaplicar a fila): é a única
 * hora em que os dois lados estão visíveis ao mesmo tempo.
 *
 * - `create`: nunca conflita (o servidor ainda não conhece o id)
 * - registro sumiu no servidor: sem conflito — o replay recebe 404 e descarta
 * - `updated_at` igual ao da base: ninguém mexeu, não há o que sobrescrever
 * - caso contrário compara **só os campos que a fila manda**: se o servidor tem
 *   outro valor, os dois lados escreveram ali
 */
export function detectConflicts(snapshot: Snapshot, items: OutboxItem[]): Conflict[] {
  const conflicts: Conflict[] = [];

  for (const item of orderForReplay(items)) {
    if (item.action === 'create') continue;
    // Vínculo com categoria não tem `updated_at`: entra e sai por id, sem
    // risco de sobrescrever campo.
    if (item.baseUpdatedAt === null) continue;

    const record = serverRecord(snapshot, item.entity, item.entityId);
    if (!record) continue;
    if (record['updated_at'] === item.baseUpdatedAt) continue;

    if (item.action === 'delete') {
      // Editaram o card no desktop e a fila vai apagá-lo: avisa.
      conflicts.push({ entity: item.entity, entityId: item.entityId, fields: [] });
      continue;
    }

    // Três vias por campo: o servidor mudou **e** nós mudamos, com valores
    // diferentes entre si. Sem a base gravada não dá para julgar — fica mudo.
    const base = item.baseValues;
    if (!base) continue;
    const values: Record<string, { local: unknown; server: unknown }> = {};
    const fields = Object.keys(item.payload).filter((key) => {
      if (key === 'updated_at') return false;
      const ours = item.payload[key];
      const baseValue = base[key] ?? null;
      const server = record[key] ?? null;
      const conflicted = ours !== baseValue && server !== baseValue && server !== ours;
      if (conflicted) values[key] = { local: ours, server };
      return conflicted;
    });
    if (fields.length > 0) {
      conflicts.push({ entity: item.entity, entityId: item.entityId, fields, values });
    }
  }

  return conflicts;
}
