import { readMeta, writeMeta } from './db';
import type { Conflict } from './outbox';

/**
 * Estado reativo do modo offline, lido pela UI da Agenda.
 *
 * Fica fora do store para o desktop não depender de IndexedDB nem de nada
 * disto: só a entrada do `/mobile` instala a camada offline.
 *
 * Os avisos (conflitos de last-write-wins e recusas 4xx) são persistidos no
 * IndexedDB e hidratados no boot para sobreviverem a fechar/abrir a PWA.
 */
export const offlineStatus = $state({
  /** `false` quando o último pull falhou. */
  online: true,
  /** Quando o servidor gerou o bundle em uso (ISO); `null` = nunca sincronizou. */
  serverTime: null as string | null,
  /** Último erro do pull, para o banner explicar o motivo. */
  lastError: null as string | null,
  /** Alterações na fila esperando rede. */
  pending: 0,
  /** Quantas o servidor recusou (4xx), persistidas entre reloads. */
  discarded: 0,
  /** Motivo da última recusa. */
  lastDiscard: null as string | null,
  /**
   * Edições que sobrescreveram o que outro aparelho tinha feito. O local vence
   * (last-write-wins), mas fica registrado para o banner avisar.
   */
  conflicts: [] as Conflict[],
});

/** Cada recusa 4xx vira uma entrada persistida (o banner deriva dela). */
export interface DiscardEntry {
  reason: string;
  /** Quando o servidor recusou (ISO 8601). */
  at: string;
}

const CONFLICTS_KEY = 'offline_conflicts';
const DISCARDS_KEY = 'offline_discards';

/**
 * Chaves já avisadas nesta sessão: um pull atrás do outro enquanto a fila não
 * sobe detectaria o mesmo conflito de novo e encheria o contador.
 */
const reported = new Set<string>();

let discards: DiscardEntry[] = [];

function conflictKey(conflict: Conflict): string {
  return `${conflict.entity}:${conflict.entityId}:${conflict.fields.join(',')}`;
}

const CONFLICT_ENTITIES = ['task', 'checklist', 'task_category', 'planta'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Ignora entrada corrompida no IndexedDB em vez de derrubar a hidratação. */
function normalizeConflict(raw: unknown): Conflict | null {
  if (!isRecord(raw)) return null;
  const entity = raw['entity'];
  const entityId = raw['entityId'];
  const fields = raw['fields'];
  if (
    typeof entity !== 'string' ||
    !(CONFLICT_ENTITIES as readonly string[]).includes(entity) ||
    typeof entityId !== 'string' ||
    !Array.isArray(fields) ||
    !fields.every((field) => typeof field === 'string')
  ) {
    return null;
  }
  const conflict: Conflict = {
    entity: entity as Conflict['entity'],
    entityId,
    fields: [...fields],
  };
  const values = raw['values'];
  if (isRecord(values)) {
    const normalized: Record<string, { local: unknown; server: unknown }> = {};
    for (const [field, pair] of Object.entries(values)) {
      if (!isRecord(pair)) continue;
      normalized[field] = { local: pair['local'], server: pair['server'] };
    }
    if (Object.keys(normalized).length > 0) conflict.values = normalized;
  }
  return conflict;
}

function normalizeDiscard(raw: unknown): DiscardEntry | null {
  if (!isRecord(raw)) return null;
  const reason = raw['reason'];
  const at = raw['at'];
  if (typeof reason !== 'string' || typeof at !== 'string') return null;
  return { reason, at };
}

/** Cópia simples: o proxy do `$state` não é clonável pelo IndexedDB. */
function plainConflict(conflict: Conflict): Conflict {
  const copy: Conflict = {
    entity: conflict.entity,
    entityId: conflict.entityId,
    fields: [...conflict.fields],
  };
  if (conflict.values) {
    copy.values = Object.fromEntries(
      Object.entries(conflict.values).map(([field, pair]) => [
        field,
        { local: pair.local, server: pair.server },
      ]),
    );
  }
  return copy;
}

// Gravações em fila: uma escrita lenta não pode chegar depois de uma limpeza.
let writes: Promise<void> = Promise.resolve();

function persist(operation: () => Promise<unknown>): Promise<void> {
  const next = writes.then(operation, operation).then(() => undefined);
  writes = next;
  return next;
}

function persistConflicts(): Promise<void> {
  const snapshot = offlineStatus.conflicts.map(plainConflict);
  return persist(() => writeMeta(CONFLICTS_KEY, snapshot.length > 0 ? snapshot : null));
}

function persistDiscards(): Promise<void> {
  const snapshot = discards.map((entry) => ({ ...entry }));
  return persist(() => writeMeta(DISCARDS_KEY, snapshot.length > 0 ? snapshot : null));
}

/**
 * Restaura os avisos gravados no IndexedDB (chamado no boot, antes do mount).
 *
 * Ausência de registro — ou IndexedDB indisponível — vira estado vazio. As
 * chaves restauradas entram no conjunto de deduplicação da sessão.
 */
export async function hydrateStatus(): Promise<void> {
  await writes;
  const [storedConflicts, storedDiscards] = await Promise.all([
    readMeta<Conflict[]>(CONFLICTS_KEY),
    readMeta<DiscardEntry[]>(DISCARDS_KEY),
  ]);

  const restoredConflicts = (Array.isArray(storedConflicts) ? storedConflicts : [])
    .map(normalizeConflict)
    .filter((conflict): conflict is Conflict => conflict !== null);
  const restoredDiscards = (Array.isArray(storedDiscards) ? storedDiscards : [])
    .map(normalizeDiscard)
    .filter((entry): entry is DiscardEntry => entry !== null);

  // Junta em vez de sobrescrever: um aviso registrado durante a espera do
  // IndexedDB não pode ser perdido quando a leitura termina.
  for (const conflict of restoredConflicts) {
    const key = conflictKey(conflict);
    if (reported.has(key)) continue;
    reported.add(key);
    offlineStatus.conflicts.push(conflict);
  }

  if (restoredDiscards.length > 0) discards = [...restoredDiscards, ...discards];
  offlineStatus.discarded = discards.length;
  offlineStatus.lastDiscard = discards.length > 0 ? discards[discards.length - 1].reason : null;
}

/** Registra conflitos detectados no pull (sem repetir o mesmo na sessão). */
export async function noteConflicts(conflicts: Conflict[]): Promise<void> {
  let added = false;
  for (const conflict of conflicts) {
    const key = conflictKey(conflict);
    if (reported.has(key)) continue;
    reported.add(key);
    offlineStatus.conflicts.push(conflict);
    added = true;
  }
  if (added) await persistConflicts();
}

/**
 * O usuário viu o aviso de sobrescrita. Limpa a UI e o persistido, mas mantém
 * `reported`: na mesma sessão o mesmo conflito não volta a ser avisado.
 */
export async function clearConflicts(): Promise<void> {
  offlineStatus.conflicts = [];
  await persistConflicts();
}

/** Quantas alterações ainda não chegaram ao servidor. */
export function setPending(count: number): void {
  offlineStatus.pending = count;
}

/** O servidor recusou uma alteração da fila (não adianta repetir). */
export async function discardNote(reason: string): Promise<void> {
  const entry: DiscardEntry = { reason, at: new Date().toISOString() };
  discards = [...discards, entry];
  offlineStatus.discarded = discards.length;
  offlineStatus.lastDiscard = reason;
  await persistDiscards();
}

/** O usuário viu o aviso de recusa. */
export async function clearDiscards(): Promise<void> {
  discards = [];
  offlineStatus.discarded = 0;
  offlineStatus.lastDiscard = null;
  await persistDiscards();
}

/** Marca o resultado de um pull: sucesso, ou falha com motivo. */
export function setPullResult(serverTime: string | null, error: string | null): void {
  if (error === null) {
    offlineStatus.online = true;
    offlineStatus.serverTime = serverTime;
    offlineStatus.lastError = null;
  } else {
    offlineStatus.online = false;
    if (serverTime) offlineStatus.serverTime = serverTime;
    offlineStatus.lastError = error;
  }
}
