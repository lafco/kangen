<script lang="ts">
  import { tick } from 'svelte';
  import { store } from '../store.svelte.js';
  import { autofocus, composerKeys } from '../actions';
  import { positionBetween } from '../position';
  import TaskCard from './TaskCard.svelte';
  import Select from './Select.svelte';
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

  /** Formato dos dados arrastados na lista (evita colisão com cards, que usam text/plain). */
  const PLANTA_MIME = 'application/x-kangen-planta';

  let geral = $state(true);
  let addingPlant = $state(false);
  let plantName = $state('');
  let hideDone = $state(false);
  /**
   * Composer aberto: `'undated'` / `'geral-undated'` / `'geral-today'` / data ISO
   * (visão da planta) ou `null` = fechado.
   */
  let addingDay = $state<string | 'undated' | 'geral-undated' | 'geral-today' | null>(null);
  let newTitle = $state('');
  /** Planta destino do composer na visão Geral (`null` = sem planta). */
  let geralNewPlantId = $state<string | null>(null);
  let composerEl = $state<HTMLInputElement | null>(null);
  /** Item da lista sobre o qual um arrasto está pairando (para o indicador). */
  let dragTarget = $state<{ id: string; place: 'before' | 'after' } | null>(null);

  const planta = $derived(store.selectedPlanta);
  const project = $derived(store.plantasProject);
  const activePlantas = $derived(store.activePlantas.filter((p) => !p.archived));

  const all = $derived(planta && !geral ? store.tasksOfPlanta(planta.id) : []);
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

  /** Dias da timeline com "hoje" sempre presente (mesmo vazio). */
  const feedDays = $derived.by(() => {
    const list: [string, Task[]][] = days.map(([k, t]) => [k, [...t]]);
    if (!list.some(([k]) => k === todayKey)) {
      list.push([todayKey, []]);
      list.sort((a, b) => a[0].localeCompare(b[0]));
    }
    return list;
  });

  // --- Visão Geral ------------------------------------------------------------

  /** Todos os cards do projeto Plantas (para a aba Geral). */
  const allProjectTasks = $derived(
    project ? store.tasks.filter((t) => t.project_id === project.id) : [],
  );
  const geralVisible = $derived(hideDone ? allProjectTasks.filter((t) => !t.completed) : allProjectTasks);
  const geralUndated = $derived(
    geralVisible.filter((t) => !t.due_date).sort((a, b) => a.position - b.position),
  );
  const geralToday = $derived(
    geralVisible
      .filter((t) => t.due_date === todayKey)
      .sort((a, b) => a.due_position - b.due_position),
  );

  function plantaNameOf(task: Task): string {
    return store.plantas.find((p) => p.id === task.plant_id)?.name ?? 'Sem planta';
  }

  // --- Utilitários ------------------------------------------------------------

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

  // Atalho `n` (nova tarefa): abre o composer do dia de hoje.
  $effect(() => {
    if (store.pendingNewTask && store.showPlantas) {
      store.pendingNewTask = false;
      addingDay = geral ? 'geral-today' : todayKey;
      newTitle = '';
      void tick().then(() => composerEl?.focus());
    }
  });

  // --- Plantas ----------------------------------------------------------------

  async function submitPlant(event: SubmitEvent) {
    event.preventDefault();
    const value = plantName.trim();
    if (!value) return;
    const created = await store.createPlanta(value);
    if (created) {
      store.selectedPlantaId = created.id;
      geral = false;
      addingDay = null;
    }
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

  function selectPlanta(id: string) {
    geral = false;
    addingDay = null;
    store.selectedPlantaId = id;
  }

  function openGeral() {
    geral = true;
    addingDay = null;
  }

  // --- Reordenação da lista (arrastar) ----------------------------------------

  function onPlantDragStart(event: DragEvent, id: string) {
    if (event.dataTransfer) {
      event.dataTransfer.setData(PLANTA_MIME, id);
      event.dataTransfer.effectAllowed = 'move';
    }
  }

  function onPlantDragOver(event: DragEvent, id: string) {
    if (!event.dataTransfer?.types.includes(PLANTA_MIME)) return;
    event.preventDefault();
    const row = event.currentTarget as HTMLElement;
    const rect = row.getBoundingClientRect();
    const place = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
    dragTarget = { id, place };
  }

  function onPlantDragLeave(event: DragEvent, id: string) {
    if (dragTarget?.id === id) dragTarget = null;
  }

  async function onPlantDrop(event: DragEvent, targetId: string) {
    event.preventDefault();
    const place = dragTarget?.place ?? 'after';
    dragTarget = null;
    const draggedId = event.dataTransfer?.getData(PLANTA_MIME);
    if (!draggedId || draggedId === targetId) return;

    const ordered = store.activePlantas.filter((p) => p.id !== draggedId);
    const anchor = ordered.findIndex((p) => p.id === targetId);
    if (anchor < 0) return;
    const index = place === 'after' ? anchor + 1 : anchor;
    const before = ordered[index - 1]?.position;
    const after = ordered[index]?.position;
    await store.updatePlanta(draggedId, { position: positionBetween(before, after) });
  }

  // --- Cards ------------------------------------------------------------------

  function openComposer(key: typeof addingDay) {
    addingDay = key;
    newTitle = '';
    geralNewPlantId = null;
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

  async function submitGeralCard(event: SubmitEvent, key: 'geral-undated' | 'geral-today') {
    event.preventDefault();
    const value = newTitle.trim();
    const pid = project?.id;
    if (!value || !pid) return;
    await store.createTaskInProject(pid, {
      title: value,
      section_id: null,
      due_date: key === 'geral-undated' ? null : todayKey,
      plant_id: geralNewPlantId,
    });
    addingDay = null;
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

    <button class="plant-row geral-row" class:selected={geral} onclick={openGeral}>
      <Icon name="checklist" size="1em" />
      <span class="plant-name">Geral</span>
    </button>

    {#each store.activePlantas as p (p.id)}
      <div
        class="plant-row"
        role="listitem"
        class:selected={!geral && p.id === store.selectedPlantaId}
        class:over-before={dragTarget?.id === p.id && dragTarget?.place === 'before'}
        class:over-after={dragTarget?.id === p.id && dragTarget?.place === 'after'}
        draggable="true"
        ondragstart={(event) => onPlantDragStart(event, p.id)}
        ondragover={(event) => onPlantDragOver(event, p.id)}
        ondragleave={(event) => onPlantDragLeave(event, p.id)}
        ondrop={(event) => onPlantDrop(event, p.id)}
      >
        <button class="plant-btn" title={p.name} onclick={() => selectPlanta(p.id)}>
          <Icon name="plant" size="1em" />
          <span class="plant-name">{p.name}</span>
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
    {#if geral}
      <!-- Aba Geral: tudo do dia, de todas as plantas -->
      <header class="planta-header">
        <div class="titles">
          <h1>Geral</h1>
          <p class="subtitle">Tudo que precisa ser feito hoje, de todas as plantas.</p>
        </div>
        <label
          class="hide-completed"
          class:active={hideDone}
          title={hideDone ? 'Mostrar concluídos' : 'Ocultar concluídos'}
        >
          <input
            type="checkbox"
            bind:checked={hideDone}
            aria-label="Ocultar concluídos"
          />
          <Icon name="eye-off" size="1.1em" />
        </label>
      </header>

      <div class="feed">
        <div
          class="day"
          role="listitem"
          ondragover={onDragOver}
          ondrop={(event) => onDropDay(event, null)}
        >
          <header class="day-header">
            <span class="date muted">Sem data</span>
            <span class="count">{geralUndated.length}</span>
            <button class="ghost small" onclick={() => openComposer('geral-undated')}>
              + card
            </button>
          </header>
          {#if addingDay === 'geral-undated'}
            <form class="composer" onsubmit={(event) => submitGeralCard(event, 'geral-undated')}>
              <Select
                class="auto"
                bind:value={geralNewPlantId}
                ariaLabel="Planta do card"
                options={[
                  { value: null, label: 'Sem planta' },
                  ...activePlantas.map((p) => ({ value: p.id, label: p.name })),
                ]}
              />
              <input
                bind:value={newTitle}
                bind:this={composerEl}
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
            {#each geralUndated as task (task.id)}
              <div class="geral-item">
                <span class="plant-tag">{plantaNameOf(task)}</span>
                <TaskCard {task} mode="calendar" />
              </div>
            {/each}
          </div>
        </div>

        <div
          class="day today"
          role="listitem"
          ondragover={onDragOver}
          ondrop={(event) => onDropDay(event, todayKey)}
        >
          <header class="day-header">
            <span class="date">{dayLabel(todayKey)}</span>
            <span class="chip today-chip">hoje</span>
            <span class="count">{geralToday.length}</span>
            <button class="ghost small" onclick={() => openComposer('geral-today')}>
              + card
            </button>
          </header>
          {#if addingDay === 'geral-today'}
            <form class="composer" onsubmit={(event) => submitGeralCard(event, 'geral-today')}>
              <Select
                class="auto"
                bind:value={geralNewPlantId}
                ariaLabel="Planta do card"
                options={[
                  { value: null, label: 'Sem planta' },
                  ...activePlantas.map((p) => ({ value: p.id, label: p.name })),
                ]}
              />
              <input
                bind:value={newTitle}
                bind:this={composerEl}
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
            {#each geralToday as task (task.id)}
              <div class="geral-item">
                <span class="plant-tag">{plantaNameOf(task)}</span>
                <TaskCard {task} mode="calendar" />
              </div>
            {/each}
          </div>
        </div>

        {#if geralVisible.length === 0}
          <p class="hint">Nenhum card ainda. Use os botões “+ card” para começar.</p>
        {/if}
      </div>
    {:else if planta}
      <!-- Visão de uma planta: linha do tempo -->
      <header class="planta-header">
        <div class="titles">
          <input
            class="title-input"
            value={planta.name}
            aria-label="Nome da planta"
            onchange={(event) => renamePlant(planta, event)}
          />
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
          {#if planta.archived}<span class="chip">Arquivada</span>{/if}
        </div>
        <div class="tools">
          <label
            class="hide-completed"
            class:active={hideDone}
            title={hideDone ? 'Mostrar concluídos' : 'Ocultar concluídos'}
          >
            <input
              type="checkbox"
              bind:checked={hideDone}
              aria-label="Ocultar concluídos"
            />
            <Icon name="eye-off" size="1.1em" />
          </label>
          <button class="ghost small" onclick={scrollToToday}>Hoje</button>
        </div>
      </header>

      <div class="feed">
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
                bind:this={composerEl}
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

        {#each feedDays as [key, tasks] (key)}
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
                  bind:this={composerEl}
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
    position: relative;
    display: flex;
    align-items: center;
    border-radius: 8px;
    cursor: pointer;
  }

  .plant-row.selected {
    background: var(--accent-soft);
  }

  .plant-row.over-before::before,
  .plant-row.over-after::after {
    content: '';
    position: absolute;
    left: 6px;
    right: 6px;
    height: 2px;
    border-radius: 2px;
    background: var(--accent);
  }

  .plant-row.over-before::before {
    top: -2px;
  }

  .plant-row.over-after::after {
    bottom: -2px;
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
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .geral-row .plant-name {
    font-weight: 600;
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

  .titles {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .titles h1 {
    margin: 0;
    font-size: 20px;
  }

  .title-input {
    width: 100%;
    padding: 2px 4px;
    margin: 0;
    background: transparent;
    border-color: transparent;
    font-size: 20px;
    font-weight: 700;
    color: inherit;
  }

  .title-input:hover {
    border-color: var(--border);
  }

  .subtitle {
    margin: 0;
    color: var(--muted);
    font-size: 12px;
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
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--panel-2);
    color: var(--muted);
    font-size: 11px;
    font-weight: 500;
    vertical-align: middle;
  }

  .tools {
    flex: none;
    display: flex;
    align-items: center;
    gap: 10px;
  }

  /* Botão de ocultar concluídos, no mesmo estilo do calendário. */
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

  .hide-completed input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }

  .hide-completed:hover {
    color: var(--text);
  }

  .hide-completed.active {
    color: var(--accent);
    border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
    background: color-mix(in srgb, var(--accent) 10%, var(--panel-2));
  }

  .feed {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding-bottom: 32px;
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
    display: flex;
    flex-direction: column;
    gap: 8px;
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 8px;
    background: var(--panel);
  }

  .composer .row {
    margin-top: 0;
  }

  .cards {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .geral-item {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .plant-tag {
    color: var(--muted);
    font-size: 11px;
    font-weight: 600;
    padding-left: 2px;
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
