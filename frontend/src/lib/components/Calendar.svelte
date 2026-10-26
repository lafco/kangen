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

  /** Separa uma chave de data (YYYY-MM-DD) em partes locais. */
  function parseKey(key: string): { year: number; month: number; day: number } {
    const [year, month, day] = key.split('-').map(Number);
    return { year, month: month - 1, day };
  }

  /** Desloca uma data em dias, sem conversões de fuso. */
  function shiftDay(key: string, delta: number): string {
    const { year, month, day } = parseKey(key);
    const date = new Date(year, month, day + delta);
    return dateKey(date.getFullYear(), date.getMonth(), date.getDate());
  }

  /** Domingo da semana que contém a data. */
  function startOfWeek(key: string): string {
    const { year, month, day } = parseKey(key);
    return shiftDay(key, -weekdayOf(year, month, day));
  }

  const now = new Date();
  let year = $state(now.getFullYear());
  let month = $state(now.getMonth()); // 0-11
  let dragOverDay = $state<string | null>(null);
  /** Dia (YYYY-MM-DD) cujo composer de nova tarefa está aberto. */
  let addingDay = $state<string | null>(null);
  /** Dia selecionado: o primeiro clique apenas seleciona; o segundo abre o composer. */
  let selectedDay = $state<string | null>(null);
  let newTitle = $state('');
  /** Projeto-alvo ao criar pela aba global (a tarefa vai para a Inbox dele). */
  let newProjectId = $state<string | null>(null);

  const projects = $derived(store.visibleProjects.filter((p) => !p.is_journal));

  const todayKey = dateKey(now.getFullYear(), now.getMonth(), now.getDate());
  /** Dia de referência da semana visível (a semana vai de domingo a sábado). */
  let weekAnchor = $state(todayKey);
  const weekStart = $derived(startOfWeek(weekAnchor));
  const monthLabel = $derived(`${MONTHS[month]} de ${year}`);
  const weekLabel = $derived.by(() => {
    const start = parseKey(weekStart);
    const end = parseKey(shiftDay(weekStart, 6));
    if (start.month === end.month) {
      return `${start.day} – ${end.day} de ${MONTHS[start.month]} de ${start.year}`;
    }
    return `${start.day} de ${MONTHS[start.month]} – ${end.day} de ${MONTHS[end.month]} de ${end.year}`;
  });
  const rangeLabel = $derived(store.calendarViewMode === 'week' ? weekLabel : monthLabel);

  // Dias do intervalo visível que têm anotação nas Notas (para mostrar o ícone).
  const rangeStart = $derived(
    store.calendarViewMode === 'week' ? weekStart : dateKey(year, month, 1),
  );
  const rangeEnd = $derived(
    store.calendarViewMode === 'week'
      ? shiftDay(weekStart, 6)
      : dateKey(year, month, new Date(year, month + 1, 0).getDate()),
  );
  $effect(() => {
    void store.loadJournalDates(rangeStart, rangeEnd);
  });

  /** Só tarefas com vencimento entram no calendário (mesmos cards do board). */
  const datedTasks = $derived(
    tasks.filter(
      (t) => t.due_date !== null && (!store.calendarHideCompleted || !t.completed),
    ),
  );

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
    // A ordem é somente a manual (`due_position`), nunca por seção/created_at.
    for (const list of map.values()) {
      list.sort(
        (a, b) =>
          (a.due_position ?? 0) - (b.due_position ?? 0) ||
          a.created_at.localeCompare(b.created_at),
      );
    }
    return map;
  });

  /** Células do período visível: uma linha com a semana ou o grid do mês. */
  const days = $derived.by(() => {
    const cells: Day[] = [];

    if (store.calendarViewMode === 'week') {
      for (let i = 0; i < 7; i++) {
        const key = shiftDay(weekStart, i);
        const { year: y, month: m, day } = parseKey(key);
        cells.push({ key, day, inMonth: true, weekday: weekdayOf(y, m, day) });
      }
      return cells;
    }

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

  function previousPeriod() {
    if (store.calendarViewMode === 'week') {
      weekAnchor = shiftDay(weekAnchor, -7);
    } else {
      const p = shiftMonth(year, month, -1);
      year = p.year;
      month = p.month;
    }
    cancelAdding();
  }

  function nextPeriod() {
    if (store.calendarViewMode === 'week') {
      weekAnchor = shiftDay(weekAnchor, 7);
    } else {
      const n = shiftMonth(year, month, 1);
      year = n.year;
      month = n.month;
    }
    cancelAdding();
  }

  function goToday() {
    year = now.getFullYear();
    month = now.getMonth();
    weekAnchor = todayKey;
    cancelAdding();
  }

  /** Alterna entre a visão mensal (padrão) e a semanal. */
  function setMode(mode: 'month' | 'week') {
    if (store.calendarViewMode === mode) return;
    if (mode === 'week') {
      const inVisibleMonth = selectedDay?.startsWith(`${year}-${pad(month + 1)}-`) ?? false;
      const isCurrentMonth = year === now.getFullYear() && month === now.getMonth();
      weekAnchor = inVisibleMonth && selectedDay
        ? selectedDay
        : isCurrentMonth
          ? todayKey
          : dateKey(year, month, 1);
    } else {
      const anchor = parseKey(weekAnchor);
      year = anchor.year;
      month = anchor.month;
    }
    store.calendarViewMode = mode;
    cancelAdding();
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
      // Soltar no fundo do dia = muda o vencimento e vai para o fim do dia.
      store.moveTaskToDay(taskId, key, null);
    }
  }

  /** Abre o composer de nova tarefa no dia, já com o vencimento preenchido. */
  function startAdding(key: string) {
    if (addingDay === key) return;
    selectedDay = key;
    addingDay = key;
    newTitle = '';
    if (global) {
      newProjectId = store.selectedProjectId ?? projects[0]?.id ?? null;
    }
  }

  /**
   * O primeiro clique em um dia apenas o seleciona; o segundo clique no mesmo
   * dia abre o composer. Isso evita abrir a criação de card por clique acidental.
   */
  function onDayClick(event: MouseEvent, key: string) {
    if (isDayChrome(event.target)) return;
    if (selectedDay === key) {
      startAdding(key);
      return;
    }
    selectedDay = key;
  }

  /** Abertura via teclado (Enter/Espaço) é intencional e abre direto. */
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
      '.card, .day-composer, .checklist-pop, .pop-backdrop, .note-dot, .scroll-hint, .context-menu, .menu-backdrop',
    );
  }

  /** Rola a lista do dia em um card por clique no chevron. */
  function scrollCards(event: MouseEvent, direction: -1 | 1) {
    event.stopPropagation();
    const wrap = (event.currentTarget as HTMLElement).closest('.day-cards-wrap');
    const scroller = wrap?.querySelector<HTMLElement>('.day-cards');
    if (!scroller) return;
    const card = scroller.querySelector<HTMLElement>('.card');
    const step = card ? card.offsetHeight + 6 : scroller.clientHeight * 0.8;
    scroller.scrollBy({ top: direction * step, behavior: 'smooth' });
  }

  function cancelAdding() {
    addingDay = null;
    selectedDay = null;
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
    let created = false;
    if (global) {
      const projectId = newProjectId ?? store.selectedProjectId;
      if (!projectId) return;
      created = !!(await store.createTaskInProject(projectId, {
        title: value,
        section_id: null,
        due_date: key,
      }));
    } else {
      created = !!(await store.createTask({ title: value, section_id: null, due_date: key }));
    }
    // Fecha ao criar; em caso de erro mantém o texto para tentar de novo.
    if (created) cancelAdding();
  }

  /**
   * Marca o dia com `scrolled-above`/`scrolled-below` quando há cards fora da
   * área visível. O CSS usa essas classes para exibir um chevron nas bordas.
   */
  function scrollEdges(node: HTMLElement) {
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
      <button
        class="ghost"
        title={store.calendarViewMode === 'week' ? 'Semana anterior' : 'Mês anterior'}
        onclick={previousPeriod}>‹</button>
      <button
        class="ghost"
        title={store.calendarViewMode === 'week' ? 'Próxima semana' : 'Próximo mês'}
        onclick={nextPeriod}>›</button>
    </div>
    <h2 class="month">{rangeLabel}</h2>
    <div class="tools">
      <label
        class="hide-completed"
        class:active={store.calendarHideCompleted}
        title="Ocultar tarefas concluídas do calendário"
      >
        <input
          type="checkbox"
          bind:checked={store.calendarHideCompleted}
          aria-label="Ocultar tarefas concluídas do calendário"
        />
        <Icon name="eye-off" size="1.1em" />
      </label>
      <div class="mode-switch" role="group" aria-label="Visão do calendário">
        <button
          type="button"
          class:active={store.calendarViewMode === 'month'}
          aria-pressed={store.calendarViewMode === 'month'}
          onclick={() => setMode('month')}>Mês</button>
        <button
          type="button"
          class:active={store.calendarViewMode === 'week'}
          aria-pressed={store.calendarViewMode === 'week'}
          onclick={() => setMode('week')}>Semana</button>
      </div>
      <button class="ghost" onclick={goToday}>Hoje</button>
      {#if !global}
        <ViewSwitch />
      {/if}
    </div>
  </header>

  {#if datedTasks.length === 0}
    <p class="hint">
      {#if store.calendarHideCompleted && tasks.some((t) => t.due_date !== null && t.completed)}
        Nenhuma tarefa pendente com vencimento. Desmarque “Ocultar concluídas” para ver as concluídas.
      {:else}
        Nenhuma tarefa com vencimento. Defina um prazo para vê-la aqui.
      {/if}
    </p>
  {/if}

  <div class="weekdays">
    {#each weekdayHeads as weekday (weekday.index)}
      <span class="weekday">{weekday.label}</span>
    {/each}
  </div>

  <div class="grid" role="grid" aria-label={store.calendarViewMode === 'week' ? 'Semana' : 'Calendário'}>
    {#each visibleDays as day (day.key)}
      <div
        class="day"
        role="gridcell"
        tabindex="-1"
        class:out={!day.inMonth}
        class:today={day.key === todayKey}
        class:selected={selectedDay === day.key}
        class:dragover={dragOverDay === day.key}
        aria-selected={selectedDay === day.key}
        data-day={day.key}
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
            {#if store.calendarViewMode === 'week'}
              <span class="day-month">{MONTHS[parseKey(day.key).month].slice(0, 3)}</span>
            {/if}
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
        <div class="day-cards-wrap">
          <div class="day-cards" use:scrollEdges>
            {#each tasksByDay.get(day.key) ?? [] as task (task.id)}
              <TaskCard
                {task}
                mode="calendar"
                {global}
                showProject={global && store.showProjectOnAgenda}
              />
            {/each}
          </div>
          <button
            class="scroll-hint up"
            title="Ver tarefas acima"
            aria-label="Ver tarefas acima"
            onclick={(event) => scrollCards(event, -1)}
          ></button>
          <button
            class="scroll-hint down"
            title="Ver mais tarefas"
            aria-label="Ver mais tarefas"
            onclick={(event) => scrollCards(event, 1)}
          ></button>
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

  .hide-completed {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel-2);
    color: var(--muted);
    cursor: pointer;
    transition:
      color 0.15s,
      border-color 0.15s,
      background 0.15s;
  }

  .hide-completed:hover {
    color: var(--text);
  }

  .hide-completed.active {
    color: var(--accent);
    border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
    background: color-mix(in srgb, var(--accent) 10%, var(--panel-2));
  }

  .hide-completed:focus-within {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .hide-completed input {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    border: 0;
    opacity: 0;
    pointer-events: none;
  }

  /* Alternância Mês/Semana: trilho discreto no mesmo estilo do ViewSwitch. */
  .mode-switch {
    display: inline-flex;
    padding: 2px;
    border: 1px solid var(--border);
    border-radius: 9px;
    background: var(--panel-2);
  }

  .mode-switch button {
    padding: 4px 11px;
    border: 1px solid transparent;
    border-radius: 6px;
    background: transparent;
    color: var(--muted);
    font-size: 12.5px;
    font-weight: 500;
    line-height: 1.3;
  }

  .mode-switch button.active {
    color: var(--text);
    border-color: color-mix(in srgb, var(--border) 80%, var(--text) 20%);
    background: var(--panel);
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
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

  .day.selected {
    background: var(--accent-soft);
    box-shadow: inset 0 0 0 1px var(--accent);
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

  .day-month {
    color: var(--muted);
    font-size: 11px;
    text-transform: capitalize;
    opacity: 0.8;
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

  .day-cards-wrap {
    position: relative;
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }

  .day-cards {
    display: flex;
    flex: 1;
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

  /* Chevron discreto nas bordas: indica que há cards escondidos pela rolagem
     e também rola a lista ao ser clicado. */
  .scroll-hint {
    position: absolute;
    left: 50%;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 13px;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--panel);
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25);
    color: var(--muted);
    cursor: pointer;
    opacity: 0;
    visibility: hidden;
    transform: translateX(-50%);
    transition: opacity 0.15s ease, color 0.15s ease;
  }

  .scroll-hint::before {
    content: '';
    width: 5px;
    height: 5px;
    border-right: 1.5px solid currentColor;
    border-bottom: 1.5px solid currentColor;
  }

  .scroll-hint.up {
    top: -6px;
  }

  .scroll-hint.up::before {
    transform: translateY(1px) rotate(-135deg);
  }

  .scroll-hint.down {
    bottom: -6px;
  }

  .scroll-hint.down::before {
    transform: translateY(-1px) rotate(45deg);
  }

  .day-cards:global(.scrolled-above) ~ .scroll-hint.up,
  .day-cards:global(.scrolled-below) ~ .scroll-hint.down {
    opacity: 0.7;
    visibility: visible;
  }

  .scroll-hint:hover,
  .scroll-hint:focus-visible {
    background: var(--panel);
    border-color: var(--border);
    color: var(--text);
    opacity: 1;
  }

  /* Mantém o pill centralizado; o `button:active` global desloca no eixo Y. */
  .scroll-hint:active {
    transform: translateX(-50%);
  }

  .hint {
    margin: 0;
    color: var(--muted);
    font-size: 13px;
  }
</style>
