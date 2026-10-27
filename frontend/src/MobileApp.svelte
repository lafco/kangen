<script lang="ts">
  import { onMount } from 'svelte';
  import { store } from './lib/store.svelte.js';
  import { fontStack } from './lib/fonts';
  import { applyPreferences } from './lib/preferences';
  import Icon from './lib/components/Icon.svelte';
  import ProfileAvatar from './lib/components/ProfileAvatar.svelte';
  import Select from './lib/components/Select.svelte';
  import TaskModal from './lib/components/TaskModal.svelte';
  import type { Task } from './lib/types';

  const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  /** Quantos dias à frente a agenda mostra (a partir de hoje). */
  const HORIZON = 30;

  function pad(n: number): string {
    return n < 10 ? `0${n}` : String(n);
  }

  /** Chave de data local (YYYY-MM-DD), sem conversões de fuso. */
  function dateKey(d: Date): string {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function todayKey(): string {
    return dateKey(new Date());
  }

  function shiftDay(key: string, delta: number): string {
    const [y, m, d] = key.split('-').map(Number);
    return dateKey(new Date(y, m - 1, d + delta));
  }

  function parseKey(key: string): { year: number; month: number; day: number } {
    const [y, m, d] = key.split('-').map(Number);
    return { year: y, month: m - 1, day: d };
  }

  function weekdayOf(key: string): number {
    const { year, month, day } = parseKey(key);
    return new Date(year, month, day).getDay();
  }

  function dayLabel(key: string): string {
    const { month, day } = parseKey(key);
    return `${WEEKDAYS[weekdayOf(key)]}, ${day} de ${MONTHS[month]}`;
  }

  const today = todayKey();

  /** Projetos disponíveis para criar um card (exclui o container das Notas). */
  const projects = $derived(store.visibleProjects.filter((p) => !p.is_journal));

  /** Dias exibidos: hoje + os próximos dias. */
  const days = $derived.by(() => {
    const list: string[] = [];
    for (let i = 0; i < HORIZON; i++) list.push(shiftDay(today, i));
    return list;
  });

  /** Cards com vencimento, já restritos aos projetos visíveis do perfil. */
  const datedTasks = $derived(
    store.visibleCalendarTasks.filter(
      (t) => t.due_date !== null && (!store.calendarHideCompleted || !t.completed),
    ),
  );

  /** Cards vencidos (antes de hoje) ainda em aberto. */
  const overdue = $derived.by(() =>
    store.visibleCalendarTasks
      .filter((t) => t.due_date !== null && t.due_date < today && !t.completed)
      .sort((a, b) =>
        a.due_date! < b.due_date!
          ? -1
          : a.due_date! > b.due_date!
            ? 1
            : a.due_position - b.due_position,
      ),
  );

  /** Cards agrupados por dia (YYYY-MM-DD), com abertos antes dos concluídos. */
  const tasksByDay = $derived.by(() => {
    const map = new Map<string, Task[]>();
    for (const task of datedTasks) {
      const key = task.due_date!;
      const list = map.get(key);
      if (list) list.push(task);
      else map.set(key, [task]);
    }
    for (const list of map.values()) {
      list.sort((a, b) =>
        a.completed === b.completed ? a.due_position - b.due_position : a.completed ? 1 : -1,
      );
    }
    return map;
  });

  // Estado do composer de nova tarefa (um por dia).
  let addingDay = $state<string | null>(null);
  let newTitle = $state('');
  let newProjectId = $state<string | null>(null);

  onMount(() => {
    void store.initialize();
  });

  // Aplica o tema/fonte/cor salvos (mesmo que o app desktop).
  $effect(() => {
    const root = document.documentElement;
    root.style.setProperty('--font-app', fontStack(store.fontFamily));
    applyPreferences(root, {
      boardCardSize: store.boardCardSize,
      agendaCardSize: store.agendaCardSize,
      badgeStyle: store.badgeStyle,
      badgeRadius: store.badgeRadius,
      categoryStyle: store.categoryStyle,
      categoryRadius: store.categoryRadius,
      fontSize: store.fontSize,
      fontWeight: store.fontWeight,
      sectionWidth: store.sectionWidth,
      sectionSurface: store.sectionSurface,
      sidebarWidth: store.sidebarWidth,
      sidebarSurface: store.sidebarSurface,
      calendarDensity: store.calendarDensity,
      calendarShowWeekends: store.calendarShowWeekends,
      theme: store.theme,
      accentColor: store.accentColor,
    });
  });

  function startAdding(day: string): void {
    addingDay = day;
    newTitle = '';
    newProjectId = projects[0]?.id ?? null;
  }

  function cancelAdding(): void {
    addingDay = null;
    newTitle = '';
  }

  async function submitNew(day: string, event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    const projectId = newProjectId ?? projects[0]?.id;
    if (!projectId) return;
    await store.createTaskInProject(projectId, {
      title,
      section_id: null,
      due_date: day,
    });
    newTitle = '';
    addingDay = null;
  }

  function openTask(task: Task): void {
    void store.openTaskInProject(task.project_id, task.id);
  }

  function projectOf(task: Task) {
    return store.projects.find((p) => p.id === task.project_id) ?? null;
  }

  function projectColor(task: Task): string {
    return projectOf(task)?.color ?? 'var(--accent)';
  }
</script>

{#snippet cardRow(task: Task)}
  <li class="card-row" class:done={task.completed}>
    <button
      class="check"
      class:done={task.completed}
      aria-label={task.completed ? 'Reabrir' : 'Concluir'}
      onclick={() => void store.toggleComplete(task)}
    >
      {task.completed ? '✓' : ''}
    </button>
    <button class="card-body" onclick={() => openTask(task)}>
      <span class="dot" style="--c: {projectColor(task)}"></span>
      <span class="card-title">{task.title}</span>
      {#if store.showProjectOnAgenda && projectOf(task)}
        <span class="project-name" style="--c: {projectColor(task)}">{projectOf(task)!.name}</span>
      {/if}
    </button>
  </li>
{/snippet}

<div class="mobile">
  <header class="topbar">
    <h1>Agenda</h1>
    <div class="tools">
      <button
        class="ghost"
        class:active={store.calendarHideCompleted}
        title={store.calendarHideCompleted ? 'Mostrar tarefas concluídas' : 'Ocultar tarefas concluídas'}
        aria-label={store.calendarHideCompleted ? 'Mostrar tarefas concluídas' : 'Ocultar tarefas concluídas'}
        aria-pressed={store.calendarHideCompleted}
        onclick={() => (store.calendarHideCompleted = !store.calendarHideCompleted)}
      >
        <Icon name="eye-off" size="1.2em" />
      </button>
      <div class="profiles" role="group" aria-label="Perfil ativo">
        <button
          class:active={store.profile === 'me'}
          aria-label="Ver projetos do perfil Lindo"
          aria-pressed={store.profile === 'me'}
          onclick={() => void store.setProfile('me')}
        >
          <ProfileAvatar icon={store.meAvatar} size="1.5em" />
        </button>
        <button
          class:active={store.profile === 'her'}
          aria-label="Ver projetos do perfil Linda"
          aria-pressed={store.profile === 'her'}
          onclick={() => void store.setProfile('her')}
        >
          <ProfileAvatar icon={store.herAvatar} size="1.5em" />
        </button>
      </div>
    </div>
  </header>

  {#if store.error}
    <div class="banner">
      <span>{store.error}</span>
      <button class="ghost" onclick={() => (store.error = null)}>fechar</button>
    </div>
  {/if}

  {#if store.loading}
    <p class="placeholder">Carregando…</p>
  {:else}
    <main class="agenda">
      {#if overdue.length > 0}
        <section class="group overdue">
          <h2 class="group-title">Atrasadas</h2>
          <ul class="cards">
            {#each overdue as task (task.id)}
              {@render cardRow(task)}
            {/each}
          </ul>
        </section>
      {/if}

      {#each days as day (day)}
        <section class="group" class:today={day === today}>
          <header class="day-header">
            <button
              class="add"
              aria-label="Adicionar tarefa neste dia"
              onclick={() => startAdding(day)}
            >
              <Icon name="plus" size="1em" />
            </button>
            <h2 class="day-label">
              <span>{dayLabel(day)}</span>
              {#if day === today}<span class="badge-today">hoje</span>{/if}
            </h2>
          </header>

          {#if addingDay === day}
            <form class="composer" onsubmit={(e) => submitNew(day, e)}>
              <Select
                compact
                bind:value={newProjectId}
                ariaLabel="Projeto da nova tarefa"
                options={projects.map((p) => ({ value: p.id, label: p.name }))}
              />
              <input
                bind:value={newTitle}
                placeholder="Nova tarefa"
                aria-label="Título da nova tarefa"
              />
              <div class="composer-actions">
                <button type="submit" class="primary">Adicionar</button>
                <button type="button" class="ghost" onclick={cancelAdding}>Cancelar</button>
              </div>
            </form>
          {/if}

          {#if tasksByDay.get(day)?.length}
            <ul class="cards">
              {#each tasksByDay.get(day) ?? [] as task (task.id)}
                {@render cardRow(task)}
              {/each}
            </ul>
          {/if}
        </section>
      {/each}
    </main>
  {/if}
</div>

<TaskModal />

<style>
  .mobile {
    display: flex;
    flex-direction: column;
    height: 100%;
    padding-top: env(safe-area-inset-top);
  }

  .topbar {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 14px;
    padding-left: max(14px, env(safe-area-inset-left));
    padding-right: max(14px, env(safe-area-inset-right));
    border-bottom: 1px solid var(--border);
    background: var(--panel);
  }

  .topbar h1 {
    margin: 0;
    font-size: 18px;
    font-weight: 700;
  }

  .tools {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .profiles {
    display: flex;
    gap: 4px;
  }

  .profiles button {
    padding: 3px;
    border-radius: 999px;
    border-color: transparent;
    background: transparent;
  }

  .profiles button.active {
    border-color: var(--accent);
  }

  .tools .ghost {
    padding: 6px 8px;
  }

  .tools .ghost.active {
    --btn-fg: var(--accent);
  }

  .banner {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin: 8px 12px 0;
    padding: 8px 12px;
    border: 1px solid var(--danger);
    border-radius: 10px;
    background: var(--danger-bg);
    color: var(--danger-text);
  }

  .placeholder {
    padding: 48px;
    color: var(--muted);
    text-align: center;
  }

  .agenda {
    flex: 1;
    overflow-y: auto;
    padding: 4px 12px calc(24px + env(safe-area-inset-bottom));
    padding-left: max(12px, env(safe-area-inset-left));
    padding-right: max(12px, env(safe-area-inset-right));
  }

  .group {
    margin-top: 20px;
  }

  .group-title {
    margin: 0 0 6px;
    padding: 0 4px;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--danger);
  }

  .day-header {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 4px 6px;
  }

  .add {
    flex: none;
    width: 28px;
    height: 28px;
    padding: 0;
    justify-content: center;
    border-radius: 999px;
    border-color: transparent;
    background: var(--accent-soft);
    color: var(--accent);
  }

  .day-label {
    display: flex;
    align-items: baseline;
    gap: 8px;
    margin: 0;
    font-size: 14px;
    font-weight: 600;
  }

  .day-label span:first-child {
    text-transform: capitalize;
  }

  .badge-today {
    font-size: 11px;
    font-weight: 600;
    color: var(--accent);
  }

  .cards {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .card-row {
    display: flex;
    align-items: stretch;
    gap: 0;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--panel);
    overflow: hidden;
  }

  .card-row.done {
    opacity: 0.62;
  }

  .check {
    flex: none;
    width: 44px;
    min-height: 44px;
    justify-content: center;
    border: none;
    border-radius: 0;
    background: transparent;
    color: var(--muted);
    font-size: 16px;
  }

  .check.done {
    color: var(--ok);
  }

  .card-body {
    flex: 1;
    min-width: 0;
    align-items: center;
    gap: 8px;
    padding: 10px 12px;
    border: none;
    border-radius: 0;
    background: transparent;
    text-align: left;
    font-weight: 400;
    color: var(--text);
  }

  .dot {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--c, var(--accent));
  }

  .card-title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .card-row.done .card-title {
    text-decoration: line-through;
  }

  .project-name {
    flex: none;
    max-width: 40%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12px;
    color: var(--c, var(--muted));
  }

  .composer {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-bottom: 8px;
    padding: 10px;
    border: 1px solid var(--accent);
    border-radius: 12px;
    background: var(--panel);
  }

  .composer input {
    min-height: 44px;
  }

  .composer-actions {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
  }

  .composer-actions button {
    min-height: 40px;
  }
</style>
