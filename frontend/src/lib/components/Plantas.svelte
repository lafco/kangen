<script lang="ts">
  import { store } from '../store.svelte.js';
  import { autofocus, composerKeys } from '../actions';
  import TaskCard from './TaskCard.svelte';
  import Icon from './Icon.svelte';
  import type { Planta, Task } from '../types';

  const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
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

  let addingPlant = $state(false);
  let plantName = $state('');
  let hideDone = $state(false);
  /** Composer de card aberto: data ISO, 'undated' (sem data) ou `null` = fechado. */
  let addingDay = $state<string | 'undated' | null>(null);
  let newTitle = $state('');
  /** Data padrão do composer do topo: hoje. */
  let newDate = $state(new Date().toISOString().slice(0, 10));
  let topTitleEl = $state<HTMLInputElement | null>(null);

  const planta = $derived(store.selectedPlanta);
  const project = $derived(store.plantasProject);
  const all = $derived(planta ? store.tasksOfPlanta(planta.id) : []);
  const visible = $derived(hideDone ? all.filter((t) => !t.completed) : all);

  /** Cards sem data, na ordem do board. */
  const undated = $derived(
    visible.filter((t) => !t.due_date).sort((a, b) => a.position - b.position),
  );
  /** Cards agrupados por dia (ordem cronológica), ordenados por `due_position`. */
  const days = $derived.by(() => {
    const map = new Map<string, Task[]>();
    for (const t of visible) {
      if (!t.due_date) continue;
      const list = map.get(t.due_date);
      if (list) list.push(t);
      else map.set(t.due_date, [t]);
    }
    return [...map.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(
        ([key, tasks]) =>
          [key, tasks.sort((a, b) => a.due_position - b.due_position)] as const,
      );
  });

  const todayKey = $derived(new Date().toISOString().slice(0, 10));

  // Atalho `n` (nova tarefa): abre o composer do topo da timeline.
  $effect(() => {
    if (store.pendingNewTask && store.showPlantas) {
      store.pendingNewTask = false;
      topTitleEl?.focus();
    }
  });

  function pad(n: number): string {
    return n < 10 ? `0${n}` : String(n);
  }

  function dayLabel(key: string): string {
    const [year, month, day] = key.split('-').map(Number);
    const weekday = WEEKDAYS[new Date(year, month - 1, day).getDay()];
    return `${weekday}, ${day} de ${MONTHS[month - 1]} de ${year}`;
  }

  /** Dias desde a data de início (`null` se a planta não tem início). */
  function dayOffset(planta: Planta, key: string): number | null {
    if (!planta.start_date) return null;
    const start = new Date(`${planta.start_date}T00:00:00`);
    const day = new Date(`${key}T00:00:00`);
    return Math.round((day.getTime() - start.getTime()) / 86_400_000);
  }

  function offsetLabel(offset: number): string {
    if (offset === 0) return 'Dia 0 · plantio';
    return offset > 0 ? `Dia +${offset}` : `Dia ${offset}`;
  }

  function scrollToToday() {
    document
      .getElementById(`planta-day-${todayKey}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // --- Plantas ----------------------------------------------------------------

  async function submitPlant(event: SubmitEvent) {
    event.preventDefault();
    const value = plantName.trim();
    if (!value) return;
    const created = await store.createPlanta(value);
    if (created) store.selectedPlantaId = created.id;
    plantName = '';
    addingPlant = false;
  }

  function renamePlant(planta: Planta, event: Event) {
    const value = (event.currentTarget as HTMLInputElement).value.trim();
    if (value && value !== planta.name) {
      void store.updatePlanta(planta.id, { name: value });
    }
  }

  function removePlant(planta: Planta) {
    if (confirm(`Remover a planta "${planta.name}"? Os cards dela também serão removidos.`)) {
      void store.deletePlanta(planta.id);
    }
  }

  // --- Cards ------------------------------------------------------------------

  function openComposer(key: string | 'undated') {
    addingDay = key;
    newTitle = '';
  }

  async function submitCard(event: SubmitEvent, key: string | 'undated') {
    event.preventDefault();
    const value = newTitle.trim();
    const id = planta?.id;
    const pid = project?.id;
    if (!value || !id || !pid) return;
    await store.createTaskInProject(pid, {
      title: value,
      section_id: null,
      due_date: key === 'undated' ? null : key,
      plant_id: id,
    });
    addingDay = null;
    newTitle = '';
  }

  async function submitTopCard(event: SubmitEvent) {
    event.preventDefault();
    const value = newTitle.trim();
    const id = planta?.id;
    const pid = project?.id;
    if (!value || !id || !pid) return;
    await store.createTaskInProject(pid, {
      title: value,
      section_id: null,
      due_date: newDate === '' ? null : newDate,
      plant_id: id,
    });
    newTitle = '';
  }

  function cancel() {
    addingDay = null;
    newTitle = '';
  }

  // --- Arrastar cards entre dias ----------------------------------------------

  function onDragOver(event: DragEvent) {
    event.preventDefault();
  }

  async function onDropDay(event: DragEvent, key: string | null) {
    event.preventDefault();
    const taskId = event.dataTransfer?.getData('text/plain');
    if (!taskId) return;
    if (key === null) {
      await store.updateTask(taskId, { due_date: null });
    } else {
      await store.moveTaskToDay(taskId, key, null);
    }
  }
</script>

<div class="plantas">
  <aside class="list">
    <header class="list-header">
      <h2>Plantas</h2>
      <button class="ghost small" onclick={() => (addingPlant = !addingPlant)}>
        <Icon name="plus" size="0.95em" /> nova
      </button>
    </header>

    {#if addingPlant}
      <form class="new-plant" onsubmit={submitPlant}>
        <input
          bind:value={plantName}
          placeholder="Nome da planta"
          aria-label="Nome da planta"
          use:autofocus
          use:composerKeys={() => (addingPlant = false)}
        />
        <div class="row">
          <button type="submit" class="primary">Criar</button>
          <button type="button" class="ghost" onclick={() => (addingPlant = false)}>
            Cancelar
          </button>
        </div>
      </form>
    {/if}

    {#each store.activePlantas as p (p.id)}
      <div class="plant-row" class:selected={p.id === store.selectedPlantaId}>
        <button class="plant-btn" title={p.name} onclick={() => (store.selectedPlantaId = p.id)}>
          <Icon name="plant" size="1em" />
          <input
            class="plant-name"
            value={p.name}
            aria-label="Nome da planta"
            onchange={(event) => renamePlant(p, event)}
          />
        </button>
        <div class="row-actions">
          <button
            class="ghost small"
            title={p.archived ? 'Reativar planta' : 'Arquivar planta'}
            onclick={() => void store.togglePlantaArchived(p.id)}
          >
            <Icon name="archive" size="0.95em" />
          </button>
          <button class="ghost small danger" title="Remover planta" onclick={() => removePlant(p)}>
            <Icon name="trash" size="0.95em" />
          </button>
        </div>
      </div>
    {/each}

    {#if store.plantas.length === 0 && !addingPlant}
      <p class="hint">Crie a primeira planta para começar a linha do tempo.</p>
    {/if}
  </aside>

  <section class="timeline">
    {#if planta}
      <header class="planta-header">
        <div class="titles">
          <h1>
            {planta.name}
            {#if planta.archived}<span class="chip">Arquivada</span>{/if}
          </h1>
          <label class="meta">
            Início
            <input
              type="date"
              class="date-input"
              value={planta.start_date ?? ''}
              aria-label="Data de início"
              onchange={(event) =>
                void store.updatePlanta(planta.id, {
                  start_date: (event.currentTarget as HTMLInputElement).value || null,
                })}
            />
          </label>
        </div>
        <label class="check">
          <input type="checkbox" bind:checked={hideDone} />
          Ocultar concluídos
        </label>
        <button class="ghost small" onclick={scrollToToday}>Hoje</button>
      </header>

      <textarea
        class="notes"
        placeholder="Notas da planta (opcional)"
        value={planta.notes}
        aria-label="Notas da planta"
        onchange={(event) =>
          void store.updatePlanta(planta.id, {
            notes: (event.currentTarget as HTMLTextAreaElement).value,
          })}
      ></textarea>

      <div class="feed">
        <form class="top-composer" onsubmit={submitTopCard}>
          <input
            class="title"
            bind:value={newTitle}
            bind:this={topTitleEl}
            placeholder="Adicionar card…"
            aria-label="Título do card"
          />
          <input type="date" class="date-input" bind:value={newDate} aria-label="Data" />
          <button type="submit" class="primary">Adicionar</button>
        </form>

        <div
          class="day"
          role="listitem"
          ondragover={onDragOver}
          ondrop={(event) => onDropDay(event, null)}
        >
          <header class="day-header">
            <span class="date muted">Sem data</span>
            <span class="count">{undated.length}</span>
            <button class="ghost small" onclick={() => openComposer('undated')}>
              + card
            </button>
          </header>
          {#if addingDay === 'undated'}
            <form class="composer" onsubmit={(event) => submitCard(event, 'undated')}>
              <input
                bind:value={newTitle}
                placeholder="Título do card"
                aria-label="Título do card"
                use:autofocus
                use:composerKeys={cancel}
              />
              <div class="row">
                <button type="submit" class="primary">Adicionar</button>
                <button type="button" class="ghost" onclick={cancel}>Cancelar</button>
              </div>
            </form>
          {/if}
          <div class="cards">
            {#each undated as task (task.id)}
              <TaskCard {task} mode="calendar" />
            {/each}
          </div>
        </div>

        {#if all.length === 0}
          <p class="hint">
            A linha do tempo começa com o primeiro card. Adicione um acima ou use os botões
            “+ card” de cada dia.
          </p>
        {/if}

        {#each days as [key, tasks] (key)}
          <div
            class="day"
            id={`planta-day-${key}`}
            class:today={key === todayKey}
            role="listitem"
            ondragover={onDragOver}
            ondrop={(event) => onDropDay(event, key)}
          >
            <header class="day-header">
              <span class="date">{dayLabel(key)}</span>
              {#if planta.start_date}
                <span class="offset">{offsetLabel(dayOffset(planta, key) ?? 0)}</span>
              {/if}
              {#if key === todayKey}<span class="chip today-chip">hoje</span>{/if}
              <span class="count">{tasks.length}</span>
              <button class="ghost small" onclick={() => openComposer(key)}>+ card</button>
            </header>
            {#if addingDay === key}
              <form class="composer" onsubmit={(event) => submitCard(event, key)}>
                <input
                  bind:value={newTitle}
                  placeholder="Título do card"
                  aria-label="Título do card"
                  use:autofocus
                  use:composerKeys={cancel}
                />
                <div class="row">
                  <button type="submit" class="primary">Adicionar</button>
                  <button type="button" class="ghost" onclick={cancel}>Cancelar</button>
                </div>
              </form>
            {/if}
            <div class="cards">
              {#each tasks as task (task.id)}
                <TaskCard {task} mode="calendar" />
              {/each}
            </div>
          </div>
        {/each}
      </div>
    {:else}
      <div class="placeholder">
        {#if store.plantas.length === 0}
          <p>Nenhuma planta ainda.</p>
          <button class="primary" onclick={() => (addingPlant = true)}>
            Criar primeira planta
          </button>
        {:else}
          <p>Selecione uma planta para ver a linha do tempo.</p>
        {/if}
      </div>
    {/if}
  </section>
</div>

<style>
  .plantas {
    display: grid;
    grid-template-columns: var(--sidebar-width, 240px) 1fr;
    height: 100%;
    min-height: 0;
  }

  .list {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 12px;
    border-right: 1px solid var(--border);
    background: var(--sidebar-surface, var(--panel));
    overflow-y: auto;
  }

  .list-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 4px;
  }

  .list-header h2 {
    margin: 0;
    font-size: 14px;
  }

  .new-plant {
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 8px;
    background: var(--panel);
  }

  .row {
    display: flex;
    gap: 6px;
    margin-top: 6px;
  }

  .plant-row {
    display: flex;
    align-items: center;
    border-radius: 8px;
  }

  .plant-row.selected {
    background: var(--accent-soft);
  }

  .plant-btn {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px;
    background: transparent;
    border: none;
    color: inherit;
    cursor: pointer;
  }

  .plant-name {
    flex: 1;
    min-width: 0;
    padding: 2px 4px;
    background: transparent;
    border-color: transparent;
    cursor: text;
  }

  .row-actions {
    display: none;
    flex: none;
    gap: 2px;
    padding-right: 4px;
  }

  .plant-row:hover .row-actions,
  .plant-row:focus-within .row-actions {
    display: flex;
  }

  .hint {
    color: var(--muted);
    font-size: 12px;
    padding: 8px;
  }

  .timeline {
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow-y: auto;
    padding: 16px 20px;
  }

  .planta-header {
    flex: none;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 8px;
  }

  .titles h1 {
    margin: 0 0 8px;
    font-size: 20px;
  }

  .meta {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--muted);
    font-size: 12px;
  }

  .date-input {
    width: auto;
    padding: 2px 4px;
    font-size: 12px;
  }

  .chip {
    display: inline-block;
    margin-left: 8px;
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--panel-2);
    color: var(--muted);
    font-size: 11px;
    font-weight: 500;
    vertical-align: middle;
  }

  .check {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--muted);
    font-size: 12px;
  }

  .notes {
    flex: none;
    resize: vertical;
    min-height: 34px;
    margin-bottom: 12px;
    font-size: 13px;
  }

  .feed {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding-bottom: 32px;
  }

  .top-composer {
    flex: none;
    display: flex;
    gap: 8px;
    position: sticky;
    top: 0;
    z-index: 2;
    padding: 8px;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 10px;
  }

  .top-composer .title {
    flex: 1;
  }

  .day {
    display: flex;
    flex-direction: column;
    gap: 8px;
    border-top: 1px solid var(--border);
    padding-top: 10px;
  }

  .day.today .date {
    color: var(--accent);
    font-weight: 600;
  }

  .day-header {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .date {
    font-size: 13px;
    font-weight: 600;
  }

  .date.muted {
    color: var(--muted);
    font-weight: 500;
  }

  .offset {
    color: var(--muted);
    font-size: 12px;
  }

  .today-chip {
    margin: 0;
  }

  .count {
    min-width: 22px;
    height: 22px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 999px;
    background: var(--panel-2);
    color: var(--muted);
    font-size: 12px;
  }

  .day-header .ghost {
    margin-left: auto;
  }

  .composer {
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 8px;
    background: var(--panel);
  }

  .cards {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .placeholder {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    color: var(--muted);
  }

  button.small {
    font-size: 12px;
    padding: 2px 6px;
  }
</style>
