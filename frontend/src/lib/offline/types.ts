import type {
  Category,
  ChecklistItem,
  Planta,
  PlantaCultivo,
  PlantaFase,
  Project,
  Section,
  Task,
  TaskCategory,
} from '../types';

/**
 * Resposta de `GET /api/v1/sync/bundle` (crates/server/src/routes/sync.rs).
 *
 * `schema_version` sobe quando um DTO muda de forma. O cliente compara com o
 * que está gravado e descarta o cache local quando difere, em vez de
 * renderizar card com campo faltando.
 */
export interface SyncBundle {
  schema_version: number;
  /** Relógio do servidor na hora da leitura (ISO 8601, UTC). */
  server_time: string;
  projects: Project[];
  sections: Section[];
  tasks: Task[];
  checklist_items: ChecklistItem[];
  categories: Category[];
  task_categories: TaskCategory[];
  plantas: Planta[];
  planta_fases: PlantaFase[];
  planta_cultivos: PlantaCultivo[];
}

/** Versão do bundle que este cliente entende. */
export const SCHEMA_VERSION = 1;

/** O bundle já normalizado, com os nomes que o resto do app usa. */
export interface Snapshot {
  projects: Project[];
  sections: Section[];
  tasks: Task[];
  checklist: ChecklistItem[];
  categories: Category[];
  task_categories: TaskCategory[];
  plantas: Planta[];
  fases: PlantaFase[];
  cultivos: PlantaCultivo[];
  /** Quando o servidor gerou este bundle; `null` = nunca sincronizou. */
  serverTime: string | null;
  schemaVersion: number;
}

/** Snapshot vazio: o que o app vê antes do primeiro pull. */
export function emptySnapshot(): Snapshot {
  return {
    projects: [],
    sections: [],
    tasks: [],
    checklist: [],
    categories: [],
    task_categories: [],
    plantas: [],
    fases: [],
    cultivos: [],
    serverTime: null,
    schemaVersion: SCHEMA_VERSION,
  };
}

/** Converte a resposta do servidor no formato local. */
export function snapshotFromBundle(bundle: SyncBundle): Snapshot {
  return {
    projects: bundle.projects,
    sections: bundle.sections,
    tasks: bundle.tasks,
    checklist: bundle.checklist_items,
    categories: bundle.categories,
    task_categories: bundle.task_categories,
    plantas: bundle.plantas,
    fases: bundle.planta_fases,
    cultivos: bundle.planta_cultivos,
    serverTime: bundle.server_time,
    schemaVersion: bundle.schema_version,
  };
}
