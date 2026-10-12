import type {
  ChecklistItem,
  Comment,
  CreateJournalEntry,
  CreateLabel,
  CreateProject,
  CreateSection,
  CreateTask,
  JournalEntry,
  Label,
  Project,
  Section,
  Task,
  TaskLabel,
  UpdateChecklistItem,
  UpdateJournalEntry,
  UpdateProject,
  UpdateSection,
  UpdateTask,
} from './types';

const BASE = import.meta.env.VITE_API_BASE ?? '/api/v1';
const TOKEN = import.meta.env.VITE_APP_TOKEN;

function headers(): Record<string, string> {
  const h: Record<string, string> = { 'content-type': 'application/json' };
  if (TOKEN) h['authorization'] = `Bearer ${TOKEN}`;
  return h;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: headers(),
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`;
    try {
      const data = await res.json();
      if (data && typeof data.error === 'string') message = data.error;
    } catch {
      // corpo não-JSON: mantém a mensagem padrão
    }
    throw new Error(message);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const api = {
  listProjects: () => request<Project[]>('GET', '/projects'),
  createProject: (body: CreateProject) => request<Project>('POST', '/projects', body),
  updateProject: (id: string, body: UpdateProject) =>
    request<Project>('PATCH', `/projects/${id}`, body),
  deleteProject: (id: string) => request<void>('DELETE', `/projects/${id}`),

  listSections: (projectId: string) => request<Section[]>('GET', `/projects/${projectId}/sections`),
  createSection: (projectId: string, body: CreateSection) =>
    request<Section>('POST', `/projects/${projectId}/sections`, body),
  updateSection: (id: string, body: UpdateSection) =>
    request<Section>('PATCH', `/sections/${id}`, body),
  deleteSection: (id: string) => request<void>('DELETE', `/sections/${id}`),

  listTasks: (projectId: string, query = '') =>
    request<Task[]>('GET', `/projects/${projectId}/tasks${query}`),
  listAllTasks: () => request<Task[]>('GET', '/tasks'),
  createTask: (projectId: string, body: CreateTask) =>
    request<Task>('POST', `/projects/${projectId}/tasks`, body),
  updateTask: (id: string, body: UpdateTask) => request<Task>('PATCH', `/tasks/${id}`, body),
  deleteTask: (id: string) => request<void>('DELETE', `/tasks/${id}`),

  // Fase 4: etiquetas
  listLabels: (projectId: string) => request<Label[]>('GET', `/projects/${projectId}/labels`),
  createLabel: (projectId: string, body: CreateLabel) =>
    request<Label>('POST', `/projects/${projectId}/labels`, body),
  updateLabel: (id: string, body: Partial<CreateLabel>) =>
    request<Label>('PATCH', `/labels/${id}`, body),
  deleteLabel: (id: string) => request<void>('DELETE', `/labels/${id}`),
  listTaskLabels: (projectId: string) =>
    request<TaskLabel[]>('GET', `/projects/${projectId}/task-labels`),
  attachLabel: (taskId: string, labelId: string) =>
    request<void>('PUT', `/tasks/${taskId}/labels/${labelId}`),
  detachLabel: (taskId: string, labelId: string) =>
    request<void>('DELETE', `/tasks/${taskId}/labels/${labelId}`),

  // Fase 4: comentários
  listComments: (taskId: string) => request<Comment[]>('GET', `/tasks/${taskId}/comments`),
  createComment: (taskId: string, body: { body: string }) =>
    request<Comment>('POST', `/tasks/${taskId}/comments`, body),
  deleteComment: (id: string) => request<void>('DELETE', `/comments/${id}`),

  // Fase 4: checklist
  listChecklist: (taskId: string) =>
    request<ChecklistItem[]>('GET', `/tasks/${taskId}/checklist`),
  listProjectChecklist: (projectId: string) =>
    request<ChecklistItem[]>('GET', `/projects/${projectId}/checklist-items`),
  createChecklistItem: (taskId: string, body: { content: string }) =>
    request<ChecklistItem>('POST', `/tasks/${taskId}/checklist`, body),
  updateChecklistItem: (id: string, body: UpdateChecklistItem) =>
    request<ChecklistItem>('PATCH', `/checklist/${id}`, body),
  deleteChecklistItem: (id: string) => request<void>('DELETE', `/checklist/${id}`),

  // Notas/Diário
  listJournal: (query = '') => request<JournalEntry[]>('GET', `/journal${query}`),
  createJournal: (body: CreateJournalEntry) => request<JournalEntry>('POST', '/journal', body),
  updateJournal: (id: string, body: UpdateJournalEntry) =>
    request<JournalEntry>('PATCH', `/journal/${id}`, body),
  deleteJournal: (id: string) => request<void>('DELETE', `/journal/${id}`),
};

/** URL do WebSocket de eventos, respeitando `VITE_API_BASE` e o token. */
export function wsUrl(): string {
  const base = BASE.replace(/\/$/, '');
  const token = import.meta.env.VITE_APP_TOKEN;
  const query = token ? `?token=${encodeURIComponent(token)}` : '';

  if (/^https?:\/\//.test(base)) {
    const url = new URL(base);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    url.pathname = `${url.pathname}/ws`;
    url.search = query;
    return url.toString();
  }

  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${location.host}${base}/ws${query}`;
}
