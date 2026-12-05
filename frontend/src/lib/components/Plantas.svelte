<script lang="ts">
  import { tick } from 'svelte';
  import { store, isPlantaCultivo } from '../store.svelte.js';
  import { autofocus, composerKeys } from '../actions';
  import { positionBetween } from '../position';
  import TaskCard from './TaskCard.svelte';
  import Select from './Select.svelte';
  import Icon from './Icon.svelte';
  import PlantaContextMenu from './PlantaContextMenu.svelte';
  import DateField from './DateField.svelte';
  import type { Planta, PlantaCultivo, PlantaFase, Task, UpdatePlantaCultivo } from '../types';
  import { buildTimeline, LINE_DAY_W, LINE_GAP_W, lineDayLabel } from '../timeline';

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
  /** Lista da aba: `store.activePlantas` já põe as de cultivo no começo. */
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
      addingDay = lineView ? todayKey : geral ? 'geral-today' : todayKey;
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

  let showCultivo = $state(false);
  let addingFase = $state(false);
  let newFaseName = $state('');
  let newCultivoTitle = $state('');
  let newCultivoFaseId = $state('');
  let newCultivoOffset = $state(0);
  let newCultivoInterval = $state(1);
  let newCultivoCount = $state(1);
  let newCultivoNotes = $state('');
  /** Quantos dias deslocar (positivo adia, negativo adianta). */
  let shiftDays = $state(1);
  /** Fase inicial do deslocamento ('' = tudo). */
  let shiftFaseId = $state('');

  const faseOptions = $derived(store.plantaFases.map((f) => ({ value: f.id, label: f.name })));
  /** Escopo do deslocamento: tudo ou a partir de uma fase. */
  const shiftFaseOptions = $derived([{ value: '', label: 'tudo' }, ...faseOptions]);
  const shiftVerb = $derived(shiftDays > 0 ? 'Adiar' : 'Adiantar');
  const shiftScope = $derived(shiftFaseId ? 'fase' : 'tudo');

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

  // Se a fase escolhida no deslocamento sumiu, volta para "tudo".
  $effect(() => {
    if (shiftFaseId && !shiftFaseOptions.some((o) => o.value === shiftFaseId)) {
      shiftFaseId = '';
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
      recurrence_interval: Math.max(1, Math.floor(newCultivoInterval)),
      recurrence_count: Math.min(1000, Math.max(1, Math.floor(newCultivoCount))),
      notes: newCultivoNotes.trim(),
    });
    newCultivoTitle = '';
    newCultivoOffset = 0;
    newCultivoInterval = 1;
    newCultivoCount = 1;
    newCultivoNotes = '';
  }

  function renameCultivoItem(item: PlantaCultivo, event: Event) {
    const value = (event.currentTarget as HTMLInputElement).value.trim();
    const id = planta?.id;
    if (value && value !== item.title && id) {
      void store.updateCultivo(id, item.id, { title: value });
    }
  }

  /** Notas do item: propagadas a todos os cards repetidos ainda não concluídos. */
  function notesOfItem(item: PlantaCultivo, event: Event) {
    const value = (event.currentTarget as HTMLInputElement).value.trim();
    const id = planta?.id;
    if (value !== item.notes && id) {
      void store.updateCultivo(id, item.id, { notes: value });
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

  function countOfItem(item: PlantaCultivo, event: Event) {
    const value = Number((event.currentTarget as HTMLInputElement).value);
    if (Number.isNaN(value)) return;
    const n = Math.min(1000, Math.max(1, Math.floor(value)));
    if (n !== item.recurrence_count) {
      updateCultivoItem(item, { recurrence_count: n });
    }
  }

  /**
   * Desloca o cultivo em `days` dias: tudo ou a partir da fase escolhida
   * (fases seguintes andam junto). Positivo = adiar (atrasou); negativo =
   * adiantar (adiantou).
   */
  async function submitShift(event: SubmitEvent) {
    event.preventDefault();
    const id = planta?.id;
    if (!id || !planta.start_date) return;
    const raw = Number(shiftDays);
    if (!Number.isFinite(raw) || raw === 0) return;
    const n = Math.max(-3650, Math.min(3650, Math.round(raw)));
    const verb = n > 0 ? 'Adiar' : 'Adiantar';
    const direction = n > 0 ? 'para frente' : 'para trás';
    const abs = Math.abs(n);
    const plural = abs === 1 ? '' : 's';
    const fase = store.plantaFases.find((f) => f.id === shiftFaseId);
    const what = fase
      ? `a fase "${fase.name}" e as seguintes`
      : 'o cultivo (início e todos os cards)';
    if (
      !confirm(
        `${verb} ${what} em ${abs} dia${plural}? Os cards não concluídos andam ${direction}.`,
      )
    ) {
      return;
    }
    await store.shiftPlanta(id, n, shiftFaseId || undefined);
    shiftDays = 1;
  }

  /**
   * Marca a fase atual da planta. Fases anteriores param de gerar cards
   * futuros (ex.: os cards de regar da fase muda somem ao entrar na fase
   * seguinte). Clicar na fase atual de novo limpa a marcação.
   */
  async function setCurrentFase(fase: PlantaFase) {
    const id = planta?.id;
    if (!id) return;
    const next = planta.current_fase_id === fase.id ? null : fase.id;
    await store.updatePlanta(id, { current_fase_id: next });
    // O servidor remove/regenera cards das fases afetadas.
    await store.refresh();
  }

  /** `true` se a fase é anterior à fase atual (não gera mais cards). */
  function faseIsPast(faseId: string): boolean {
    const cur = planta?.current_fase_id;
    if (!cur) return false;
    const fases = store.plantaFases;
    const pos = fases.find((f) => f.id === faseId)?.position;
    const curPos = fases.find((f) => f.id === cur)?.position;
    return pos !== undefined && curPos !== undefined && pos < curPos;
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

    const alvo = store.activePlantas.find((p) => p.id === targetId);
    if (!alvo) return;
    // A lista mostra os cultivos primeiro, então a ordem salva e a ordem visível
    // não são a mesma: a posição nova sai dos vizinhos do mesmo grupo e um
    // arrasto entre grupos não muda nada (o grupo vence na exibição).
    const ordered = store.activePlantas.filter(
      (p) => p.id !== draggedId && isPlantaCultivo(p) === isPlantaCultivo(alvo),
    );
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

  async function submitGeralCard(event: SubmitEvent, key: string | 'geral-undated') {
    event.preventDefault();
    const value = newTitle.trim();
    const pid = project?.id;
    if (!value || !pid) return;
    await store.createTaskInProject(pid, {
      title: value,
      section_id: null,
      due_date: key === 'geral-undated' ? null : key,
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

  /** Linha horizontal (novo) ou lista vertical (antigo). */
  let lineView = $state(true);
  let lineEl = $state<HTMLDivElement | null>(null);
  let panning = $state(false);
  let panStartX = 0;
  let panStartScroll = 0;

  /** Layout da linha (compartilhado com o mobile via `lib/timeline`). */
  const hline = $derived(buildTimeline(geral ? geralVisible : visible, todayKey, { gapPx: 6 }));

  /** Cards sem data da visão atual (linha). */
  const lineUndated = $derived(
    (geral ? geralVisible : visible)
      .filter((t) => !t.due_date)
      .sort((a, b) => a.position - b.position),
  );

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
    if (lineView && (geral || planta)) {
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

{#snippet lineTimeline()}
  {#if lineUndated.length > 0}
    <div
      class="undated-strip"
      role="listitem"
      ondragover={onDragOver}
      ondrop={(event) => onDropDay(event, null)}
    >
      <header class="undated-head">
        <span class="date muted">Sem data</span>
        <span class="count">{lineUndated.length}</span>
        <button
          class="ghost small"
          onclick={() => openComposer(geral ? 'geral-undated' : 'undated')}
        >
          + card
        </button>
      </header>
      {#if addingDay === (geral ? 'geral-undated' : 'undated')}
        <form
          class="composer"
          onsubmit={(event) =>
            geral ? submitGeralCard(event, 'geral-undated') : submitCard(event, 'undated')}
        >
          {#if geral}
            <Select
              class="auto"
              bind:value={geralNewPlantId}
              ariaLabel="Planta do card"
              options={[
                { value: null, label: 'Sem planta' },
                ...activePlantas.map((p) => ({ value: p.id, label: p.name })),
              ]}
            />
          {/if}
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
      <div class="undated-cards">
        {#each lineUndated as task (task.id)}
          <div class="undated-item">
            {#if geral}
              <span class="plant-tag">{plantaNameOf(task)}</span>
            {/if}
            {#if isCultivo(task)}
              <span class="fase-chip">{faseName(task.plant_fase_id) ?? 'cultivo'}</span>
            {/if}
            <TaskCard {task} mode="calendar" draggable={!isCultivo(task)} showNotes />
          </div>
        {/each}
      </div>
    </div>
  {/if}

  <div class="hline" class:panning bind:this={lineEl} onwheel={onWheel}>
    <div class="hline-canvas" style="width: {hline.width}px">
      <svg
        class="hline-svg"
        width={hline.width}
        height="56"
        role="presentation"
        onpointerdown={onLinePanStart}
        onpointermove={onLinePanMove}
        onpointerup={onLinePanEnd}
        onpointercancel={onLinePanEnd}
      >
        <line class="track" x1="0" y1="28" x2={hline.width} y2="28" />
        {#each hline.items as item (item.kind === 'day' ? item.day.key : item.gap.key)}
          {#if item.kind === 'gap'}
            <line
              class="gap-track"
              x1={item.gap.x + 6}
              y1="28"
              x2={item.gap.x + LINE_GAP_W - 6}
              y2="28"
            />
          {:else}
            <line
              class="tick"
              class:today={item.day.isToday}
              x1={item.day.x + LINE_DAY_W / 2}
              y1="22"
              x2={item.day.x + LINE_DAY_W / 2}
              y2="34"
            />
            {#if item.day.tasks.length > 0 || item.day.isToday}
              <circle
                class="dot"
                class:today={item.day.isToday}
                cx={item.day.x + LINE_DAY_W / 2}
                cy="28"
                r={item.day.isToday ? 6 : 4.5}
              />
              {#if item.day.isToday}
                <circle
                  class="halo"
                  cx={item.day.x + LINE_DAY_W / 2}
                  cy="28"
                  r="9"
                />
              {/if}
            {/if}
          {/if}
        {/each}
      </svg>

      <div class="hline-days">
        {#each hline.items as item (item.kind === 'day' ? item.day.key : item.gap.key)}
          {#if item.kind === 'gap'}
            <div class="hline-gap" style="width: {LINE_GAP_W}px">
              <span>{item.gap.days} {item.gap.days === 1 ? 'dia' : 'dias'}</span>
            </div>
          {:else}
            <div
              class="hline-day"
              class:today={item.day.isToday}
              class:empty={item.day.tasks.length === 0}
              style="width: {LINE_DAY_W}px"
              role="listitem"
              ondragover={onDragOver}
              ondrop={(event) => onDropDay(event, item.day.key)}
            >
              <header class="hline-day-head">
                <span class="num">{lineDayLabel(item.day.key, WEEKDAYS).day}</span>
                <span class="week">{lineDayLabel(item.day.key, WEEKDAYS).week}</span>
                {#if planta && planta.start_date}
                  <span class="offset">{offsetLabel(dayOffset(planta, item.day.key) ?? 0)}</span>
                {/if}
                <button
                  class="ghost small"
                  title="Novo card neste dia"
                  aria-label="Novo card neste dia"
                  onclick={() => openComposer(item.day.key)}
                >
                  +
                </button>
              </header>
              {#if addingDay === item.day.key}
                <form
                  class="composer"
                  onsubmit={(event) =>
                    geral ? submitGeralCard(event, item.day.key) : submitCard(event, item.day.key)}
                >
                  {#if geral}
                    <Select
                      class="auto"
                      bind:value={geralNewPlantId}
                      ariaLabel="Planta do card"
                      options={[
                        { value: null, label: 'Sem planta' },
                        ...activePlantas.map((p) => ({ value: p.id, label: p.name })),
                      ]}
                    />
                  {/if}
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
              <div class="hline-cards">
                {#each item.day.tasks as task (task.id)}
                  {#if geral}
                    <span class="plant-tag">{plantaNameOf(task)}</span>
                  {/if}
                  {#if isCultivo(task)}
                    <span class="fase-chip">{faseName(task.plant_fase_id) ?? 'cultivo'}</span>
                  {/if}
                  <TaskCard
                    {task}
                    mode="calendar"
                    draggable={!isCultivo(task)}
                    showNotes
                  />
                {/each}
              </div>
            </div>
          {/if}
        {/each}
      </div>
    </div>
  </div>
{/snippet}

<div class="plantas" class:line-mode={lineView}>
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

    {#each activePlantas as p (p.id)}
      <div
        class="plant-row"
        role="listitem"
        class:selected={!geral && p.id === store.selectedPlantaId}
        class:with-cultivo={isPlantaCultivo(p)}
        class:over-before={dragTarget?.id === p.id && dragTarget?.place === 'before'}
        class:over-after={dragTarget?.id === p.id && dragTarget?.place === 'after'}
        draggable="true"
        ondragstart={(event) => onPlantDragStart(event, p.id)}
        ondragover={(event) => onPlantDragOver(event, p.id)}
        ondragleave={(event) => onPlantDragLeave(event, p.id)}
        ondrop={(event) => onPlantDrop(event, p.id)}
        oncontextmenu={(event) => openPlantMenu(event, p)}
      >
        <button
          class="plant-btn"
          title={isPlantaCultivo(p) ? `${p.name} (cultivo)` : p.name}
          onclick={() => selectPlanta(p.id)}
        >
          <Icon name={isPlantaCultivo(p) ? 'sprout' : 'plant'} size="1em" />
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
        <div class="tools">
          <div class="view-switch" role="group" aria-label="Visualização da timeline">
            <button
              class="ghost small"
              class:active={lineView}
              onclick={() => (lineView = true)}
            >
              Linha
            </button>
            <button
              class="ghost small"
              class:active={!lineView}
              onclick={() => (lineView = false)}
            >
              Lista
            </button>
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
          {#if lineView}
            <button class="ghost small" onclick={() => scrollToToday()}>Hoje</button>
          {/if}
        </div>
      </header>

      {#if lineView}
        {@render lineTimeline()}
      {:else}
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
            <form class="composer" onsubmit={(event) => submitGeralCard(event, todayKey)}>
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
      {/if}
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
            <DateField
              compact
              value={planta.start_date}
              ariaLabel="Data de início"
              onchange={(iso) => void store.updatePlanta(planta.id, { start_date: iso })}
            />
          </label>
          {#if planta.archived}<span class="chip">Arquivada</span>{/if}
        </div>
        <div class="tools">
          <div class="view-switch" role="group" aria-label="Visualização da timeline">
            <button
              class="ghost small"
              class:active={lineView}
              onclick={() => (lineView = true)}
            >
              Linha
            </button>
            <button
              class="ghost small"
              class:active={!lineView}
              onclick={() => (lineView = false)}
            >
              Lista
            </button>
          </div>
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
          <button class="ghost small" onclick={() => scrollToToday()}>Hoje</button>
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
            {#if planta.start_date}
              <form class="shift-form" onsubmit={submitShift}>
                <label title="Desloca o início e todos os cards não concluídos (ou a partir da fase escolhida): positivo adia (atrasou), negativo adianta (adiantou).">
                  Deslocar
                  <input
                    type="number"
                    min="-3650"
                    max="3650"
                    bind:value={shiftDays}
                    aria-label="Dias para deslocar"
                  />
                  dias
                </label>
                <Select
                  class="auto"
                  bind:value={shiftFaseId}
                  ariaLabel="A partir de qual fase"
                  options={shiftFaseOptions}
                />
                <button type="submit" class="primary" disabled={!shiftDays}>
                  {shiftVerb} {shiftScope}
                </button>
              </form>
            {/if}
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
                  <button
                    class="fase-current"
                    class:active={planta.current_fase_id === fase.id}
                    title={planta.current_fase_id === fase.id
                      ? 'Fase atual — clique para limpar'
                      : 'Marcar como fase atual (fases anteriores param de gerar cards)'}
                    onclick={() => void setCurrentFase(fase)}
                  >
                    <Icon name="check" size="0.8em" />
                  </button>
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
                <div class="cultivo-row" class:past={faseIsPast(item.fase_id)}>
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
                  <label class="interval" title="Dias entre repetições">
                    a cada
                    <input
                      type="number"
                      min="1"
                      value={item.recurrence_interval}
                      aria-label="Dias entre repetições"
                      onchange={(event) => intervalOfItem(item, event)}
                    />
                    d
                  </label>
                  <label
                    class="count"
                    title="Quantas vezes o card se repete no total (1 = uma vez)"
                  >
                    ×
                    <input
                      type="number"
                      min="1"
                      max="1000"
                      value={item.recurrence_count}
                      aria-label="Quantas vezes o card se repete"
                      onchange={(event) => countOfItem(item, event)}
                    />
                  </label>
                  {#if faseIsPast(item.fase_id)}
                    <span class="past-hint" title="Fase anterior à atual: não gera mais cards">
                      encerrado
                    </span>
                  {/if}
                  <button
                    class="ghost small danger"
                    title="Remover item"
                    onclick={() => void removeCultivoItem(item)}
                  >
                    <Icon name="trash" size="0.95em" />
                  </button>
                  <input
                    class="cultivo-notes"
                    value={item.notes}
                    placeholder="Notas (aparecem em todos os cards gerados)"
                    aria-label="Notas do item"
                    title="Notas do card — propagadas a todos os cards repetidos ainda não concluídos"
                    onchange={(event) => notesOfItem(item, event)}
                  />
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
                <label class="interval" title="Dias entre repetições">
                  a cada
                  <input
                    type="number"
                    min="1"
                    bind:value={newCultivoInterval}
                    aria-label="Dias entre repetições"
                  />
                  d
                </label>
                <label class="count" title="Quantas vezes o card se repete no total (1 = uma vez)">
                  ×
                  <input
                    type="number"
                    min="1"
                    max="1000"
                    bind:value={newCultivoCount}
                    aria-label="Quantas vezes o card se repete"
                  />
                </label>
                <button type="submit" class="primary" disabled={!newCultivoFaseId}>
                  Adicionar
                </button>
                <input
                  class="cultivo-notes"
                  bind:value={newCultivoNotes}
                  placeholder="Notas (aparecem em todos os cards gerados)"
                  aria-label="Notas do item"
                />
              </form>
            </div>
          {/if}
        </section>
      {/if}

      {#if lineView}
        {@render lineTimeline()}
      {:else}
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
      {/if}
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

  /* Plantas de cultivo: verde e ícone de muda, para separar do resto da lista. */
  .plant-row.with-cultivo {
    background: color-mix(in srgb, var(--ok) 12%, transparent);
  }

  .plant-row.with-cultivo :global(.icon) {
    color: var(--ok);
  }

  /* O selecionado vence o verde do cultivo (declarado por último). */
  .plant-row.selected {
    background: var(--accent-soft);
  }

  .plant-row.selected :global(.icon) {
    color: var(--accent);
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

  .shift-form {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-top: 4px;
  }

  .shift-form label {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: var(--muted);
    font-size: 12px;
  }

  .shift-form input {
    width: 60px;
    padding: 3px 6px;
    margin: 0;
    font-size: 12px;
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
    padding: 2px 4px 2px 6px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--panel-2);
  }

  .fase-current {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: 50%;
    background: transparent;
    color: transparent;
    cursor: pointer;
  }

  .fase-current:hover {
    border-color: var(--accent);
    color: var(--muted);
  }

  .fase-current.active {
    border-color: var(--accent);
    background: var(--accent);
    color: #fff;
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

  .cultivo-row.past {
    opacity: 0.55;
  }

  .cultivo-row .cultivo-notes,
  .cultivo-add .cultivo-notes {
    flex: 1 1 100%;
    min-width: 140px;
    padding: 3px 6px;
    margin: 0;
    font-size: 12px;
    color: var(--muted);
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
  .interval,
  .count {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: var(--muted);
    font-size: 12px;
  }

  .offset input,
  .interval input,
  .count input {
    width: 52px;
    padding: 3px 6px;
    margin: 0;
    font-size: 12px;
  }

  .count input {
    width: 64px;
  }

  .past-hint {
    padding: 1px 8px;
    border-radius: 999px;
    background: var(--panel);
    border: 1px solid var(--border);
    color: var(--muted);
    font-size: 11px;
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

  /* --- Linha do tempo horizontal --- */

  .view-switch {
    display: flex;
    gap: 2px;
    padding: 2px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel-2);
  }

  .view-switch button.active {
    color: var(--accent);
    background: color-mix(in srgb, var(--accent) 12%, transparent);
    border-radius: 6px;
  }

  .undated-strip {
    flex: none;
    margin-bottom: 10px;
    padding: 10px 12px;
    border: 1px dashed var(--border);
    border-radius: 10px;
    background: var(--panel);
  }

  .undated-head {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 8px;
  }

  .undated-head .ghost {
    margin-left: auto;
  }

  .undated-cards {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 10px;
  }

  .undated-item {
    width: 230px;
    flex: none;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  /* Faixa rolável: a linha em cima, as colunas dos dias embaixo. Sem moldura:
     as células dos dias são o próprio contêiner (como o grid do calendário). */
  .hline {
    flex: 1;
    min-height: 0;
    position: relative;
    overflow: auto;
    border: none;
    background: transparent;
    scrollbar-gutter: stable;
  }

  .hline.panning {
    cursor: grabbing;
    user-select: none;
  }

  .hline-canvas {
    position: relative;
    min-width: 100%;
    min-height: 100%;
    display: flex;
    flex-direction: column;
  }

  .hline-svg {
    position: sticky;
    top: 0;
    display: block;
    cursor: grab;
    touch-action: none;
    background: linear-gradient(
      180deg,
      color-mix(in srgb, var(--accent) 7%, transparent),
      transparent 60%
    );
  }

  .hline-svg:active {
    cursor: grabbing;
  }

  .hline-svg .track {
    stroke: var(--border);
    stroke-width: 2;
  }

  .hline-svg .tick {
    stroke: var(--border);
    stroke-width: 1.5;
  }

  .hline-svg .tick.today {
    stroke: var(--accent);
    stroke-width: 2;
  }

  .hline-svg .gap-track {
    stroke: var(--border);
    stroke-width: 1.5;
    stroke-dasharray: 5 6;
    opacity: 0.7;
  }

  .hline-svg .dot {
    fill: var(--accent);
  }

  .hline-svg .dot.today {
    fill: var(--accent);
  }

  .hline-svg .halo {
    fill: none;
    stroke: var(--accent);
    stroke-width: 1.5;
    transform-box: fill-box;
    transform-origin: center;
    animation: hline-halo 2.2s ease-out infinite;
  }

  @keyframes hline-halo {
    from {
      transform: scale(0.6);
      opacity: 0.8;
    }
    to {
      transform: scale(1.9);
      opacity: 0;
    }
  }

  .hline-days {
    flex: 1;
    display: flex;
    align-items: stretch;
    gap: 6px;
    width: max-content;
    min-width: 100%;
    padding: 4px 0 10px;
  }

  .hline-gap {
    flex: none;
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding-top: 10px;
    color: var(--muted);
    font-size: 10.5px;
  }

  .hline-gap span {
    display: flex;
    align-items: center;
    gap: 6px;
    white-space: nowrap;
  }

  .hline-gap span::before,
  .hline-gap span::after {
    content: '';
    width: 22px;
    border-top: 1px dashed var(--border);
  }

  .hline-day {
    flex: none;
    min-height: 160px;
    padding: 8px 10px 12px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--panel);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .hline-day.empty {
    opacity: 0.55;
  }

  .hline-day.today {
    background: var(--accent-soft);
    border-color: var(--accent);
  }

  .hline-day-head {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 26px;
  }

  .hline-day-head .num {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    border-radius: 999px;
    font-size: 13px;
    font-weight: 600;
  }

  .hline-day.today .num {
    border: 2px solid var(--accent);
    color: var(--accent);
    font-weight: 700;
  }

  .hline-day-head .week {
    color: var(--muted);
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .hline-day-head .offset {
    margin-right: auto;
  }

  .hline-day-head .ghost {
    opacity: 0;
    transition: opacity 0.15s;
  }

  .hline-day:hover .hline-day-head .ghost,
  .hline-day:focus-within .hline-day-head .ghost {
    opacity: 1;
  }

  .hline-cards {
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: stretch;
  }

  /* --- Modo linha: lista de plantas vira uma faixa embaixo --- */

  .plantas.line-mode {
    display: flex;
    flex-direction: column;
  }

  .plantas.line-mode .timeline {
    order: 1;
    flex: 1;
    overflow-y: auto;
  }

  .plantas.line-mode .list {
    order: 2;
    flex: none;
    flex-direction: row;
    align-items: center;
    gap: 6px;
    padding: 6px 12px;
    border-right: none;
    border-top: 1px solid var(--border);
    overflow-x: auto;
    overflow-y: hidden;
  }

  .plantas.line-mode .list-header {
    flex: none;
    flex-direction: row;
    align-items: center;
    gap: 8px;
    margin: 0;
  }

  .plantas.line-mode .list-header h2 {
    font-size: 12px;
  }

  .plantas.line-mode .new-plant {
    flex: none;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0;
    border: none;
    background: none;
  }

  .plantas.line-mode .new-plant .row {
    margin-top: 0;
  }

  .plantas.line-mode .plant-row {
    flex: none;
    border: 1px solid var(--border);
    border-radius: 999px;
  }

  .plantas.line-mode .plant-row.selected {
    background: var(--accent-soft);
    border-color: var(--accent);
  }

  .plantas.line-mode .plant-row.with-cultivo:not(.selected) {
    border-color: color-mix(in srgb, var(--ok) 40%, var(--border));
  }

  .plantas.line-mode .plant-btn {
    padding: 4px 10px;
  }

  .plantas.line-mode .hint {
    flex: none;
    padding: 0 8px;
  }
</style>
