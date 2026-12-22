import { emptySnapshot, SCHEMA_VERSION } from './types';
import type { Snapshot, SyncBundle } from './types';

/**
 * Persistência do cache offline do celular (IndexedDB).
 *
 * Este módulo é só encanamento: abrir o banco, gravar o bundle inteiro, ler
 * tudo de volta. Quem decide o que fazer com os dados é `repo.ts` (leituras) e
 * `sync.ts` (rede).
 *
 * Nada aqui pode derrubar o app: Safari em modo privado, cota estourada ou
 * IndexedDB indisponível viram `null`/no-op com um aviso no console, e a
 * Agenda segue funcionando só com a rede.
 */

const DB_NAME = 'kangen-offline';
// 2: `outbox` (fila de escrita do celular). O upgrade só cria o que falta —
// um aparelho que já tem a versão 1 não perde o bundle gravado.
const DB_VERSION = 2;

/** Stores espelhando as tabelas do servidor + `meta`. */
const STORES = [
  'projects',
  'sections',
  'tasks',
  'checklist',
  'categories',
  'task_categories',
  'plantas',
  'fases',
  'cultivos',
  'outbox',
  'meta',
] as const;

/** Store do snapshot: nome local -> campo do bundle. */
const BUNDLE_TO_STORE = {
  projects: 'projects',
  sections: 'sections',
  tasks: 'tasks',
  checklist: 'checklist_items',
  categories: 'categories',
  task_categories: 'task_categories',
  plantas: 'plantas',
  fases: 'planta_fases',
  cultivos: 'planta_cultivos',
} as const satisfies Record<Exclude<keyof Snapshot, 'serverTime' | 'schemaVersion'>, keyof SyncBundle>;

/** Chave primária de cada store. */
function keyPath(name: string): string | string[] {
  // Sem id próprio: a chave é o par (card, categoria).
  if (name === 'task_categories') return ['task_id', 'category_id'];
  if (name === 'meta') return 'key';
  return 'id';
}

let opening: Promise<IDBDatabase | null> | null = null;

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function open(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) return Promise.resolve(null);
  opening ??= new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const name of STORES) {
          if (!db.objectStoreNames.contains(name)) {
            db.createObjectStore(name, { keyPath: keyPath(name) });
          }
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        console.warn('cache offline indisponível:', req.error);
        resolve(null);
      };
      req.onblocked = () => {
        console.warn('cache offline bloqueado por outra aba');
        resolve(null);
      };
    } catch (err) {
      console.warn('cache offline indisponível:', err);
      resolve(null);
    }
  });
  return opening;
}

interface MetaRecord {
  key: string;
  value: unknown;
}

/** Chaves dedicadas no store `meta` para os avisos de sincronização. */
const META_CONFLICTS = 'conflicts';
const META_DISCARDS = 'discards';

/** Valores em conflito por campo: o da fila local e o do bundle do servidor. */
export interface StoredConflict {
  entity: string;
  entityId: string;
  fields: string[];
  values?: Record<string, { local: unknown; server: unknown }>;
}

/** Recusa 4xx do servidor, com o motivo e quando aconteceu (ISO). */
export interface StoredDiscard {
  reason: string;
  at: string;
}

export type StoreName = (typeof STORES)[number];

/**
 * Fila interna das mutações dos avisos: garante que uma gravação anterior não
 * termine depois de uma limpeza já concluída e ressuscite o aviso.
 */
let noticeMutations: Promise<unknown> = Promise.resolve();

function serializeNoticeMutation<T>(task: () => Promise<T>): Promise<T> {
  const result = noticeMutations.then(task, task);
  noticeMutations = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

/** Lê todos os registros de um store (fila de saída, por exemplo). */
export async function readStore<T>(name: StoreName): Promise<T[]> {
  const db = await open();
  if (!db) return [];
  try {
    return await new Promise<T[]>((resolve, reject) => {
      const tx = db.transaction(name, 'readonly');
      const req = tx.objectStore(name).getAll();
      tx.oncomplete = () => resolve(req.result as T[]);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch (err) {
    console.warn(`não consegui ler ${name} do cache offline:`, err);
    return [];
  }
}

/**
 * Substitui o conteúdo de um store numa transação só (a fila é toda pequena e
 * reescrita a cada mudança, o que evita estado intermediário inconsistente).
 */
export async function replaceStore(name: StoreName, records: unknown[]): Promise<boolean> {
  const db = await open();
  if (!db) return false;
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(name, 'readwrite');
      const target = tx.objectStore(name);
      target.clear();
      for (const record of records) target.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    return true;
  } catch (err) {
    console.warn(`não consegui gravar ${name} no cache offline:`, err);
    return false;
  }
}

/**
 * Lê um valor do store `meta` (chave/valor genérico). Devolve `null` quando a
 * chave não existe ou o IndexedDB está indisponível.
 */
export async function readMeta<T>(key: string): Promise<T | null> {
  const db = await open();
  if (!db) return null;
  try {
    return await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction('meta', 'readonly');
      const req = tx.objectStore('meta').get(key);
      tx.oncomplete = () => {
        const record = req.result as MetaRecord | undefined;
        resolve(record ? (record.value as T) : null);
      };
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch (err) {
    console.warn(`não consegui ler ${key} do cache offline:`, err);
    return null;
  }
}

/**
 * Grava (ou remove, quando `value` é `null`) um valor no store `meta`. Segue o
 * mesmo padrão tolerante: falha de IndexedDB vira `false` com aviso.
 */
export async function writeMeta(key: string, value: unknown): Promise<boolean> {
  const db = await open();
  if (!db) return false;
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('meta', 'readwrite');
      const target = tx.objectStore('meta');
      if (value === null) target.delete(key);
      else target.put({ key, value });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    return true;
  } catch (err) {
    console.warn(`não consegui gravar ${key} no cache offline:`, err);
    return false;
  }
}

/**
 * Grava o bundle inteiro numa transação só. Se a transação abortar, o cache
 * antigo continua válido — nunca fica meio bundle.
 */
export async function saveBundle(bundle: SyncBundle): Promise<boolean> {
  const db = await open();
  if (!db) return false;

  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([...STORES], 'readwrite');
      for (const [store, field] of Object.entries(BUNDLE_TO_STORE)) {
        const target = tx.objectStore(store);
        target.clear();
        for (const record of bundle[field as keyof SyncBundle] as unknown[]) {
          target.put(record);
        }
      }
      const meta = tx.objectStore('meta');
      meta.put({ key: 'schema_version', value: bundle.schema_version });
      meta.put({ key: 'server_time', value: bundle.server_time });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    return true;
  } catch (err) {
    console.warn('não consegui gravar o cache offline:', err);
    return false;
  }
}

/**
 * Lê o bundle gravado. Devolve `null` quando não há cache ou quando a versão
 * do formato gravada não é a que este build entende.
 */
export async function readSnapshot(): Promise<Snapshot | null> {
  const db = await open();
  if (!db) return null;

  try {
    const stores = Object.keys(BUNDLE_TO_STORE) as (keyof typeof BUNDLE_TO_STORE)[];
    const data = await new Promise<Record<string, unknown[]>>((resolve, reject) => {
      const tx = db.transaction([...stores, 'meta'], 'readonly');
      const out: Record<string, unknown[]> = {};
      for (const store of stores) {
        const req = tx.objectStore(store).getAll();
        req.onsuccess = () => {
          out[store] = req.result as unknown[];
        };
      }
      const metaReq = tx.objectStore('meta').getAll();
      metaReq.onsuccess = () => {
        const meta: Record<string, unknown> = {};
        for (const rec of metaReq.result as MetaRecord[]) meta[rec.key] = rec.value;
        out['__meta'] = [meta];
      };
      tx.oncomplete = () => resolve(out);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });

    const meta = (data['__meta']?.[0] ?? {}) as Record<string, unknown>;
    const version = typeof meta['schema_version'] === 'number' ? meta['schema_version'] : 0;
    if (version !== SCHEMA_VERSION) {
      // Formato antigo: o próximo pull regrava do zero.
      return null;
    }

    const snapshot = emptySnapshot();
    snapshot.schemaVersion = version;
    snapshot.serverTime = typeof meta['server_time'] === 'string' ? meta['server_time'] : null;
    for (const store of stores) {
      (snapshot as unknown as Record<string, unknown>)[store] = data[store] ?? [];
    }
    return snapshot;
  } catch (err) {
    console.warn('não consegui ler o cache offline:', err);
    return null;
  }
}

async function readMetaValue<T>(key: string, fallback: T): Promise<T> {
  try {
    const db = await open();
    if (!db) {
      console.warn(`cache offline indisponível ao ler ${key}`);
      return fallback;
    }
    const value = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction('meta', 'readonly');
      const req = tx.objectStore('meta').get(key);
      req.onsuccess = () => resolve(req.result ? (req.result as MetaRecord).value : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    return (value as T | undefined) ?? fallback;
  } catch (err) {
    console.warn(`não consegui ler ${key} do cache offline:`, err);
    return fallback;
  }
}

function writeMetaValue(key: string, value: unknown): Promise<boolean> {
  return serializeNoticeMutation(async () => {
    try {
      const db = await open();
      if (!db) {
        console.warn(`cache offline indisponível ao gravar ${key}`);
        return false;
      }
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('meta', 'readwrite');
        tx.objectStore('meta').put({ key, value });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
      return true;
    } catch (err) {
      console.warn(`não consegui gravar ${key} no cache offline:`, err);
      return false;
    }
  });
}

function deleteMetaValue(key: string): Promise<boolean> {
  return serializeNoticeMutation(async () => {
    try {
      const db = await open();
      if (!db) {
        console.warn(`cache offline indisponível ao limpar ${key}`);
        return false;
      }
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('meta', 'readwrite');
        tx.objectStore('meta').delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
      return true;
    } catch (err) {
      console.warn(`não consegui limpar ${key} do cache offline:`, err);
      return false;
    }
  });
}

/** Conflitos de last-write-wins gravados no `meta`. */
export function readConflicts(): Promise<StoredConflict[]> {
  return readMetaValue<StoredConflict[]>(META_CONFLICTS, []);
}

export function saveConflicts(conflicts: StoredConflict[]): Promise<boolean> {
  return writeMetaValue(META_CONFLICTS, conflicts);
}

export function clearConflicts(): Promise<boolean> {
  return deleteMetaValue(META_CONFLICTS);
}

/** Recusas 4xx gravadas no `meta`. */
export function readDiscards(): Promise<StoredDiscard[]> {
  return readMetaValue<StoredDiscard[]>(META_DISCARDS, []);
}

export function saveDiscards(discards: StoredDiscard[]): Promise<boolean> {
  return writeMetaValue(META_DISCARDS, discards);
}

export function clearDiscards(): Promise<boolean> {
  return deleteMetaValue(META_DISCARDS);
}

/** Apaga o cache (usado quando o formato muda, ou no diagnóstico). */
export async function clearCache(): Promise<void> {
  const db = await open();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction([...STORES], 'readwrite');
    for (const name of STORES) tx.objectStore(name).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
    tx.onabort = () => resolve();
  });
}
