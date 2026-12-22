import type { Conflict } from './outbox';

/**
 * Estado reativo do modo offline, lido pela UI da Agenda.
 *
 * Fica fora do store para o desktop não depender de IndexedDB nem de nada
 * disto: só a entrada do `/mobile` instala a camada offline.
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
  /** Quantas o servidor recusou (4xx) nesta sessão. */
  discarded: 0,
  /** Motivo da última recusa. */
  lastDiscard: null as string | null,
  /**
   * Edições que sobrescreveram o que outro aparelho tinha feito. O local vence
   * (last-write-wins), mas fica registrado para o banner avisar.
   */
  conflicts: [] as Conflict[],
});

/**
 * Chaves já avisadas nesta sessão: um pull atrás do outro enquanto a fila não
 * sobe detectaria o mesmo conflito de novo e encheria o contador.
 */
const reported = new Set<string>();

/** Registra conflitos detectados no pull (sem repetir o mesmo na sessão). */
export function noteConflicts(conflicts: Conflict[]): void {
  for (const conflict of conflicts) {
    const key = `${conflict.entity}:${conflict.entityId}:${conflict.fields.join(',')}`;
    if (reported.has(key)) continue;
    reported.add(key);
    offlineStatus.conflicts.push(conflict);
  }
}

/** O usuário viu o aviso de sobrescrita. */
export function clearConflicts(): void {
  offlineStatus.conflicts = [];
}

/** Quantas alterações ainda não chegaram ao servidor. */
export function setPending(count: number): void {
  offlineStatus.pending = count;
}

/** O servidor recusou uma alteração da fila (não adianta repetir). */
export function discardNote(reason: string): void {
  offlineStatus.discarded += 1;
  offlineStatus.lastDiscard = reason;
}

/** O usuário viu o aviso de recusa. */
export function clearDiscards(): void {
  offlineStatus.discarded = 0;
  offlineStatus.lastDiscard = null;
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
