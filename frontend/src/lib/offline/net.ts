import { api } from '../api';

/**
 * Funções de rede originais, guardadas antes de `installOffline()` trocar os
 * métodos de `api` pela versão local.
 *
 * A fila de saída (`sync.ts` → `outbox.ts`) tem de falar com o servidor de
 * verdade: se chamasse `api.createTask` depois da troca, cairia no próprio
 * repositório local e enfileiraria para sempre.
 *
 * Este módulo precisa ser importado (avaliado) antes da troca — o `index.ts`
 * importa daqui, então a ordem é garantida.
 */
export const net = {
  getBundle: api.getBundle,

  createTask: api.createTask,
  updateTask: api.updateTask,
  deleteTask: api.deleteTask,

  createChecklistItem: api.createChecklistItem,
  updateChecklistItem: api.updateChecklistItem,
  deleteChecklistItem: api.deleteChecklistItem,

  attachCategory: api.attachCategory,
  detachCategory: api.detachCategory,

  createPlanta: api.createPlanta,
  updatePlanta: api.updatePlanta,
  deletePlanta: api.deletePlanta,
};
