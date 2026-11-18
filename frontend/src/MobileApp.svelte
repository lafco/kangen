<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { store } from './lib/store.svelte.js';
  import { fontStack } from './lib/fonts';
  import { applyPreferences } from './lib/preferences';
  import Icon from './lib/components/Icon.svelte';
  import BadgeIcon from './lib/components/BadgeIcon.svelte';
  import ProfileAvatar from './lib/components/ProfileAvatar.svelte';
  import Select from './lib/components/Select.svelte';
  import TaskModal from './lib/components/TaskModal.svelte';
  import PlantaContextMenu from './lib/components/PlantaContextMenu.svelte';
  import DateField from './lib/components/DateField.svelte';
  import type { Planta, Task } from './lib/types';
  import { buildTimeline, LINE_DAY_W, LINE_GAP_W, lineDayLabel } from './lib/timeline';

  const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  const WEEKDAYS_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

  /** Carimbo do build (definido no vite.config.ts) — mostrado no topo. */
  const buildStamp = __KANGEN_BUILD__;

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
  // `cursor` é sempre uma chave de data: na visão dia ele É o dia; na visão
  // mês, a posição é definida por `focusedWeekStart` (scroll contínuo).
  let view = $state<View>('month');
  let cursor = $state(today);

  // ── Visão mensal: scroll infinito de semanas (estilo Asana) ─────────────
  // Cada semana é uma linha de 7 células com altura fixa. Ao rolar, a janela
  // de semanas renderizadas cresce para os dois lados e aparar o que ficou
  // longe — o mês vira um scroll contínuo e o rótulo do topo acompanha a
  // semana em foco. As tarefas vêm todas do store (sem paginação), então
  // qualquer data pode ser renderizada.
  const WEEK_ROW = 140; // altura (px) de cada célula — em sincronia com --week-row no CSS
  const GAP = 2; // gap do grid (px) — idem, ver .calendar
  const LEAD_WEEKS = 4; // buffer de semanas antes da borda disparar a extensão
  // Linha em que a semana focada fica (0 = primeira): a 2ª linha mantém a
  // semana anterior visível acima, dando contexto ao pular para hoje/mês.
  const FOCUS_ROW = 1;
  const WINDOW_WEEKS = 16; // semanas renderizadas (~4 meses)

  let scrollEl = $state<HTMLElement | null>(null);
  /** Domingo da primeira semana renderizada. */
  let weekStart = $state(shiftDay(shiftDay(today, -weekdayOf(today)), -LEAD_WEEKS * 7));
  let weekCount = $state(WINDOW_WEEKS);
  /** Domingo da semana em foco (a que aparece no topo). */
  let focusedWeekStart = $state(shiftDay(today, -weekdayOf(today)));
  /** Compensação de scrollTop a aplicar depois que a janela mudar de tamanho. */
  let pendingScroll = $state(0);

  /** Dias renderizados no mês (consecutivos, começando no domingo). */
  const monthDays = $derived.by(() => {
    const list: string[] = [];
    for (let i = 0; i < weekCount * 7; i++) list.push(shiftDay(weekStart, i));
    return list;
  });

  /** Dias da semana (dom..sáb) que contém o cursor. */
  const weekDays = $derived.by(() => {
    const start = shiftDay(cursor, -weekdayOf(cursor));
    const list: string[] = [];
    for (let i = 0; i < 7; i++) list.push(shiftDay(start, i));
    return list;
  });

  /** Mês em foco na visão mensal: o mês da quarta-feira da semana focada
      (o dia do meio evita o rótulo piscar entre dois meses na borda). */
  const focusedMonth = $derived.by(() => {
    const { year, month } = parseKey(shiftDay(focusedWeekStart, 3));
    return { year, month };
  });

  const navLabel = $derived.by(() => {
    if (view === 'month') {
      const m = MONTHS[focusedMonth.month];
      return `${m[0].toUpperCase()}${m.slice(1)} ${focusedMonth.year}`;
    }
    return dayLabel(cursor);
  });

  /** O dia fica fora do mês em foco? (esmaece os dias dos meses vizinhos). */
  function isOutOfFocus(key: string): boolean {
    const { year, month } = parseKey(key);
    return year !== focusedMonth.year || month !== focusedMonth.month;
  }

  /** A visão atual contém hoje? (controla o chip "hoje"). */
  const onToday = $derived.by(() => {
    if (view === 'day') return cursor === today;
    return focusedWeekStart === shiftDay(today, -weekdayOf(today));
  });

  function nav(delta: number): void {
    if (view === 'month') {
      // Mês ±1 a partir do mês da semana focada.
      void focusWeek(dateKey(new Date(focusedMonth.year, focusedMonth.month + delta, 1)));
    } else {
      cursor = shiftDay(cursor, delta);
    }
  }

  function goToday(): void {
    cursor = today;
    if (view === 'month') void focusWeek(today);
  }

  /** Abre a visão do dia (vinda de um clique no grid mensal). */
  function openDay(key: string): void {
    cursor = key;
    view = 'day';
    pushScreen('day', { day: key });
  }

  /** Volta à visão mensal, posicionada na semana do dia que estava aberto. */
  function backToMonth(): void {
    view = 'month';
    void focusWeek(cursor);
  }

  // ── Pilha de telas espelhada no history ────────────────────────────────────
  // O gesto de voltar do iOS (arrastar do canto da tela) e o botão voltar do
  // Android navegam o history do navegador; o `popstate` sincroniza a tela com
  // a entrada de chegada. Assim o gesto fecha a edição / volta para o mês em
  // vez de fechar o app. Cada entrada guarda a tela no `state` para o handler
  // funcionar também no gesto de avanço (não só no de voltar).
  let screens = $state<string[]>([]);

  function pushScreen(name: string, extra?: Record<string, unknown>): void {
    screens = [...screens, name];
    history.pushState({ screen: name, ...extra }, '');
  }

  function popstateHandler(event: PopStateEvent): void {
    const st = event.state as { screen?: string; day?: string; task?: string } | null;
    const arrived = st?.screen;
    if (arrived === 'day') {
      screens = ['day'];
      if (store.editingTaskId) store.closeTask();
      if (st?.day) cursor = st.day;
      view = 'day';
    } else if (arrived === 'editor') {
      screens = ['day', 'editor'];
      view = 'day'; // o editor abre por cima da visão do dia
      if (st?.task && store.editingTaskId !== st.task) store.openTask(st.task);
    } else {
      // Chegou no mês (entrada base, sem state).
      screens = [];
      if (store.editingTaskId) store.closeTask();
      if (view === 'day') {
        view = 'month';
        void focusWeek(cursor);
      }
    }
  }

  /** Volta uma tela via history (seta ← da visão do dia). */
  function goBack(): void {
    if (screens.length > 0) {
      history.back();
    } else {
      backToMonth();
    }
  }

  // Espelha o editor de tarefas no history: abrir empilha uma entrada; fechar
  // pelo X/salvar também consome a entrada (via history.back), mantendo a
  // pilha coerente com o que está na tela.
  $effect(() => {
    const id = store.editingTaskId;
    if (id) {
      if (screens[screens.length - 1] !== 'editor') pushScreen('editor', { task: id });
    } else if (screens.includes('editor')) {
      history.back();
    }
  });

  // ── Geometria da visão mensal (scroll infinito) ────────────────────────────
  // Mede no DOM a altura da linha de semana e a posição da primeira célula,
  // em vez de assumir valores fixos (o cabeçalho dos dias da semana entra na
  // conta do posicionamento).
  function monthMetrics() {
    const el = scrollEl;
    if (!el) return null;
    const head = el.querySelector<HTMLElement>('.weekday-head');
    const cells = el.querySelectorAll<HTMLElement>('.cell');
    if (!head || cells.length < 2) return null;
    const first = cells[0];
    const firstTop =
      first.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
    // Células 0 e 7 estão na mesma coluna, em linhas consecutivas.
    const pitch = cells.length >= 8 ? cells[7].offsetTop - first.offsetTop : WEEK_ROW + GAP;
    return { firstTop, pitch, headH: head.offsetHeight };
  }

  /** Índice (em dias) de uma chave a partir do início da janela renderizada. */
  function dayIndexOf(key: string): number {
    const utc = (k: string) => {
      const [y, m, d] = k.split('-').map(Number);
      return Date.UTC(y, m - 1, d);
    };
    return Math.round((utc(key) - utc(weekStart)) / 86400000);
  }

  /** Rola até a semana que contém `key`, recriando a janela se preciso. */
  async function focusWeek(key: string): Promise<void> {
    const target = shiftDay(key, -weekdayOf(key));
    focusedWeekStart = target;
    let idx = dayIndexOf(target) / 7;
    if (idx < 0 || idx >= weekCount) {
      weekStart = shiftDay(target, -LEAD_WEEKS * 7);
      weekCount = WINDOW_WEEKS;
    }
    // Espera o DOM: a janela pode ter acabado de mudar (ou o mês acabado de
    // remontar ao voltar da visão do dia), e só então mede e posiciona.
    await tick();
    idx = dayIndexOf(target) / 7;
    const el = scrollEl;
    const m = el && monthMetrics();
    if (el && m) {
      // Deixa a semana focada na 2ª linha visível (a anterior fica acima).
      el.scrollTop = Math.max(
        0,
        m.firstTop + (idx - FOCUS_ROW) * m.pitch - m.headH - GAP,
      );
    }
  }

  /** Scroll da visão mensal: foca a semana no topo e estende a janela. */
  function handleScroll(): void {
    if (view !== 'month') return;
    const el = scrollEl;
    const m = el && monthMetrics();
    if (!el || !m) return;

    // No iOS o efeito elástico (bounce) leva o scrollTop para fora dos
    // limites: negativo no topo e além do máximo embaixo. Reagir a esses
    // eventos estendia/compensava a janela em cascata — um puxão de poucos
    // pixels no topo "andava" vários meses. Ignora enquanto está fora.
    const raw = el.scrollTop;
    const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
    if (raw < 0 || raw > maxScroll) return;

    const y = raw + m.headH + GAP; // coordenada da primeira linha visível
    // A semana em foco é a da linha FOCUS_ROW (2ª), não a do topo.
    const idx = Math.max(
      0,
      Math.min(
        weekCount - 1,
        Math.round((y - m.firstTop + FOCUS_ROW * m.pitch) / m.pitch),
      ),
    );
    focusedWeekStart = shiftDay(weekStart, idx * 7);

    // Estende a janela quando a borda se aproxima (para os dois lados).
    if (y - m.firstTop < LEAD_WEEKS * m.pitch) {
      weekStart = shiftDay(weekStart, -LEAD_WEEKS * 7);
      weekCount += LEAD_WEEKS;
      pendingScroll += LEAD_WEEKS * m.pitch;
    }
    if (el.scrollHeight - raw - el.clientHeight < LEAD_WEEKS * m.pitch) {
      weekCount += LEAD_WEEKS;
    }

    // Apara o lado distante para o DOM não crescer sem limite.
    const topExcess = idx - LEAD_WEEKS;
    if (topExcess > 0 && weekCount - topExcess > WINDOW_WEEKS) {
      const remove = Math.min(topExcess, weekCount - WINDOW_WEEKS);
      weekStart = shiftDay(weekStart, remove * 7);
      weekCount -= remove;
      pendingScroll -= remove * m.pitch;
    }
    const bottomExcess = weekCount - 1 - idx - LEAD_WEEKS;
    if (bottomExcess > 0 && weekCount - bottomExcess > WINDOW_WEEKS) {
      weekCount -= Math.min(bottomExcess, weekCount - WINDOW_WEEKS);
    }
  }

  // Aplica a compensação de scroll depois que a janela mudar (o DOM precisa
  // crescer/encolher antes de ajustar o scrollTop).
  $effect(() => {
    if (pendingScroll === 0) return;
    void monthDays.length;
    const el = scrollEl;
    if (!el) return;
    el.scrollTop += pendingScroll;
    pendingScroll = 0;
  });

  /** Quantos mini-cards exibir por célula (células mais altas, mais minis). */
  const MINI_LIMIT = 6;

  /** Indicadores de um dia (para o grid mensal e a faixa semanal). */
  function cellInfo(key: string) {
    const list = tasksByDay.get(key) ?? [];
    const open = list.filter((t) => !t.completed);
    // Mini-cards do grid mensal (abertos antes dos concluídos). O contador
    // "+N" também ocupa uma linha, então reserva espaço para ele.
    const shown = list.length > MINI_LIMIT ? MINI_LIMIT - 1 : list.length;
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
    if (plantMenu) {
      plantMenu = null;
      return;
    }
    if (cardMenu) {
      closeCardMenu();
      return;
    }
    if (editingPlant) {
      cancelPlantEdit();
      return;
    }
    if (addingPlant) {
      addingPlant = false;
      return;
    }
    if (addingPlantDay !== null) {
      cancelPlantCard();
      return;
    }
    if (addingDay !== null) {
      cancelAdding();
      return;
    }
    if (store.editingTaskId) {
      // O popstate fecha o editor — mesmo caminho do gesto de voltar.
      history.back();
      return;
    }
    if (store.showPlantas) {
      store.openGlobalCalendar();
      return;
    }
    if (view === 'day') {
      // O popstate volta para o mês — mesmo caminho do gesto de voltar.
      history.back();
      return;
    }
    // Visão mensal: o app pode sair.
    void tauriApp?.exit?.(0);
  }

  onMount(() => {
    void store.initialize();
    void tauriApp?.onBackButtonPress?.(handleBack);
    // O gesto de voltar (arrastar do canto) navega o history; o popstate
    // desfaz a tela do topo da pilha (edição → fecha; dia → mês).
    window.addEventListener('popstate', popstateHandler);
    // Volta para a semana em que estava antes de fechar/reabrir o app
    // (o iOS recarrega o PWA ao voltar do segundo plano).
    const saved = localStorage.getItem('kangen-mobile-week');
    if (saved && /^\d{4}-\d{2}-\d{2}$/.test(saved)) cursor = saved;
    void focusWeek(cursor);
  });

  // Lembra a semana em foco para restaurá-la numa recarga.
  $effect(() => {
    localStorage.setItem('kangen-mobile-week', focusedWeekStart);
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

  // ── Plantas (linha do tempo) ─────────────────────────────────────────────
  // A aba Plantas usa o estado do store (`showPlantas`, `selectedPlantaId`);
  // o conteúdo é a timeline: cards agrupados por dia, com rótulos "Dia +N"
  // contados a partir da data de início da planta.

  // Se o projeto-container das Plantas sumir (ex.: removido), volta à Agenda.
  $effect(() => {
    if (store.showPlantas && !store.plantasProject) store.openGlobalCalendar();
  });

  let addingPlant = $state(false);
  let plantName = $state('');
  /** Visão Geral (nenhuma planta selecionada) — como a aba "Geral" do desktop. */
  let geral = $state(true);
  let hidePlantDone = $state(false);
  /** Composer de card aberto: data ISO, 'undated' (sem data) ou `null` = fechado. */
  let addingPlantDay = $state<string | 'undated' | null>(null);
  let newPlantCard = $state('');
  /** Composer da visão Geral: data ISO, 'undated' (sem data) ou `null` = fechado. */
  let addingGeralDay = $state<string | 'undated' | null>(null);
  let newGeralCard = $state('');
  /** Planta destino do card criado na visão Geral (`null` = sem planta). */
  let newGeralPlantId = $state<string | null>(null);
  /** Edição inline da planta (nome e início). */
  let editingPlant = $state(false);
  let editPlantName = $state('');
  let editPlantStart = $state('');
  /** Linha do tempo horizontal (novo) ou lista vertical (antigo). */
  let plantaLine = $state(true);
  let plantLineEl = $state<HTMLDivElement | null>(null);
  /** Container rolável da aba Plantas (para o scroll vertical da lista). */
  let plantasEl = $state<HTMLElement | null>(null);

  const planta = $derived(store.selectedPlanta);
  const plantaTasks = $derived(planta ? store.tasksOfPlanta(planta.id) : []);
  const plantaVisible = $derived(
    hidePlantDone ? plantaTasks.filter((t) => !t.completed) : plantaTasks,
  );

  // ── Visão Geral: todos os cards do projeto Plantas ────────────────────────
  const geralTasks = $derived(
    store.plantasProject
      ? store.tasks.filter((t) => t.project_id === store.plantasProject!.id)
      : [],
  );
  const geralVisible = $derived(
    hidePlantDone ? geralTasks.filter((t) => !t.completed) : geralTasks,
  );
  const geralUndated = $derived(
    geralVisible.filter((t) => !t.due_date).sort((a, b) => a.position - b.position),
  );
  const geralToday = $derived(
    geralVisible
      .filter((t) => t.due_date === today)
      .sort((a, b) => a.due_position - b.due_position),
  );

  // ── Linha do tempo horizontal (compartilhada com o desktop) ───────────────
  const lineVisible = $derived(geral ? geralVisible : plantaVisible);
  /** `gapPx: 6` = respiro entre as células dos dias, como o grid mensal. */
  const plantaLineLayout = $derived(buildTimeline(lineVisible, today, { gapPx: 6 }));

  function scrollPlantLineToToday(smooth = true): void {
    const el = plantLineEl;
    if (!el) return;
    const todayColumn = plantaLineLayout.items.find(
      (item) => item.kind === 'day' && item.day.isToday,
    );
    if (todayColumn && todayColumn.kind === 'day') {
      el.scrollTo({
        left: todayColumn.day.x - el.clientWidth / 2 + LINE_DAY_W / 2,
        behavior: smooth ? 'smooth' : 'auto',
      });
    }
  }

  // Centraliza hoje ao abrir a visão de linha (sem animação).
  $effect(() => {
    if (plantaLine && (geral || planta)) {
      void tick().then(() => scrollPlantLineToToday(false));
    }
  });

  /** Abre a aba Plantas e posiciona a visão sempre no dia de hoje. */
  async function openPlantasTab(): Promise<void> {
    await store.openPlantas();
    await tick();
    if (plantaLine) {
      scrollPlantLineToToday(false);
    } else {
      // Visão em lista: rola até a seção de hoje. A Geral sempre a tem; na
      // timeline de uma planta ela só existe se hoje tiver cards.
      const el = plantasEl?.querySelector<HTMLElement>(`[data-day="${today}"]`);
      if (el) el.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
  }

  function plantaNameOf(task: Task): string {
    return store.plantas.find((p) => p.id === task.plant_id)?.name ?? 'Sem planta';
  }

  // ── Menu da planta (toque longo no título = botão direito do desktop) ─────
  let plantMenu = $state<{ x: number; y: number; planta: Planta } | null>(null);
  let plantPressTimer: ReturnType<typeof setTimeout> | null = null;
  let plantPressStart = { x: 0, y: 0 };

  function openPlantMenu(x: number, y: number): void {
    if (!planta) return;
    plantMenu = { x, y, planta };
  }

  function startPlantPress(event: PointerEvent): void {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    cancelPlantPress();
    plantPressStart = { x: event.clientX, y: event.clientY };
    plantPressTimer = setTimeout(() => {
      plantPressTimer = null;
      openPlantMenu(event.clientX, event.clientY);
    }, PRESS_MS);
  }

  function movePlantPress(event: PointerEvent): void {
    if (plantPressTimer === null) return;
    const dx = event.clientX - plantPressStart.x;
    const dy = event.clientY - plantPressStart.y;
    if (dx * dx + dy * dy > PRESS_MOVE_TOLERANCE * PRESS_MOVE_TOLERANCE) cancelPlantPress();
  }

  function cancelPlantPress(): void {
    if (plantPressTimer !== null) {
      clearTimeout(plantPressTimer);
      plantPressTimer = null;
    }
  }

  /** Cards sem data, na ordem do board. */
  const plantaUndated = $derived(
    plantaVisible.filter((t) => !t.due_date).sort((a, b) => a.position - b.position),
  );

  /** Cards sem data da visão atual (linha horizontal). */
  const lineUndated = $derived(geral ? geralUndated : plantaUndated);

  /** Cards agrupados por dia (ordem cronológica), ordenados por `due_position`. */
  const plantaDays = $derived.by(() => {
    const map = new Map<string, Task[]>();
    for (const t of plantaVisible) {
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

  /** Dias desde a data de início (`null` se a planta não tem início). */
  function plantDayOffset(key: string): number | null {
    if (!planta?.start_date) return null;
    const start = parseKey(planta.start_date);
    const day = parseKey(key);
    return Math.round(
      (new Date(day.year, day.month, day.day).getTime() -
        new Date(start.year, start.month, start.day).getTime()) /
        86_400_000,
    );
  }

  function plantOffsetLabel(offset: number): string {
    if (offset === 0) return 'Dia 0 · plantio';
    return offset > 0 ? `Dia +${offset}` : `Dia ${offset}`;
  }

  async function submitPlant(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const value = plantName.trim();
    if (!value) return;
    const created = await store.createPlanta(value);
    if (created) {
      store.selectedPlantaId = created.id;
      geral = false;
    }
    plantName = '';
    addingPlant = false;
  }

  function startPlantEdit(): void {
    if (!planta) return;
    editPlantName = planta.name;
    editPlantStart = planta.start_date ?? '';
    editingPlant = true;
  }

  function cancelPlantEdit(): void {
    editingPlant = false;
  }

  async function submitPlantEdit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const id = planta?.id;
    const name = editPlantName.trim();
    if (!id || !name) return;
    await store.updatePlanta(id, {
      name,
      start_date: editPlantStart || null,
    });
    editingPlant = false;
  }

  function openPlantComposer(key: string | 'undated'): void {
    addingPlantDay = key;
    newPlantCard = '';
  }

  /** Volta à visão Geral (desmarca a planta em exibição). */
  function openGeral(): void {
    geral = true;
    addingPlantDay = null;
    addingGeralDay = null;
  }

  /** Seleciona uma planta e sai da visão Geral. */
  function selectPlanta(id: string): void {
    geral = false;
    addingGeralDay = null;
    store.selectedPlantaId = id;
  }

  function openGeralComposer(key: 'undated' | 'today'): void {
    addingGeralDay = key;
    newGeralCard = '';
  }

  /** Abre o composer da visão Geral numa data específica da linha. */
  function openGeralDayComposer(key: string): void {
    addingGeralDay = key;
    newGeralCard = '';
  }

  function cancelGeralCard(): void {
    addingGeralDay = null;
    newGeralCard = '';
  }

  async function submitGeralCard(event: SubmitEvent, key: string | 'undated'): Promise<void> {
    event.preventDefault();
    const value = newGeralCard.trim();
    const projectId = store.plantasProject?.id;
    if (!value || !projectId) return;
    await store.createTaskInProject(projectId, {
      title: value,
      section_id: null,
      due_date: key === 'undated' ? null : key,
      plant_id: newGeralPlantId ?? null,
    });
    addingGeralDay = null;
    newGeralCard = '';
  }

  function cancelPlantCard(): void {
    addingPlantDay = null;
    newPlantCard = '';
  }

  async function submitPlantCard(event: SubmitEvent, key: string | 'undated'): Promise<void> {
    event.preventDefault();
    const value = newPlantCard.trim();
    const plantaId = planta?.id;
    const projectId = store.plantasProject?.id;
    if (!value || !plantaId || !projectId) return;
    await store.createTaskInProject(projectId, {
      title: value,
      section_id: null,
      due_date: key === 'undated' ? null : key,
      plant_id: plantaId,
    });
    addingPlantDay = null;
    newPlantCard = '';
  }
</script>

{#snippet cardRow(task: Task, showProject: boolean, showPlant: boolean = false, notes: boolean = false, withCheck: boolean = false)}
  {@const checklist = store.checklistOfTask(task.id)}
  {@const doneChecklist = checklist.filter((i) => i.done).length}
  {@const kids = childrenCount(task.id)}
  {@const cats = store.categoriesOfTask(task.id)}
  <!-- Cards do projeto Plantas não usam checklist nem cards filhos. -->
  {@const isPlantasCard = store.plantasProject !== null && task.project_id === store.plantasProject.id}
  <li class="card-row" class:done={task.completed} class:dragging={dragTask?.id === task.id}>
    {#if withCheck}
      <!-- Botão de concluir direto na visão do dia, sem abrir a edição. -->
      <button
        class="check"
        class:done={task.completed}
        class:blocked={store.completionBlockedId === task.id}
        title={task.completed ? 'Reabrir' : 'Concluir'}
        aria-label={task.completed ? `Reabrir ${task.title}` : `Concluir ${task.title}`}
        onclick={() => void store.toggleComplete(task)}
      >
        {task.completed ? '✓' : ''}
      </button>
    {/if}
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
        {#if showProject && projectOf(task)}
          <span class="project-name" style="--c: {projectColor(task)}">{projectOf(task)!.name}</span>
        {/if}
        {#if showPlant}
          <span class="plant-tag">{plantaNameOf(task)}</span>
        {/if}
      </span>
      {#if cats.length > 0 || task.recurrence_freq || (!isPlantasCard && checklist.length > 0) || (!isPlantasCard && kids > 0) || task.plant_origin === 'cultivo'}
        <span class="card-meta">
          {#if task.plant_origin === 'cultivo'}
            <span class="badge fase" style="--badge-color: var(--accent)">
              {store.faseNameOf(task.plant_fase_id) ?? 'cultivo'}
            </span>
          {/if}
          {#each cats as category (category.id)}
            <span class="cat" style="--c: {category.color}">{category.name}</span>
          {/each}
          {#if task.recurrence_freq}
            <span class="badge repeat"><BadgeIcon type="repeat" />{RECURRENCE_LABELS[task.recurrence_freq] ?? ''}</span>
          {/if}
          {#if !isPlantasCard && checklist.length > 0}
            <span class="badge sub"><BadgeIcon type="sub" />{doneChecklist}/{checklist.length}</span>
          {/if}
          {#if !isPlantasCard && kids > 0}
            <span class="badge kids"><BadgeIcon type="kids" />{kids}</span>
          {/if}
        </span>
      {/if}
      {#if notes && task.notes.trim()}
        <span class="card-notes">{task.notes}</span>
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

{#snippet plantLineView()}
  {#if lineUndated.length > 0}
    <div class="pline-undated">
      <header class="pline-undated-head">
        <span class="day-label muted">Sem data</span>
        <button
          class="add"
          aria-label="Adicionar card sem data"
          onclick={() => (geral ? openGeralComposer('undated') : openPlantComposer('undated'))}
        >
          <Icon name="plus" size="1em" />
        </button>
      </header>
      {#if (geral ? addingGeralDay === 'undated' : addingPlantDay === 'undated')}
        {#if geral}
          <form class="composer" onsubmit={(e) => submitGeralCard(e, 'undated')}>
            <Select
              compact
              bind:value={newGeralPlantId}
              ariaLabel="Planta do card"
              options={[
                { value: null, label: 'Sem planta' },
                ...store.activePlantas
                  .filter((p) => !p.archived)
                  .map((p) => ({ value: p.id, label: p.name })),
              ]}
            />
            <input
              bind:value={newGeralCard}
              placeholder="Título do card"
              aria-label="Título do card"
            />
            <div class="composer-actions">
              <button type="submit" class="primary">Adicionar</button>
              <button type="button" class="ghost" onclick={cancelGeralCard}>Cancelar</button>
            </div>
          </form>
        {:else}
          <form class="composer" onsubmit={(e) => submitPlantCard(e, 'undated')}>
            <input
              bind:value={newPlantCard}
              placeholder="Título do card"
              aria-label="Título do card"
            />
            <div class="composer-actions">
              <button type="submit" class="primary">Adicionar</button>
              <button type="button" class="ghost" onclick={cancelPlantCard}>Cancelar</button>
            </div>
          </form>
        {/if}
      {/if}
      <ul class="pline-undated-cards">
        {#each lineUndated as task (task.id)}
          {@render cardRow(task, false, geral, true)}
        {/each}
      </ul>
    </div>
  {/if}

  <div class="pline" bind:this={plantLineEl}>
    <div class="pline-canvas" style="width: {plantaLineLayout.width}px">
      <svg
        class="pline-svg"
        width={plantaLineLayout.width}
        height="44"
        role="presentation"
      >
        <line class="track" x1="0" y1="22" x2={plantaLineLayout.width} y2="22" />
        {#each plantaLineLayout.items as item (item.kind === 'day' ? item.day.key : item.gap.key)}
          {#if item.kind === 'gap'}
            <line
              class="gap-track"
              x1={item.gap.x + 6}
              y1="22"
              x2={item.gap.x + LINE_GAP_W - 6}
              y2="22"
            />
          {:else}
            <line
              class="tick"
              class:today={item.day.isToday}
              x1={item.day.x + LINE_DAY_W / 2}
              y1="16"
              x2={item.day.x + LINE_DAY_W / 2}
              y2="28"
            />
            {#if item.day.tasks.length > 0 || item.day.isToday}
              <circle
                class="dot"
                class:today={item.day.isToday}
                cx={item.day.x + LINE_DAY_W / 2}
                cy="22"
                r={item.day.isToday ? 5.5 : 4}
              />
              {#if item.day.isToday}
                <circle
                  class="halo"
                  cx={item.day.x + LINE_DAY_W / 2}
                  cy="22"
                  r="8"
                />
              {/if}
            {/if}
          {/if}
        {/each}
      </svg>

      <div class="pline-days">
        {#each plantaLineLayout.items as item (item.kind === 'day' ? item.day.key : item.gap.key)}
          {#if item.kind === 'gap'}
            <div class="pline-gap" style="width: {LINE_GAP_W}px">
              <span>{item.gap.days}d</span>
            </div>
          {:else}
            <div
              class="pline-day"
              class:today={item.day.isToday}
              class:empty={item.day.tasks.length === 0}
              style="width: {LINE_DAY_W}px"
            >
              <header class="pline-head">
                <span class="num">{lineDayLabel(item.day.key, WEEKDAYS_SHORT).day}</span>
                <span class="week">{lineDayLabel(item.day.key, WEEKDAYS_SHORT).week}</span>
                {#if !geral && planta && planta.start_date}
                  <span class="day-offset">{plantOffsetLabel(plantDayOffset(item.day.key) ?? 0)}</span>
                {/if}
                <button
                  class="add"
                  aria-label="Adicionar card neste dia"
                  onclick={() =>
                    geral ? openGeralDayComposer(item.day.key) : openPlantComposer(item.day.key)}
                >
                  <Icon name="plus" size="0.9em" />
                </button>
              </header>
              {#if (geral ? addingGeralDay === item.day.key : addingPlantDay === item.day.key)}
                {#if geral}
                  <form class="composer" onsubmit={(e) => submitGeralCard(e, item.day.key)}>
                    <Select
                      compact
                      bind:value={newGeralPlantId}
                      ariaLabel="Planta do card"
                      options={[
                        { value: null, label: 'Sem planta' },
                        ...store.activePlantas
                          .filter((p) => !p.archived)
                          .map((p) => ({ value: p.id, label: p.name })),
                      ]}
                    />
                    <input
                      bind:value={newGeralCard}
                      placeholder="Título do card"
                      aria-label="Título do card"
                    />
                    <div class="composer-actions">
                      <button type="submit" class="primary">Adicionar</button>
                      <button type="button" class="ghost" onclick={cancelGeralCard}>Cancelar</button>
                    </div>
                  </form>
                {:else}
                  <form class="composer" onsubmit={(e) => submitPlantCard(e, item.day.key)}>
                    <input
                      bind:value={newPlantCard}
                      placeholder="Título do card"
                      aria-label="Título do card"
                    />
                    <div class="composer-actions">
                      <button type="submit" class="primary">Adicionar</button>
                      <button type="button" class="ghost" onclick={cancelPlantCard}>Cancelar</button>
                    </div>
                  </form>
                {/if}
              {/if}
              <ul class="pline-cards">
                {#each item.day.tasks as task (task.id)}
                  {@render cardRow(task, false, geral, true)}
                {/each}
              </ul>
            </div>
          {/if}
        {/each}
      </div>
    </div>
  </div>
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
          {@render cardRow(task, store.showProjectOnAgenda, false, false, true)}
        {/each}
      </ul>
    {:else if addingDay !== day}
      <p class="empty">Nada para este dia.</p>
    {/if}
  </section>
{/snippet}

<div class="mobile">
  <header class="topbar">
    {#if store.plantasProject && store.personalModules}
      <div class="tabs" role="tablist" aria-label="Seções do app">
        <button
          role="tab"
          aria-selected={!store.showPlantas}
          class:active={!store.showPlantas}
          onclick={() => store.openGlobalCalendar()}
        >
          <Icon name="calendar" size="1em" />
          <span>Agenda</span>
        </button>
        <button
          role="tab"
          aria-selected={store.showPlantas}
          class:active={store.showPlantas}
          onclick={() => void openPlantasTab()}
        >
          <Icon name="plant" size="1em" />
          <span>Plantas</span>
        </button>
      </div>
    {:else}
      <h1>Agenda</h1>
    {/if}
    <div class="tools">
      <span class="build" title="Carimbo do build do frontend">{buildStamp}</span>
      {#if !store.showPlantas}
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
      {/if}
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
        <button
          class:active={store.profile === 'dnd'}
          aria-label="Ver projetos do perfil Mesa"
          aria-pressed={store.profile === 'dnd'}
          onclick={() => void store.setProfile('dnd')}
        >
          <Icon name="shield" size="1.1em" />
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

  {#if !store.showPlantas}
  <nav class="calendar-nav">
    {#if view === 'day'}
      <button class="back" aria-label="Voltar para o mês" title="Voltar" onclick={goBack}>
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
    {#if !onToday || view === 'month'}
      <button class="hoje" onclick={goToday}>hoje</button>
    {/if}
  </nav>

  <main class="agenda" class:month={view === 'month'} bind:this={scrollEl} onscroll={handleScroll}>
    <div class="col">
      {#if view === 'month'}
        <section class="calendar" aria-label={navLabel}>
          <div class="weekday-head">
            {#each WEEKDAYS_SHORT as w}<span>{w}</span>{/each}
          </div>
          {#each monthDays as day (day)}
            {@const info = cellInfo(day)}
            <div
              class="cell"
              class:out={isOutOfFocus(day)}
              class:today={day === today}
              class:dragover={dragOverDay === day}
              data-day={day}
              role="button"
              tabindex="0"
              aria-label="{dayLabel(day)}{info.open > 0 ? `, ${info.open} tarefas` : ''}"
              onclick={() => openDay(day)}
              onkeydown={(e) => e.key === 'Enter' && openDay(day)}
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
        </section>
      {:else}
        {@render weekStrip()}
        {@render daySection(cursor)}
      {/if}
    </div>
  </main>
  {:else}
  <main class="plantas" bind:this={plantasEl}>
    <div class="plantas-chips" aria-label="Plantas">
      <button
        class="chip"
        class:selected={geral}
        onclick={openGeral}
      >
        <Icon name="checklist" size="1em" />
        <span>Geral</span>
      </button>
      {#each store.activePlantas as p (p.id)}
        <button
          class="chip"
          class:selected={!geral && p.id === store.selectedPlantaId}
          class:archived={p.archived}
          onclick={() => selectPlanta(p.id)}
        >
          <Icon name="plant" size="1em" />
          <span>{p.name}</span>
        </button>
      {/each}
      <button
        class="chip add"
        class:active={addingPlant}
        aria-label="Nova planta"
        onclick={() => (addingPlant = !addingPlant)}
      >
        <Icon name="plus" size="1em" />
      </button>
    </div>

    {#if addingPlant}
      <form class="composer planta-composer" onsubmit={submitPlant}>
        <input
          bind:value={plantName}
          placeholder="Nome da planta"
          aria-label="Nome da planta"
        />
        <div class="composer-actions">
          <button type="submit" class="primary">Criar</button>
          <button type="button" class="ghost" onclick={() => (addingPlant = false)}>Cancelar</button>
        </div>
      </form>
    {/if}

    {#if !geral && planta}
      <header class="planta-head">
        {#if editingPlant}
          <form class="composer planta-edit" onsubmit={submitPlantEdit}>
            <input bind:value={editPlantName} aria-label="Nome da planta" />
            <DateField
              value={editPlantStart || null}
              ariaLabel="Data de início"
              onchange={(iso) => (editPlantStart = iso ?? '')}
            />
            <div class="composer-actions">
              <button type="submit" class="primary">Salvar</button>
              <button type="button" class="ghost" onclick={cancelPlantEdit}>Cancelar</button>
            </div>
          </form>
        {:else}
          <div class="planta-titles">
            <h2
              onpointerdown={startPlantPress}
              onpointermove={movePlantPress}
              onpointerup={cancelPlantPress}
              onpointercancel={cancelPlantPress}
              onpointerleave={cancelPlantPress}
              oncontextmenu={(event) => event.preventDefault()}
            >
              {planta.name}
              {#if planta.archived}<span class="planta-archived">Arquivada</span>{/if}
            </h2>
            {#if planta.start_date}
              <span class="planta-start">início {dayLabel(planta.start_date)}</span>
            {/if}
          </div>
          <div class="planta-actions">
            <button
              class="ghost"
              class:active={hidePlantDone}
              title="Ocultar concluídos"
              aria-label="Ocultar concluídos"
              aria-pressed={hidePlantDone}
              onclick={() => (hidePlantDone = !hidePlantDone)}
            >
              <Icon name="eye-off" size="1.05em" />
            </button>
            <button class="ghost" title="Editar planta" aria-label="Editar planta" onclick={startPlantEdit}>
              <Icon name="pencil" size="1.05em" />
            </button>
            <div class="pline-switch" role="group" aria-label="Visualização da timeline">
              <button class="ghost" class:active={plantaLine} onclick={() => (plantaLine = true)}>Linha</button>
              <button class="ghost" class:active={!plantaLine} onclick={() => (plantaLine = false)}>Lista</button>
            </div>
            {#if plantaLine}
              <button
                class="ghost"
                title="Ir para hoje"
                aria-label="Ir para hoje"
                onclick={() => scrollPlantLineToToday()}
              >
                Hoje
              </button>
            {/if}
          </div>
        {/if}
      </header>

      {#if plantaLine}
        {@render plantLineView()}
      {:else}
      <div class="planta-feed">
        <section class="group">
          <header class="day-header">
            <button
              class="add"
              aria-label="Adicionar card sem data"
              onclick={() => openPlantComposer('undated')}
            >
              <Icon name="plus" size="1em" />
            </button>
            <h2 class="day-label muted"><span>Sem data</span></h2>
          </header>

          {#if addingPlantDay === 'undated'}
            <form class="composer" onsubmit={(e) => submitPlantCard(e, 'undated')}>
              <input
                bind:value={newPlantCard}
                placeholder="Título do card"
                aria-label="Título do card"
              />
              <div class="composer-actions">
                <button type="submit" class="primary">Adicionar</button>
                <button type="button" class="ghost" onclick={cancelPlantCard}>Cancelar</button>
              </div>
            </form>
          {/if}

          {#if plantaUndated.length > 0}
            <ul class="cards">
              {#each plantaUndated as task (task.id)}
                {@render cardRow(task, false)}
              {/each}
            </ul>
          {:else if addingPlantDay !== 'undated'}
            <p class="empty">Nenhum card sem data.</p>
          {/if}
        </section>

        {#each plantaDays as [key, tasks] (key)}
          {@const offset = planta.start_date ? plantDayOffset(key) : null}
          <section
            class="group"
            class:today={key === today}
            class:dragover={dragOverDay === key}
            data-day={key}
          >
            <header class="day-header">
              <button
                class="add"
                aria-label="Adicionar card neste dia"
                onclick={() => openPlantComposer(key)}
              >
                <Icon name="plus" size="1em" />
              </button>
              <h2 class="day-label">
                <span>{dayLabel(key)}</span>
                {#if offset !== null}<span class="day-offset">{plantOffsetLabel(offset)}</span>{/if}
                {#if key === today}<span class="badge-today">hoje</span>{/if}
              </h2>
            </header>

            {#if addingPlantDay === key}
              <form class="composer" onsubmit={(e) => submitPlantCard(e, key)}>
                <input
                  bind:value={newPlantCard}
                  placeholder="Título do card"
                  aria-label="Título do card"
                />
                <div class="composer-actions">
                  <button type="submit" class="primary">Adicionar</button>
                  <button type="button" class="ghost" onclick={cancelPlantCard}>Cancelar</button>
                </div>
              </form>
            {/if}

            <ul class="cards">
              {#each tasks as task (task.id)}
                {@render cardRow(task, false)}
              {/each}
            </ul>
          </section>
        {/each}
      </div>
      {/if}
    {:else}
      <!-- Visão Geral: tudo de todas as plantas. -->
      <header class="planta-head">
        <div class="planta-titles">
          <h2>Geral</h2>
        </div>
        <div class="planta-actions">
          <button
            class="ghost"
            class:active={hidePlantDone}
            title="Ocultar concluídos"
            aria-label="Ocultar concluídos"
            aria-pressed={hidePlantDone}
            onclick={() => (hidePlantDone = !hidePlantDone)}
          >
            <Icon name="eye-off" size="1.05em" />
          </button>
          <div class="pline-switch" role="group" aria-label="Visualização da timeline">
            <button class="ghost" class:active={plantaLine} onclick={() => (plantaLine = true)}>Linha</button>
            <button class="ghost" class:active={!plantaLine} onclick={() => (plantaLine = false)}>Lista</button>
          </div>
          {#if plantaLine}
            <button
              class="ghost"
              title="Ir para hoje"
              aria-label="Ir para hoje"
              onclick={() => scrollPlantLineToToday()}
            >
              Hoje
            </button>
          {/if}
        </div>
      </header>

      {#if plantaLine}
        {@render plantLineView()}
      {:else}
      <div class="planta-feed">
        <section class="group">
          <header class="day-header">
            <button
              class="add"
              aria-label="Adicionar card sem data"
              onclick={() => openGeralComposer('undated')}
            >
              <Icon name="plus" size="1em" />
            </button>
            <h2 class="day-label muted"><span>Sem data</span></h2>
          </header>

          {#if addingGeralDay === 'undated'}
            <form class="composer" onsubmit={(e) => submitGeralCard(e, 'undated')}>
              <Select
                compact
                bind:value={newGeralPlantId}
                ariaLabel="Planta do card"
                options={[
                  { value: null, label: 'Sem planta' },
                  ...store.activePlantas
                    .filter((p) => !p.archived)
                    .map((p) => ({ value: p.id, label: p.name })),
                ]}
              />
              <input
                bind:value={newGeralCard}
                placeholder="Título do card"
                aria-label="Título do card"
              />
              <div class="composer-actions">
                <button type="submit" class="primary">Adicionar</button>
                <button type="button" class="ghost" onclick={cancelGeralCard}>Cancelar</button>
              </div>
            </form>
          {/if}

          {#if geralUndated.length > 0}
            <ul class="cards">
              {#each geralUndated as task (task.id)}
                {@render cardRow(task, false, true)}
              {/each}
            </ul>
          {:else if addingGeralDay !== 'undated'}
            <p class="empty">Nenhum card sem data.</p>
          {/if}
        </section>

        <section class="group" data-day={today}>
          <header class="day-header">
            <button
              class="add"
              aria-label="Adicionar card para hoje"
              onclick={() => openGeralComposer('today')}
            >
              <Icon name="plus" size="1em" />
            </button>
            <h2 class="day-label">
              <span>{dayLabel(today)}</span>
              <span class="badge-today">hoje</span>
            </h2>
          </header>

          {#if addingGeralDay === 'today'}
            <form class="composer" onsubmit={(e) => submitGeralCard(e, today)}>
              <Select
                compact
                bind:value={newGeralPlantId}
                ariaLabel="Planta do card"
                options={[
                  { value: null, label: 'Sem planta' },
                  ...store.activePlantas
                    .filter((p) => !p.archived)
                    .map((p) => ({ value: p.id, label: p.name })),
                ]}
              />
              <input
                bind:value={newGeralCard}
                placeholder="Título do card"
                aria-label="Título do card"
              />
              <div class="composer-actions">
                <button type="submit" class="primary">Adicionar</button>
                <button type="button" class="ghost" onclick={cancelGeralCard}>Cancelar</button>
              </div>
            </form>
          {/if}

          {#if geralToday.length > 0}
            <ul class="cards">
              {#each geralToday as task (task.id)}
                {@render cardRow(task, false, true)}
              {/each}
            </ul>
          {:else if addingGeralDay !== 'today'}
            <p class="empty">Nada para hoje.</p>
          {/if}
        </section>

        {#if geralVisible.length === 0}
          <p class="empty plantas-empty">Nenhum card ainda. Use os botões “+” para começar.</p>
        {/if}
      </div>
      {/if}
    {/if}
  </main>
  {/if}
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

{#if plantMenu}
  <PlantaContextMenu
    planta={plantMenu.planta}
    x={plantMenu.x}
    y={plantMenu.y}
    onclose={() => (plantMenu = null)}
  />
{/if}

<TaskModal focusTitle={false} />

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

  .topbar .build {
    font-size: 10px;
    font-weight: 500;
    letter-spacing: 0.02em;
    color: var(--muted);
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
    padding: 6px 8px;
    padding-left: max(8px, env(safe-area-inset-left));
    padding-right: max(8px, env(safe-area-inset-right));
    background: var(--panel);
    border-bottom: 1px solid var(--border);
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
    /* O navegador não deve “segurar” a posição quando a janela de semanas
       cresce por cima — a compensação é feita no JS. */
    overflow-anchor: none;
    padding: 8px 12px calc(24px + env(safe-area-inset-bottom));
    padding-left: max(12px, env(safe-area-inset-left));
    padding-right: max(12px, env(safe-area-inset-right));
  }

  /* No mês, o cabeçalho dos dias gruda no topo; o padding superior fica em 0
     para ele encostar no topo do scrollport sem fresta. */
  .agenda.month {
    padding-top: 0;
    /* Sem o efeito elástico do iOS (Safari 16+), o scrollTop nunca sai dos
       limites durante o bounce — era isso que fazia o mês "pular" vários
       meses com pouquíssimo scroll. Para iOS mais antigo, o handleScroll
       também ignora posições fora dos limites. */
    overscroll-behavior-y: none;
  }

  .col {
    width: 100%;
    max-width: 640px;
    margin: 0 auto;
  }

  /* Grid mensal (scroll contínuo): linhas de altura fixa para a geometria do
     scroll infinito bater com o CSS; o cabeçalho dos dias fica fixo no topo. */
  .calendar {
    --week-row: 140px; /* em sincronia com WEEK_ROW no script */
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    /* Primeira linha (cabeçalho dos dias) com altura do conteúdo; as demais
       (células) usam a altura fixa do scroll infinito. Sem isso, o cabeçalho
       era esticado para 140px — uma faixa sólida gigante no topo. */
    grid-template-rows: auto;
    gap: 2px;
    grid-auto-rows: var(--week-row);
  }

  .weekday-head {
    position: sticky;
    top: 0;
    z-index: 2;
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    background: var(--panel);
  }

  .weekday-head span {
    padding: 4px 0 8px;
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
    /* Superfície um pouco mais clara que o fundo: o mês em foco se destaca
       dos dias esmaecidos dos meses vizinhos (ver .cell.out). */
    background: color-mix(in srgb, #fff 5%, var(--panel));
  }

  /* Dias de meses vizinhos esmaecidos — como na versão web (.day.out). */
  .cell.out {
    opacity: 0.45;
  }

  .cell.dragover {
    background: var(--accent-soft);
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .cell.today {
    background: var(--accent-soft);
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

  /* Botão de concluir direto na visão do dia (sem abrir a edição). */
  .card-row .check {
    flex: none;
    align-self: center;
    width: 24px;
    height: 24px;
    margin-left: 10px;
    padding: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 8px;
    background: var(--panel);
    border: 1.5px solid var(--muted);
    color: var(--muted);
    font-size: 14px;
    line-height: 1;
  }

  .card-row .check.done {
    background: var(--ok);
    border-color: var(--ok);
    color: #05130b;
  }

  .card-row .check.blocked {
    border-color: var(--danger);
    box-shadow: 0 0 0 1.5px var(--danger);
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

  /* Nome da planta nos cards da visão Geral. */
  .card-top .plant-tag {
    flex: none;
    max-width: 45%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding: 1px 8px;
    border-radius: 999px;
    background: var(--accent-soft);
    color: var(--accent);
    font-size: 11px;
  }

  /* Linha de chips/balões: categorias, repetição, checklist, filhos. */
  .card-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  /* Nota do card na timeline das plantas (linha horizontal). */
  .card-notes {
    display: block;
    color: var(--muted);
    font-size: 11px;
    line-height: 1.4;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    text-align: left;
  }

  /* --- Linha do tempo horizontal das plantas --- */

  .pline-switch {
    display: flex;
    gap: 2px;
    padding: 2px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel-2);
  }

  .pline-switch button.active {
    color: var(--accent);
    background: color-mix(in srgb, var(--accent) 12%, transparent);
    border-radius: 6px;
  }

  .pline-undated {
    border-bottom: 1px solid var(--border);
    padding: 8px 12px;
  }

  .pline-undated-head {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 6px;
  }

  .pline-undated-cards {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 0;
  }

  .pline {
    flex: 1;
    min-height: 0;
    overflow-x: auto;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
  }

  .pline-canvas {
    position: relative;
    min-width: 100%;
    min-height: 100%;
    display: flex;
    flex-direction: column;
  }

  .pline-svg {
    position: sticky;
    top: 0;
    display: block;
    background: linear-gradient(
      180deg,
      color-mix(in srgb, var(--accent) 7%, transparent),
      transparent 60%
    );
  }

  .pline-svg .track {
    stroke: var(--border);
    stroke-width: 2;
  }

  .pline-svg .tick {
    stroke: var(--border);
    stroke-width: 1.5;
  }

  .pline-svg .tick.today {
    stroke: var(--accent);
    stroke-width: 2;
  }

  .pline-svg .gap-track {
    stroke: var(--border);
    stroke-width: 1.5;
    stroke-dasharray: 5 6;
    opacity: 0.7;
  }

  .pline-svg .dot {
    fill: var(--accent);
  }

  .pline-svg .halo {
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

  .pline-days {
    flex: 1;
    display: flex;
    align-items: stretch;
    gap: 6px;
    width: max-content;
    min-width: 100%;
    padding: 4px 0 6px;
  }

  .pline-gap {
    flex: none;
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding-top: 8px;
    color: var(--muted);
    font-size: 10.5px;
  }

  .pline-gap span {
    display: flex;
    align-items: center;
    gap: 6px;
    white-space: nowrap;
  }

  .pline-gap span::before,
  .pline-gap span::after {
    content: '';
    width: 18px;
    border-top: 1px dashed var(--border);
  }

  .pline-day {
    flex: none;
    min-height: 120px;
    padding: 6px 6px 10px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--panel);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .pline-day.empty {
    opacity: 0.55;
  }

  .pline-day.today {
    background: var(--accent-soft);
    border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
  }

  .pline-head {
    display: flex;
    align-items: baseline;
    gap: 4px;
  }

  .pline-head .num {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    border-radius: 999px;
    font-size: 13px;
    font-weight: 600;
  }

  .pline-day.today .num {
    border: 2px solid var(--accent);
    color: var(--accent);
    font-weight: 700;
  }

  .pline-head .week {
    color: var(--muted);
    font-size: 9.5px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .pline-head .day-offset {
    color: var(--muted);
    font-size: 9.5px;
    margin-right: auto;
  }

  .pline-head .add {
    margin-left: auto;
    width: 22px;
    height: 22px;
    opacity: 0.75;
  }

  .pline-cards {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 0;
    margin: 0;
    list-style: none;
  }

  .pline-cards .card-row {
    width: 100%;
  }

  .pline-cards .handle {
    display: none;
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

  /* Composer dentro das colunas estreitas da linha horizontal: os botões
     ficam empilhados e ocupam a largura toda, para não vazar do container. */
  .pline-day .composer {
    padding: 8px;
    gap: 6px;
  }

  .pline-day .composer-actions {
    flex-direction: column;
    gap: 6px;
  }

  .pline-day .composer-actions button {
    width: 100%;
    justify-content: center;
    min-height: 36px;
    padding: 6px 8px;
    font-size: 13px;
  }

  .empty {
    margin: 0;
    padding: 24px 4px;
    font-size: 13px;
    color: var(--muted);
    text-align: center;
  }

  /* Abas Agenda/Plantas: controle segmentado no lugar do título do topbar. */
  .tabs {
    flex: 1;
    min-width: 0;
    max-width: 260px;
    display: flex;
    gap: 2px;
    padding: 3px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--panel-2);
  }

  .tabs button {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    min-height: 32px;
    padding: 4px 8px;
    border-color: transparent;
    border-radius: 8px;
    background: transparent;
    color: var(--muted);
    font-size: 13px;
    font-weight: 600;
  }

  .tabs button span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tabs button.active {
    background: var(--accent-soft);
    color: var(--accent);
  }

  /* Aba Plantas. */
  .plantas {
    flex: 1;
    overflow-y: auto;
    padding: 12px 12px calc(24px + env(safe-area-inset-bottom));
    padding-left: max(12px, env(safe-area-inset-left));
    padding-right: max(12px, env(safe-area-inset-right));
  }

  /* Faixa de plantas (chips): escolher a planta em exibição ou criar uma. */
  .plantas-chips {
    display: flex;
    gap: 6px;
    overflow-x: auto;
    margin-bottom: 10px;
    padding-bottom: 2px;
  }

  .plantas-chips .chip {
    flex: none;
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 34px;
    padding: 6px 12px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--panel);
    color: var(--text);
    font-size: 13px;
    font-weight: 500;
  }

  .plantas-chips .chip :global(.icon) {
    color: var(--accent);
  }

  .plantas-chips .chip.selected {
    border-color: var(--accent);
    background: var(--accent-soft);
    color: var(--accent);
  }

  .plantas-chips .chip.archived:not(.selected) {
    opacity: 0.55;
  }

  .plantas-chips .chip.add {
    color: var(--muted);
  }

  .plantas-chips .chip.add.active {
    border-color: var(--accent);
    color: var(--accent);
  }

  .planta-composer {
    margin-bottom: 10px;
  }

  .planta-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 2px 4px 8px;
  }

  .planta-titles {
    flex: 1;
    min-width: 0;
  }

  .planta-titles h2 {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0;
    font-size: 17px;
    font-weight: 700;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    /* O toque longo abre o menu da planta: sem seleção/callout nativo. */
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
  }

  .planta-archived {
    flex: none;
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--panel-2);
    color: var(--muted);
    font-size: 11px;
    font-weight: 500;
  }

  .planta-start {
    display: block;
    margin-top: 2px;
    font-size: 12px;
    color: var(--muted);
  }

  .planta-actions {
    flex: none;
    display: flex;
    gap: 4px;
  }

  .planta-actions .ghost {
    padding: 6px 8px;
  }

  .planta-actions .ghost.active {
    --btn-fg: var(--accent);
  }

  .planta-edit {
    flex: 1;
    min-width: 0;
    margin-bottom: 10px;
  }

  .planta-feed .group.dragover .day-label {
    color: var(--accent);
  }

  .day-label.muted {
    color: var(--muted);
  }

  .day-label.muted span {
    text-transform: none;
  }

  .day-label .day-offset {
    font-size: 12px;
    font-weight: 600;
    color: var(--muted);
  }

  .plantas-empty {
    padding-top: 48px;
  }
</style>
