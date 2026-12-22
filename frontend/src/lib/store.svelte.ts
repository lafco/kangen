import { api, wsUrl } from './api';
import { positionBetween } from './position';
import { sectionByScope } from './sectionSearch';
import { linkKind, linkTargetId } from './noteTokens';
import type { NoteTargetKind } from './noteTokens';
import { isHerAvatar, isMeAvatar } from './profileAvatars';
import type { HerAvatar, MeAvatar } from './profileAvatars';
import type {
  Canvas,
  CanvasEdge,
  CanvasNode,
  CanvasStroke,
  Category,
  ChangeEvent,
  ChecklistItem,
  CreatePlantaCultivo,
  UpdateJournalEntry,
  JournalEntry,
  JournalBookmark,
  JournalLink,
  CreateJournalLink,
  Planta,
  PlantaCultivo,
  PlantaFase,
  Project,
  ProjectProfile,
  Section,
  Task,
  TaskCategory,
  UpdateCanvasNode,
  UpdateCategory,
  UpdateChecklistItem,
  UpdatePlanta,
  UpdatePlantaCultivo,
  UpdatePlantaFase,
  UpdateProject,
  UpdateTask,
} from './types';

/**
 * Estado global da aplicação (Svelte 5 runes).
 *
 * Guarda projetos, seções e tarefas do projeto selecionado e expõe as
 * operações que falam com a API, mantendo o estado local sincronizado.
 */
const PREFS_KEY = 'kangen.preferences';

/** Data (YYYY-MM-DD), sem conversões de fuso. */
function dateKey(date = new Date()): string {
  const pad = (n: number) => (n < 10 ? `0${n}` : String(n));
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Janela (ms) em que a remoção de um card pode ser desfeita. Enquanto ela corre,
 * o card já sumiu da tela mas ainda existe no servidor; o `DELETE` só é enviado
 * quando a janela expira.
 */
export const UNDO_DELETE_WINDOW_MS = 2 * 60 * 1000;

/**
 * Planta de cultivo.
 *
 * `has_cultivo` sozinho não serve: ele só olha o template (`planta_cultivos`),
 * e uma planta plantada continua sendo cultivo depois que o template é
 * apagado. `current_fase_id` é a marca de quem foi plantado numa fase.
 */
export function isPlantaCultivo(planta: Planta): boolean {
  return planta.has_cultivo || planta.current_fase_id !== null;
}

/** Uma remoção adiada, à espera da janela de desfazer (cards e itens do canvas). */
interface PendingDeletion {
  /** Chave única desta remoção (id do card ou da entidade do canvas). */
  key: string;
  /** Mensagem exibida no aviso de desfazer. */
  label: string;
  /** Ids de tarefas escondidas enquanto pendente (cards e descendentes). */
  hiddenTaskIds: string[];
  /** Ids de nós/conexões/traços escondidos enquanto pendente (canvas). */
  hiddenCanvasIds: string[];
  /** Restaura o estado local (usado pelo desfazer). */
  restore: () => void;
  /** Envia a remoção definitiva ao servidor (ao expirar a janela). */
  commit: () => Promise<void>;
  /** Momento (epoch ms) em que a janela termina. */
  expiresAt: number;
  /** Timer que dispara a remoção definitiva. */
  timer: ReturnType<typeof setTimeout>;
}

class Store {
  projects = $state<Project[]>([]);
  sections = $state<Section[]>([]);
  /** Seções lidas de outros projetos (a Mesa precisa das colunas das campanhas). */
  sectionCache = $state<Record<string, Section[]>>({});
  tasks = $state<Task[]>([]);
  /** Tarefas de todos os projetos (Agenda). */
  calendarTasks = $state<Task[]>([]);
  /** Itens de checklist de todas as tarefas do projeto (para os cards). */
  checklistItems = $state<ChecklistItem[]>([]);
  /** Categorias de todos os projetos (os cards da Agenda vêm de vários). */
  categories = $state<Category[]>([]);
  /** Associações card <-> categoria de todos os projetos. */
  taskCategories = $state<TaskCategory[]>([]);
  /** Filtros ativos do board (enviados na listagem de tarefas). */
  filters = $state<{
    q: string;
    status: 'all' | 'open' | 'completed';
  }>({ q: '', status: 'all' });
  selectedProjectId = $state<string | null>(null);
  /** Projeto cujo gerenciador de categorias está aberto (`null` = fechado). */
  categoryManagerProjectId = $state<string | null>(null);
  /** Se a aba da Agenda (calendário global) está ativa (acima dos projetos). */
  showGlobalCalendar = $state(false);
  /** Visão atual do projeto: board (Kanban) ou calendário. */
  view = $state<'board' | 'calendar'>('board');

  // --- Mapa mental (canvas) ---
  /** Se a aba do mapa mental está ativa (acima dos projetos). */
  showCanvas = $state(false);
  /** Canvas (mapas) existentes. */
  canvases = $state<Canvas[]>([]);
  /** Canvas em exibição. */
  selectedCanvasId = $state<string | null>(null);
  /** Nós do canvas em exibição. */
  canvasNodes = $state<CanvasNode[]>([]);
  /** Conexões do canvas em exibição. */
  canvasEdges = $state<CanvasEdge[]>([]);
  /** Traços livres (lápis) do canvas em exibição. */
  canvasStrokes = $state<CanvasStroke[]>([]);

  // --- Módulo Plantas (linha do tempo) ---
  /** Se a aba Plantas está ativa (acima dos projetos, como Notas/Canvas). */
  showPlantas = $state(false);
  /** Plantas existentes. */
  plantas = $state<Planta[]>([]);
  /** Planta em exibição na timeline. */
  selectedPlantaId = $state<string | null>(null);
  /** Fases do cultivo da planta em exibição. */
  plantaFases = $state<PlantaFase[]>([]);
  /** Itens do template de cultivo da planta em exibição. */
  plantaCultivos = $state<PlantaCultivo[]>([]);

  /** Vínculos das anotações (notas): cards e notas ligados por `[[...]]`. */
  journalLinks = $state<JournalLink[]>([]);

  // --- Perfil ativo ---
  /**
   * Perfil em exibição. Projetos com `profile = 'shared'` aparecem nos dois
   * perfis; os demais só no perfil dono. Persistido nas preferências locais.
   */
  profile = $state<'me' | 'her'>('me');
  /** Avatar escolhido para o perfil "Lindo" (padrão: Appa). */
  meAvatar = $state<MeAvatar>('appa');
  /** Avatar escolhido para o perfil "Linda" (padrão: Bob normal). */
  herAvatar = $state<HerAvatar>('bob-normal');

  // --- Preferências de exibição (painel de Configurações) ---
  settingsOpen = $state(false);
  /** Ajuda de atalhos de teclado (botão da sidebar / tecla `?`). */
  helpOpen = $state(false);
  fontFamily = $state('noto-sans');
  fontSize = $state(12);
  fontWeight = $state(400);
  boardCardSize = $state<'compact' | 'normal' | 'comfortable'>('compact');
  agendaCardSize = $state<'compact' | 'normal' | 'comfortable'>('compact');
  showProjectOnAgenda = $state(true);
  badgeStyle = $state<'outline' | 'soft' | 'solid' | 'ghost'>('soft');
  badgeRadius = $state<'pill' | 'rounded' | 'square'>('rounded');
  /** Estilo e raio dos chips de categoria exibidos nos cards. */
  categoryStyle = $state<'outline' | 'soft' | 'solid' | 'ghost'>('soft');
  categoryRadius = $state<'pill' | 'rounded' | 'square'>('pill');
  /** Posição dos balões no card: abaixo do título ou ao lado dele. */
  badgePlacement = $state<'below' | 'side'>('below');
  /** Largura das seções (colunas do Board). */
  sectionWidth = $state<'compact' | 'normal' | 'wide'>('compact');
  /** Espaçamento entre as colunas do Board. */
  sectionColumnGap = $state<'none' | 'tight' | 'compact' | 'normal' | 'wide'>('compact');
  /** Fundo das seções: com painel ou sem fundo (minimal). */
  sectionSurface = $state<'panel' | 'transparent'>('panel');
  /** Largura da barra lateral. */
  sidebarWidth = $state<'compact' | 'normal' | 'wide'>('compact');
  /** Fundo da barra lateral: com painel ou sem fundo (minimal). */
  sidebarSurface = $state<'panel' | 'transparent'>('panel');
  /** Densidade das células do calendário. */
  calendarDensity = $state<'compact' | 'normal' | 'comfortable'>('comfortable');
  /** Se o calendário mostra os fins de semana (colunas de sáb/dom). */
  calendarShowWeekends = $state(true);
  /** Se o calendário oculta os cards concluídos (estado da sessão). */
  calendarHideCompleted = $state(true);
  /** Valor inicial do checkbox acima em cada abertura do app. */
  calendarHideCompletedByDefault = $state(true);
  /** Visão do calendário: mês (padrão) ou semana. */
  calendarViewMode = $state<'month' | 'week'>('month');
  /**
   * Formato do mês: `grid` mostra as 4–6 semanas de uma vez; `scroll` mostra
   * uma semana grande por vez (altura ~2,5x) com encaixe na rolagem.
   */
  calendarMonthLayout = $state<'grid' | 'scroll'>('grid');
  /** Altura da semana na visão com rolagem (fração da altura do calendário). */
  calendarWeekHeight = $state<'1.5x' | '1.75x' | '2x' | '2.5x' | '3x' | 'focus'>('2x');
  /** Estilo do seletor Board/Calendário. */
  viewSwitchStyle = $state<'segmented' | 'ghost' | 'icons'>('segmented');
  /** Tema (paleta) selecionado. */
  theme = $state<'midnight' | 'graphite' | 'nord' | 'light'>('graphite');
  /** Cor de destaque (hex) usada em `--accent`. */
  accentColor = $state('#f97316');

  // --- Aba Notas (diário) ---
  /** Se a aba "Notas" está ativa. */
  showJournal = $state(false);
  /** Dia em exibição nas Notas (YYYY-MM-DD). */
  journalDate = $state(dateKey());
  /** Anotações do dia em exibição. */
  journalEntries = $state<JournalEntry[]>([]);
  /** Modo da aba Notas: o dia em exibição ou a grade de notas (só grade no RPG). */
  journalMode = $state<'day' | 'notes'>('day');
  /** Notas soltas: sem dia e sem campanha. */
  journalNotes = $state<JournalEntry[]>([]);
  /**
   * Todos os cards (de todos os projetos), para o `@` das notas: a busca do
   * menu cruza as campanhas e o perfil ativo filtra na exibição
   * (`visibleNoteTasks`). `null` = ainda não carregado.
   */
  noteTasks = $state<Task[] | null>(null);
  /** Dias (YYYY-MM-DD) com anotação no intervalo carregado (marcadores do calendário). */
  journalDates = $state<string[]>([]);
  /** Incrementado para pedir foco numa anotação (observado pelo Journal). */
  journalFocusToken = $state(0);
  /** Anotação específica a focar no próximo pedido (`null` = a primeira do modo). */
  journalFocusEntryId = $state<string | null>(null);
  /** Nota aberta na tela cheia das Notas (`null` = a grade de notas). */
  journalOpenNoteId = $state<string | null>(null);
  /** Última nota aberta: é para ela que o `f` volta a partir da grade. */
  journalLastNoteId = $state<string | null>(null);
  /** Nota focada pela navegação hjkl na grade de notas. */
  journalNoteActiveId = $state<string | null>(null);
  badgeIcon = $state<'line' | 'emoji' | 'none'>('line');
  editingTaskId = $state<string | null>(null);
  /** Card selecionado para navegação e ações por teclado. */
  selectedTaskId = $state<string | null>(null);
  /** Remoções de cards aguardando a janela de desfazer (mais recentes por último). */
  pendingDeletions = $state<PendingDeletion[]>([]);
  /** Pedido do atalho `n`: abrir o composer de nova tarefa no Inbox. */
  pendingNewTask = $state(false);
  /** Seção que deve abrir o composer de novo card (campanha: a primeira). */
  pendingNewSectionId = $state<string | null>(null);
  /** Pedido do atalho `t`: abrir o checklist do card selecionado. */
  pendingChecklist = $state(false);
  /** Tarefa cujo balão de checklist está aberto (coordena o keymap global). */
  checklistTaskId = $state<string | null>(null);
  loading = $state(false);
  error = $state<string | null>(null);
  /** Se o WebSocket de tempo real está conectado. */
  connected = $state(false);

  private socket: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.loadPreferences();
    // O checkbox do calendário começa conforme o padrão configurado.
    this.calendarHideCompleted = this.calendarHideCompletedByDefault;
  }

  /** Carrega as preferências salvas (localStorage) ao iniciar. */
  private loadPreferences(): void {
    if (typeof localStorage === 'undefined') return;
    let saved: Record<string, unknown>;
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (!raw) return;
      saved = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }

    const size = (v: unknown): 'compact' | 'normal' | 'comfortable' | null =>
      v === 'compact' || v === 'normal' || v === 'comfortable' ? v : null;
    const style = (v: unknown): 'outline' | 'soft' | 'solid' | 'ghost' | null =>
      v === 'outline' || v === 'soft' || v === 'solid' || v === 'ghost' ? v : null;
    const radius = (v: unknown): 'pill' | 'rounded' | 'square' | null =>
      v === 'pill' || v === 'rounded' || v === 'square' ? v : null;
    const placement = (v: unknown): 'below' | 'side' | null =>
      v === 'below' || v === 'side' ? v : null;
    const icon = (v: unknown): 'line' | 'emoji' | 'none' | null =>
      v === 'line' || v === 'emoji' || v === 'none' ? v : null;
    const sectionSize = (v: unknown): 'compact' | 'normal' | 'wide' | null =>
      v === 'compact' || v === 'normal' || v === 'wide' ? v : null;
    const columnGap = (
      v: unknown,
    ): 'none' | 'tight' | 'compact' | 'normal' | 'wide' | null =>
      v === 'none' || v === 'tight' || v === 'compact' || v === 'normal' || v === 'wide'
        ? v
        : null;
    const surface = (v: unknown): 'panel' | 'transparent' | null =>
      v === 'panel' || v === 'transparent' ? v : null;
    /** Largura equivalente no formato antigo (sectionDisplay/sidebarDisplay). */
    const legacyWidth = (v: string): 'compact' | 'normal' | 'wide' | null =>
      v === 'compact' ? 'compact' : v === 'wide' ? 'wide' : v === 'columns' || v === 'default' || v === 'plain' || v === 'minimal' ? 'normal' : null;
    const theme = (v: unknown): 'midnight' | 'graphite' | 'nord' | 'light' | null =>
      v === 'midnight' || v === 'graphite' || v === 'nord' || v === 'light' ? v : null;
    const viewSwitch = (v: unknown): 'segmented' | 'ghost' | 'icons' | null =>
      v === 'segmented' || v === 'ghost' || v === 'icons' ? v : null;
    const calendarMode = (v: unknown): 'month' | 'week' | null =>
      v === 'month' || v === 'week' ? v : null;
    const monthLayout = (v: unknown): 'grid' | 'scroll' | null =>
      v === 'grid' || v === 'scroll' ? v : null;
    const weekHeight = (
      v: unknown,
    ): '1.5x' | '1.75x' | '2x' | '2.5x' | '3x' | 'focus' | null =>
      v === '1.5x' || v === '1.75x' || v === '2x' || v === '2.5x' || v === '3x' || v === 'focus'
        ? v
        : null;
    const hexColor = (v: unknown): string | null =>
      typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : null;
    const profile = (v: unknown): 'me' | 'her' | null =>
      v === 'me' || v === 'her' ? v : null;

    const savedProfile = profile(saved.profile);
    if (savedProfile) this.profile = savedProfile;
    if (isMeAvatar(saved.meAvatar)) this.meAvatar = saved.meAvatar;
    if (isHerAvatar(saved.herAvatar)) this.herAvatar = saved.herAvatar;

    if (typeof saved.fontFamily === 'string') this.fontFamily = saved.fontFamily;
    if (typeof saved.fontSize === 'number') this.fontSize = saved.fontSize;
    if (typeof saved.fontWeight === 'number') this.fontWeight = saved.fontWeight;
    if (typeof saved.showProjectOnAgenda === 'boolean') {
      this.showProjectOnAgenda = saved.showProjectOnAgenda;
    }
    const board = size(saved.boardCardSize);
    if (board) this.boardCardSize = board;
    const agenda = size(saved.agendaCardSize);
    if (agenda) this.agendaCardSize = agenda;
    const badge = style(saved.badgeStyle);
    if (badge) this.badgeStyle = badge;
    const badgeR = radius(saved.badgeRadius);
    if (badgeR) this.badgeRadius = badgeR;
    const categorySt = style(saved.categoryStyle);
    if (categorySt) this.categoryStyle = categorySt;
    const categoryR = radius(saved.categoryRadius);
    if (categoryR) this.categoryRadius = categoryR;
    const badgeI = icon(saved.badgeIcon);
    if (badgeI) this.badgeIcon = badgeI;
    const badgeP = placement(saved.badgePlacement);
    if (badgeP) this.badgePlacement = badgeP;
    const sectionW = sectionSize(saved.sectionWidth);
    if (sectionW) this.sectionWidth = sectionW;
    const columnGapChoice = columnGap(saved.sectionColumnGap);
    if (columnGapChoice) this.sectionColumnGap = columnGapChoice;
    const sectionS = surface(saved.sectionSurface);
    if (sectionS) this.sectionSurface = sectionS;
    const sidebarW = sectionSize(saved.sidebarWidth);
    if (sidebarW) this.sidebarWidth = sidebarW;
    const sidebarS = surface(saved.sidebarSurface);
    if (sidebarS) this.sidebarSurface = sidebarS;

    // Compatibilidade com o formato antigo (sectionDisplay/sidebarDisplay).
    if (saved.sectionWidth === undefined && typeof saved.sectionDisplay === 'string') {
      const legacy = legacyWidth(saved.sectionDisplay);
      if (legacy) this.sectionWidth = legacy;
      this.sectionSurface = saved.sectionDisplay === 'plain' ? 'transparent' : 'panel';
    }
    if (saved.sidebarWidth === undefined && typeof saved.sidebarDisplay === 'string') {
      const legacy = legacyWidth(saved.sidebarDisplay);
      if (legacy) this.sidebarWidth = legacy;
      this.sidebarSurface = saved.sidebarDisplay === 'minimal' ? 'transparent' : 'panel';
    }
    const density = size(saved.calendarDensity);
    if (density) this.calendarDensity = density;
    if (typeof saved.calendarShowWeekends === 'boolean') {
      this.calendarShowWeekends = saved.calendarShowWeekends;
    }
    if (typeof saved.calendarHideCompletedByDefault === 'boolean') {
      this.calendarHideCompletedByDefault = saved.calendarHideCompletedByDefault;
    }
    const calendarModeChoice = calendarMode(saved.calendarViewMode);
    if (calendarModeChoice) this.calendarViewMode = calendarModeChoice;
    const monthLayoutChoice = monthLayout(saved.calendarMonthLayout);
    if (monthLayoutChoice) this.calendarMonthLayout = monthLayoutChoice;
    const weekHeightChoice = weekHeight(saved.calendarWeekHeight);
    if (weekHeightChoice) this.calendarWeekHeight = weekHeightChoice;
    const viewSwitchChoice = viewSwitch(saved.viewSwitchStyle);
    if (viewSwitchChoice) this.viewSwitchStyle = viewSwitchChoice;
    const themeChoice = theme(saved.theme);
    if (themeChoice) this.theme = themeChoice;
    const accent = hexColor(saved.accentColor);
    if (accent) this.accentColor = accent;
  }

  /** Persiste as preferências no localStorage. */
  savePreferences(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(
        PREFS_KEY,
        JSON.stringify({
          profile: this.profile,
          meAvatar: this.meAvatar,
          herAvatar: this.herAvatar,
          fontFamily: this.fontFamily,
          fontSize: this.fontSize,
          fontWeight: this.fontWeight,
          showProjectOnAgenda: this.showProjectOnAgenda,
          boardCardSize: this.boardCardSize,
          agendaCardSize: this.agendaCardSize,
          badgeStyle: this.badgeStyle,
          badgeRadius: this.badgeRadius,
          categoryStyle: this.categoryStyle,
          categoryRadius: this.categoryRadius,
          badgeIcon: this.badgeIcon,
          badgePlacement: this.badgePlacement,
          sectionWidth: this.sectionWidth,
          sectionColumnGap: this.sectionColumnGap,
          sectionSurface: this.sectionSurface,
          sidebarWidth: this.sidebarWidth,
          sidebarSurface: this.sidebarSurface,
          calendarDensity: this.calendarDensity,
          calendarShowWeekends: this.calendarShowWeekends,
          calendarHideCompletedByDefault: this.calendarHideCompletedByDefault,
          calendarViewMode: this.calendarViewMode,
          calendarMonthLayout: this.calendarMonthLayout,
          calendarWeekHeight: this.calendarWeekHeight,
          viewSwitchStyle: this.viewSwitchStyle,
          theme: this.theme,
          accentColor: this.accentColor,
        }),
      );
    } catch {
      // ignora falhas de quota/privacidade
    }
  }

  /** Restaura todas as preferências de exibição para os valores padrão. */
  resetPreferences(): void {
    this.profile = 'me';
    this.meAvatar = 'appa';
    this.herAvatar = 'bob-normal';
    this.fontFamily = 'noto-sans';
    this.fontSize = 12;
    this.fontWeight = 400;
    this.showProjectOnAgenda = true;
    this.boardCardSize = 'compact';
    this.agendaCardSize = 'compact';
    this.badgeStyle = 'soft';
    this.badgeRadius = 'rounded';
    this.categoryStyle = 'soft';
    this.categoryRadius = 'pill';
    this.badgeIcon = 'line';
    this.badgePlacement = 'below';
    this.sectionWidth = 'compact';
    this.sectionColumnGap = 'compact';
    this.sectionSurface = 'panel';
    this.sidebarWidth = 'compact';
    this.sidebarSurface = 'panel';
    this.calendarDensity = 'comfortable';
    this.calendarShowWeekends = true;
    this.calendarHideCompleted = true;
    this.calendarHideCompletedByDefault = true;
    this.calendarViewMode = 'month';
    this.calendarMonthLayout = 'grid';
    this.calendarWeekHeight = '2x';
    this.viewSwitchStyle = 'segmented';
    this.theme = 'graphite';
    this.accentColor = '#f97316';
    this.savePreferences();
  }

  get selectedProject(): Project | null {
    return this.projects.find((p) => p.id === this.selectedProjectId) ?? null;
  }

  /** Projetos visíveis no perfil ativo (inclui os compartilhados e Notas). */
  get visibleProjects(): Project[] {
    return this.projects.filter((project) => this.isProjectVisible(project));
  }

  /**
   * Se algo com dono aparece no perfil ativo. Compartilhado vale entre os dois
   * perfis pessoais (`me`/`her`). O container de Notas é a exceção e vale nos
   * dois.
   */
  private isVisibleInProfile(owner: ProjectProfile, isJournal = false): boolean {
    if (isJournal) return true;
    return owner === this.profile || owner === 'shared';
  }

  private isProjectVisible(project: Project): boolean {
    return this.isVisibleInProfile(project.profile, project.is_journal);
  }

  /** Canvas visíveis no perfil ativo. */
  get visibleCanvases(): Canvas[] {
    return this.canvases.filter((canvas) => this.isVisibleInProfile(canvas.profile));
  }

  /**
   * Tarefas do calendário global restritas aos projetos visíveis no perfil. O
   * acervo da Mesa fica fora: ele não tem data nem entra na Agenda.
   */
  get visibleCalendarTasks(): Task[] {
    const ids = new Set(this.visibleProjects.map((project) => project.id));
    return this.calendarTasks.filter(
      (task) => ids.has(task.project_id) && task.project_id !== this.mesaProject?.id,
    );
  }

  /** Canvas (mapa) em exibição. */
  get selectedCanvas(): Canvas | null {
    return this.canvases.find((c) => c.id === this.selectedCanvasId) ?? null;
  }

  /** Projeto-container das Notas (oculto na lista de projetos). */
  get journalProject(): Project | null {
    return this.projects.find((p) => p.is_journal) ?? null;
  }

  /**
   * Projeto fixo "Plantas", com aba própria acima das Notas. Identificado
   * pelo nome; no futuro deve virar um módulo próprio (flag no banco, como
   * o `is_journal` das Notas).
   */
  get plantasProject(): Project | null {
    return this.projects.find((p) => p.name.trim().toLowerCase() === 'plantas') ?? null;
  }

  /** Projeto interno da Mesa: guarda NPCs e encontros, fora da sidebar e do board. */
  get mesaProject(): Project | null {
    return this.projects.find((p) => p.is_mesa) ?? null;
  }

  /** Cards do dia em exibição (tarefas do container Notas com esse vencimento). */
  get journalDayTasks(): Task[] {
    return this.tasks.filter((t) => t.due_date === this.journalDate);
  }

  /**
   * Cards que o `@` das notas pode citar no perfil ativo: só os projetos
   * visíveis. O Journal ainda descarta os cards do container Notas, que são o
   * diário, não um lugar a citar.
   */
  get visibleNoteTasks(): Task[] {
    const visible = new Set(this.visibleProjects.map((project) => project.id));
    return (this.noteTasks ?? []).filter((task) => visible.has(task.project_id));
  }

  get editingTask(): Task | null {
    return this.editingTaskId ? this.taskById(this.editingTaskId) : null;
  }

  /** Um card por id, do projeto carregado, do `@` ou da Agenda. */
  taskById(id: string): Task | null {
    return (
      this.tasks.find((task) => task.id === id) ??
      this.noteTasks?.find((task) => task.id === id) ??
      this.calendarTasks.find((task) => task.id === id) ??
      null
    );
  }

  /** Seções do projeto, ordenadas por `position`. */
  sectionsFor(projectId: string): Section[] {
    return this.sections
      .filter((s) => s.project_id === projectId)
      .sort((a, b) => a.position - b.position);
  }

  /**
   * Seções de qualquer projeto já visitado (o projeto carregado mais os que a
   * Mesa leu): as abas da Mesa precisam das colunas das campanhas para achar
   * locais e facções.
   */
  sectionsOf(projectId: string): Section[] {
    const list = this.sectionCache[projectId] ?? (projectId === this.selectedProjectId ? this.sections : []);
    return [...list].sort((a, b) => a.position - b.position);
  }

  /**
   * Todos os cards conhecidos: o projeto carregado mais o acervo da Agenda. É a
   * fonte dos seletores de local, facção e equipamento da Mesa.
   */
  get knownTasks(): Task[] {
    const map = new Map<string, Task>();
    for (const task of this.calendarTasks) map.set(task.id, task);
    for (const task of this.tasks) map.set(task.id, task);
    return [...map.values()];
  }

  /** Tarefas abertas numa seção (`null` = Inbox). */
  tasksInSection(sectionId: string | null): Task[] {
    // O filtro "Concluídas" carrega só cards concluídos: as colunas normais
    // ficam vazias até o card ser reaberto (e a lista, recarregada).
    if (this.filters.status === 'completed') return [];
    // Busca por coluna (`mage/class`): só a coluna pedida mostra cards.
    const scope = this.boardSearch.section;
    if (scope && scope.id !== sectionId) return [];
    return this.tasks
      .filter((t) => t.section_id === sectionId && !t.completed)
      .sort((a, b) => a.position - b.position);
  }

  /** Cards concluídos do projeto, na ordem manual da coluna Done. */
  tasksInDone(): Task[] {
    // O filtro "Abertas" não carrega concluídos; a Done fica vazia.
    if (this.filters.status === 'open') return [];
    // A busca por coluna é das seções do acervo: a Done fica de fora.
    if (this.boardSearch.section) return [];
    return this.tasks
      .filter((t) => t.completed)
      .sort(
        (a, b) =>
          (a.done_position ?? 0) - (b.done_position ?? 0) ||
          a.created_at.localeCompare(b.created_at),
      );
  }

  /** Itens de checklist de uma tarefa (ordem de posição). */
  checklistOfTask(taskId: string): ChecklistItem[] {
    return this.checklistItems
      .filter((i) => i.task_id === taskId)
      .sort((a, b) => a.position - b.position);
  }

  /** Categorias de um projeto, em ordem alfabética. */
  categoriesForProject(projectId: string): Category[] {
    return this.categories
      .filter((category) => category.project_id === projectId)
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }

  /** Categorias aplicadas a um card. */
  categoriesOfTask(taskId: string): Category[] {
    const ids = new Set(
      this.taskCategories.filter((tc) => tc.task_id === taskId).map((tc) => tc.category_id),
    );
    return this.categories
      .filter((category) => ids.has(category.id))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }

  /** Se uma categoria está aplicada ao card. */
  hasCategory(taskId: string, categoryId: string): boolean {
    return this.taskCategories.some(
      (tc) => tc.task_id === taskId && tc.category_id === categoryId,
    );
  }

  private async run<T>(fn: () => Promise<T>): Promise<T | undefined> {
    this.error = null;
    try {
      return await fn();
    } catch (err) {
      this.error = err instanceof Error ? err.message : String(err);
      return undefined;
    }
  }

  async initialize(): Promise<void> {
    this.connect();
    this.loading = true;
    const projects = await this.run(() => api.listProjects());
    this.loading = false;
    if (!projects) return;

    this.projects = projects;
    void this.loadCanvases();
    void this.loadPlantas();
    await this.loadCategories();
    const first = projects.find(
      (p) =>
        !p.is_journal &&
        !p.is_mesa &&
        this.isProjectVisible(p) &&
        p.id !== this.plantasProject?.id,
    );
    if (first) {
      await this.selectProject(first.id);
    }
    if (projects.length > 0) {
      await this.loadCalendarTasks();
      // O calendário global é o ponto de entrada ao abrir o app.
      this.showGlobalCalendar = true;
    }
  }

  /**
   * Reaplica o estado depois que o cache offline recebeu um bundle novo (pull
   * do celular). Com projeto na tela, recarrega preservando a seleção do
   * usuário; na primeira abertura sem cache, refaz a carga inicial para
   * escolher o primeiro projeto como o boot normal faria.
   */
  async reloadFromCache(): Promise<void> {
    if (this.loading) return;
    if (this.projects.length === 0) {
      await this.initialize();
      return;
    }
    await this.syncFromServer();
  }

  /**
   * Troca o perfil ativo. Se o projeto selecionado não pertence ao novo perfil,
   * seleciona o primeiro projeto visível (ou limpa a seleção).
   */  async setProfile(profile: 'me' | 'her'): Promise<void> {
    if (this.profile === profile) return;
    this.profile = profile;
    this.savePreferences();
    this.selectedTaskId = null;
    await this.ensureVisibleSelection();
    // O canvas em exibição pode não ser do novo perfil: sai dele.
    if (this.selectedCanvasId && !this.visibleCanvases.some((c) => c.id === this.selectedCanvasId)) {
      this.selectedCanvasId = null;
      this.showCanvas = false;
    }
  }

  /** Garante que o projeto selecionado continua visível no perfil ativo. */
  private async ensureVisibleSelection(): Promise<void> {    const selected = this.selectedProject;
    if (selected && this.isProjectVisible(selected)) return;

    const next =
      this.visibleProjects.find(
        (p) => !p.is_journal && !p.is_mesa && p.id !== this.plantasProject?.id,
      ) ?? null;
    if (next) {
      await this.selectProject(next.id);
    } else {
      this.selectedProjectId = null;
      this.sections = [];
      this.tasks = [];
      this.checklistItems = [];
    }
  }

  async selectProject(id: string): Promise<void> {
    this.selectedProjectId = id;
    this.selectedTaskId = null;
    this.showPlantas = false;
    await this.refresh();
  }

  setView(view: 'board' | 'calendar'): void {
    this.view = view;
  }

  /** Abre a aba do calendário global (acima dos projetos). */
  openGlobalCalendar(): void {
    this.showGlobalCalendar = true;
    this.showJournal = false;
    this.showCanvas = false;
    this.showPlantas = false;
    void this.loadCalendarTasks();
  }

  /** Carrega as tarefas e os itens de checklist de todos os projetos (Agenda). */
  async loadCalendarTasks(): Promise<void> {
    const result = await this.run(() =>
      Promise.all([api.listAllTasks(), api.listAllChecklist()]),
    );
    if (!result) return;
    this.calendarTasks = this.hidePending(result[0]);
    this.checklistItems = this.hidePendingChecklist(result[1]);
  }

  /** Vínculos de uma nota: cards e outras notas ligados por `[[...]]`. */
  linksOfEntry(entryId: string): JournalLink[] {
    return this.journalLinks.filter((link) => link.entry_id === entryId);
  }

  /** Se o vínculo aparece no perfil ativo (o card segue a regra dos projetos). */
  isLinkVisible(link: JournalLink): boolean {
    if (link.task_id) {
      // Sem o projeto (servidor antigo) não dá para julgar: mostra. Com o
      // servidor atual, o card sempre traz o projeto no join.
      if (!link.task_project_id) return true;
      return this.visibleProjects.some((project) => project.id === link.task_project_id);
    }
    // Vínculo a ficha de personagem, monstro, magia ou item: era do perfil
    // `dnd`, que não existe mais. Escondido, sem apagar a linha do banco.
    return false;
  }

  /**
   * Se um alvo embutido (`![[card:…]]`) aparece no perfil ativo. O vínculo é a
   * fonte preferida; sem ele, o card segue a regra dos projetos.
   */
  isTargetVisible(kind: NoteTargetKind, id: string, entryId: string): boolean {
    const link = this.linksOfEntry(entryId).find(
      (candidate) => linkKind(candidate) === kind && linkTargetId(candidate) === id,
    );
    if (link) return this.isLinkVisible(link);
    if (kind === 'card') {
      const task = this.taskById(id);
      if (!task) return false;
      return this.visibleProjects.some((project) => project.id === task.project_id);
    }
    // Ficha, monstro, magia, item, classe: acervo do antigo perfil `dnd`.
    return false;
  }

  /**
   * Recarrega os vínculos de todas as anotações. É o que as Notas usam ao abrir:
   * o editor compara os embutidos do texto com esta lista para desvincular o
   * que saiu, e os encontros das sessões saem daqui.
   */
  async loadJournalLinks(): Promise<void> {
    const links = await this.run(() => api.listJournalLinks());
    if (links) this.journalLinks = links;
  }

  /** Vincula uma anotação a um alvo (card, ficha, monstro, magia ou item). */
  async linkEntry(entryId: string, target: CreateJournalLink): Promise<JournalLink | undefined> {
    const link = await this.run(() => api.createJournalLink(entryId, target));
    if (!link) return undefined;
    this.journalLinks = [...this.journalLinks.filter((l) => l.id !== link.id), link];
    return link;
  }

  async linkSessionTask(entryId: string, taskId: string): Promise<void> {
    await this.linkEntry(entryId, { task_id: taskId });
  }

  /**
   * Título atual de um alvo de embutido (`![[card:…]]`): o do card, com o
   * rótulo gravado no token como reserva enquanto o card não está carregado.
   */
  noteTargetTitle(kind: NoteTargetKind, id: string, fallback = ''): string {
    if (kind === 'card') return this.taskById(id)?.title || fallback;
    return fallback;
  }

  /** Remove um vínculo (a nota continua). */
  async unlinkEntry(linkId: string): Promise<void> {
    const done = await this.run(async () => {
      await api.deleteJournalLink(linkId);
      return true;
    });
    if (!done) return;
    this.journalLinks = this.journalLinks.filter((l) => l.id !== linkId);
  }

  // --- Aba Plantas (linha do tempo) ------------------------------------------

  /** Abre o módulo Plantas: lista + timeline da planta selecionada. */
  async openPlantas(): Promise<void> {
    this.showPlantas = true;
    this.showGlobalCalendar = false;
    this.showJournal = false;
    this.showCanvas = false;
    this.view = 'board';
    // Limpa filtros do board: a timeline precisa ver todos os cards do projeto.
    this.filters = { q: '', status: 'all' };
    await this.loadPlantas();
    // Seleciona a planta em exibição (a primeira ativa, se preciso).
    if (!this.plantas.some((p) => p.id === this.selectedPlantaId)) {
      this.selectedPlantaId =
        this.plantas.find((p) => !p.archived)?.id ?? this.plantas[0]?.id ?? null;
    }
    // Carrega os cards do projeto-container (Agenda/ICS continuam nele).
    const project = this.plantasProject;
    if (project && this.selectedProjectId !== project.id) {
      await this.selectProject(project.id);
      // `selectProject` desliga `showPlantas`; religa após a troca.
      this.showPlantas = true;
    } else if (this.selectedProjectId) {
      await this.refresh();
    }
    // Fases e template de cultivo da planta em exibição.
    if (this.selectedPlantaId) {
      await this.loadPlantaCultivo(this.selectedPlantaId);
    }
  }

  /**
   * Plantas na ordem da lista: ativas primeiro, e dentro das ativas as de
   * cultivo vêm no começo (destacadas); arquivadas no fim.
   */
  get activePlantas(): Planta[] {
    return [...this.plantas].sort(
      (a, b) =>
        Number(a.archived) - Number(b.archived) ||
        Number(isPlantaCultivo(b)) - Number(isPlantaCultivo(a)) ||
        a.position - b.position,
    );
  }

  get selectedPlanta(): Planta | null {
    return this.plantas.find((p) => p.id === this.selectedPlantaId) ?? null;
  }

  /** Cards de uma planta. */
  tasksOfPlanta(plantaId: string): Task[] {
    return this.tasks.filter((t) => t.plant_id === plantaId);
  }

  /** Nome da fase de um card de cultivo (`null` se não resolvida). */
  faseNameOf(faseId: string | null): string | null {
    if (!faseId) return null;
    return this.plantaFases.find((f) => f.id === faseId)?.name ?? null;
  }

  /** Carrega fases e template de cultivo de uma planta. */
  async loadPlantaCultivo(plantaId: string): Promise<void> {
    const result = await this.run(() =>
      Promise.all([api.listFases(plantaId), api.listCultivos(plantaId)]),
    );
    if (!result) return;
    this.plantaFases = result[0];
    this.plantaCultivos = result[1];
  }

  /** Carrega a lista de plantas. */
  async loadPlantas(): Promise<void> {
    const list = await this.run(() => api.listPlantas());
    if (list) this.plantas = list;
  }

  async createPlanta(name: string): Promise<Planta | undefined> {
    const planta = await this.run(() => api.createPlanta({ name }));
    if (!planta) return undefined;
    this.plantas = [...this.plantas, planta];
    return planta;
  }

  async updatePlanta(id: string, patch: UpdatePlanta): Promise<void> {
    const updated = await this.run(() => api.updatePlanta(id, patch));
    if (!updated) return;
    this.plantas = this.plantas.map((p) => (p.id === updated.id ? updated : p));
  }

  /**
   * Desloca o cultivo em `days` dias (positivo = adiar, negativo = adiantar).
   * Com `faseId`, desloca só da fase escolhida em diante; sem, desloca tudo
   * (início e todos os cards não concluídos).
   */
  async shiftPlanta(id: string, days: number, faseId?: string): Promise<void> {
    const updated = await this.run(() => api.shiftPlanta(id, { days, fase_id: faseId }));
    if (!updated) return;
    this.plantas = this.plantas.map((p) => (p.id === updated.id ? updated : p));
    await this.refresh();
  }

  /** Alterna arquivada/ativa. Ao arquivar a planta em exibição, troca para outra. */
  async togglePlantaArchived(id: string): Promise<void> {
    const planta = this.plantas.find((p) => p.id === id);
    if (!planta) return;
    await this.updatePlanta(id, { archived: !planta.archived });
    if (planta.archived === false && this.selectedPlantaId === id) {
      const next = this.plantas.find((p) => !p.archived && p.id !== id);
      this.selectedPlantaId = next?.id ?? null;
    }
  }

  async deletePlanta(id: string): Promise<void> {
    const done = await this.run(async () => {
      await api.deletePlanta(id);
      return true;
    });
    if (!done) return;
    this.plantas = this.plantas.filter((p) => p.id !== id);
    // Os cards da planta foram apagados em cascata: recarrega o projeto.
    if (this.selectedPlantaId === id) {
      this.selectedPlantaId = this.plantas.find((p) => !p.archived)?.id ?? null;
    }
    await this.refresh();
  }

  // --- Cultivo (fases e template) --------------------------------------------

  async createFase(plantaId: string, name: string): Promise<void> {
    const fase = await this.run(() => api.createFase(plantaId, { name }));
    if (!fase) return;
    this.plantaFases = [...this.plantaFases, fase].sort((a, b) => a.position - b.position);
  }

  async updateFase(plantaId: string, faseId: string, patch: UpdatePlantaFase): Promise<void> {
    const updated = await this.run(() => api.updateFase(plantaId, faseId, patch));
    if (!updated) return;
    this.plantaFases = this.plantaFases
      .map((f) => (f.id === updated.id ? updated : f))
      .sort((a, b) => a.position - b.position);
  }

  async deleteFase(plantaId: string, faseId: string): Promise<boolean> {
    const done = await this.run(async () => {
      await api.deleteFase(plantaId, faseId);
      return true;
    });
    if (!done) return false;
    this.plantaFases = this.plantaFases.filter((f) => f.id !== faseId);
    return true;
  }

  async createCultivo(
    plantaId: string,
    body: CreatePlantaCultivo,
  ): Promise<PlantaCultivo | undefined> {
    const item = await this.run(() => api.createCultivo(plantaId, body));
    if (!item) return undefined;
    this.plantaCultivos = [...this.plantaCultivos, item].sort(
      (a, b) => a.position - b.position,
    );
    // O servidor já gerou os cards futuros; recarrega para exibi-los.
    await this.refresh();
    return item;
  }

  async updateCultivo(
    plantaId: string,
    itemId: string,
    patch: UpdatePlantaCultivo,
  ): Promise<void> {
    const updated = await this.run(() => api.updateCultivo(plantaId, itemId, patch));
    if (!updated) return;
    this.plantaCultivos = this.plantaCultivos
      .map((c) => (c.id === updated.id ? updated : c))
      .sort((a, b) => a.position - b.position);
    await this.refresh();
  }

  async deleteCultivo(plantaId: string, itemId: string): Promise<void> {
    const done = await this.run(async () => {
      await api.deleteCultivo(plantaId, itemId);
      return true;
    });
    if (!done) return;
    this.plantaCultivos = this.plantaCultivos.filter((c) => c.id !== itemId);
    await this.refresh();
  }

  // --- Aba Notas (diário) ---------------------------------------------------

  /** Prepara a aba "Notas": mostra, seleciona o container e ajusta o dia. */
  private activateJournal(date?: string): boolean {
    this.showJournal = true;
    this.showGlobalCalendar = false;
    this.showCanvas = false;
    this.showPlantas = false;
    // Toda entrada nas Notas começa na grade: quem abre uma nota a define depois.
    this.journalOpenNoteId = null;
    // Os vínculos são o índice dos embutidos e dos encontros das sessões:
    // recarregam ao abrir as Notas.
    void this.loadJournalLinks();
    // Os embutidos `![[card:…]]` do texto precisam do card e do catálogo para
    // mostrar título e metadados; o perfil ativo filtra o que aparece.
    void this.loadNoteTargets();
    if (date) this.journalDate = date;
    const project = this.journalProject;
    if (project && this.selectedProjectId !== project.id) {
      void this.selectProject(project.id);
    }
    return true;
  }

  /**
   * Pede ao Journal para focar uma anotação. Sem `entryId`, foca a primeira do
   * modo em exibição: a anotação diária no modo Dia, a primeira nota geral no
   * modo Notas.
   */
  private requestJournalFocus(entryId: string | null = null): void {
    this.journalFocusEntryId = entryId;
    this.journalFocusToken++;
  }

  /** Abre a aba "Notas" no dia em exibição (ou nas notas gerais, no RPG). */
  openJournal(date?: string): void {
    if (!this.activateJournal(date)) return;
    if (this.journalMode === 'notes') void this.loadJournalNotes();
    else void this.loadJournalDay();
    this.requestJournalFocus();
  }

  /** Abre uma nota geral na tela cheia, com o cursor no texto dela. */
  openNote(id: string): void {
    if (!this.activateJournal()) return;
    this.journalMode = 'notes';
    void this.loadJournalNotes();
    this.journalOpenNoteId = id;
    this.journalLastNoteId = id;
    this.journalNoteActiveId = id;
    this.requestJournalFocus(id);
  }

  /**
   * Abre as Notas na grade: todas as notas gerais em cards. Fora do RPG o dia
   * em exibição continua na aba Dia, que a grade não mexe.
   */
  async openNotes(): Promise<void> {
    if (!this.activateJournal()) return;
    this.journalMode = 'notes';
    await this.loadJournalNotes();
    // A navegação hjkl parte da última nota usada (ou da primeira da lista).
    this.journalNoteActiveId = this.journalLastNoteId ?? this.journalNotes[0]?.id ?? null;
    // Sem alvo: o Journal põe o foco no card ativo da grade.
    this.requestJournalFocus();
  }

  /** Volta da nota aberta para a grade de notas (seta de voltar e `Esc`). */
  closeNote(): void {
    this.journalOpenNoteId = null;
    this.journalNoteActiveId = this.journalLastNoteId;
    // Recarrega para os resumos dos cards refletirem o que acabou de ser escrito.
    void this.loadJournalNotes();
    // O foco volta para o card da nota que estava aberta.
    this.requestJournalFocus();
  }

  /** Atalho `f`: alterna entre a nota aberta e a grade de notas. */
  toggleNotes(): void {
    if (this.showJournal && this.journalMode === 'notes') {
      if (this.journalOpenNoteId) this.closeNote();
      else if (this.journalLastNoteId) this.openNote(this.journalLastNoteId);
      return;
    }
    if (this.journalLastNoteId) this.openNote(this.journalLastNoteId);
    else void this.openNotes();
  }

  /** Abre as Notas numa nota geral nova, já em tela cheia para escrever. */
  async newNote(): Promise<void> {
    if (!this.activateJournal()) return;
    this.journalMode = 'notes';
    await this.loadJournalNotes();
    const note = await this.createJournalNote();
    if (!note) return;
    this.journalOpenNoteId = note.id;
    this.journalLastNoteId = note.id;
    this.journalNoteActiveId = note.id;
    this.requestJournalFocus(note.id);
  }

  /** Cria uma anotação no modo atual: no dia em exibição ou uma nota solta. */
  async addJournalEntry(): Promise<void> {
    if (this.journalMode === 'notes') {
      await this.newNote();
      return;
    }
    const entry = await this.createJournalEntry();
    if (entry) this.requestJournalFocus(entry.id);
  }

  setJournalDate(date: string): void {
    this.journalDate = date;
    void this.loadJournalDay();
    this.requestJournalFocus();
  }

  /** Alterna entre o dia e a grade de notas; as notas são recarregadas ao abrir. */
  setJournalMode(mode: 'day' | 'notes'): void {
    this.journalMode = mode;
    // Trocar de aba volta para a grade (nenhuma nota aberta em tela cheia).
    this.journalOpenNoteId = null;
    if (mode === 'notes') {
      void this.loadJournalNotes();
      this.journalNoteActiveId = this.journalLastNoteId ?? this.journalNoteActiveId;
    } else {
      void this.loadJournalDay();
    }
  }

  /** Abre o board do projeto em exibição. */
  goToBoard(): void {
    this.showGlobalCalendar = false;
    this.showJournal = false;
    this.showCanvas = false;
    this.showPlantas = false;
    this.view = 'board';
    if (this.selectedProject?.is_journal || this.selectedProject?.id === this.plantasProject?.id) {
      const target = this.visibleProjects.find(
        (p) => !p.is_journal && !p.is_mesa && p.id !== this.plantasProject?.id,
      );
      if (target) void this.selectProject(target.id);
    }
  }

  /** Carrega as anotações do dia em exibição. */
  async loadJournalDay(): Promise<void> {
    const date = this.journalDate;
    const entries = await this.run(() => api.listJournal(`?from=${date}&to=${date}`));
    if (!entries) return;
    this.journalEntries = entries.slice().sort((a, b) => a.position - b.position);
  }

  /** Carrega os dias com anotação num intervalo (marcadores do calendário). */
  async loadJournalDates(from: string, to: string): Promise<void> {
    const entries = await this.run(() => api.listJournal(`?from=${from}&to=${to}`));
    if (!entries) return;
    this.journalDates = [
      ...new Set(entries.map((e) => e.entry_date).filter((d): d is string => d !== null)),
    ];
  }

  async createJournalEntry(content = ''): Promise<JournalEntry | undefined> {
    const entry = await this.run(() =>
      api.createJournal({ entry_date: this.journalDate, content }),
    );
    if (!entry) return undefined;
    this.journalEntries = [...this.journalEntries, entry];
    return entry;
  }

  async updateJournalEntry(id: string, content: string): Promise<void> {
    const updated = await this.run(() => api.updateJournal(id, { content }));
    if (!updated) return;
    this.journalEntries = this.journalEntries.map((e) => (e.id === id ? updated : e));
  }

  /**
   * Grava os bookmarks de uma anotação, nota ou sessão. O mesmo registro pode
   * estar na anotação do dia, nas notas soltas ou nas sessões: atualiza onde
   * estiver.
   */
  async saveBookmarks(id: string, bookmarks: JournalBookmark[]): Promise<void> {
    const updated = await this.run(() => api.updateJournal(id, { bookmarks }));
    if (!updated) return;
    this.journalEntries = this.journalEntries.map((e) => (e.id === id ? updated : e));
    this.journalNotes = this.journalNotes.map((e) => (e.id === id ? updated : e));
  }

  async deleteJournalEntry(id: string): Promise<void> {
    const done = await this.run(async () => {
      await api.deleteJournal(id);
      return true;
    });
    if (!done) return;
    this.journalEntries = this.journalEntries.filter((e) => e.id !== id);
  }

  // --- Notas soltas (sem dia e sem campanha) --------------------------------

  /** Carrega as notas soltas, na ordem em que aparecem na lista. */
  async loadJournalNotes(): Promise<void> {
    const notes = await this.run(() => api.listJournal('?undated=true'));
    if (!notes) return;
    this.journalNotes = notes.slice().sort((a, b) => a.position - b.position);
  }

  /** Cria uma nota solta no fim da lista. */
  async createJournalNote(content = '', title = ''): Promise<JournalEntry | undefined> {
    const note = await this.run(() => api.createJournal({ kind: 'note', content, title }));
    if (!note) return undefined;
    this.journalNotes = [...this.journalNotes, note];
    return note;
  }

  /** Grava o conteúdo e/ou o título de uma nota solta. */
  async updateJournalNote(id: string, patch: UpdateJournalEntry): Promise<void> {
    const updated = await this.run(() => api.updateJournal(id, patch));
    if (!updated) return;
    this.journalNotes = this.journalNotes.map((note) => (note.id === id ? updated : note));
  }

  async deleteJournalNote(id: string): Promise<void> {
    const done = await this.run(async () => {
      await api.deleteJournal(id);
      return true;
    });
    if (!done) return;
    this.journalNotes = this.journalNotes.filter((note) => note.id !== id);
    // O banco apaga os vínculos em cascade; o cache sai junto.
    this.journalLinks = this.journalLinks.filter((link) => link.entry_id !== id);
    // A nota apagada sai da tela cheia e da memória do `f`.
    if (this.journalOpenNoteId === id) this.journalOpenNoteId = null;
    if (this.journalLastNoteId === id) this.journalLastNoteId = null;
    if (this.journalNoteActiveId === id) this.journalNoteActiveId = null;
  }

  /**
   * Carrega o que o `@` das notas busca: todos os cards. São relidos a cada
   * abertura do menu porque mudam o tempo todo.
   */
  async loadNoteTargets(): Promise<void> {
    await this.loadNoteTasks();
  }

  /** Todos os cards de todos os projetos (alvos de `@` nas notas). */
  async loadNoteTasks(): Promise<void> {
    const tasks = await this.run(() => api.listAllTasks());
    if (tasks) this.noteTasks = tasks;
  }

  // --- Mapa mental (canvas) ---------------------------------------------------

  /** Carrega a lista de canvas (mapas). */
  async loadCanvases(): Promise<void> {
    const list = await this.run(() => api.listCanvases());
    if (list) this.canvases = list;
  }

  /** Abre a aba do mapa mental, opcionalmente selecionando um canvas. */
  async openCanvas(id?: string): Promise<void> {
    this.showCanvas = true;
    this.showGlobalCalendar = false;
    this.showJournal = false;
    this.showPlantas = false;
    await Promise.all([
      this.loadCanvases(),
      this.loadCalendarTasks(),
      // O canvas mistura projetos (campanha + NPCs/encontros da Mesa): a lista
      // completa resolve os cards que a Agenda não carrega.
      this.loadNoteTasks(),
    ]);
    const visible = this.visibleCanvases;
    const target = id ?? this.selectedCanvasId ?? visible[0]?.id ?? null;
    if (target && visible.some((c) => c.id === target)) {
      await this.selectCanvas(target);
    } else {
      this.selectedCanvasId = null;
      this.canvasNodes = [];
      this.canvasEdges = [];
      this.canvasStrokes = [];
    }
  }

  /** Seleciona um canvas e carrega seu conteúdo. */
  async selectCanvas(id: string): Promise<void> {
    this.selectedCanvasId = id;
    await this.loadCanvasGraph();
  }

  /** Carrega nós e conexões do canvas em exibição. */
  async loadCanvasGraph(): Promise<void> {
    const id = this.selectedCanvasId;
    if (!id) {
      this.canvasNodes = [];
      this.canvasEdges = [];
      this.canvasStrokes = [];
      return;
    }
    const graph = await this.run(() => api.getCanvasGraph(id));
    if (!graph) return;
    // Ignora a resposta se o canvas selecionado mudou no meio do caminho.
    if (this.selectedCanvasId !== id) return;
    // Esconde o que está na janela de desfazer (o servidor ainda tem).
    this.canvasNodes = this.hidePendingCanvas(graph.nodes);
    this.canvasEdges = this.hidePendingCanvas(graph.edges);
    this.canvasStrokes = this.hidePendingCanvas(graph.strokes);
  }

  async createCanvas(name: string): Promise<Canvas | undefined> {
    const profile: 'me' | 'her' = this.profile;
    const canvas = await this.run(() => api.createCanvas({ name, profile }));
    if (!canvas) return undefined;
    this.canvases = [...this.canvases, canvas];
    await this.openCanvas(canvas.id);
    return canvas;
  }

  async renameCanvas(id: string, name: string): Promise<void> {
    const updated = await this.run(() => api.updateCanvas(id, { name }));
    if (!updated) return;
    this.canvases = this.canvases.map((c) => (c.id === updated.id ? updated : c));
  }

  /** Trava/destrava o layout de um mapa. */
  async setCanvasLocked(id: string, locked: boolean): Promise<void> {
    const updated = await this.run(() => api.updateCanvas(id, { locked }));
    if (!updated) return;
    this.canvases = this.canvases.map((c) => (c.id === updated.id ? updated : c));
  }

  async deleteCanvas(id: string): Promise<void> {
    const canvas = this.canvases.find((c) => c.id === id);
    if (!canvas) {
      await this.run(() => api.deleteCanvas(id));
      return;
    }
    this.canvases = this.canvases.filter((c) => c.id !== id);
    if (this.selectedCanvasId === id) {
      const next = this.canvases[0];
      if (next) {
        await this.selectCanvas(next.id);
      } else {
        this.selectedCanvasId = null;
        this.canvasNodes = [];
        this.canvasEdges = [];
        this.canvasStrokes = [];
      }
    }
    // O `DELETE` só sai quando a janela de desfazer terminar.
    this.scheduleRemoval({
      key: id,
      label: `Canvas “${canvas.name}” removido`,
      hiddenTaskIds: [],
      hiddenCanvasIds: [],
      restore: () => {
        this.canvases = [...this.canvases, canvas].sort((a, b) => a.position - b.position);
      },
      commit: async () => {
        await this.run(() => api.deleteCanvas(id));
      },
    });
  }

  /** Adiciona um card (tarefa existente) ao canvas em exibição. */
  async addCanvasCardNode(
    taskId: string,
    x: number,
    y: number,
  ): Promise<CanvasNode | undefined> {
    const canvasId = this.selectedCanvasId;
    if (!canvasId) return undefined;
    const node = await this.run(() =>
      api.createCanvasNode(canvasId, { kind: 'card', task_id: taskId, x, y }),
    );
    if (!node) return undefined;
    this.canvasNodes = [...this.canvasNodes, node];
    return node;
  }

  /** Adiciona uma nota (texto livre) ao canvas em exibição. */
  async addCanvasNoteNode(x: number, y: number, text = ''): Promise<CanvasNode | undefined> {
    const canvasId = this.selectedCanvasId;
    if (!canvasId) return undefined;
    const node = await this.run(() => api.createCanvasNode(canvasId, { kind: 'note', text, x, y }));
    if (!node) return undefined;
    this.canvasNodes = [...this.canvasNodes, node];
    return node;
  }

  /** Envia uma imagem e devolve o caminho público (`/media/...`). */
  async uploadImage(file: File): Promise<string | undefined> {
    const uploaded = await this.run(() => api.uploadImage(file));
    return uploaded?.url;
  }

  /** Imagem enviada pelo canvas (nota do mapa): mesmo upload das fichas. */
  async uploadCanvasImage(file: File): Promise<string | undefined> {
    return this.uploadImage(file);
  }

  /** Z da próxima imagem: sempre na frente das existentes. */
  private nextImageZ(): number {
    const zs = this.canvasNodes.filter((n) => n.kind === 'image').map((n) => n.z);
    return zs.length > 0 ? Math.max(...zs) + 1 : 0;
  }

  /** Adiciona uma imagem ao canvas em exibição, na frente das outras. */
  async addCanvasImageNode(
    x: number,
    y: number,
    imageUrl: string,
    width: number,
    height: number,
  ): Promise<CanvasNode | undefined> {
    const canvasId = this.selectedCanvasId;
    if (!canvasId) return undefined;
    const node = await this.run(() =>
      api.createCanvasNode(canvasId, {
        kind: 'image',
        image_url: imageUrl,
        width,
        height,
        z: this.nextImageZ(),
        x,
        y,
      }),
    );
    if (!node) return undefined;
    this.canvasNodes = [...this.canvasNodes, node];
    return node;
  }

  /** Traz a imagem para a frente das outras. */
  async bringCanvasImageToFront(id: string): Promise<void> {
    await this.updateCanvasNode(id, { z: this.nextImageZ() });
  }

  /** Manda a imagem para trás das outras. */
  async sendCanvasImageToBack(id: string): Promise<void> {
    const zs = this.canvasNodes.filter((n) => n.kind === 'image').map((n) => n.z);
    const z = zs.length > 0 ? Math.min(...zs) - 1 : 0;
    await this.updateCanvasNode(id, { z });
  }

  async updateCanvasNode(id: string, patch: UpdateCanvasNode): Promise<void> {
    const updated = await this.run(() => api.updateCanvasNode(id, patch));
    if (!updated) return;
    this.canvasNodes = this.canvasNodes.map((n) => (n.id === updated.id ? updated : n));
  }

  async deleteCanvasNode(id: string): Promise<void> {
    const node = this.canvasNodes.find((n) => n.id === id);
    if (!node) {
      await this.run(() => api.deleteCanvasNode(id));
      return;
    }
    // O servidor apaga o nó e suas conexões em cascata: espelha isso.
    const edges = this.canvasEdges.filter(
      (e) => e.from_node_id === id || e.to_node_id === id,
    );
    this.canvasNodes = this.canvasNodes.filter((n) => n.id !== id);
    this.canvasEdges = this.canvasEdges.filter(
      (e) => e.from_node_id !== id && e.to_node_id !== id,
    );
    this.scheduleRemoval({
      key: id,
      label: node.kind === 'note' ? 'Nota removida' : 'Card removido do canvas',
      hiddenTaskIds: [],
      hiddenCanvasIds: [id, ...edges.map((e) => e.id)],
      restore: () => {
        this.canvasNodes = [...this.canvasNodes, node];
        this.canvasEdges = [...this.canvasEdges, ...edges];
      },
      commit: async () => {
        await this.run(() => api.deleteCanvasNode(id));
      },
    });
  }

  /** Conecta dois nós do canvas em exibição. */
  async addCanvasEdge(fromNodeId: string, toNodeId: string): Promise<void> {
    const canvasId = this.selectedCanvasId;
    if (!canvasId || fromNodeId === toNodeId) return;
    const exists = this.canvasEdges.some(
      (e) => e.from_node_id === fromNodeId && e.to_node_id === toNodeId,
    );
    if (exists) return;
    const edge = await this.run(() =>
      api.createCanvasEdge(canvasId, { from_node_id: fromNodeId, to_node_id: toNodeId }),
    );
    if (!edge || this.canvasEdges.some((e) => e.id === edge.id)) return;
    this.canvasEdges = [...this.canvasEdges, edge];
  }

  async updateCanvasEdge(id: string, label: string): Promise<void> {
    const updated = await this.run(() => api.updateCanvasEdge(id, { label }));
    if (!updated) return;
    this.canvasEdges = this.canvasEdges.map((e) => (e.id === updated.id ? updated : e));
  }

  async deleteCanvasEdge(id: string): Promise<void> {
    const edge = this.canvasEdges.find((e) => e.id === id);
    if (!edge) {
      await this.run(() => api.deleteCanvasEdge(id));
      return;
    }
    this.canvasEdges = this.canvasEdges.filter((e) => e.id !== id);
    this.scheduleRemoval({
      key: id,
      label: 'Conexão removida',
      hiddenTaskIds: [],
      hiddenCanvasIds: [id],
      restore: () => {
        this.canvasEdges = [...this.canvasEdges, edge];
      },
      commit: async () => {
        await this.run(() => api.deleteCanvasEdge(id));
      },
    });
  }

  /** Adiciona um traço livre (lápis) ao canvas em exibição. */
  async addCanvasStroke(points: number[], color: string, width: number): Promise<void> {
    const canvasId = this.selectedCanvasId;
    if (!canvasId || points.length < 4) return;
    const stroke = await this.run(() =>
      api.createCanvasStroke(canvasId, { points, color, width }),
    );
    if (!stroke) return;
    if (this.selectedCanvasId !== canvasId) return;
    this.canvasStrokes = [...this.canvasStrokes, stroke];
  }

  /**
   * Apaga um traço imediatamente (borracha). Não entra na janela de desfazer —
   * apagar é uma ação contínua do desenho.
   */
  async eraseCanvasStroke(id: string): Promise<void> {
    // Some na hora para não mirar o mesmo traço de novo em eventos seguidos
    // (a borracha apaga continuamente conforme o ponteiro passa).
    if (!this.canvasStrokes.some((s) => s.id === id)) return;
    this.canvasStrokes = this.canvasStrokes.filter((s) => s.id !== id);
    await this.run(() => api.deleteCanvasStroke(id));
  }

  /**
   * Tarefa referenciada por um nó de card (para exibir no canvas).
   *
   * A lista completa (`noteTasks`) entra como último recurso porque o canvas
   * mistura projetos: um mapa da Mesa tem cards da campanha e cards do projeto
   * interno (NPCs e encontros), que a Agenda esconde de propósito.
   */
  taskForNode(node: CanvasNode): Task | null {
    if (!node.task_id) return null;
    return (
      this.visibleCalendarTasks.find((t) => t.id === node.task_id) ??
      this.tasks.find((t) => t.id === node.task_id) ??
      this.noteTasks?.find((t) => t.id === node.task_id) ??
      null
    );
  }

  /** Cria um card a partir de uma anotação (vai para o container Notas). */
  async createCardFromNote(input: {
    title: string;
    notes?: string;
    checklist?: string[];
  }): Promise<void> {
    const project = this.journalProject;
    const title = input.title.trim();
    if (!project || !title) return;
    const task = await this.createTaskInProject(project.id, {
      title,
      notes: input.notes ?? '',
      section_id: null,
      due_date: this.journalDate,
    });
    if (!task) return;
    for (const content of input.checklist ?? []) {
      await this.addChecklistItem(task.id, content);
    }
  }

  /** Cria um card pai e um card filho para cada item (na anotação do dia). */
  async createCardWithChildren(input: {
    title: string;
    notes?: string;
    children: string[];
  }): Promise<void> {
    const project = this.journalProject;
    const title = input.title.trim();
    if (!project || !title) return;
    const parent = await this.createTaskInProject(project.id, {
      title,
      notes: input.notes ?? '',
      section_id: null,
      due_date: this.journalDate,
    });
    if (!parent) return;
    for (const childTitle of input.children) {
      const value = childTitle.trim();
      if (!value) continue;
      await this.createTaskInProject(project.id, {
        title: value,
        section_id: null,
        due_date: this.journalDate,
        parent_id: parent.id,
      });
    }
  }

  /** Cards filhos de uma tarefa (no projeto selecionado). */
  childrenOfTask(taskId: string): Task[] {
    return this.tasks.filter((t) => t.parent_id === taskId);
  }

  /** Cards filhos ainda não concluídos. */
  openChildren(taskId: string): Task[] {
    return this.childrenOfTask(taskId).filter((c) => !c.completed);
  }

  /** Card cuja conclusão foi bloqueada por ter filhos abertos (para a UI). */
  completionBlockedId = $state<string | null>(null);

  /** Sinaliza (por alguns segundos) que a conclusão de um card foi bloqueada. */
  blockCompletion(id: string): void {
    this.completionBlockedId = id;
    setTimeout(() => {
      if (this.completionBlockedId === id) this.completionBlockedId = null;
    }, 1600);
  }

  /** Cria um card filho vinculado a `parentId`. */
  async createChildCard(parentId: string, title: string): Promise<void> {
    const project = this.selectedProjectId;
    const value = title.trim();
    if (!project || !value) return;
    await this.createTaskInProject(project, {
      title: value,
      section_id: null,
      parent_id: parentId,
    });
  }

  /** Vincula um card existente como filho (`parentId`) ou o torna raiz (`null`). */
  async setTaskParent(taskId: string, parentId: string | null): Promise<void> {
    await this.updateTask(taskId, { parent_id: parentId });
  }

  /** Seleciona um card (navegação por teclado); `null` limpa a seleção. */
  selectTask(id: string | null): void {
    this.selectedTaskId = id;
  }

  /** Atalho `n`: vai para o Board e pede o composer de nova tarefa. */
  requestNewTask(): void {
    this.setView('board');
    this.pendingNewSectionId = null;
    this.pendingNewTask = true;
  }

  /** Atalho `t`: pede abrir o checklist do card selecionado. */
  requestChecklist(): void {
    this.pendingChecklist = true;
  }

  async refresh(): Promise<void> {
    const pid = this.selectedProjectId;
    if (!pid) {
      this.sections = [];
      this.tasks = [];
      this.checklistItems = [];
      this.selectedTaskId = null;
      return;
    }
    const result = await this.run(() =>
      Promise.all([
        api.listSections(pid),
        api.listTasks(pid, this.taskQuery()),
        api.listProjectChecklist(pid),
        api.listCategories(),
        api.listTaskCategories(),
      ]),
    );
    if (!result) return;
    this.sections = result[0];
    this.sectionCache = { ...this.sectionCache, [pid]: result[0] };
    this.tasks = this.hidePending(result[1]);
    this.checklistItems = this.hidePendingChecklist(result[2]);
    this.categories = result[3];
    this.taskCategories = result[4];
    if (this.selectedTaskId && !this.tasks.some((t) => t.id === this.selectedTaskId)) {
      this.selectedTaskId = null;
    }
  }

  /**
   * Busca do board separada em termo e coluna: `mage/class` busca "mage" só na
   * coluna Classes (o nome casa sem acento e sem caixa). Sem `/` — ou com uma
   * coluna que não existe — o termo é a busca livre de sempre e `unknown` diz
   * qual escopo não foi entendido, para o board avisar.
   */
  get boardSearch(): { term: string; section: Section | null; unknown: string } {
    const raw = this.filters.q;
    const cut = raw.lastIndexOf('/');
    if (cut === -1) return { term: raw.trim(), section: null, unknown: '' };
    const scope = raw.slice(cut + 1);
    if (!scope.trim()) return { term: raw.slice(0, cut).trim(), section: null, unknown: '' };
    const sections = this.selectedProject ? this.sectionsFor(this.selectedProject.id) : [];
    const section = sectionByScope(sections, scope);
    if (!section) return { term: raw.trim(), section: null, unknown: scope.trim() };
    return { term: raw.slice(0, cut).trim(), section, unknown: '' };
  }

  /** Monta a query string a partir dos filtros ativos. */
  private taskQuery(): string {
    const params = new URLSearchParams();
    const q = this.boardSearch.term;
    if (q) params.set('q', q);
    if (this.filters.status === 'open') params.set('completed', 'false');
    if (this.filters.status === 'completed') params.set('completed', 'true');
    const query = params.toString();
    return query ? `?${query}` : '';
  }

  applyFilters(): Promise<void> {
    return this.refresh();
  }

  clearFilters(): Promise<void> {
    this.filters = { q: '', status: 'all' };
    return this.refresh();
  }

  // --- Tempo real (WebSocket) -------------------------------------------------

  connect(): void {
    if (typeof WebSocket === 'undefined') return;
    const existing = this.socket;
    if (
      existing &&
      (existing.readyState === WebSocket.OPEN ||
        existing.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    const socket = new WebSocket(wsUrl());
    this.socket = socket;

    socket.onopen = () => {
      this.connected = true;
    };
    socket.onclose = () => {
      this.connected = false;
      this.socket = null;
      this.scheduleReconnect();
    };
    socket.onerror = () => {
      socket.close();
    };
    socket.onmessage = (event) => this.handleEvent(event.data);
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, 2000);
  }

  private handleEvent(raw: unknown): void {
    let event: ChangeEvent;
    try {
      event = JSON.parse(String(raw)) as ChangeEvent;
    } catch {
      return;
    }

    // O calendário global depende de eventos de todos os projetos, então
    // qualquer mudança relevante agenda uma recarga.
    if (
      event.entity === 'project' ||
      event.entity === 'journal' ||
      event.entity === 'canvas' ||
      event.entity === 'canvas_node' ||
      event.entity === 'canvas_edge' ||
      event.entity === 'canvas_stroke' ||
      event.entity === 'planta' ||
      event.entity === 'planta_fase' ||
      event.entity === 'planta_cultivo' ||
      event.project_id !== null
    ) {
      this.scheduleRefresh();
    }
  }

  /** Agrupa vários eventos seguidos numa única recarga. */
  private scheduleRefresh(): void {
    if (this.refreshTimer !== null) return;
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = null;
      void this.syncFromServer();
    }, 150);
  }

  /** Recarrega a lista de projetos e o board atual. */
  async syncFromServer(): Promise<void> {
    // O modal aberto pode ser de um card de outro projeto (aberto por um
    // embutido da nota): `tasks` só tem o projeto selecionado, então a
    // ausência ali não quer dizer que o card sumiu. Só fecha o modal quando o
    // card estava nesta lista e saiu dela (apagado em outro lugar).
    const editingWasListed =
      this.editingTaskId !== null && this.tasks.some((task) => task.id === this.editingTaskId);
    const projects = await this.run(() => api.listProjects());
    if (projects) {
      this.projects = projects;
      if (
        this.selectedProjectId &&
        !this.visibleProjects.some((p) => p.id === this.selectedProjectId)
      ) {
        const next = this.visibleProjects.find(
          (p) => !p.is_journal && !p.is_mesa && p.id !== this.plantasProject?.id,
        );
        if (next) {
          await this.selectProject(next.id);
          await this.loadCalendarTasks();
          return;
        }
        this.selectedProjectId = null;
        this.sections = [];
        this.tasks = [];
        return;
      }
    }
    await this.refresh();
    await this.loadCalendarTasks();
    if (this.showJournal) {
      await this.loadJournalDay();
      if (this.journalMode === 'notes') await this.loadJournalNotes();
      await this.loadJournalLinks();
    }
    if (this.showPlantas) {
      await this.loadPlantas();
      if (this.selectedPlantaId && !this.plantas.some((p) => p.id === this.selectedPlantaId)) {
        this.selectedPlantaId = this.plantas.find((p) => !p.archived)?.id ?? this.plantas[0]?.id ?? null;
      }
      if (this.selectedPlantaId) {
        await this.loadPlantaCultivo(this.selectedPlantaId);
      }
    }
    if (this.showCanvas) {
      await this.loadCanvases();
      if (
        this.selectedCanvasId &&
        !this.visibleCanvases.some((c) => c.id === this.selectedCanvasId)
      ) {
        this.selectedCanvasId = this.visibleCanvases[0]?.id ?? null;
      }
      await this.loadCanvasGraph();
    }
    if (
      editingWasListed &&
      this.editingTaskId &&
      !this.tasks.some((t) => t.id === this.editingTaskId)
    ) {
      this.closeTask();
    }
  }

  /** Carrega categorias e associações de todos os projetos. */
  async loadCategories(): Promise<void> {
    const result = await this.run(() =>
      Promise.all([api.listCategories(), api.listTaskCategories()]),
    );
    if (!result) return;
    this.categories = result[0];
    this.taskCategories = result[1];
  }

  async createProject(name: string): Promise<void> {
    const project = await this.run(() => api.createProject({ name, profile: this.profile }));
    if (!project) return;
    this.projects = [...this.projects, project];
    await this.selectProject(project.id);
  }

  /** Atualiza um projeto (ex.: a cor usada nos cards da Agenda). */
  async updateProject(id: string, patch: UpdateProject): Promise<void> {
    const updated = await this.run(() => api.updateProject(id, patch));
    if (!updated) return;
    this.projects = this.projects.map((p) => (p.id === updated.id ? updated : p));
    // Mover o projeto para outro perfil pode ocultá-lo do perfil ativo.
    if (this.selectedProjectId === updated.id && !this.isProjectVisible(updated)) {
      await this.ensureVisibleSelection();
    }
  }

  async deleteProject(id: string): Promise<void> {
    const done = await this.run(async () => {
      await api.deleteProject(id);
      return true;
    });
    if (!done) return;

    this.projects = this.projects.filter((p) => p.id !== id);
    const removedCategories = new Set(
      this.categories.filter((c) => c.project_id === id).map((c) => c.id),
    );
    this.categories = this.categories.filter((c) => c.project_id !== id);
    this.taskCategories = this.taskCategories.filter(
      (tc) => !removedCategories.has(tc.category_id),
    );
    if (this.selectedProjectId === id) {
      const next = this.visibleProjects.find((p) => !p.is_journal && !p.is_mesa);
      if (next) {
        await this.selectProject(next.id);
      } else {
        this.selectedProjectId = null;
        this.sections = [];
        this.tasks = [];
      }
    }
  }

  // --- Categorias (por projeto) ---------------------------------------------

  /** Cria uma categoria no projeto informado e devolve a criada. */
  async createCategory(
    projectId: string,
    name: string,
    color?: string,
  ): Promise<Category | undefined> {
    const category = await this.run(() =>
      api.createCategory(projectId, color ? { name, color } : { name }),
    );
    if (!category) return undefined;
    this.categories = [...this.categories, category];
    return category;
  }

  async updateCategory(id: string, patch: UpdateCategory): Promise<void> {
    const updated = await this.run(() => api.updateCategory(id, patch));
    if (!updated) return;
    this.categories = this.categories.map((c) => (c.id === updated.id ? updated : c));
  }

  async deleteCategory(id: string): Promise<void> {
    const done = await this.run(async () => {
      await api.deleteCategory(id);
      return true;
    });
    if (!done) return;
    this.categories = this.categories.filter((c) => c.id !== id);
    this.taskCategories = this.taskCategories.filter((tc) => tc.category_id !== id);
  }

  /** Aplica/remove uma categoria do card. */
  async toggleTaskCategory(taskId: string, categoryId: string): Promise<void> {
    const attached = this.hasCategory(taskId, categoryId);
    const done = await this.run(async () => {
      if (attached) await api.detachCategory(taskId, categoryId);
      else await api.attachCategory(taskId, categoryId);
      return true;
    });
    if (!done) return;

    this.taskCategories = attached
      ? this.taskCategories.filter(
          (tc) => !(tc.task_id === taskId && tc.category_id === categoryId),
        )
      : [...this.taskCategories, { task_id: taskId, category_id: categoryId }];
  }

  async createSection(name: string): Promise<void> {
    const pid = this.selectedProjectId;
    if (!pid) return;
    const section = await this.run(() => api.createSection(pid, { name }));
    if (!section) return;
    this.sections = [...this.sections, section];
  }

  async renameSection(id: string, name: string): Promise<void> {
    const updated = await this.run(() => api.updateSection(id, { name }));
    if (!updated) return;
    this.sections = this.sections.map((s) => (s.id === updated.id ? updated : s));
  }

  async deleteSection(id: string): Promise<void> {
    const done = await this.run(async () => {
      await api.deleteSection(id);
      return true;
    });
    if (!done) return;

    this.sections = this.sections.filter((s) => s.id !== id);
    // As tarefas da seção ficaram sem seção: recarrega para refletir.
    await this.refresh();
  }

  async createTask(input: {
    title: string;
    section_id: string | null;
    due_date?: string | null;
    campaign_id?: string | null;
  }): Promise<Task | null> {
    const pid = this.selectedProjectId;
    if (!pid) return null;
    return this.createTaskInProject(pid, input);
  }

  /** Cria uma tarefa em um projeto específico (ex.: pelo calendário global). */
  async createTaskInProject(
    projectId: string,
    input: {
      title: string;
      notes?: string;
      section_id: string | null;
      due_date?: string | null;
      campaign_id?: string | null;
      parent_id?: string | null;
      plant_id?: string | null;
    },
  ): Promise<Task | null> {
    const task = await this.run(() => api.createTask(projectId, input));
    if (!task) return null;
    if (task.project_id === this.selectedProjectId) {
      this.tasks = [...this.tasks, task];
    }
    this.calendarTasks = [...this.calendarTasks, task];
    return task;
  }

  async updateTask(id: string, patch: UpdateTask): Promise<void> {
    const updated = await this.run(() => api.updateTask(id, patch));
    if (!updated) return;
    if (updated.project_id === this.selectedProjectId) {
      this.tasks = this.tasks.map((t) => (t.id === updated.id ? updated : t));
    } else {
      // Migrou para outro projeto: sai da lista do projeto atual.
      this.tasks = this.tasks.filter((t) => t.id !== updated.id);
    }
    this.calendarTasks = this.calendarTasks.map((t) => (t.id === updated.id ? updated : t));
    // Cards do `@`/embutidos podem vir de outra campanha: mantém a lista
    // completa em sincronia para o título e o status do embutido.
    this.noteTasks = this.noteTasks
      ? this.noteTasks.map((t) => (t.id === updated.id ? updated : t))
      : null;
    // Com filtro de status ativo, um card concluído/reaberto precisa sair ou
    // entrar na lista carregada (o filtro é aplicado pelo servidor).
    if (
      patch.completed !== undefined &&
      this.filters.status !== 'all' &&
      updated.project_id === this.selectedProjectId
    ) {
      await this.refresh();
    }
  }

  /**
   * Remove um card. Não pede confirmação: ele some da tela na hora e entra numa
   * janela de desfazer (`pendingDeletions`). O `DELETE` só é enviado ao servidor
   * quando a janela expira; até lá, `undoPending` restaura tudo.
   */
  async deleteTask(id: string): Promise<void> {
    const task = this.taskById(id);
    if (!task) {
      // Sem snapshot não há como desfazer (ex.: card fora da lista atual).
      await this.run(() => api.deleteTask(id));
      return;
    }

    // O servidor apaga o card e seus descendentes em cascata: espelha isso.
    const tasks = this.subtreeOf(id);
    const ids = new Set(tasks.map((t) => t.id));
    const checklist = this.checklistItems.filter((c) => ids.has(c.task_id));

    this.tasks = this.tasks.filter((t) => !ids.has(t.id));
    this.calendarTasks = this.calendarTasks.filter((t) => !ids.has(t.id));
    this.noteTasks = this.noteTasks
      ? this.noteTasks.filter((t) => !ids.has(t.id))
      : null;
    this.checklistItems = this.checklistItems.filter((c) => !ids.has(c.task_id));
    if (this.selectedTaskId && ids.has(this.selectedTaskId)) this.selectedTaskId = null;
    if (this.editingTaskId && ids.has(this.editingTaskId)) this.editingTaskId = null;
    if (this.checklistTaskId && ids.has(this.checklistTaskId)) this.checklistTaskId = null;

    this.scheduleRemoval({
      key: id,
      label: `Card “${task.title}” removido`,
      hiddenTaskIds: [...ids],
      hiddenCanvasIds: [],
      restore: () => {
        this.calendarTasks = this.mergeTasks(this.calendarTasks, tasks);
        this.noteTasks = this.noteTasks ? this.mergeTasks(this.noteTasks, tasks) : null;
        if (this.selectedProjectId) {
          const here = tasks.filter((t) => t.project_id === this.selectedProjectId);
          this.tasks = this.mergeTasks(this.tasks, here);
        }
        this.checklistItems = this.mergeChecklist(this.checklistItems, checklist);
      },
      commit: async () => {
        await this.run(() => api.deleteTask(id));
      },
    });
  }

  /** Desfaz uma remoção ainda dentro da janela (card ou item do canvas). */
  undoPending(key: string): void {
    const pending = this.pendingDeletions.find((p) => p.key === key);
    if (!pending) return;
    this.dropPending(key);
    pending.restore();
  }

  /** Agenda a remoção definitiva para quando a janela de desfazer terminar. */
  private scheduleRemoval(entry: Omit<PendingDeletion, 'expiresAt' | 'timer'>): void {
    const expiresAt = Date.now() + UNDO_DELETE_WINDOW_MS;
    const timer = setTimeout(() => void this.commitRemoval(entry.key), UNDO_DELETE_WINDOW_MS);
    this.pendingDeletions = [...this.pendingDeletions, { ...entry, expiresAt, timer }];
  }

  /** Envia a remoção definitiva ao servidor (a janela de desfazer já encerrou). */
  private async commitRemoval(key: string): Promise<void> {
    const pending = this.pendingDeletions.find((p) => p.key === key);
    if (!pending) return;
    this.dropPending(key);
    await pending.commit();
  }

  /** Tira um item da fila de remoções pendentes e cancela seu timer. */
  private dropPending(key: string): void {
    const pending = this.pendingDeletions.find((p) => p.key === key);
    if (pending) clearTimeout(pending.timer);
    this.pendingDeletions = this.pendingDeletions.filter((p) => p.key !== key);
  }

  /** Um card e todos os seus descendentes (a cascata da exclusão no servidor). */
  private subtreeOf(rootId: string): Task[] {
    const all = new Map<string, Task>();
    for (const t of this.tasks) all.set(t.id, t);
    for (const t of this.calendarTasks) all.set(t.id, t);
    for (const t of this.noteTasks ?? []) all.set(t.id, t);

    const result: Task[] = [];
    const seen = new Set<string>();
    const stack = [rootId];
    while (stack.length > 0) {
      const id = stack.pop() as string;
      if (seen.has(id)) continue;
      seen.add(id);
      const task = all.get(id);
      if (task) result.push(task);
      for (const t of all.values()) {
        if (t.parent_id === id) stack.push(t.id);
      }
    }
    return result;
  }

  /** Ids de cards removidos aguardando a janela de desfazer. */
  private pendingTaskIds(): Set<string> {
    const ids = new Set<string>();
    for (const p of this.pendingDeletions) {
      for (const id of p.hiddenTaskIds) ids.add(id);
    }
    return ids;
  }

  /** Ids de nós/conexões/traços escondidos enquanto pendentes de remoção. */
  private pendingCanvasIds(): Set<string> {
    const ids = new Set<string>();
    for (const p of this.pendingDeletions) {
      for (const id of p.hiddenCanvasIds) ids.add(id);
    }
    return ids;
  }

  /** Esconde itens do canvas que estão na janela de desfazer. */
  private hidePendingCanvas<T extends { id: string }>(items: T[]): T[] {
    if (this.pendingDeletions.length === 0) return items;
    const ids = this.pendingCanvasIds();
    return ids.size === 0 ? items : items.filter((i) => !ids.has(i.id));
  }

  /** Esconde tarefas que estão na janela de desfazer (o servidor ainda as tem). */
  private hidePending(tasks: Task[]): Task[] {
    if (this.pendingDeletions.length === 0) return tasks;
    const ids = this.pendingTaskIds();
    return tasks.filter((t) => !ids.has(t.id));
  }

  /** Esconde itens de checklist de cards na janela de desfazer. */
  private hidePendingChecklist(items: ChecklistItem[]): ChecklistItem[] {
    if (this.pendingDeletions.length === 0) return items;
    const ids = this.pendingTaskIds();
    return items.filter((i) => !ids.has(i.task_id));
  }

  /** Mescla tarefas por id, mantendo a ordem por `position`. */
  private mergeTasks(existing: Task[], incoming: Task[]): Task[] {
    if (incoming.length === 0) return existing;
    const map = new Map(existing.map((t) => [t.id, t]));
    for (const t of incoming) map.set(t.id, t);
    return [...map.values()].sort((a, b) => a.position - b.position);
  }

  /** Mescla itens de checklist por id, mantendo a ordem por `position`. */
  private mergeChecklist(existing: ChecklistItem[], incoming: ChecklistItem[]): ChecklistItem[] {
    if (incoming.length === 0) return existing;
    const map = new Map(existing.map((c) => [c.id, c]));
    for (const c of incoming) map.set(c.id, c);
    return [...map.values()].sort((a, b) => a.position - b.position);
  }

  toggleComplete(task: Task): Promise<void> {
    // Não conclui um card com filhos ainda abertos: desmarca e sinaliza.
    if (!task.completed && this.openChildren(task.id).length > 0) {
      this.blockCompletion(task.id);
      return Promise.resolve();
    }
    return this.updateTask(task.id, { completed: !task.completed });
  }

  /**
   * Move/reordena uma tarefa para `sectionId`, inserindo antes de
   * `beforeTaskId` (ou no fim quando `null`), calculando a nova `position`.
   */
  async moveTaskBefore(
    taskId: string,
    sectionId: string | null,
    beforeTaskId: string | null,
  ): Promise<void> {
    await this.moveTaskRelative(taskId, sectionId, beforeTaskId, 'before');
  }

  /**
   * Reordena um card no board, inserindo antes/depois do card de referência.
   * `anchorTaskId = null` move para o fim da seção.
   */
  async moveTaskRelative(
    taskId: string,
    sectionId: string | null,
    anchorTaskId: string | null,
    place: 'before' | 'after' = 'before',
  ): Promise<void> {
    const destination = this.tasksInSection(sectionId).filter((t) => t.id !== taskId);

    let index = destination.length;
    if (anchorTaskId) {
      const found = destination.findIndex((t) => t.id === anchorTaskId);
      if (found >= 0) index = place === 'after' ? found + 1 : found;
    }

    const before = destination[index - 1]?.position;
    const after = destination[index]?.position;

    await this.updateTask(taskId, {
      section_id: sectionId,
      position: positionBetween(before, after),
      // Sair da coluna Done (ou soltar numa coluna normal) reabre o card.
      completed: false,
    });
  }

  /**
   * Move um card para a coluna Done, concluindo-o. A ordem é definida por
   * `done_position`, independente da seção original e da ordem do board.
   */
  async moveTaskToDone(
    taskId: string,
    anchorTaskId: string | null,
    place: 'before' | 'after' = 'before',
  ): Promise<void> {
    const destination = this.tasksInDone().filter((t) => t.id !== taskId);

    let index = destination.length;
    if (anchorTaskId) {
      const found = destination.findIndex((t) => t.id === anchorTaskId);
      if (found >= 0) index = place === 'after' ? found + 1 : found;
    }

    const before = destination[index - 1]?.done_position;
    const after = destination[index]?.done_position;

    await this.updateTask(taskId, {
      completed: true,
      done_position: positionBetween(before, after),
    });
  }

  /** Cards de um dia do calendário, na ordem manual (`due_position`). */
  private tasksInDay(dueDate: string): Task[] {
    // A Agenda mantém todos os projetos carregados; usar essa lista deixa a
    // ordem do dia consistente mesmo quando a visão é filtrada por projeto.
    const source = this.calendarTasks.length > 0 ? this.calendarTasks : this.tasks;
    return this.sortCalendarTasks(source.filter((t) => t.due_date === dueDate));
  }

  /**
   * Ordem padrão dos cards no calendário: abertos antes dos concluídos e,
   * dentro de cada grupo, agrupados pela ordem dos projetos. A posição manual
   * (`due_position`) vale dentro de cada grupo projeto/status.
   */
  sortCalendarTasks(tasks: Task[]): Task[] {
    const projectOrder = new Map(this.projects.map((project, index) => [project.id, index]));
    return [...tasks].sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      const orderA = projectOrder.get(a.project_id) ?? Number.MAX_SAFE_INTEGER;
      const orderB = projectOrder.get(b.project_id) ?? Number.MAX_SAFE_INTEGER;
      if (orderA !== orderB) return orderA - orderB;
      return (
        (a.due_position ?? 0) - (b.due_position ?? 0) ||
        a.created_at.localeCompare(b.created_at)
      );
    });
  }

  /**
   * Move/reordena um card no calendário, inserindo antes/depois do card de
   * referência (`anchorTaskId = null` = fim do dia). A posição fica salva no
   * servidor em `due_position`, independente da ordem do board.
   */
  async moveTaskToDay(
    taskId: string,
    dueDate: string,
    anchorTaskId: string | null,
    place: 'before' | 'after' = 'before',
  ): Promise<void> {
    const destination = this.tasksInDay(dueDate).filter((t) => t.id !== taskId);

    let index = destination.length;
    if (anchorTaskId) {
      const found = destination.findIndex((t) => t.id === anchorTaskId);
      if (found >= 0) index = place === 'after' ? found + 1 : found;
    }

    const before = destination[index - 1]?.due_position;
    const after = destination[index]?.due_position;

    await this.updateTask(taskId, {
      due_date: dueDate,
      due_position: positionBetween(before, after),
    });
  }

  /** Abre o card no modal. */
  openTask(id: string): void {
    this.editingTaskId = id;
  }

  /** Abre uma tarefa de qualquer projeto (ex.: clicada no calendário global). */
  async openTaskInProject(projectId: string, taskId: string): Promise<void> {
    if (projectId !== this.selectedProjectId) {
      await this.selectProject(projectId);
    }
    this.openTask(taskId);
  }

  closeTask(): void {
    this.editingTaskId = null;
  }

  // --- Fase 4: checklist ------------------------------------------------------

  async createChecklistItem(content: string): Promise<void> {
    const taskId = this.editingTaskId;
    if (!taskId) return;
    await this.addChecklistItem(taskId, content);
  }

  /** Adiciona um item de checklist a uma tarefa específica (ex.: pelo card). */
  async addChecklistItem(taskId: string, content: string): Promise<void> {
    const item = await this.run(() => api.createChecklistItem(taskId, { content }));
    if (!item) return;
    this.checklistItems = [...this.checklistItems, item];
  }

  async updateChecklistItem(id: string, patch: UpdateChecklistItem): Promise<void> {
    const updated = await this.run(() => api.updateChecklistItem(id, patch));
    if (!updated) return;
    this.checklistItems = this.checklistItems.map((i) => (i.id === updated.id ? updated : i));
  }

  async deleteChecklistItem(id: string): Promise<void> {
    const done = await this.run(async () => {
      await api.deleteChecklistItem(id);
      return true;
    });
    if (!done) return;
    this.checklistItems = this.checklistItems.filter((i) => i.id !== id);
  }
}

export const store = new Store();
