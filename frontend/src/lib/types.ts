// Espelha os DTOs de `crates/shared/src/lib.rs`.

export interface Project {
  id: string;
  name: string;
  description: string;
  /** Cor em formato CSS (ex.: `#4f8cff`), usada na Agenda e no sidebar. */
  color: string;
  position: number;
  archived: boolean;
  /** Projeto especial que guarda os cards das anotações ("Notas"). */
  is_journal: boolean;
  created_at: string;
  updated_at: string;
}

export interface Section {
  id: string;
  project_id: string;
  name: string;
  position: number;
  created_at: string;
  updated_at: string;
}

export interface Task {
  id: string;
  project_id: string;
  section_id: string | null;
  title: string;
  notes: string;
  completed: boolean;
  priority: number;
  due_date: string | null;
  recurrence_freq: string | null;
  recurrence_interval: number;
  position: number;
  created_at: string;
  updated_at: string;
}

export interface CreateProject {
  name: string;
  description?: string;
  color?: string;
  position?: number;
}

export interface UpdateProject {
  name?: string;
  description?: string;
  color?: string;
  archived?: boolean;
  position?: number;
}

export interface CreateSection {
  name: string;
  position?: number;
}

export interface UpdateSection {
  name?: string;
  position?: number;
}

export interface CreateTask {
  title: string;
  notes?: string;
  section_id?: string | null;
  priority?: number;
  due_date?: string | null;
  recurrence_freq?: string | null;
  recurrence_interval?: number;
  position?: number;
}

/** Campos ausentes são mantidos; `null` limpa um campo nulável. */
export interface UpdateTask {
  title?: string;
  notes?: string;
  completed?: boolean;
  priority?: number;
  position?: number;
  due_date?: string | null;
  recurrence_freq?: string | null;
  recurrence_interval?: number;
  /** Move a tarefa para outro projeto (vai para a Inbox do destino). */
  project_id?: string;
  section_id?: string | null;
}

export type Entity =
  | 'project'
  | 'section'
  | 'task'
  | 'label'
  | 'comment'
  | 'checklist_item'
  | 'journal';
export type Action = 'created' | 'updated' | 'deleted';

/** Evento enviado pelo servidor via WebSocket. */
export interface ChangeEvent {
  entity: Entity;
  action: Action;
  project_id: string | null;
  id: string;
}

// --- Fase 4 -----------------------------------------------------------------

export interface Label {
  id: string;
  project_id: string;
  name: string;
  color: string;
  created_at: string;
  updated_at: string;
}

export interface CreateLabel {
  name: string;
  color?: string;
}

export interface TaskLabel {
  task_id: string;
  label_id: string;
}

export interface Comment {
  id: string;
  task_id: string;
  body: string;
  created_at: string;
  updated_at: string;
}

export interface ChecklistItem {
  id: string;
  task_id: string;
  content: string;
  done: boolean;
  position: number;
  created_at: string;
  updated_at: string;
}

export interface UpdateChecklistItem {
  content?: string;
  done?: boolean;
  position?: number;
}

// --- Notas/Diário -----------------------------------------------------------

/** Uma anotação markdown de um dia (várias por data). */
export interface JournalEntry {
  id: string;
  entry_date: string;
  position: number;
  content: string;
  created_at: string;
  updated_at: string;
}

export interface CreateJournalEntry {
  entry_date: string;
  content?: string;
  position?: number;
}

export interface UpdateJournalEntry {
  content?: string;
  position?: number;
}
