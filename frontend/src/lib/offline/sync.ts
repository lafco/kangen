import { ApiError } from '../api';
import type {
  ChecklistItem,
  CreateChecklistItem,
  CreatePlanta,
  CreateTask,
  Planta,
  Task,
  TaskCategory,
  UpdateChecklistItem,
  UpdatePlanta,
  UpdateTask,
} from '../types';
import { readSnapshot, saveBundle } from './db';
import { net } from './net';
import {
  applyOp,
  applyPending,
  classifyFailure,
  detectConflicts,
  loadQueue,
  markAttempt,
  removeItem,
  setWakeup,
} from './outbox';
import type { OutboxItem } from './outbox';
import {
  getSnapshot,
  setSnapshot,
  upsertChecklistItem,
  upsertPlanta,
  upsertTask,
} from './repo';
import {
  discardNote,
  hydrateStatus,
  noteConflicts,
  setPending,
  setPullResult,
} from './status.svelte';
import { SCHEMA_VERSION, emptySnapshot, snapshotFromBundle } from './types';

/**
 * Sincronização do celular com o servidor.
 *
 * Duas direções, na mesma moeda: `pull()` traz o bundle e `flush()` empurra a
 * fila de saída. A fila é reaplicada sobre o bundle recém-baixado
 * (`applyPending`), então uma alteração feita offline não some da tela quando
 * o pull chega antes do envio.
 *
 * Plano completo em `docs/PLANO-MOBILE-OFFLINE.md`.
 */

type Listener = () => void;

const listeners = new Set<Listener>();

/** Avisa quando o snapshot muda (pull novo, cache do disco, fila enviada). */
export function onSnapshot(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function publish(): void {
  for (const listener of listeners) listener();
}

// --- Pull -------------------------------------------------------------------

/**
 * Carrega o bundle gravado no aparelho e reaplica a fila por cima. Devolve
 * `false` quando não há nada local (primeira abertura).
 */
export async function loadCache(): Promise<boolean> {
  const [cached, queue] = await Promise.all([readSnapshot(), loadQueue(), hydrateStatus()]);
  if (!cached && queue.length === 0) return false;

  const snapshot = cached ?? emptySnapshot();
  applyPending(snapshot, queue);
  setSnapshot(snapshot);
  setPending(queue.length);
  if (cached?.serverTime) setPullResult(cached.serverTime, null);
  return true;
}

let inFlight: Promise<boolean> | null = null;

/**
 * Pede o bundle ao servidor, grava e reaplica a fila pendente por cima.
 * Chamadas simultâneas compartilham o mesmo request.
 */
export function pull(): Promise<boolean> {
  inFlight ??= runPull().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function runPull(): Promise<boolean> {
  try {
    const bundle = await net.getBundle();
    if (bundle.schema_version !== SCHEMA_VERSION) {
      // Servidor mais novo que esta PWA: gravar seria pior que não gravar, o
      // card apareceria com campo faltando em vez de a tela pedir atualização.
      setPullResult(
        getSnapshot().serverTime,
        'servidor numa versão mais nova — feche e abra a Agenda',
      );
      return false;
    }

    // Em memória primeiro: a tela pode trocar mesmo se o IndexedDB falhar.
    // O conflito é medido com o bundle **cru** — antes de a fila local cobrir
    // o que o servidor tem.
    const queue = await loadQueue();
    const snapshot = snapshotFromBundle(bundle);
    const noted = noteConflicts(detectConflicts(snapshot, queue));
    applyPending(snapshot, queue);
    setSnapshot(snapshot);
    setPullResult(bundle.server_time, null);
    publish();
    await noted;
    await saveBundle(bundle);
    return true;
  } catch (err) {
    setPullResult(getSnapshot().serverTime, messageOf(err));
    return false;
  }
}

// --- Flush ------------------------------------------------------------------

let flushing = false;
let retryTimer: ReturnType<typeof setTimeout> | null = null;

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Envia a fila, do começo, até acabar (ou até a rede cair).
 *
 * Falha de rede para tudo e agenda nova tentativa com backoff; recusa do
 * servidor (4xx) descarta o item e segue — repetir daria o mesmo erro.
 */
export async function flush(): Promise<void> {
  // Sem rede, o primeiro request já falha e sai do laço: o custo de tentar é
  // um fetch, e quem decide esperar é o backoff abaixo.
  if (flushing) return;
  flushing = true;
  let sent = 0;

  try {
    for (let guard = 0; guard < 1000; guard++) {
      const queue = await loadQueue();
      const item = queue[0];
      if (!item) break;

      try {
        const applied = await replay(item);
        applyReplay(applied);
        await removeItem(item.id);
        sent += 1;
      } catch (err) {
        const failure = classifyFailure(err);

        if (failure === 'retry') {
          await markAttempt(item, err);
          setPullResult(getSnapshot().serverTime, messageOf(err));
          scheduleRetry(item.attempts + 1);
          return;
        }

        // Recusado: o item sai da fila para não travar o resto.
        await removeItem(item.id);
        await noteDiscard(item, err);
        sent += 1;
      }
    }
  } finally {
    flushing = false;
  }

  if (sent > 0) {
    publish();
    if ((await loadQueue()).length === 0) {
      // Fila vazia: o servidor é a verdade. O pull troca os objetos otimistas
      // pelos de verdade (updated_at, recorrência que avançou o dia, etc.).
      void pull();
    }
  }
}

/** O que o servidor devolveu, para trocar a cópia otimista pela de verdade. */
type ReplayResult =
  | { kind: 'none' }
  | { kind: 'task'; task: Task }
  | { kind: 'checklist'; item: ChecklistItem }
  | { kind: 'planta'; planta: Planta };

function applyReplay(result: ReplayResult): void {
  if (result.kind === 'task') upsertTask(result.task);
  else if (result.kind === 'checklist') upsertChecklistItem(result.item);
  else if (result.kind === 'planta') upsertPlanta(result.planta);
}

/**
 * Reenvia um item da fila ao servidor.
 *
 * Os creates mandam o `id` do cliente: é o que torna o reenvio idempotente
 * (o servidor devolve a linha que já existe em vez de duplicar).
 */
async function replay(item: OutboxItem): Promise<ReplayResult> {
  const payload = item.payload;

  if (item.entity === 'task') {
    if (item.action === 'create') {
      const { project_id, ...body } = payload as { project_id: string };
      const task = await net.createTask(project_id, {
        ...body,
        id: item.entityId,
      } as CreateTask);
      return { kind: 'task', task };
    }
    if (item.action === 'patch') {
      return { kind: 'task', task: await net.updateTask(item.entityId, payload as UpdateTask) };
    }
    await net.deleteTask(item.entityId);
    return { kind: 'none' };
  }

  if (item.entity === 'checklist') {
    if (item.action === 'create') {
      const { task_id, ...body } = payload as { task_id: string };
      const created = await net.createChecklistItem(task_id, {
        ...body,
        id: item.entityId,
      } as CreateChecklistItem);
      return { kind: 'checklist', item: created };
    }
    if (item.action === 'patch') {
      return {
        kind: 'checklist',
        item: await net.updateChecklistItem(item.entityId, payload as UpdateChecklistItem),
      };
    }
    await net.deleteChecklistItem(item.entityId);
    return { kind: 'none' };
  }

  if (item.entity === 'task_category') {
    const { task_id, category_id } = payload as unknown as TaskCategory;
    if (item.action === 'create') await net.attachCategory(task_id, category_id);
    else await net.detachCategory(task_id, category_id);
    return { kind: 'none' };
  }

  // planta
  if (item.action === 'create') {
    const planta = await net.createPlanta({ ...payload, id: item.entityId } as CreatePlanta);
    return { kind: 'planta', planta };
  }
  if (item.action === 'patch') {
    return { kind: 'planta', planta: await net.updatePlanta(item.entityId, payload as UpdatePlanta) };
  }
  await net.deletePlanta(item.entityId);
  return { kind: 'none' };
}

/** O servidor recusou de vez: a cópia otimista não existe do outro lado. */
async function noteDiscard(item: OutboxItem, err: unknown): Promise<void> {
  const gone = item.action === 'create' || (err instanceof ApiError && err.status === 404);
  // Remover reusa o mesmo caminho da fila, incluindo o cascade (card → filhos,
  // checklist, categorias; planta → cards dela).
  if (gone) applyOp(getSnapshot(), { ...item, action: 'delete' });
  await discardNote(messageOf(err));
}

function scheduleRetry(attempts: number): void {
  if (retryTimer !== null) return;
  const delay = Math.min(60_000, 2_000 * 2 ** Math.min(attempts, 5));
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void flush();
  }, delay);
}

/** Cancela a nova tentativa agendada (encerramento do app e testes). */
export function cancelRetry(): void {
  if (retryTimer === null) return;
  clearTimeout(retryTimer);
  retryTimer = null;
}

// --- Entrada ----------------------------------------------------------------

/**
 * Reencontra o servidor na ordem certa: primeiro o pull (verdade do servidor e
 * conflitos), depois o flush (a fila local vence). O contrário perderia a
 * chance de avisar sobre a sobrescrita — o servidor já teria recebido o nosso
 * valor quando o bundle chegasse.
 */
export async function syncAll(): Promise<void> {
  await pull();
  await flush();
}

// --- Rede -------------------------------------------------------------------

/**
 * Ao voltar a rede: envia a fila e pede o bundle novo. Sair da rede não
 * precisa de ação — a tela continua com o snapshot e as alterações vão para a
 * fila.
 */
export function watchNetwork(): void {
  if (typeof window === 'undefined') return;

  setWakeup(() => {
    void flush();
  });

  window.addEventListener('online', () => {
    void syncAll();
  });

  window.addEventListener('offline', () => {
    setPullResult(getSnapshot().serverTime, 'sem conexão');
  });
}
