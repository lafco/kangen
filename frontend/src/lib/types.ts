// Espelha os DTOs de `crates/shared/src/lib.rs`.

export interface Project {
  id: string;
  name: string;
  description: string;
  position: number;
  archived: boolean;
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
  parent_id: string | null;
  title: string;
  notes: string;
  completed: boolean;
  priority: number;
  due_date: string | null;
  position: number;
  created_at: string;
  updated_at: string;
}

export interface CreateProject {
  name: string;
  description?: string;
  position?: number;
}

export interface UpdateProject {
  name?: string;
  description?: string;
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
  parent_id?: string | null;
  priority?: number;
  due_date?: string | null;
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
  section_id?: string | null;
  parent_id?: string | null;
}

export type Entity = 'project' | 'section' | 'task';
export type Action = 'created' | 'updated' | 'deleted';

/** Evento enviado pelo servidor via WebSocket. */
export interface ChangeEvent {
  entity: Entity;
  action: Action;
  project_id: string | null;
  id: string;
}
