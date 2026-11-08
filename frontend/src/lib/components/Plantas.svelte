<script lang="ts">
  import { tick } from 'svelte';
  import { store } from '../store.svelte.js';
  import { autofocus, composerKeys } from '../actions';
  import { positionBetween } from '../position';
  import TaskCard from './TaskCard.svelte';
  import Select from './Select.svelte';
  import Icon from './Icon.svelte';
  import PlantaContextMenu from './PlantaContextMenu.svelte';
  import type { Planta, PlantaCultivo, PlantaFase, Task, UpdatePlantaCultivo } from '../types';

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
  /** Menu de contexto (botão direito) aberto sobre uma planta da lista. */
  let plantMenu = $state<{ x: number; y: number; planta: Planta } | null>(null);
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

  function openPlantMenu(event: MouseEvent, planta: Planta) {
    event.preventDefault();
    plantMenu = { x: event.clientX, y: event.clientY, planta };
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

  // --- Cultivo (template de cards automáticos) --------------------------------

  const RECURRENCE_OPTIONS: { value: string | null; label: string }[] = [
    { value: null, label: 'Uma vez' },
    { value: 'daily', label: 'Diária' },
    { value: 'weekly', label: 'Semanal' },
    { value: 'monthly', label: 'Mensal' },
    { value: 'yearly', label: 'Anual' },
  ];

  let showCultivo = $state(false);
  let addingFase = $state(false);
  let newFaseName = $state('');
  let newCultivoTitle = $state('');
  let newCultivoFaseId = $state('');
  let newCultivoOffset = $state(0);
  let newCultivoFreq = $state<string | null>(null);
  let newCultivoInterval = $state(1);

  const faseOptions = $derived(store.plantaFases.map((f) => ({ value: f.id, label: f.name })));

  // Carrega fases e template ao trocar de planta.
  $effect(() => {
    if (planta && !geral) void store.loadPlantaCultivo(planta.id);
  });

  // Fase padrão do composer: a primeira disponível.
  $effect(() => {
    if (!faseOptions.some((o) => o.value === newCultivoFaseId)) {
      newCultivoFaseId = faseOptions[0]?.value ?? '';
    }
  });

  function isCultivo(task: Task): boolean {
    return task.plant_origin === 'cultivo';
  }

  function faseName(faseId: string | null): string | null {
    return store.faseNameOf(faseId);
  }

  function faseHasItems(faseId: string): boolean {
    return store.plantaCultivos.some((c) => c.fase_id === faseId);
  }

  async function submitFase(event: SubmitEvent) {
    event.preventDefault();
    const value = newFaseName.trim();
    const id = planta?.id;
    if (!value || !id) return;
    await store.createFase(id, value);
    newFaseName = '';
    addingFase = false;
  }

  function renameFase(fase: PlantaFase, event: Event) {
    const value = (event.currentTarget as HTMLInputElement).value.trim();
    const id = planta?.id;
    if (value && value !== fase.name && id) {
      void store.updateFase(id, fase.id, { name: value });
    }
  }

  async function removeFase(fase: PlantaFase) {
    const id = planta?.id;
    if (!id || faseHasItems(fase.id)) return;
    if (!confirm(`Remover a fase "${fase.name}"?`)) return;
    await store.deleteFase(id, fase.id);
  }

  async function submitCultivo(event: SubmitEvent) {
    event.preventDefault();
    const value = newCultivoTitle.trim();
    const id = planta?.id;
    if (!value || !id || !newCultivoFaseId) return;
    await store.createCultivo(id, {
      title: value,
      fase_id: newCultivoFaseId,
      offset_days: Math.max(0, Math.floor(newCultivoOffset)),
      recurrence_freq: newCultivoFreq,
      recurrence_interval: Math.max(1, Math.floor(newCultivoInterval)),
    });
    newCultivoTitle = '';
    newCultivoOffset = 0;
    newCultivoFreq = null;
    newCultivoInterval = 1;
  }

  function renameCultivoItem(item: PlantaCultivo, event: Event) {
    const value = (event.currentTarget as HTMLInputElement).value.trim();
    const id = planta?.id;
    if (value && value !== item.title && id) {
      void store.updateCultivo(id, item.id, { title: value });
    }
  }

  function updateCultivoItem(item: PlantaCultivo, patch: UpdatePlantaCultivo) {
    const id = planta?.id;
    if (id) void store.updateCultivo(id, item.id, patch);
  }

  function offsetOfItem(item: PlantaCultivo, event: Event) {
    const value = Number((event.currentTarget as HTMLInputElement).value);
    if (Number.isNaN(value)) return;
    const n = Math.max(0, Math.floor(value));
    if (n !== item.offset_days) updateCultivoItem(item, { offset_days: n });
  }

  function intervalOfItem(item: PlantaCultivo, event: Event) {
    const value = Number((event.currentTarget as HTMLInputElement).value);
    if (Number.isNaN(value)) return;
    const n = Math.max(1, Math.floor(value));
    if (n !== item.recurrence_interval) {
      updateCultivoItem(item, { recurrence_interval: n });
    }
  }

  async function removeCultivoItem(item: PlantaCultivo) {
    const id = planta?.id;
    if (!id) return;
    if (
      !confirm(
        `Remover "${item.title}" do cultivo? Os cards futuros ainda não concluídos serão apagados.`,
      )
    ) {
      return;
    }
    await store.deleteCultivo(id, item.id);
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
    // Cards de cultivo têm o dia definido pelo template: não podem ser movidos.
    const dragged = store.tasks.find((t) => t.id === taskId);
    if (dragged?.plant_origin === 'cultivo') return;
    if (key === null) {
      await store.updateTask(taskId, { due_date: null });
    } else {
      await store.moveTaskToDay(taskId, key, null);
    }
  }

  // --- Linha do tempo horizontal ---------------------------------------------

  /** Largura (px) de cada dia na linha. */
  const LINE_DAY_W = 190;
  /** Até quantos dias vazios seguidos continuam no mesmo trecho (sem comprimir). */
  const LINE_GAP_MAX = 7;
  /** Largura de um vão comprimido entre trechos. */
  const LINE_GAP_W = 150;
  /** Dias vazios acrescentados no fim para criar cards futuros. */
  const LINE_END_PAD = 4;

  /** Linha horizontal (novo) ou lista vertical (antigo). */
  let lineView = $state(true);
  let lineEl = $state<HTMLDivElement | null>(null);
  let panning = $state(false);
  let panStartX = 0;
  let panStartScroll = 0;

  interface LineDay {
    key: string;
    x: number;
    tasks: Task[];
    isToday: boolean;
  }

  interface LineGap {
    key: string;
    x: number;
    days: number;
  }

  type LineItem = { kind: 'day'; day: LineDay } | { kind: 'gap'; gap: LineGap };

  function dateOf(key: string): number {
    return new Date(`${key}T00:00:00Z`).getTime();
  }

  function addDaysKey(key: string, days: number): string {
    return new Date(dateOf(key) + days * 86_400_000).toISOString().slice(0, 10);
  }

  function dayDiff(a: string, b: string): number {
    return Math.round((dateOf(b) - dateOf(a)) / 86_400_000);
  }

  /**
   * Colunas da linha horizontal: cada dia com cards vira um ponto; dias
   * vazios aparecem como tracinhos dentro do mesmo trecho e os vãos grandes
   * são comprimidos ("N dias"). O cursor avança igual no SVG e no flex,
   * então os pontos da linha batem com as colunas.
   */
  const hline = $derived.by(() => {
    const byDay = new Map(days);
    const keys = feedDays.map(([k]) => k); // já inclui hoje, em ordem
    const items: LineItem[] = [];
    if (keys.length === 0) return { items, width: 0 };

    const segments: [string, string][] = [];
    let segStart = keys[0];
    let segEnd = keys[0];
    for (let i = 1; i < keys.length; i++) {
      if (dayDiff(segEnd, keys[i]) <= LINE_GAP_MAX) {
        segEnd = keys[i];
      } else {
        segments.push([segStart, segEnd]);
        segStart = keys[i];
        segEnd = keys[i];
      }
    }
    segments.push([segStart, segEnd]);

    let cursor = 0;
    for (let s = 0; s < segments.length; s++) {
      let [a, b] = segments[s];
      if (s === segments.length - 1) b = addDaysKey(b, LINE_END_PAD);
      if (s > 0) {
        const skipped = dayDiff(segments[s - 1][1], a) - 1;
        if (skipped > 0) items.push({ kind: 'gap', gap: { key: `gap-${s}`, x: cursor, days: skipped } });
        cursor += LINE_GAP_W;
      }
      const span = dayDiff(a, b);
      for (let i = 0; i <= span; i++) {
        const key = addDaysKey(a, i);
        items.push({
          kind: 'day',
          day: { key, x: cursor, tasks: byDay.get(key) ?? [], isToday: key === todayKey },
        });
        cursor += LINE_DAY_W;
      }
    }
    return { items, width: cursor + 40 };
  });

  /** Rótulo curto do dia na coluna (ex.: "8" / "dom"). */
  function lineDayLabel(key: string): { day: string; week: string } {
    const [year, month, day] = key.split('-').map(Number);
    const week = WEEKDAYS[new Date(year, month - 1, day).getDay()].slice(0, 3);
    return { day: String(day), week };
  }

  function scrollToToday(smooth = true) {
    if (lineView && lineEl) {
      const today = hline.items.find(
        (item) => item.kind === 'day' && item.day.isToday,
      );
      if (today && today.kind === 'day') {
        lineEl.scrollTo({
          left: today.day.x - lineEl.clientWidth / 2 + LINE_DAY_W / 2,
          behavior: smooth ? 'smooth' : 'auto',
        });
        return;
      }
    }
    document
      .getElementById(`planta-day-${todayKey}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // Centraliza hoje ao abrir uma planta (sem animação).
  $effect(() => {
    if (planta && lineView && !geral) {
      void tick().then(() => scrollToToday(false));
    }
  });

  /** Rola a linha com o scroll vertical do mouse/trackpad. */
  function onWheel(event: WheelEvent) {
    if (!lineEl) return;
    if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
      event.preventDefault();
      lineEl.scrollLeft += event.deltaY;
    }
  }

  /** Arrastar a própria linha também navega (pan). */
  function onLinePanStart(event: PointerEvent) {
    if (!lineEl || event.button !== 0) return;
    panning = true;
    panStartX = event.clientX;
    panStartScroll = lineEl.scrollLeft;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  function onLinePanMove(event: PointerEvent) {
    if (!panning || !lineEl) return;
    lineEl.scrollLeft = panStartScroll - (event.clientX - panStartX);
  }

  function onLinePanEnd() {
    panning = false;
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
        oncontextmenu={(event) => openPlantMenu(event, p)}
      >
        <button class="plant-btn" title={p.name} onclick={() => selectPlanta(p.id)}>
          <Icon name="plant" size="1em" />
          <span class="plant-name">{p.name}</span>
        </button>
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
                <span class="plant-tag">
                  {plantaNameOf(task)}
                  {#if isCultivo(task)}
                    · <span class="fase-chip">{faseName(task.plant_fase_id) ?? 'cultivo'}</span>
                  {/if}
                </span>
                <TaskCard {task} mode="calendar" draggable={!isCultivo(task)} />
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
                <span class="plant-tag">
                  {plantaNameOf(task)}
                  {#if isCultivo(task)}
                    · <span class="fase-chip">{faseName(task.plant_fase_id) ?? 'cultivo'}</span>
                  {/if}
                </span>
                <TaskCard {task} mode="calendar" draggable={!isCultivo(task)} />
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
          <button class="ghost small" onclick={() => (showCultivo = !showCultivo)}>
            Cultivo
          </button>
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

      {#if showCultivo}
        <section class="cultivo-panel" aria-label="Cultivo">
          <header class="cultivo-header">
            <h3>Cultivo</h3>
            <p class="subtitle">
              Cards gerados automaticamente a partir do início
              {#if planta.start_date}
                ({planta.start_date})
              {:else}
                — defina a data de início para gerar
              {/if}.
            </p>
          </header>

          {#if !planta.start_date}
            <p class="hint">
              O cultivo exige uma data de início. Defina o campo “Início” acima para começar a
              gerar cards.
            </p>
          {:else}
            <div class="fases">
              {#each store.plantaFases as fase (fase.id)}
                <div class="fase-row">
                  <input
                    class="fase-name"
                    value={fase.name}
                    aria-label="Nome da fase"
                    onchange={(event) => renameFase(fase, event)}
                  />
                  <button
                    class="ghost small danger"
                    title={faseHasItems(fase.id)
                      ? 'Remova os itens desta fase antes de apagá-la'
                      : 'Remover fase'}
                    disabled={faseHasItems(fase.id)}
                    onclick={() => void removeFase(fase)}
                  >
                    <Icon name="trash" size="0.95em" />
                  </button>
                </div>
              {/each}
              {#if addingFase}
                <form class="fase-add" onsubmit={submitFase}>
                  <input
                    bind:value={newFaseName}
                    placeholder="Nova fase"
                    aria-label="Nova fase"
                    use:autofocus
                    use:composerKeys={() => (addingFase = false)}
                  />
                  <button type="submit" class="primary">Adicionar</button>
                  <button type="button" class="ghost" onclick={() => (addingFase = false)}>
                    Cancelar
                  </button>
                </form>
              {/if}
              <button class="ghost small" onclick={() => (addingFase = !addingFase)}>
                + fase
              </button>
            </div>

            <div class="cultivo-items">
              {#each store.plantaCultivos as item (item.id)}
                <div class="cultivo-row">
                  <input
                    class="cultivo-title"
                    value={item.title}
                    aria-label="Título do item"
                    onchange={(event) => renameCultivoItem(item, event)}
                  />
                  <Select
                    class="auto"
                    value={item.fase_id}
                    ariaLabel="Fase"
                    options={faseOptions}
                    onchange={(value) => updateCultivoItem(item, { fase_id: value })}
                  />
                  <label class="offset" title="Dias após o início da planta">
                    Dia +
                    <input
                      type="number"
                      min="0"
                      value={item.offset_days}
                      aria-label="Dias após o início"
                      onchange={(event) => offsetOfItem(item, event)}
                    />
                  </label>
                  <Select
                    class="auto"
                    value={item.recurrence_freq}
                    ariaLabel="Repetição"
                    options={RECURRENCE_OPTIONS}
                    onchange={(value) =>
                      updateCultivoItem(item, { recurrence_freq: value })}
                  />
                  {#if item.recurrence_freq}
                    <label class="interval" title="Intervalo da repetição">
                      a cada
                      <input
                        type="number"
                        min="1"
                        value={item.recurrence_interval}
                        aria-label="Intervalo da repetição"
                        onchange={(event) => intervalOfItem(item, event)}
                      />
                    </label>
                  {/if}
                  <button
                    class="ghost small danger"
                    title="Remover item"
                    onclick={() => void removeCultivoItem(item)}
                  >
                    <Icon name="trash" size="0.95em" />
                  </button>
                </div>
              {/each}

              <form class="cultivo-add" onsubmit={submitCultivo}>
                <input
                  bind:value={newCultivoTitle}
                  placeholder="Título do card"
                  aria-label="Título do card"
                />
                <label class="offset" title="Dias após o início da planta">
                  Dia +
                  <input
                    type="number"
                    min="0"
                    bind:value={newCultivoOffset}
                    aria-label="Dias após o início"
                  />
                </label>
                <Select
                  class="auto"
                  bind:value={newCultivoFaseId}
                  ariaLabel="Fase"
                  options={faseOptions}
                />
                <Select
                  class="auto"
                  bind:value={newCultivoFreq}
                  ariaLabel="Repetição"
                  options={RECURRENCE_OPTIONS}
                />
                {#if newCultivoFreq}
                  <label class="interval" title="Intervalo da repetição">
                    a cada
                    <input
                      type="number"
                      min="1"
                      bind:value={newCultivoInterval}
                      aria-label="Intervalo da repetição"
                    />
                  </label>
                {/if}
                <button type="submit" class="primary" disabled={!newCultivoFaseId}>
                  Adicionar
                </button>
              </form>
            </div>
          {/if}
        </section>
      {/if}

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
              {#if isCultivo(task)}
                <span class="fase-chip">{faseName(task.plant_fase_id) ?? 'cultivo'}</span>
              {/if}
              <TaskCard {task} mode="calendar" draggable={!isCultivo(task)} />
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
                {#if isCultivo(task)}
                  <span class="fase-chip">{faseName(task.plant_fase_id) ?? 'cultivo'}</span>
                {/if}
                <TaskCard {task} mode="calendar" draggable={!isCultivo(task)} />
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

{#if plantMenu}
  <PlantaContextMenu
    planta={plantMenu.planta}
    x={plantMenu.x}
    y={plantMenu.y}
    onclose={() => (plantMenu = null)}
  />
{/if}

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

  .fase-chip {
    display: inline-block;
    padding: 1px 8px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--accent) 14%, transparent);
    color: var(--accent);
    font-size: 10.5px;
    font-weight: 600;
    vertical-align: middle;
  }

  .plant-tag .fase-chip {
    margin-left: 2px;
  }

  /* --- Painel do cultivo --- */

  .cultivo-panel {
    flex: none;
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-bottom: 12px;
    padding: 12px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--panel);
  }

  .cultivo-header {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .cultivo-header h3 {
    margin: 0;
    font-size: 14px;
  }

  .fases {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }

  .fase-row {
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 2px 4px 2px 10px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--panel-2);
  }

  .fase-name {
    width: 90px;
    padding: 2px 4px;
    margin: 0;
    background: transparent;
    border-color: transparent;
    font-size: 12px;
    font-weight: 500;
  }

  .fase-name:hover,
  .fase-name:focus {
    border-color: var(--border);
    background: var(--panel);
  }

  .fase-add {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .fase-add input {
    width: 120px;
    margin: 0;
    font-size: 12px;
  }

  .cultivo-items {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .cultivo-row,
  .cultivo-add {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .cultivo-row {
    padding: 6px 8px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel-2);
  }

  .cultivo-title {
    flex: 1;
    min-width: 140px;
    padding: 3px 6px;
    margin: 0;
    font-size: 13px;
  }

  .cultivo-add {
    padding-top: 6px;
    border-top: 1px dashed var(--border);
  }

  .cultivo-add > input {
    flex: 1;
    min-width: 140px;
    margin: 0;
  }

  .offset,
  .interval {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: var(--muted);
    font-size: 12px;
  }

  .offset input,
  .interval input {
    width: 52px;
    padding: 3px 6px;
    margin: 0;
    font-size: 12px;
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
