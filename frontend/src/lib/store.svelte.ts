import { api, wsUrl } from './api';
import { positionBetween } from './position';
import type {
  ChangeEvent,
  ChecklistItem,
  Comment,
  JournalEntry,
  Label,
  Project,
  Section,
  Task,
  TaskLabel,
  UpdateChecklistItem,
  UpdateProject,
  UpdateTask,
} from './types';

/**
 * Estado global da aplicação (Svelte 5 runes).
 *
 * Guarda projetos, seções e tarefas do projeto selecionado e expõe as
 * operações que falam com a API, mantendo o estado local sincronizado.
 */
const PREFS_KEY = 'kanb.preferences';

/** Data (YYYY-MM-DD), sem conversões de fuso. */
function dateKey(date = new Date()): string {
  const pad = (n: number) => (n < 10 ? `0${n}` : String(n));
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

class Store {
  projects = $state<Project[]>([]);
  sections = $state<Section[]>([]);
  tasks = $state<Task[]>([]);
  /** Tarefas de todos os projetos (Agenda). */
  calendarTasks = $state<Task[]>([]);
  labels = $state<Label[]>([]);
  taskLabels = $state<TaskLabel[]>([]);
  taskComments = $state<Comment[]>([]);
  /** Itens de checklist de todas as tarefas do projeto (para os cards). */
  checklistItems = $state<ChecklistItem[]>([]);
  /** Filtros ativos do board (enviados na listagem de tarefas). */
  filters = $state<{
    q: string;
    priority: number | null;
    labelId: string | null;
    hideCompleted: boolean;
  }>({ q: '', priority: null, labelId: null, hideCompleted: false });
  selectedProjectId = $state<string | null>(null);
  /** Se a aba da Agenda (calendário global) está ativa (acima dos projetos). */
  showGlobalCalendar = $state(false);
  /** Visão atual do projeto: board (Kanban) ou calendário. */
  view = $state<'board' | 'calendar'>('board');

  // --- Preferências de exibição (painel de Configurações) ---
  settingsOpen = $state(false);
  fontFamily = $state('noto-sans');
  fontSize = $state(12);
  fontWeight = $state(400);
  boardCardSize = $state<'compact' | 'normal' | 'comfortable'>('compact');
  agendaCardSize = $state<'compact' | 'normal' | 'comfortable'>('compact');
  showProjectOnAgenda = $state(true);
  badgeStyle = $state<'outline' | 'soft' | 'solid' | 'ghost'>('soft');
  badgeRadius = $state<'pill' | 'rounded' | 'square'>('rounded');

  // --- Aba Notas (diário) ---
  /** Se a aba "Notas" está ativa. */
  showJournal = $state(false);
  /** Dia em exibição nas Notas (YYYY-MM-DD). */
  journalDate = $state(dateKey());
  /** Anotações do dia em exibição. */
  journalEntries = $state<JournalEntry[]>([]);
  /** Dias (YYYY-MM-DD) com anotação no intervalo carregado (marcadores do calendário). */
  journalDates = $state<string[]>([]);
  badgeIcon = $state<'line' | 'emoji' | 'none'>('line');
  editingTaskId = $state<string | null>(null);
  /** Card selecionado para navegação e ações por teclado. */
  selectedTaskId = $state<string | null>(null);
  /** Pedido do atalho `n`: abrir o composer de nova tarefa no Inbox. */
  pendingNewTask = $state(false);
  /** Pedido do atalho `t`: abrir o checklist do card selecionado. */
  pendingChecklist = $state(false);
  /** Tarefa cujo balão de checklist está aberto (coordena o keymap global). */
  checklistTaskId = $state<string | null>(null);
  loading = $state(false);
  error = $state<string | null>(null);
  /** Se o WebSocket de tempo real está conectado. */
  connected = $state(false);

  private socket: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.loadPreferences();
  }

  /** Carrega as preferências salvas (localStorage) ao iniciar. */
  private loadPreferences(): void {
    if (typeof localStorage === 'undefined') return;
    let saved: Record<string, unknown>;
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (!raw) return;
      saved = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }

    const size = (v: unknown): 'compact' | 'normal' | 'comfortable' | null =>
      v === 'compact' || v === 'normal' || v === 'comfortable' ? v : null;
    const style = (v: unknown): 'outline' | 'soft' | 'solid' | 'ghost' | null =>
      v === 'outline' || v === 'soft' || v === 'solid' || v === 'ghost' ? v : null;
    const radius = (v: unknown): 'pill' | 'rounded' | 'square' | null =>
      v === 'pill' || v === 'rounded' || v === 'square' ? v : null;
    const icon = (v: unknown): 'line' | 'emoji' | 'none' | null =>
      v === 'line' || v === 'emoji' || v === 'none' ? v : null;

    if (typeof saved.fontFamily === 'string') this.fontFamily = saved.fontFamily;
    if (typeof saved.fontSize === 'number') this.fontSize = saved.fontSize;
    if (typeof saved.fontWeight === 'number') this.fontWeight = saved.fontWeight;
    if (typeof saved.showProjectOnAgenda === 'boolean') {
      this.showProjectOnAgenda = saved.showProjectOnAgenda;
    }
    const board = size(saved.boardCardSize);
    if (board) this.boardCardSize = board;
    const agenda = size(saved.agendaCardSize);
    if (agenda) this.agendaCardSize = agenda;
    const badge = style(saved.badgeStyle);
    if (badge) this.badgeStyle = badge;
    const badgeR = radius(saved.badgeRadius);
    if (badgeR) this.badgeRadius = badgeR;
    const badgeI = icon(saved.badgeIcon);
    if (badgeI) this.badgeIcon = badgeI;
  }

  /** Persiste as preferências no localStorage. */
  savePreferences(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(
        PREFS_KEY,
        JSON.stringify({
          fontFamily: this.fontFamily,
          fontSize: this.fontSize,
          fontWeight: this.fontWeight,
          showProjectOnAgenda: this.showProjectOnAgenda,
          boardCardSize: this.boardCardSize,
          agendaCardSize: this.agendaCardSize,
          badgeStyle: this.badgeStyle,
          badgeRadius: this.badgeRadius,
          badgeIcon: this.badgeIcon,
        }),
      );
    } catch {
      // ignora falhas de quota/privacidade
    }
  }

  get selectedProject(): Project | null {
    return this.projects.find((p) => p.id === this.selectedProjectId) ?? null;
  }

  /** Projeto-container das Notas (oculto na lista de projetos). */
  get journalProject(): Project | null {
    return this.projects.find((p) => p.is_journal) ?? null;
  }

  /** Cards do dia em exibição (tarefas do container Notas com esse vencimento). */
  get journalDayTasks(): Task[] {
    return this.tasks.filter((t) => t.due_date === this.journalDate);
  }

  get editingTask(): Task | null {
    return this.tasks.find((t) => t.id === this.editingTaskId) ?? null;
  }

  /** Seções do projeto, ordenadas por `position`. */
  sectionsFor(projectId: string): Section[] {
    return this.sections
      .filter((s) => s.project_id === projectId)
      .sort((a, b) => a.position - b.position);
  }

  /** Tarefas numa seção (`null` = Inbox). */
  tasksInSection(sectionId: string | null): Task[] {
    return this.tasks
      .filter((t) => t.section_id === sectionId)
      .sort((a, b) => a.position - b.position);
  }

  /** Etiquetas aplicadas a uma tarefa. */
  labelsOfTask(taskId: string): Label[] {
    const ids = this.taskLabels
      .filter((tl) => tl.task_id === taskId)
      .map((tl) => tl.label_id);
    return this.labels.filter((label) => ids.includes(label.id));
  }

  /** Itens de checklist de uma tarefa (ordem de posição). */
  checklistOfTask(taskId: string): ChecklistItem[] {
    return this.checklistItems
      .filter((i) => i.task_id === taskId)
      .sort((a, b) => a.position - b.position);
  }

  isLabelAttached(taskId: string, labelId: string): boolean {
    return this.taskLabels.some(
      (tl) => tl.task_id === taskId && tl.label_id === labelId,
    );
  }

  private async run<T>(fn: () => Promise<T>): Promise<T | undefined> {
    this.error = null;
    try {
      return await fn();
    } catch (err) {
      this.error = err instanceof Error ? err.message : String(err);
      return undefined;
    }
  }

  async initialize(): Promise<void> {
    this.connect();
    this.loading = true;
    const projects = await this.run(() => api.listProjects());
    this.loading = false;
    if (!projects) return;

    this.projects = projects;
    if (projects.length > 0) {
      const first = projects.find((p) => !p.is_journal) ?? projects[0];
      await this.selectProject(first.id);
      await this.loadCalendarTasks();
      // O calendário global é o ponto de entrada ao abrir o app.
      this.showGlobalCalendar = true;
    }
  }

  async selectProject(id: string): Promise<void> {
    this.selectedProjectId = id;
    this.selectedTaskId = null;
    await this.refresh();
  }

  setView(view: 'board' | 'calendar'): void {
    this.view = view;
  }

  /** Abre a aba da Agenda (acima dos projetos). */
  /** Abre a aba do calendário global (acima dos projetos). */
  openGlobalCalendar(): void {
    this.showGlobalCalendar = true;
    this.showJournal = false;
    void this.loadCalendarTasks();
  }

  /** Carrega as tarefas de todos os projetos para o calendário global. */
  async loadCalendarTasks(): Promise<void> {
    const tasks = await this.run(() => api.listAllTasks());
    if (!tasks) return;
    this.calendarTasks = tasks;
  }

  // --- Aba Notas (diário) ---------------------------------------------------

  /** Abre a aba "Notas": seleciona o container e carrega o dia. */
  openJournal(date?: string): void {
    this.showJournal = true;
    this.showGlobalCalendar = false;
    if (date) this.journalDate = date;
    const project = this.journalProject;
    if (project && this.selectedProjectId !== project.id) {
      void this.selectProject(project.id);
    }
    void this.loadJournalDay();
  }

  setJournalDate(date: string): void {
    this.journalDate = date;
    void this.loadJournalDay();
  }

  /** Carrega as anotações do dia em exibição. */
  async loadJournalDay(): Promise<void> {
    const date = this.journalDate;
    const entries = await this.run(() => api.listJournal(`?from=${date}&to=${date}`));
    if (!entries) return;
    this.journalEntries = entries.slice().sort((a, b) => a.position - b.position);
  }

  /** Carrega os dias com anotação num intervalo (marcadores do calendário). */
  async loadJournalDates(from: string, to: string): Promise<void> {
    const entries = await this.run(() => api.listJournal(`?from=${from}&to=${to}`));
    if (!entries) return;
    this.journalDates = [...new Set(entries.map((e) => e.entry_date))];
  }

  async createJournalEntry(content = ''): Promise<void> {
    const entry = await this.run(() =>
      api.createJournal({ entry_date: this.journalDate, content }),
    );
    if (!entry) return;
    this.journalEntries = [...this.journalEntries, entry];
  }

  async updateJournalEntry(id: string, content: string): Promise<void> {
    const updated = await this.run(() => api.updateJournal(id, { content }));
    if (!updated) return;
    this.journalEntries = this.journalEntries.map((e) => (e.id === id ? updated : e));
  }

  async deleteJournalEntry(id: string): Promise<void> {
    const done = await this.run(async () => {
      await api.deleteJournal(id);
      return true;
    });
    if (!done) return;
    this.journalEntries = this.journalEntries.filter((e) => e.id !== id);
  }

  /** Cria um card a partir de uma anotação (vai para o container Notas). */
  async createCardFromNote(input: {
    title: string;
    notes?: string;
    checklist?: string[];
  }): Promise<void> {
    const project = this.journalProject;
    const title = input.title.trim();
    if (!project || !title) return;
    const task = await this.createTaskInProject(project.id, {
      title,
      notes: input.notes ?? '',
      section_id: null,
      due_date: this.journalDate,
    });
    if (!task) return;
    for (const content of input.checklist ?? []) {
      await this.addChecklistItem(task.id, content);
    }
  }

  /** Seleciona um card (navegação por teclado); `null` limpa a seleção. */
  selectTask(id: string | null): void {
    this.selectedTaskId = id;
  }

  /** Atalho `n`: vai para o Board e pede o composer de nova tarefa. */
  requestNewTask(): void {
    this.setView('board');
    this.pendingNewTask = true;
  }

  /** Atalho `t`: pede abrir o checklist do card selecionado. */
  requestChecklist(): void {
    this.pendingChecklist = true;
  }

  async refresh(): Promise<void> {
    const pid = this.selectedProjectId;
    if (!pid) {
      this.sections = [];
      this.tasks = [];
      this.labels = [];
      this.taskLabels = [];
      this.checklistItems = [];
      this.selectedTaskId = null;
      return;
    }
    const result = await this.run(() =>
      Promise.all([
        api.listSections(pid),
        api.listTasks(pid, this.taskQuery()),
        api.listLabels(pid),
        api.listTaskLabels(pid),
        api.listProjectChecklist(pid),
      ]),
    );
    if (!result) return;
    this.sections = result[0];
    this.tasks = result[1];
    this.labels = result[2];
    this.taskLabels = result[3];
    this.checklistItems = result[4];
    if (this.selectedTaskId && !this.tasks.some((t) => t.id === this.selectedTaskId)) {
      this.selectedTaskId = null;
    }
  }

  /** Monta a query string a partir dos filtros ativos. */
  private taskQuery(): string {
    const params = new URLSearchParams();
    const q = this.filters.q.trim();
    if (q) params.set('q', q);
    if (this.filters.priority !== null) params.set('priority', String(this.filters.priority));
    if (this.filters.labelId) params.set('label_id', this.filters.labelId);
    if (this.filters.hideCompleted) params.set('completed', 'false');
    const query = params.toString();
    return query ? `?${query}` : '';
  }

  applyFilters(): Promise<void> {
    return this.refresh();
  }

  clearFilters(): Promise<void> {
    this.filters = { q: '', priority: null, labelId: null, hideCompleted: false };
    return this.refresh();
  }

  // --- Tempo real (WebSocket) -------------------------------------------------

  connect(): void {
    if (typeof WebSocket === 'undefined') return;
    const existing = this.socket;
    if (
      existing &&
      (existing.readyState === WebSocket.OPEN ||
        existing.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    const socket = new WebSocket(wsUrl());
    this.socket = socket;

    socket.onopen = () => {
      this.connected = true;
    };
    socket.onclose = () => {
      this.connected = false;
      this.socket = null;
      this.scheduleReconnect();
    };
    socket.onerror = () => {
      socket.close();
    };
    socket.onmessage = (event) => this.handleEvent(event.data);
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, 2000);
  }

  private handleEvent(raw: unknown): void {
    let event: ChangeEvent;
    try {
      event = JSON.parse(String(raw)) as ChangeEvent;
    } catch {
      return;
    }

    // O calendário global depende de eventos de todos os projetos, então
    // qualquer mudança relevante agenda uma recarga.
    if (
      event.entity === 'project' ||
      event.entity === 'journal' ||
      event.project_id !== null
    ) {
      this.scheduleRefresh();
    }
  }

  /** Agrupa vários eventos seguidos numa única recarga. */
  private scheduleRefresh(): void {
    if (this.refreshTimer !== null) return;
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = null;
      void this.syncFromServer();
    }, 150);
  }

  /** Recarrega a lista de projetos e o board atual. */
  private async syncFromServer(): Promise<void> {
    const projects = await this.run(() => api.listProjects());
    if (projects) {
      this.projects = projects;
      if (
        this.selectedProjectId &&
        !projects.some((p) => p.id === this.selectedProjectId)
      ) {
        const next = projects[0];
        if (next) {
          await this.selectProject(next.id);
          await this.loadCalendarTasks();
          return;
        }
        this.selectedProjectId = null;
        this.sections = [];
        this.tasks = [];
        return;
      }
    }
    await this.refresh();
    await this.loadCalendarTasks();
    if (this.showJournal) await this.loadJournalDay();
    if (this.editingTaskId) {
      if (this.tasks.some((t) => t.id === this.editingTaskId)) {
        await this.loadTaskDetails(this.editingTaskId);
      } else {
        this.closeTask();
      }
    }
  }

  async createProject(name: string): Promise<void> {
    const project = await this.run(() => api.createProject({ name }));
    if (!project) return;
    this.projects = [...this.projects, project];
    await this.selectProject(project.id);
  }

  /** Atualiza um projeto (ex.: a cor usada nos cards da Agenda). */
  async updateProject(id: string, patch: UpdateProject): Promise<void> {
    const updated = await this.run(() => api.updateProject(id, patch));
    if (!updated) return;
    this.projects = this.projects.map((p) => (p.id === updated.id ? updated : p));
  }

  async deleteProject(id: string): Promise<void> {
    const done = await this.run(async () => {
      await api.deleteProject(id);
      return true;
    });
    if (!done) return;

    this.projects = this.projects.filter((p) => p.id !== id);
    if (this.selectedProjectId === id) {
      const next = this.projects[0];
      if (next) {
        await this.selectProject(next.id);
      } else {
        this.selectedProjectId = null;
        this.sections = [];
        this.tasks = [];
      }
    }
  }

  async createSection(name: string): Promise<void> {
    const pid = this.selectedProjectId;
    if (!pid) return;
    const section = await this.run(() => api.createSection(pid, { name }));
    if (!section) return;
    this.sections = [...this.sections, section];
  }

  async renameSection(id: string, name: string): Promise<void> {
    const updated = await this.run(() => api.updateSection(id, { name }));
    if (!updated) return;
    this.sections = this.sections.map((s) => (s.id === updated.id ? updated : s));
  }

  async deleteSection(id: string): Promise<void> {
    const done = await this.run(async () => {
      await api.deleteSection(id);
      return true;
    });
    if (!done) return;

    this.sections = this.sections.filter((s) => s.id !== id);
    // As tarefas da seção ficaram sem seção: recarrega para refletir.
    await this.refresh();
  }

  async createTask(input: {
    title: string;
    section_id: string | null;
    due_date?: string | null;
  }): Promise<void> {
    const pid = this.selectedProjectId;
    if (!pid) return;
    await this.createTaskInProject(pid, input);
  }

  /** Cria uma tarefa em um projeto específico (ex.: pelo calendário global). */
  async createTaskInProject(
    projectId: string,
    input: { title: string; notes?: string; section_id: string | null; due_date?: string | null },
  ): Promise<Task | null> {
    const task = await this.run(() => api.createTask(projectId, input));
    if (!task) return null;
    if (task.project_id === this.selectedProjectId) {
      this.tasks = [...this.tasks, task];
    }
    this.calendarTasks = [...this.calendarTasks, task];
    return task;
  }

  async updateTask(id: string, patch: UpdateTask): Promise<void> {
    const updated = await this.run(() => api.updateTask(id, patch));
    if (!updated) return;
    if (updated.project_id === this.selectedProjectId) {
      this.tasks = this.tasks.map((t) => (t.id === updated.id ? updated : t));
    } else {
      // Migrou para outro projeto: sai da lista do projeto atual.
      this.tasks = this.tasks.filter((t) => t.id !== updated.id);
    }
    this.calendarTasks = this.calendarTasks.map((t) => (t.id === updated.id ? updated : t));
  }

  async deleteTask(id: string): Promise<void> {
    const done = await this.run(async () => {
      await api.deleteTask(id);
      return true;
    });
    if (!done) return;

    this.tasks = this.tasks.filter((t) => t.id !== id);
    this.calendarTasks = this.calendarTasks.filter((t) => t.id !== id);
    if (this.selectedTaskId === id) this.selectedTaskId = null;
    if (this.editingTaskId === id) this.editingTaskId = null;
  }

  toggleComplete(task: Task): Promise<void> {
    return this.updateTask(task.id, { completed: !task.completed });
  }

  /**
   * Move/reordena uma tarefa para `sectionId`, inserindo antes de
   * `beforeTaskId` (ou no fim quando `null`), calculando a nova `position`.
   */
  async moveTaskBefore(
    taskId: string,
    sectionId: string | null,
    beforeTaskId: string | null,
  ): Promise<void> {
    const destination = this.tasksInSection(sectionId).filter((t) => t.id !== taskId);

    let index = destination.length;
    if (beforeTaskId) {
      const found = destination.findIndex((t) => t.id === beforeTaskId);
      if (found >= 0) index = found;
    }

    const before = destination[index - 1]?.position;
    const after = destination[index]?.position;

    await this.updateTask(taskId, {
      section_id: sectionId,
      position: positionBetween(before, after),
    });
  }

  openTask(id: string): void {
    this.editingTaskId = id;
    void this.loadTaskDetails(id);
  }

  /** Abre uma tarefa de qualquer projeto (ex.: clicada no calendário global). */
  async openTaskInProject(projectId: string, taskId: string): Promise<void> {
    if (projectId !== this.selectedProjectId) {
      await this.selectProject(projectId);
    }
    this.openTask(taskId);
  }

  closeTask(): void {
    this.editingTaskId = null;
    this.taskComments = [];
  }

  // --- Fase 4: etiquetas -----------------------------------------------------

  async createLabel(name: string, color?: string): Promise<void> {
    const pid = this.selectedProjectId;
    if (!pid) return;
    const label = await this.run(() => api.createLabel(pid, { name, color }));
    if (!label) return;
    this.labels = [...this.labels, label];
  }

  async deleteLabel(id: string): Promise<void> {
    const done = await this.run(async () => {
      await api.deleteLabel(id);
      return true;
    });
    if (!done) return;
    this.labels = this.labels.filter((l) => l.id !== id);
    this.taskLabels = this.taskLabels.filter((tl) => tl.label_id !== id);
  }

  async toggleTaskLabel(taskId: string, labelId: string): Promise<void> {
    const attached = this.isLabelAttached(taskId, labelId);
    const done = await this.run(async () => {
      if (attached) await api.detachLabel(taskId, labelId);
      else await api.attachLabel(taskId, labelId);
      return true;
    });
    if (!done) return;

    if (attached) {
      this.taskLabels = this.taskLabels.filter(
        (tl) => !(tl.task_id === taskId && tl.label_id === labelId),
      );
    } else {
      this.taskLabels = [...this.taskLabels, { task_id: taskId, label_id: labelId }];
    }
  }

  // --- Fase 4: comentários e checklist --------------------------------------

  async loadTaskDetails(taskId: string): Promise<void> {
    const comments = await this.run(() => api.listComments(taskId));
    if (!comments) return;
    this.taskComments = comments;
  }

  async createComment(body: string): Promise<void> {
    const taskId = this.editingTaskId;
    if (!taskId) return;
    const comment = await this.run(() => api.createComment(taskId, { body }));
    if (!comment) return;
    this.taskComments = [...this.taskComments, comment];
  }

  async deleteComment(id: string): Promise<void> {
    const done = await this.run(async () => {
      await api.deleteComment(id);
      return true;
    });
    if (!done) return;
    this.taskComments = this.taskComments.filter((c) => c.id !== id);
  }

  async createChecklistItem(content: string): Promise<void> {
    const taskId = this.editingTaskId;
    if (!taskId) return;
    await this.addChecklistItem(taskId, content);
  }

  /** Adiciona um item de checklist a uma tarefa específica (ex.: pelo card). */
  async addChecklistItem(taskId: string, content: string): Promise<void> {
    const item = await this.run(() => api.createChecklistItem(taskId, { content }));
    if (!item) return;
    this.checklistItems = [...this.checklistItems, item];
  }

  async updateChecklistItem(id: string, patch: UpdateChecklistItem): Promise<void> {
    const updated = await this.run(() => api.updateChecklistItem(id, patch));
    if (!updated) return;
    this.checklistItems = this.checklistItems.map((i) => (i.id === updated.id ? updated : i));
  }

  async deleteChecklistItem(id: string): Promise<void> {
    const done = await this.run(async () => {
      await api.deleteChecklistItem(id);
      return true;
    });
    if (!done) return;
    this.checklistItems = this.checklistItems.filter((i) => i.id !== id);
  }
}

export const store = new Store();
