<script lang="ts">
  import { store } from '../store.svelte.js';
  import { autofocus, composerKeys } from '../actions';
  import TaskCard from './TaskCard.svelte';
  import Icon from './Icon.svelte';
  import Select from './Select.svelte';
  import ViewSwitch from './ViewSwitch.svelte';
  import type { Task } from '../types';

  /** `tasks` inclui todas as tarefas a exibir; `global` mostra o projeto e
   *  permite escolher onde criar (usado na aba da Agenda). */
  let { tasks, global = false }: { tasks: Task[]; global?: boolean } = $props();

  const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  const MONTHS = [
    'janeiro',
    'fevereiro',
    'março',
    'abril',
    'maio',
    'junho',
    'julho',
    'agosto',
    'setembro',
    'outubro',
    'novembro',
    'dezembro',
  ];

  type Day = { key: string; day: number; inMonth: boolean; weekday: number };

  function pad(n: number): string {
    return n < 10 ? `0${n}` : String(n);
  }

  /** Dia da semana (0 = domingo) de uma data local, sem conversões de fuso. */
  function weekdayOf(year: number, month: number, day: number): number {
    return new Date(year, month, day).getDay();
  }

  /** Chave de data pura (YYYY-MM-DD), sem conversões de fuso. */
  function dateKey(year: number, month: number, day: number): string {
    return `${year}-${pad(month + 1)}-${pad(day)}`;
  }

  function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
    const total = year * 12 + month + delta;
    return { year: Math.floor(total / 12), month: ((total % 12) + 12) % 12 };
  }

  const now = new Date();
  let year = $state(now.getFullYear());
  let month = $state(now.getMonth()); // 0-11
  let dragOverDay = $state<string | null>(null);
  /** Dia (YYYY-MM-DD) cujo composer de nova tarefa está aberto. */
  let addingDay = $state<string | null>(null);
  let newTitle = $state('');
  /** Projeto-alvo ao criar pela aba global (a tarefa vai para a Inbox dele). */
  let newProjectId = $state<string | null>(null);

  const projects = $derived(store.visibleProjects.filter((p) => !p.is_journal));

  const todayKey = dateKey(now.getFullYear(), now.getMonth(), now.getDate());
  const monthLabel = $derived(`${MONTHS[month]} de ${year}`);

  // Dias do mês visível que têm anotação nas Notas (para mostrar o ícone).
  const monthStart = $derived(dateKey(year, month, 1));
  const monthEnd = $derived(dateKey(year, month, new Date(year, month + 1, 0).getDate()));
  $effect(() => {
    void store.loadJournalDates(monthStart, monthEnd);
  });

  /** Só tarefas com vencimento entram no calendário (mesmos cards do board). */
  const datedTasks = $derived(tasks.filter((t) => t.due_date !== null));

  /** Agrupa por dia (YYYY-MM-DD), casando por igualdade de string. */
  const tasksByDay = $derived.by(() => {
    const map = new Map<string, Task[]>();
    for (const task of datedTasks) {
      const key = task.due_date;
      if (!key) continue;
      const list = map.get(key);
      if (list) list.push(task);
      else map.set(key, [task]);
    }
    return map;
  });

  /** Células do mês visível, incluindo dias dos meses vizinhos. */
  const days = $derived.by(() => {
    const cells: Day[] = [];
    const startWeekday = new Date(year, month, 1).getDay(); // 0 = domingo
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const prev = shiftMonth(year, month, -1);
    const daysInPrev = new Date(prev.year, prev.month + 1, 0).getDate();
    for (let i = startWeekday - 1; i >= 0; i--) {
      const day = daysInPrev - i;
      cells.push({
        key: dateKey(prev.year, prev.month, day),
        day,
        inMonth: false,
        weekday: weekdayOf(prev.year, prev.month, day),
      });
    }

    for (let day = 1; day <= daysInMonth; day++) {
      cells.push({
        key: dateKey(year, month, day),
        day,
        inMonth: true,
        weekday: weekdayOf(year, month, day),
      });
    }

    const next = shiftMonth(year, month, 1);
    let nextDay = 1;
    while (cells.length % 7 !== 0) {
      cells.push({
        key: dateKey(next.year, next.month, nextDay),
        day: nextDay,
        inMonth: false,
        weekday: weekdayOf(next.year, next.month, nextDay),
      });
      nextDay++;
    }
    return cells;
  });

  /** Colunas de dias da semana a exibir (sáb/dom somem quando desativados). */
  const weekdayHeads = $derived(
    WEEKDAYS.map((label, index) => ({ label, index })).filter(
      (w) => store.calendarShowWeekends || (w.index !== 0 && w.index !== 6),
    ),
  );

  /** Células efetivamente renderizadas no grid. */
  const visibleDays = $derived(
    store.calendarShowWeekends
      ? days
      : days.filter((d) => d.weekday !== 0 && d.weekday !== 6),
  );

  function previousMonth() {
    const p = shiftMonth(year, month, -1);
    year = p.year;
    month = p.month;
  }

  function nextMonth() {
    const n = shiftMonth(year, month, 1);
    year = n.year;
    month = n.month;
  }

  function goToday() {
    year = now.getFullYear();
    month = now.getMonth();
  }

  function onDragOver(event: DragEvent, key: string) {
    event.preventDefault();
    dragOverDay = key;
  }

  function onDragLeave(event: DragEvent, key: string) {
    const target = event.relatedTarget as Node | null;
    if (target && (event.currentTarget as HTMLElement).contains(target)) return;
    if (dragOverDay === key) dragOverDay = null;
  }

  function onDrop(event: DragEvent, key: string) {
    event.preventDefault();
    dragOverDay = null;
    const taskId = event.dataTransfer?.getData('text/plain');
    if (taskId) {
      // Soltar num dia = define o vencimento da tarefa.
      store.updateTask(taskId, { due_date: key });
    }
  }

  /** Abre o composer de nova tarefa no dia, já com o vencimento preenchido. */
  function startAdding(key: string) {
    if (addingDay === key) return;
    addingDay = key;
    newTitle = '';
    if (global) {
      newProjectId = store.selectedProjectId ?? projects[0]?.id ?? null;
    }
  }

  /** Clicar no dia fora de um card existente abre o composer (evita resetar o texto). */
  function onDayClick(event: MouseEvent, key: string) {
    if (isDayChrome(event.target)) return;
    startAdding(key);
  }

  /** Mesma ação do clique, via teclado (Enter/Espaço) quando o dia está focado. */
  function onDayKeydown(event: KeyboardEvent, key: string) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    if (isDayChrome(event.target)) return;
    event.preventDefault();
    startAdding(key);
  }

  /** Cliques dentro de cards ou elementos flutuantes (composer, popover, menu) não contam. */
  function isDayChrome(target: EventTarget | null): boolean {
    const el = target as HTMLElement | null;
    return !!el?.closest(
      '.card, .day-composer, .checklist-pop, .pop-backdrop, .note-dot, .context-menu, .menu-backdrop',
    );
  }

  function cancelAdding() {
    addingDay = null;
    newTitle = '';
  }

  // Esc fecha o balão de nova tarefa mesmo com o foco fora do campo (ex.: no
  // seletor de projeto, no modo global). Com o modal de edição aberto, ele tem
  // prioridade e trata o Esc sozinho.
  $effect(() => {
    if (addingDay === null || store.editingTaskId) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      cancelAdding();
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  });

  async function submitNew(event: SubmitEvent, key: string) {
    event.preventDefault();
    const value = newTitle.trim();
    if (!value) return;
    // Cria na Inbox do projeto, com o próprio dia como vencimento.
    if (global) {
      const projectId = newProjectId ?? store.selectedProjectId;
      if (!projectId) return;
      await store.createTaskInProject(projectId, {
        title: value,
        section_id: null,
        due_date: key,
      });
    } else {
      await store.createTask({ title: value, section_id: null, due_date: key });
    }
    newTitle = '';
    // Mantém aberto para adicionar várias em sequência.
  }

  /**
   * Marca o dia com `scrolled-above`/`scrolled-below` quando há cards fora da
   * área visível. O CSS usa essas classes para desenhar um fade nas bordas.
   */
  function scrollFade(node: HTMLElement) {
    const update = () => {
      const above = node.scrollTop > 4;
      const below = node.scrollTop + node.clientHeight + 4 < node.scrollHeight;
      node.classList.toggle('scrolled-above', above);
      node.classList.toggle('scrolled-below', below);
    };

    node.addEventListener('scroll', update, { passive: true });
    const resize = new ResizeObserver(update);
    resize.observe(node);
    const mutate = new MutationObserver(update);
    mutate.observe(node, { childList: true, subtree: true });
    update();

    return {
      destroy() {
        node.removeEventListener('scroll', update);
        resize.disconnect();
        mutate.disconnect();
      },
    };
  }
</script>

<div class="calendar" class:no-weekends={!store.calendarShowWeekends}>
  <header class="calendar-header">
    <div class="nav">
      <button class="ghost" title="Mês anterior" onclick={previousMonth}>‹</button>
      <button class="ghost" title="Próximo mês" onclick={nextMonth}>›</button>
    </div>
    <h2 class="month">{monthLabel}</h2>
    <div class="tools">
      <button class="ghost" onclick={goToday}>Hoje</button>
      {#if !global}
        <ViewSwitch />
      {/if}
    </div>
  </header>

  {#if datedTasks.length === 0}
    <p class="hint">Nenhuma tarefa com vencimento. Defina um prazo para vê-la aqui.</p>
  {/if}

  <div class="weekdays">
    {#each weekdayHeads as weekday (weekday.index)}
      <span class="weekday">{weekday.label}</span>
    {/each}
  </div>

  <div class="grid" role="grid" aria-label="Calendário">
    {#each visibleDays as day (day.key)}
      <div
        class="day"
        role="gridcell"
        tabindex="-1"
        class:out={!day.inMonth}
        class:today={day.key === todayKey}
        class:dragover={dragOverDay === day.key}
        onclick={(event) => onDayClick(event, day.key)}
        onkeydown={(event) => onDayKeydown(event, day.key)}
        ondragover={(event) => onDragOver(event, day.key)}
        ondragleave={(event) => onDragLeave(event, day.key)}
        ondrop={(event) => onDrop(event, day.key)}
      >
        <div class="day-header">
          <button
            class="add-day"
            title="Adicionar tarefa neste dia"
            aria-label="Adicionar tarefa neste dia"
            onclick={() => startAdding(day.key)}
          >
            +
          </button>
          <span class="day-right">
            {#if store.journalDates.includes(day.key)}
              <button
                class="note-dot"
                title="Abrir as Notas do dia"
                aria-label="Abrir as Notas do dia"
                onclick={() => store.openJournal(day.key)}
              >
                <Icon name="notes" size="0.95em" />
              </button>
            {/if}
            <span class="day-number">{day.day}</span>
          </span>
        </div>
        {#if addingDay === day.key}
          <form class="day-composer" onsubmit={(event) => submitNew(event, day.key)}>
            {#if global}
              <Select
                compact
                bind:value={newProjectId}
                ariaLabel="Projeto da nova tarefa"
                options={projects.map((project) => ({ value: project.id, label: project.name }))}
              />
            {/if}
            <input
              bind:value={newTitle}
              placeholder="Nova tarefa"
              aria-label="Título da nova tarefa"
              use:autofocus
              use:composerKeys={cancelAdding}
            />
            <div class="composer-row">
              <button type="submit" class="primary" title="Adicionar">Adicionar</button>
              <button type="button" class="ghost" title="Cancelar" onclick={cancelAdding}>×</button>
            </div>
          </form>
        {/if}
        <div class="day-cards" use:scrollFade>
          {#each tasksByDay.get(day.key) ?? [] as task (task.id)}
            <TaskCard
              {task}
              mode="calendar"
              {global}
              showProject={global && store.showProjectOnAgenda}
            />
          {/each}
        </div>
      </div>
    {/each}
  </div>
</div>

<style>
  .calendar {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 12px;
    min-height: 0;
  }

  .calendar-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .calendar-header .month {
    margin: 0;
    font-size: 18px;
    text-transform: capitalize;
  }

  .tools {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-left: auto;
  }

  .nav {
    display: flex;
    gap: 6px;
  }

  .weekdays {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: var(--calendar-gap, 6px);
  }

  .weekday {
    text-align: center;
    color: var(--muted);
    font-size: 12px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .grid {
    display: grid;
    flex: 1;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    grid-auto-rows: minmax(0, 1fr);
    gap: var(--calendar-gap, 6px);
    min-height: 0;
  }

  /* Sem fins de semana: o grid passa a ter 5 colunas (seg a sex). */
  .calendar.no-weekends .weekdays,
  .calendar.no-weekends .grid {
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }

  .day {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-height: 0;
    padding: var(--calendar-cell-pad, 6px);
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--panel);
    cursor: pointer;
  }

  .day.out {
    opacity: 0.45;
  }

  .day.today {
    border-color: var(--accent);
  }

  .day.dragover {
    border-color: var(--accent);
    background: var(--accent-soft);
  }

  .day-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }

  .add-day {
    width: 20px;
    height: 20px;
    padding: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 6px;
    background: transparent;
    border-color: transparent;
    color: var(--muted);
    font-size: 15px;
    line-height: 1;
    opacity: 0.5;
    transition: opacity 0.12s;
  }

  .day:hover .add-day,
  .add-day:focus-visible {
    opacity: 1;
  }

  .day-number {
    color: var(--muted);
    font-size: 12px;
  }

  .day-right {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .note-dot {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    background: transparent;
    border: none;
    color: var(--accent);
    cursor: pointer;
    opacity: 0.85;
  }

  .note-dot:hover {
    opacity: 1;
  }

  .day-composer {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .day-composer input {
    padding: 4px 6px;
    font-size: 13px;
  }

  .composer-row {
    display: flex;
    gap: 4px;
  }

  .composer-row button {
    padding: 2px 8px;
    font-size: 12px;
  }

  .day.today .day-number {
    color: var(--accent);
    font-weight: 600;
  }

  .day-cards {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-height: 0;
    overflow-y: auto;
    padding-right: 2px;
    /* O dia é compacto: rola com a roda/trackpad, mas sem barra visível. */
    scrollbar-width: none; /* Firefox */
  }

  .day-cards::-webkit-scrollbar {
    display: none; /* WebKit (Tauri/WebKitGTK) */
  }

  /* Fade suave nas bordas quando há cards escondidos pela rolagem. */
  .day-cards:global(.scrolled-below) {
    -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 20px), transparent);
    mask-image: linear-gradient(to bottom, #000 calc(100% - 20px), transparent);
  }

  .day-cards:global(.scrolled-above) {
    -webkit-mask-image: linear-gradient(to top, #000 calc(100% - 20px), transparent);
    mask-image: linear-gradient(to top, #000 calc(100% - 20px), transparent);
  }

  .day-cards:global(.scrolled-above.scrolled-below) {
    -webkit-mask-image: linear-gradient(
      to bottom,
      transparent 0,
      #000 20px,
      #000 calc(100% - 20px),
      transparent 100%
    );
    mask-image: linear-gradient(
      to bottom,
      transparent 0,
      #000 20px,
      #000 calc(100% - 20px),
      transparent 100%
    );
  }

  .hint {
    margin: 0;
    color: var(--muted);
    font-size: 13px;
  }
</style>
