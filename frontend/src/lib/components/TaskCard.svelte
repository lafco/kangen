<script lang="ts">
  import { store } from '../store.svelte.js';
  import type { Task } from '../types';

  let { task, mode = 'board' }: { task: Task; mode?: 'board' | 'calendar' } = $props();

  let dragOver = $state(false);

  const labels = $derived(store.labelsOfTask(task.id));
  const checklist = $derived(store.checklistOfTask(task.id));
  const doneChecklist = $derived(checklist.filter((i) => i.done).length);

  const priorityLabels = ['', 'Baixa', 'Média', 'Alta'];
  const priorityLabel = $derived(priorityLabels[task.priority] ?? '');

  const recurrenceLabels: Record<string, string> = {
    daily: 'diária',
    weekly: 'semanal',
    monthly: 'mensal',
    yearly: 'anual',
  };
  const recurrenceLabel = $derived(
    task.recurrence_freq ? (recurrenceLabels[task.recurrence_freq] ?? '') : '',
  );

  function onDragStart(event: DragEvent) {
    if (event.dataTransfer) {
      event.dataTransfer.setData('text/plain', task.id);
      event.dataTransfer.effectAllowed = 'move';
    }
  }

  function onDragOver(event: DragEvent) {
    if (mode === 'calendar') return;
    event.preventDefault();
    event.stopPropagation();
    dragOver = true;
  }

  function onDrop(event: DragEvent) {
    if (mode === 'calendar') return;
    event.preventDefault();
    event.stopPropagation();
    dragOver = false;
    const draggedId = event.dataTransfer?.getData('text/plain');
    if (draggedId && draggedId !== task.id) {
      // Insere antes deste cartão.
      store.moveTaskBefore(draggedId, task.section_id, task.id);
    }
  }

  function formatDue(date: string | null): string {
    if (!date) return '';
    const [year, month, day] = date.split('-');
    return `${day}/${month}/${year}`;
  }
</script>

<article
  class="card"
  class:compact={mode === 'calendar'}
  class:completed={task.completed}
  class:dragover={dragOver}
  draggable="true"
  ondragstart={onDragStart}
  ondragover={onDragOver}
  ondragleave={() => (dragOver = false)}
  ondrop={onDrop}
  ondblclick={() => store.openTask(task.id)}
>
  <div class="top">
    <button
      class="check"
      class:done={task.completed}
      title={task.completed ? 'Reabrir' : 'Concluir'}
      onclick={() => store.toggleComplete(task)}
    >
      {task.completed ? '✓' : ''}
    </button>
    <span class="title">{task.title}</span>
  </div>

  {#if labels.length > 0}
    <div class="labels">
      {#each labels as label (label.id)}
        <span class="label" style="border-color: {label.color}; color: {label.color}">
          {label.name}
        </span>
      {/each}
    </div>
  {/if}

  {#if (mode !== 'calendar' && task.due_date) || task.priority > 0 || task.recurrence_freq || checklist.length > 0}
    <div class="meta">
      {#if mode !== 'calendar' && task.due_date}
        <span class="badge due">{formatDue(task.due_date)}</span>
      {/if}
      {#if task.priority > 0}<span class="badge prio">{priorityLabel}</span>{/if}
      {#if task.recurrence_freq}
        <span class="badge repeat">🔁 {recurrenceLabel}</span>
      {/if}
      {#if checklist.length > 0}
        <span class="badge sub">☑ {doneChecklist}/{checklist.length}</span>
      {/if}
    </div>
  {/if}
</article>

<style>
  .card {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel-2);
    cursor: grab;
  }

  .card:active {
    cursor: grabbing;
  }

  /* No calendário o card fica mais enxuto: a data já é a sua posição no grid. */
  .card.compact {
    gap: 6px;
    padding: 7px 8px;
    font-size: 13px;
  }

  .card.dragover {
    border-color: var(--accent);
  }

  .card.completed .title {
    color: var(--muted);
    text-decoration: line-through;
  }

  .top {
    display: flex;
    align-items: flex-start;
    gap: 8px;
  }

  .title {
    flex: 1;
    word-break: break-word;
  }

  .check {
    flex: 0 0 auto;
    width: 18px;
    height: 18px;
    padding: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 5px;
    background: transparent;
    border: 1px solid var(--border);
    font-size: 12px;
    line-height: 1;
  }

  .check.done {
    background: var(--ok);
    border-color: var(--ok);
    color: #05130b;
  }

  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .labels {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .label {
    font-size: 11px;
    padding: 0 6px;
    border: 1px solid;
    border-radius: 999px;
  }

  .badge {
    font-size: 11px;
    padding: 1px 7px;
    border-radius: 999px;
    background: var(--panel);
    border: 1px solid var(--border);
    color: var(--muted);
  }

  .badge.due {
    color: var(--warn);
    border-color: var(--warn);
  }

  .badge.sub {
    color: var(--accent);
    border-color: var(--accent);
  }

  .badge.repeat {
    color: var(--ok);
    border-color: var(--ok);
  }
</style>
