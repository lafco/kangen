<script lang="ts">
  import { onMount } from 'svelte';
  import { store } from './lib/store.svelte.js';
  import { fontStack } from './lib/fonts';
  import { applyPreferences } from './lib/preferences';
  import Icon from './lib/components/Icon.svelte';
  import BadgeIcon from './lib/components/BadgeIcon.svelte';
  import ProfileAvatar from './lib/components/ProfileAvatar.svelte';
  import Select from './lib/components/Select.svelte';
  import TaskModal from './lib/components/TaskModal.svelte';
  import type { Task } from './lib/types';

  const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  const WEEKDAYS_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

  type View = 'month' | 'day';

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

  /** Cards com vencimento, já restritos aos projetos visíveis do perfil. */
  const datedTasks = $derived(
    store.visibleCalendarTasks.filter(
      (t) => t.due_date !== null && (!store.calendarHideCompleted || !t.completed),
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

  // ── Navegação do calendário ──────────────────────────────────────────────
  // `cursor` é sempre uma chave de data: na visão mês ele define o período
  // exibido; na visão dia, ele É o dia.
  let view = $state<View>('month');
  let cursor = $state(today);

  /** Células do grid mensal (inclui os dias de fora do mês, acinzentados). */
  const monthCells = $derived.by(() => {
    const { year, month } = parseKey(cursor);
    const firstKey = dateKey(new Date(year, month, 1));
    const lead = weekdayOf(firstKey);
    const total = new Date(year, month + 1, 0).getDate();
    const cells: { key: string; inMonth: boolean }[] = [];
    for (let i = lead; i > 0; i--) cells.push({ key: shiftDay(firstKey, -i), inMonth: false });
    for (let d = 0; d < total; d++) cells.push({ key: shiftDay(firstKey, d), inMonth: true });
    while (cells.length % 7 !== 0) {
      cells.push({ key: shiftDay(cells[cells.length - 1].key, 1), inMonth: false });
    }
    return cells;
  });

  /** Dias da semana (dom..sáb) que contém o cursor. */
  const weekDays = $derived.by(() => {
    const start = shiftDay(cursor, -weekdayOf(cursor));
    const list: string[] = [];
    for (let i = 0; i < 7; i++) list.push(shiftDay(start, i));
    return list;
  });

  const navLabel = $derived.by(() => {
    if (view === 'month') {
      const { year, month } = parseKey(cursor);
      const m = MONTHS[month];
      return `${m[0].toUpperCase()}${m.slice(1)} ${year}`;
    }
    return dayLabel(cursor);
  });

  /** A visão atual contém hoje? (controla o chip "hoje"). */
  const onToday = $derived.by(() => {
    if (view === 'day') return cursor === today;
    const c = parseKey(cursor);
    const t = parseKey(today);
    return c.year === t.year && c.month === t.month;
  });

  function nav(delta: number): void {
    if (view === 'month') {
      const { year, month } = parseKey(cursor);
      cursor = dateKey(new Date(year, month + delta, 1));
    } else {
      cursor = shiftDay(cursor, delta);
    }
  }

  function goToday(): void {
    cursor = today;
  }

  /** Abre a visão do dia (vinda de um clique no grid mensal). */
  function openDay(key: string): void {
    cursor = key;
    view = 'day';
  }

  // ── Quantos mini-cards cabem numa célula do mês ────────────────────────────
  // O grid do mês tem altura fixa (sem scroll), então o limite é derivado do
  // espaço real de cada célula: mede o grid e divide pelo número de linhas.
  // Assim cabem mais minis em telas altas/meses de 5 linhas e menos em telas
  // baixas/meses de 6 linhas — em vez de um limite fixo de 2.
  let gridEl = $state<HTMLElement | null>(null);
  /** Quantos mini-cards exibir por célula (recalculado conforme o espaço). */
  let miniLimit = $state(3);

  $effect(() => {
    const el = gridEl;
    const cellCount = monthCells.length; // reexecuta ao navegar o mês (5↔6 linhas)
    if (!el || cellCount === 0) return;

    const update = () => {
      const rows = Math.ceil(cellCount / 7);
      // Altura de cada célula (gap de 2px entre linhas).
      const cellHeight = el.clientHeight / rows - 2;
      // Altura livre além do número do dia (24px), paddings (3+4px) e do vão
      // até as minis (3px). Cada mini ocupa 15px + 2px de gap.
      const fit = Math.floor((cellHeight - 32) / 17);
      miniLimit = Math.max(2, Math.min(6, fit));
    };

    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  });

  /** Indicadores de um dia (para o grid mensal e a faixa semanal). */
  function cellInfo(key: string) {
    const list = tasksByDay.get(key) ?? [];
    const open = list.filter((t) => !t.completed);
    // Mini-cards do grid mensal (abertos antes dos concluídos). O contador
    // "+N" também ocupa uma linha, então reserva espaço para ele.
    const shown = list.length > miniLimit ? miniLimit - 1 : list.length;
    return {
      day: parseKey(key).day,
      open: open.length,
      done: list.length - open.length,
      colors: open.slice(0, 3).map((t) => projectColor(t)),
      tasks: list.slice(0, shown),
      extra: Math.max(0, list.length - shown),
      overdue: open.some((t) => t.due_date !== null && t.due_date < today),
    };
  }

  // Estado do composer de nova tarefa (um por dia).
  let addingDay = $state<string | null>(null);
  let newTitle = $state('');
  let newProjectId = $state<string | null>(null);

  // ── Arrastar card entre dias ─────────────────────────────────────────────
  let dragTask = $state<Task | null>(null);
  let dragPos = $state({ x: 0, y: 0 });
  /** Dia sob o dedo durante o arrasto (alvo de drop), se houver. */
  let dragOverDay = $state<string | null>(null);

  function startDrag(task: Task, event: PointerEvent): void {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    dragTask = task;
    dragPos = { x: event.clientX, y: event.clientY };
    dragOverDay = null;
    // Captura o ponteiro para receber move/up mesmo fora do card.
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  function moveDrag(event: PointerEvent): void {
    if (!dragTask) return;
    dragPos = { x: event.clientX, y: event.clientY };
    const el = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest('[data-day]') as HTMLElement | null;
    dragOverDay = el?.dataset.day ?? null;
  }

  function endDrag(): void {
    if (!dragTask) return;
    const task = dragTask;
    const day = dragOverDay;
    dragTask = null;
    dragOverDay = null;
    if (day && day !== task.due_date) {
      // Vai para o fim do dia de destino (mesmo comportamento do desktop).
      void store.moveTaskToDay(task.id, day, null);
    }
  }

  // ── Menu do card (segurar por um instante) ────────────────────────────────
  // Segurar o dedo no card abre o menu de contexto (o equivalente ao clique
  // direito do desktop): editar, concluir/reabrir e excluir.
  const PRESS_MS = 600;
  const PRESS_MOVE_TOLERANCE = 10;

  let cardMenu = $state<{ task: Task; x: number; y: number } | null>(null);
  let pressTimer: ReturnType<typeof setTimeout> | null = null;
  let pressStart = { x: 0, y: 0 };
  /** Ignora o clique logo após o menu abrir (o dedo ainda está no card). */
  let suppressClick = false;

  function startPress(task: Task, event: PointerEvent): void {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    cancelPress();
    pressStart = { x: event.clientX, y: event.clientY };
    suppressClick = false;
    pressTimer = setTimeout(() => {
      pressTimer = null;
      suppressClick = true;
      openCardMenu(task, event.clientX, event.clientY);
    }, PRESS_MS);
  }

  function movePress(event: PointerEvent): void {
    if (pressTimer === null) return;
    const dx = event.clientX - pressStart.x;
    const dy = event.clientY - pressStart.y;
    if (dx * dx + dy * dy > PRESS_MOVE_TOLERANCE * PRESS_MOVE_TOLERANCE) cancelPress();
  }

  function cancelPress(): void {
    if (pressTimer !== null) {
      clearTimeout(pressTimer);
      pressTimer = null;
    }
  }

  /** Abre o menu do card perto do dedo, mantendo-o dentro da tela. */
  function openCardMenu(task: Task, x: number, y: number): void {
    const width = 190;
    const height = 148;
    const left = Math.max(8, Math.min(x, window.innerWidth - width - 8));
    const top = Math.max(8, Math.min(y, window.innerHeight - height - 8));
    cardMenu = { task, x: left, y: top };
  }

  function closeCardMenu(): void {
    cardMenu = null;
  }

  function cardMenuAction(action: 'edit' | 'toggle' | 'delete'): void {
    const menu = cardMenu;
    closeCardMenu();
    if (!menu) return;
    if (action === 'edit') {
      void store.openTaskInProject(menu.task.project_id, menu.task.id);
    } else if (action === 'toggle') {
      void store.toggleComplete(menu.task);
    } else {
      void store.deleteTask(menu.task.id);
    }
  }

  // ── Botão voltar do Android ────────────────────────────────────────────────
  // O shell Tauri emite "back-button" (com { canGoBack }) quando o celular
  // aperta voltar e há um listener registrado; sem listener, o shell decide
  // sozinho (goBack ou fechar o app). Registrando aqui, assumimos o controle:
  // menu → fecha; composer → cancela; modal → fecha; dia → mês; mês → sai.
  type TauriAppApi = {
    onBackButtonPress?: (handler: (payload: { canGoBack: boolean }) => void) => Promise<unknown>;
    exit?: (code?: number) => Promise<unknown>;
  };

  const tauriApp: TauriAppApi | undefined = (
    window as Window & { __TAURI__?: { app?: TauriAppApi } }
  ).__TAURI__?.app;

  function handleBack(): void {
    if (cardMenu) {
      closeCardMenu();
      return;
    }
    if (addingDay !== null) {
      cancelAdding();
      return;
    }
    if (store.editingTaskId) {
      store.closeTask();
      return;
    }
    if (view === 'day') {
      view = 'month';
      return;
    }
    // Visão mensal: o app pode sair.
    void tauriApp?.exit?.(0);
  }

  onMount(() => {
    void store.initialize();
    void tauriApp?.onBackButtonPress?.(handleBack);
  });

  /** Recomeça a carga inicial (usado pelo "tentar de novo" do banner de erro). */
  function retry(): void {
    void store.initialize();
  }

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

  const PRIORITY_LABELS = ['', 'Baixa', 'Média', 'Alta'];
  const RECURRENCE_LABELS: Record<string, string> = {
    daily: 'diária',
    weekly: 'semanal',
    monthly: 'mensal',
    yearly: 'anual',
  };

  /** Cards filhos de uma tarefa (busca no calendário global, não só no projeto). */
  function childrenCount(taskId: string): number {
    return store.calendarTasks.filter((t) => t.parent_id === taskId).length;
  }
</script>

{#snippet cardRow(task: Task)}
  {@const checklist = store.checklistOfTask(task.id)}
  {@const doneChecklist = checklist.filter((i) => i.done).length}
  {@const kids = childrenCount(task.id)}
  {@const cats = store.categoriesOfTask(task.id)}
  <li class="card-row" class:done={task.completed} class:dragging={dragTask?.id === task.id}>
    <button
      class="card-body"
      onclick={() => {
        if (suppressClick) {
          suppressClick = false;
          return;
        }
        openTask(task);
      }}
      onpointerdown={(e) => startPress(task, e)}
      onpointermove={movePress}
      onpointerup={cancelPress}
      onpointercancel={cancelPress}
    >
      <span class="card-top">
        <span class="dot" style="--c: {projectColor(task)}"></span>
        <span class="card-title">{task.title}</span>
        {#if store.showProjectOnAgenda && projectOf(task)}
          <span class="project-name" style="--c: {projectColor(task)}">{projectOf(task)!.name}</span>
        {/if}
      </span>
      {#if cats.length > 0 || task.priority > 0 || task.recurrence_freq || checklist.length > 0 || kids > 0}
        <span class="card-meta">
          {#each cats as category (category.id)}
            <span class="cat" style="--c: {category.color}">{category.name}</span>
          {/each}
          {#if task.priority > 0}
            <span class="badge prio"><BadgeIcon type="prio" />{PRIORITY_LABELS[task.priority] ?? ''}</span>
          {/if}
          {#if task.recurrence_freq}
            <span class="badge repeat"><BadgeIcon type="repeat" />{RECURRENCE_LABELS[task.recurrence_freq] ?? ''}</span>
          {/if}
          {#if checklist.length > 0}
            <span class="badge sub"><BadgeIcon type="sub" />{doneChecklist}/{checklist.length}</span>
          {/if}
          {#if kids > 0}
            <span class="badge kids"><BadgeIcon type="kids" />{kids}</span>
          {/if}
        </span>
      {/if}
    </button>
    <button
      class="handle"
      title="Arrastar para outro dia"
      aria-label="Arrastar {task.title} para outro dia"
      onpointerdown={(e) => startDrag(task, e)}
      onpointermove={moveDrag}
      onpointerup={endDrag}
      onpointercancel={endDrag}
    >
      <Icon name="grip-vertical" size="1em" />
    </button>
  </li>
{/snippet}

{#snippet weekStrip()}
  <section class="week-strip" aria-label="Dias da semana">
    {#each weekDays as day (day)}
      {@const info = cellInfo(day)}
      <button
        class="wday"
        class:selected={day === cursor}
        class:today={day === today}
        class:dragover={dragOverDay === day}
        data-day={day}
        aria-pressed={day === cursor}
        onclick={() => (cursor = day)}
      >
        <span class="wname">{WEEKDAYS_SHORT[weekdayOf(day)]}</span>
        <span class="wnum">{info.day}</span>
        <span class="dots">
          {#each info.colors as color, i (i)}<span class="dot" style="--c: {color}"></span>{/each}
          {#if info.open > 3}<span class="more">+{info.open}</span>{/if}
          {#if info.open === 0 && info.done > 0}<span class="done-count">✓{info.done}</span>{/if}
        </span>
      </button>
    {/each}
  </section>
{/snippet}

{#snippet daySection(day: string)}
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
    {:else if addingDay !== day}
      <p class="empty">Nada para este dia.</p>
    {/if}
  </section>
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
      <div class="banner-actions">
        <button class="ghost" onclick={retry}>tentar de novo</button>
        <button class="ghost" onclick={() => (store.error = null)}>fechar</button>
      </div>
    </div>
  {/if}

  {#if store.loading}
    <p class="loading-line" role="status">carregando…</p>
  {/if}

  <nav class="calendar-nav">
    {#if view === 'day'}
      <button class="back" aria-label="Voltar para o mês" title="Voltar" onclick={() => (view = 'month')}>
        <Icon name="arrow-left" size="1.1em" />
      </button>
    {/if}
    <button
      class="ghost"
      aria-label={view === 'month' ? 'Mês anterior' : 'Dia anterior'}
      onclick={() => nav(-1)}
    >
      <Icon name="chevron-left" size="1.1em" />
    </button>
    <button class="label" title="Ir para hoje" onclick={goToday}>{navLabel}</button>
    <button
      class="ghost"
      aria-label={view === 'month' ? 'Próximo mês' : 'Próximo dia'}
      onclick={() => nav(1)}
    >
      <Icon name="chevron-right" size="1.1em" />
    </button>
    {#if !onToday}
      <button class="hoje" onclick={goToday}>hoje</button>
    {/if}
  </nav>

  <main class="agenda" class:month={view === 'month'}>
    <div class="col">
      {#if view === 'month'}
        <section class="calendar" aria-label={navLabel}>
          <div class="weekday-head">
            {#each WEEKDAYS_SHORT as w}<span>{w}</span>{/each}
          </div>
          <div class="grid" bind:this={gridEl}>
            {#each monthCells as cell (cell.key)}
              {@const info = cellInfo(cell.key)}
              <div
                class="cell"
                class:dim={!cell.inMonth}
                class:today={cell.key === today}
                class:dragover={dragOverDay === cell.key}
                data-day={cell.key}
                role="button"
                tabindex="0"
                aria-label="{dayLabel(cell.key)}{info.open > 0 ? `, ${info.open} tarefas` : ''}"
                onclick={() => openDay(cell.key)}
                onkeydown={(e) => e.key === 'Enter' && openDay(cell.key)}
              >
                <span class="daynum" class:overdue={info.overdue}>{info.day}</span>
                <span class="minis">
                  {#each info.tasks as task (task.id)}
                    <span
                      class="mini"
                      class:done={task.completed}
                      style="--c: {projectColor(task)}"
                    >
                      {task.title}
                    </span>
                  {/each}
                  {#if info.extra > 0}
                    <span class="mini more-mini">+{info.extra}</span>
                  {/if}
                </span>
              </div>
            {/each}
          </div>
        </section>
      {:else}
        {@render weekStrip()}
        {@render daySection(cursor)}
      {/if}
    </div>
  </main>
</div>

{#if cardMenu}
  <button
    class="menu-backdrop"
    aria-label="Fechar menu"
    onclick={() => {
      // O clique gerado ao soltar o dedo logo após o segurar cairia aqui e
      // fecharia o menu na hora; ignora esse primeiro clique.
      if (suppressClick) {
        suppressClick = false;
        return;
      }
      closeCardMenu();
    }}
  ></button>
  <div
    class="card-menu"
    role="menu"
    aria-label="Ações do card"
    style="left: {cardMenu.x}px; top: {cardMenu.y}px"
  >
    <button role="menuitem" onclick={() => cardMenuAction('edit')}>
      <Icon name="pencil" size="1em" /> Editar
    </button>
    <button role="menuitem" onclick={() => cardMenuAction('toggle')}>
      <Icon name="check" size="1em" /> {cardMenu.task.completed ? 'Reabrir' : 'Concluir'}
    </button>
    <button role="menuitem" class="danger" onclick={() => cardMenuAction('delete')}>
      <Icon name="trash" size="1em" /> Excluir
    </button>
  </div>
{/if}

{#if dragTask}
  <div class="drag-ghost" style="left: {dragPos.x}px; top: {dragPos.y}px">
    <span class="dot" style="--c: {projectColor(dragTask)}"></span>
    <span class="ghost-title">{dragTask.title}</span>
  </div>
{/if}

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

  .banner span {
    flex: 1;
    min-width: 0;
  }

  .banner-actions {
    flex: none;
    display: flex;
    gap: 4px;
  }

  .banner-actions .ghost {
    padding: 6px 8px;
    color: inherit;
  }

  /* Indicador discreto enquanto a carga inicial ainda não terminou:
     o calendário já aparece por baixo, então não bloqueia a tela. */
  .loading-line {
    flex: none;
    margin: 0;
    padding: 6px 12px;
    font-size: 12px;
    color: var(--muted);
    text-align: center;
  }

  /* Barra de navegação do período exibido. */
  .calendar-nav {
    flex: none;
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 6px 8px 0;
    padding-left: max(8px, env(safe-area-inset-left));
    padding-right: max(8px, env(safe-area-inset-right));
  }

  .calendar-nav .ghost {
    padding: 6px 8px;
  }

  .calendar-nav .back {
    padding: 6px 10px;
    color: var(--accent);
  }

  .calendar-nav .label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding: 8px 4px;
    border: none;
    background: transparent;
    font-size: 14px;
    font-weight: 600;
    color: var(--text);
    text-transform: capitalize;
  }

  .calendar-nav .hoje {
    padding: 6px 10px;
    border: 1px solid var(--accent);
    border-radius: 999px;
    background: transparent;
    color: var(--accent);
    font-size: 12px;
    font-weight: 600;
  }

  .agenda {
    flex: 1;
    overflow-y: auto;
    padding: 8px 12px calc(24px + env(safe-area-inset-bottom));
    padding-left: max(12px, env(safe-area-inset-left));
    padding-right: max(12px, env(safe-area-inset-right));
  }

  /* No mês, nada de scroll: o grid ocupa exatamente a altura disponível. */
  .agenda.month {
    overflow: hidden;
  }

  .agenda.month .col {
    height: 100%;
    display: flex;
    flex-direction: column;
  }

  .col {
    width: 100%;
    max-width: 640px;
    margin: 0 auto;
  }

  /* Grid mensal. */
  .calendar {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
    padding-top: 4px;
  }

  .weekday-head,
  .grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
  }

  .grid {
    flex: 1;
    min-height: 0;
    gap: 2px;
    grid-auto-rows: 1fr;
  }

  .weekday-head span {
    padding: 2px 0 8px;
    font-size: 11px;
    font-weight: 600;
    text-align: center;
    text-transform: capitalize;
    color: var(--muted);
  }

  .cell {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 3px;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    padding: 3px 2px 4px;
    border: none;
    border-radius: 10px;
    background: transparent;
  }

  .cell.dragover {
    background: var(--accent-soft);
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .cell.today {
    background: var(--accent-soft);
  }

  .cell.dim {
    opacity: 0.55;
  }

  .daynum {
    align-self: flex-end;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    margin-right: 2px;
    border-radius: 999px;
    font-size: 13px;
    font-weight: 600;
    color: var(--text);
  }

  .cell.today .daynum {
    border: 2px solid var(--accent);
    color: var(--accent);
    font-weight: 700;
  }

  .daynum.overdue {
    color: var(--danger);
    font-weight: 700;
  }

  .cell.today .daynum.overdue {
    border-color: var(--danger);
    color: var(--danger);
  }

  /* Mini-cards dentro das células do mês. */
  .minis {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .mini {
    display: block;
    width: 100%;
    min-height: 15px;
    padding: 1px 2px 1px 5px;
    border: none;
    border-left: 3px solid var(--c, var(--accent));
    border-radius: 3px;
    background: color-mix(in srgb, var(--c, var(--accent)) 16%, transparent);
    color: var(--text);
    font-size: 9px;
    font-weight: 500;
    line-height: 1.35;
    text-align: left;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mini.done {
    opacity: 0.55;
    text-decoration: line-through;
  }

  .more-mini {
    border-left-color: transparent;
    background: transparent;
    color: var(--muted);
    font-weight: 700;
    text-align: center;
  }

  .dots {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: 3px;
    min-height: 10px;
  }

  .wday .dot {
    width: 6px;
    height: 6px;
  }

  .more,
  .done-count {
    font-size: 10px;
    font-weight: 600;
    color: var(--muted);
  }

  .done-count {
    color: var(--ok);
  }

  /* Faixa dos 7 dias: navegação rápida e alvo de arrasto na visão do dia. */
  .week-strip {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: 4px;
    padding: 4px 0 2px;
  }

  .wday {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    padding: 6px 0 8px;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--panel);
  }

  .wday.selected {
    border-color: var(--accent);
    background: var(--accent-soft);
  }

  .wday.dragover {
    border-color: var(--accent);
    background: var(--accent-soft);
    box-shadow: 0 0 0 2px var(--accent);
  }

  .wname {
    font-size: 11px;
    text-transform: capitalize;
    color: var(--muted);
  }

  .wnum {
    font-size: 15px;
    font-weight: 600;
    color: var(--text);
  }

  .wday.today .wnum {
    color: var(--accent);
    font-weight: 700;
  }

  .group {
    margin-top: 18px;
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

  .card-row.dragging {
    opacity: 0.35;
  }

  .card-body {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 6px;
    padding: 10px 12px;
    border: none;
    border-radius: 0;
    background: transparent;
    text-align: left;
    font-weight: 400;
    color: var(--text);
  }

  .card-top {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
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
    font-size: 14px;
    font-weight: 500;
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
    font-size: 11px;
    color: var(--c, var(--muted));
  }

  /* Linha de chips/balões: categorias, prioridade, repetição, checklist, filhos. */
  .card-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  /* Alça de arrastar (touch-action: none para não conflitar com o scroll). */
  .handle {
    flex: none;
    width: 30px;
    justify-content: center;
    border: none;
    background: transparent;
    color: var(--muted);
    opacity: 0.55;
    touch-action: none;
    cursor: grab;
  }

  .handle:active {
    color: var(--accent);
  }

  /* Menu do card, aberto ao segurar o dedo por um instante. */
  .menu-backdrop {
    position: fixed;
    inset: 0;
    z-index: 1200;
    padding: 0;
    border: none;
    border-radius: 0;
    background: transparent;
    --btn-bg: transparent;
    --btn-bg-hover: transparent;
    --btn-border: transparent;
    --btn-border-hover: transparent;
    cursor: default;
  }

  .card-menu {
    position: fixed;
    z-index: 1201;
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 180px;
    padding: 6px;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--panel);
    box-shadow: 0 16px 44px rgb(0 0 0 / 0.5);
  }

  .card-menu button {
    justify-content: flex-start;
    min-height: 40px;
    padding: 8px 10px;
    border-color: transparent;
    border-radius: 8px;
    background: transparent;
    text-align: left;
  }

  .card-menu button.danger {
    color: var(--danger);
  }

  /* Fantasma que segue o dedo durante o arrasto. */
  .drag-ghost {
    position: fixed;
    z-index: 1000;
    left: 0;
    top: 0;
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: 240px;
    padding: 10px 14px;
    border: 1px solid var(--accent);
    border-radius: 12px;
    background: var(--panel);
    box-shadow: 0 10px 28px rgb(0 0 0 / 0.28);
    color: var(--text);
    font-size: 14px;
    font-weight: 500;
    transform: translate(-50%, -120%);
    pointer-events: none;
  }

  .ghost-title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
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

  .empty {
    margin: 0;
    padding: 24px 4px;
    font-size: 13px;
    color: var(--muted);
    text-align: center;
  }
</style>
