import { api } from '../api';
import { localReads, localWrites } from './repo';
import { loadCache, pull, watchNetwork } from './sync';

export { offlineStatus, clearDiscards, clearConflicts } from './status.svelte';
export { clearCache } from './db';
export { pull as refreshOffline, syncAll, onSnapshot } from './sync';

/**
 * Instala a camada offline do celular (fases 1 e 2: leitura e escrita).
 *
 * Chamado uma vez, antes do `mount`, pela entrada do `/mobile`. O desktop não
 * passa por aqui: continua falando direto com a rede e nada disto muda o
 * comportamento dele.
 *
 * Plano completo em `docs/PLANO-MOBILE-OFFLINE.md`.
 */

let installed = false;

export async function installOffline(): Promise<void> {
  if (installed) return;
  installed = true;

  // Cache do disco antes de qualquer leitura: com o IndexedDB quente a
  // primeira tela já sai preenchida, sem esperar rede. A fila pendente é
  // reaplicada por cima do último bundle.
  await loadCache();

  // Troca leitores e escritas na própria `api` (objeto mutável; o store
  // resolve `api.x` a cada chamada). O que não está aqui — notas, canvas,
  // plantas, upload, delete de card — continua indo direto para o servidor.
  Object.assign(api, localReads(), localWrites());

  watchNetwork();

  // Sem `persist()` o Safari pode despejar o IndexedDB de uma PWA parada há
  // dias. Não é garantia; o pull no boot cobre o pior caso (cache vazio).
  void navigator.storage?.persist?.().catch(() => {});
}

/** Envia o que ficou na fila de uma sessão anterior (chamado no boot). */
export { flush } from './sync';
