<script lang="ts">
  import { store } from '../store.svelte.js';
  import TaskCard from './TaskCard.svelte';
  import type { Task } from '../types';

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

  type Day = { key: string; day: number; inMonth: boolean };

  function pad(n: number): string {
    return n < 10 ? `0${n}` : String(n);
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

  const todayKey = dateKey(now.getFullYear(), now.getMonth(), now.getDate());
  const monthLabel = $derived(`${MONTHS[month]} de ${year}`);

  /** Só tarefas com vencimento entram no calendário (mesmos cards do board). */
  const datedTasks = $derived(store.tasks.filter((t) => t.due_date !== null));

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
      cells.push({ key: dateKey(prev.year, prev.month, day), day, inMonth: false });
    }

    for (let day = 1; day <= daysInMonth; day++) {
      cells.push({ key: dateKey(year, month, day), day, inMonth: true });
    }

    const next = shiftMonth(year, month, 1);
    let nextDay = 1;
    while (cells.length % 7 !== 0) {
      cells.push({ key: dateKey(next.year, next.month, nextDay), day: nextDay, inMonth: false });
      nextDay++;
    }
    return cells;
  });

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
</script>

<div class="calendar">
  <header class="calendar-header">
    <div class="nav">
      <button class="ghost" title="Mês anterior" onclick={previousMonth}>‹</button>
      <button class="ghost" title="Próximo mês" onclick={nextMonth}>›</button>
    </div>
    <h2 class="month">{monthLabel}</h2>
    <button class="ghost" onclick={goToday}>Hoje</button>
  </header>

  {#if datedTasks.length === 0}
    <p class="hint">Nenhuma tarefa com vencimento. Defina um prazo para vê-la aqui.</p>
  {/if}

  <div class="weekdays">
    {#each WEEKDAYS as weekday (weekday)}
      <span class="weekday">{weekday}</span>
    {/each}
  </div>

  <div class="grid" role="grid" aria-label="Calendário">
    {#each days as day (day.key)}
      <div
        class="day"
        role="gridcell"
        tabindex="-1"
        class:out={!day.inMonth}
        class:today={day.key === todayKey}
        class:dragover={dragOverDay === day.key}
        ondragover={(event) => onDragOver(event, day.key)}
        ondragleave={(event) => onDragLeave(event, day.key)}
        ondrop={(event) => onDrop(event, day.key)}
      >
        <span class="day-number">{day.day}</span>
        <div class="day-cards">
          {#each tasksByDay.get(day.key) ?? [] as task (task.id)}
            <TaskCard {task} mode="calendar" />
          {/each}
        </div>
      </div>
    {/each}
  </div>
</div>

<style>
  .calendar {
    display: flex;
    flex-direction: column;
    gap: 12px;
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

  .nav {
    display: flex;
    gap: 6px;
  }

  .weekdays {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: 6px;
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
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 6px;
  }

  .day {
    min-height: 110px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 6px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--panel);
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

  .day-number {
    align-self: flex-end;
    color: var(--muted);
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
    overflow-y: auto;
  }

  .hint {
    margin: 0;
    color: var(--muted);
    font-size: 13px;
  }
</style>
