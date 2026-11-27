import { api, wsUrl } from './api';
import { contentLang, setContentLang } from './content.svelte.js';
import { rollInitiative } from './dnd';
import { positionBetween } from './position';
import { sectionByScope } from './sectionSearch';
import { linkKind, linkTargetId } from './noteTokens';
import type { NoteTargetKind } from './noteTokens';
import { monsterName } from './bestiary';
import { spellName } from './spells';
import { itemName } from './items';
import { className } from './classes';
import { speciesName } from './species';
import { backgroundName } from './backgrounds';
import { featName } from './feats';
import { isHerAvatar, isMeAvatar } from './profileAvatars';
import type { HerAvatar, MeAvatar } from './profileAvatars';
import type {
  Canvas,
  CanvasEdge,
  CanvasNode,
  CanvasStroke,
  Category,
  ChangeEvent,
  Character,
  CharacterEntry,
  ChecklistItem,
  CreatePlantaCultivo,
  ReconcileCharacterEntries,
  UpdateCharacter,
  UpdateCharacterEntry,
  UpdateJournalEntry,
  JournalEntry,
  JournalBookmark,
  EncounterMonster,
  LootItem,
  LootTransfer,
  JournalLink,
  CreateJournalLink,
  Combat,
  Combatant,
  CombatCondition,
  CreateCombatant,
  InitiativeRoll,
  UpdateCombat,
  UpdateCombatant,
  DndClass,
  DndSpecies,
  DndBackground,
  DndFeat,
  DndItem,
  DndItemSummary,
  Monster,
  MonsterSpell,
  MonsterSummary,
  Spell,
  SpellSummary,
  MesaView,
  NpcSheet,
  NpcSpell,
  UpdateNpcSheet,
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
 * Nome comparável de seção ("NPCs" -> "npcs", "Raças" -> "racas"): é assim que
 * as abas da Mesa acham a seção de cada tipo de card da campanha.
 */
function normalizeName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

/**
 * Colunas de lugar do acervo da campanha, na ordem do board: a cidade
 * ("Locais", numerada como no livro) e o entorno ("Regiões"). O local de um
 * encontro e o da ficha de NPC saem das duas.
 */
const PLACE_SECTIONS = ['locais', 'regioes'] as const;

/**
 * Condições que perdem uma rodada no início do turno do afetado.
 *
 * Condição sem `rounds` é "até o mestre tirar" e fica como está; as demais
 * perdem um e saem ao chegar a zero.
 */
function tickConditions(conditions: CombatCondition[]): CombatCondition[] {
  return conditions
    .map((condition) =>
      condition.rounds === null || condition.rounds === undefined
        ? condition
        : { ...condition, rounds: condition.rounds - 1 },
    )
    .filter(
      (condition) =>
        condition.rounds === null || condition.rounds === undefined || condition.rounds > 0,
    );
}

/**
 * Janela (ms) em que a remoção de um card pode ser desfeita. Enquanto ela corre,
 * o card já sumiu da tela mas ainda existe no servidor; o `DELETE` só é enviado
 * quando a janela expira.
 */
export const UNDO_DELETE_WINDOW_MS = 2 * 60 * 1000;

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
  /**
   * Projeto de campanha com as colunas destravadas para edição. As colunas do
   * acervo (perfil dnd) são fixas: só dá para renomear, remover ou criar depois
   * de marcar "Editar colunas" no menu do projeto.
   */
  unlockedSections = $state<string | null>(null);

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

  // --- Módulo Mesa (fichas de DnD, perfil `dnd`) ---
  /** Se a aba Mesa está ativa. */
  showMesa = $state(false);
  /** Fichas de todas as campanhas. */
  characters = $state<Character[]>([]);
  /** Campanha usada como filtro nas abas da Mesa (`null` = todas). */
  selectedCampaignId = $state<string | null>(null);
  /** Ficha aberta no modal de edição. */
  editingCharacterId = $state<string | null>(null);
  /**
   * A ficha aberta é um card maximizado na lista da Mesa, não uma modal: ela
   * ocupa o lugar da listagem e o "Voltar" devolve a grade.
   */
  characterInline = $state(false);
  /** Blocos repetíveis (características, armas, magias) da ficha aberta. */
  characterEntries = $state<CharacterEntry[]>([]);
  /** Ficha recém-criada: abre direto no modo de edição. */
  startEditingCharacter = $state(false);
  /** Card de NPC aberto na ficha, e a ficha em edição. */
  editingNpcTaskId = $state<string | null>(null);
  /** Mesmo caso da ficha de PC: aberta dentro da lista, como card maximizado. */
  npcSheetInline = $state(false);
  /** Fichas de NPC da campanha em exibição. */
  npcSheets = $state<NpcSheet[]>([]);
  /** Seções do projeto interno da Mesa (NPCs e Encontros), mesmo fora dele. */
  mesaSections = $state<Section[]>([]);
  /** Visão da Mesa: sessões (a inicial), PCs, NPCs, encontros e catálogos. */
  mesaView = $state<MesaView>('sessoes');
  /** Sessões (notas) da campanha em exibição. */
  sessions = $state<JournalEntry[]>([]);
  /** Vínculos das anotações (sessões e notas): cards, fichas e catálogo. */
  journalLinks = $state<JournalLink[]>([]);
  /** Monstros do encontro aberto no modal. */
  encounterMonsters = $state<EncounterMonster[]>([]);
  /** Loot (itens do acervo) do encontro aberto no modal. */
  lootItems = $state<LootItem[]>([]);
  /** Bestiário visível na campanha (global + homebrew), para montar encontros. */
  bestiary = $state<MonsterSummary[]>([]);
  /** Classes do PHB 2024 (catálogo global da aba Classes). */
  classes = $state<DndClass[]>([]);
  /** Classe aberta no card completo (subclasses, features, tabela). */
  classInView = $state<DndClass | null>(null);
  /** Subclasse que o card da classe deve abrir já expandida (vem da ficha). */
  classFocusSubclass = $state<string | null>(null);
  /** Característica que o card da classe deve rolar e destacar (vem da ficha). */
  classFocusFeature = $state<string | null>(null);
  /** Espécies do PHB 2024 (catálogo global da coluna Species). */
  species = $state<DndSpecies[]>([]);
  /** Espécie aberta no card completo (traços, resistências). */
  speciesInView = $state<DndSpecies | null>(null);
  /** Antecedentes do PHB 2024 (catálogo global da coluna Background). */
  backgrounds = $state<DndBackground[]>([]);
  /** Antecedente aberto no card completo. */
  backgroundInView = $state<DndBackground | null>(null);
  /** Talentos do PHB 2024 (catálogo global da coluna Feats). */
  feats = $state<DndFeat[]>([]);
  /** Talento aberto no card completo. */
  featInView = $state<DndFeat | null>(null);
  /** Itens do catálogo (equipamento e item mágico), sem o texto do livro. */
  items = $state<DndItemSummary[]>([]);
  /** Item aberto na ficha completa, com o texto. */
  itemInView = $state<DndItem | null>(null);
  /** Se a lista de itens já foi carregada (são 682 fichas: carga sob demanda). */
  itemsLoaded = $state(false);
  /** Monstro aberto na ficha completa (stat block). */
  monsterInView = $state<Monster | null>(null);
  /** Magias que o monstro aberto conjura. */
  monsterSpells = $state<MonsterSpell[]>([]);
  /** Catálogo de magias visível na campanha (global + homebrew). */
  spells = $state<SpellSummary[]>([]);
  /** Magia aberta na ficha completa. */
  spellInView = $state<Spell | null>(null);
  /** Combates da campanha: o ativo e o histórico das sessões. */
  combats = $state<Combat[]>([]);
  /** Combatentes do combate aberto no painel. */
  combatants = $state<Combatant[]>([]);
  /** Se o painel de combate está aberto (o combate segue sem ele). */
  combatOpen = $state(false);
  /** Combatentes dos combates encerrados, para o resumo da sessão. */
  combatDetails = $state<Record<string, Combatant[]>>({});
  /** Stat blocks dos monstros do combate (resumo de ataques nas linhas). */
  combatMonsters = $state<Record<string, Monster>>({});

  // --- Perfil ativo ---
  /**
   * Perfil em exibição. Projetos com `profile = 'shared'` aparecem nos dois
   * perfis; os demais só no perfil dono. Persistido nas preferências locais.
   */
  profile = $state<ProjectProfile>('me');
  /**
   * Modo servido pelo backend. Em `hrpg` o app é só o vertical de RPG: abre na
   * Mesa, sem Agenda, Canvas, Plantas e Notas na sidebar, e todo projeto criado
   * é uma campanha.
   */
  mode = $state<'full' | 'hrpg'>('full');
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
  /** Estilo do seletor Board/Calendário. */
  viewSwitchStyle = $state<'segmented' | 'ghost' | 'icons'>('segmented');
  /** Tema (paleta) selecionado. */
  theme = $state<'midnight' | 'graphite' | 'nord' | 'light'>('graphite');
  /** Cor de destaque (hex) usada em `--accent`. */
  accentColor = $state('#f97316');
  /** Combate: painel lateral (a mesa continua visível) ou tela cheia. */
  combatLayout = $state<'panel' | 'fullscreen'>('panel');
  /**
   * Papel do painel neste aparelho: o mestre edita (dano, condições, turno) e
   * o jogador só lê (iniciativa, PV, quem está no turno). Fica por aparelho,
   * então o celular da mesa pode ficar em modo leitura.
   */
  combatRole = $state<'master' | 'player'>('master');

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
  /**
   * Item focado pela navegação hjkl dentro da aba da Mesa (id do card, da
   * ficha, da sessão ou do item de catálogo). Zera ao trocar de aba.
   */
  mesaActiveId = $state<string | null>(null);
  /** Pedido do atalho `n` na Mesa: abrir o composer da aba em exibição. */
  pendingMesaComposer = $state(false);
  /** Tarefa cujo balão de checklist está aberto (coordena o keymap global). */
  checklistTaskId = $state<string | null>(null);
  loading = $state(false);
  error = $state<string | null>(null);
  /** Se o WebSocket de tempo real está conectado. */
  connected = $state(false);

  private socket: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;
  private combatRefreshTimer: ReturnType<typeof setTimeout> | null = null;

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
    const combatLayoutChoice = (v: unknown): 'panel' | 'fullscreen' | null =>
      v === 'panel' || v === 'fullscreen' ? v : null;
    const combatRoleChoice = (v: unknown): 'master' | 'player' | null =>
      v === 'master' || v === 'player' ? v : null;
    const hexColor = (v: unknown): string | null =>
      typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : null;
    const profile = (v: unknown): ProjectProfile | null =>
      v === 'me' || v === 'her' || v === 'dnd' ? v : null;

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
    const viewSwitchChoice = viewSwitch(saved.viewSwitchStyle);
    if (viewSwitchChoice) this.viewSwitchStyle = viewSwitchChoice;
    const themeChoice = theme(saved.theme);
    if (themeChoice) this.theme = themeChoice;
    const accent = hexColor(saved.accentColor);
    if (accent) this.accentColor = accent;
    const combatLayout = combatLayoutChoice(saved.combatLayout);
    if (combatLayout) this.combatLayout = combatLayout;
    const combatRole = combatRoleChoice(saved.combatRole);
    if (combatRole) this.combatRole = combatRole;
    // Idioma do conteúdo do RPG (não da interface): `pt` é o padrão.
    setContentLang(saved.contentLang === 'en' ? 'en' : 'pt');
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
          viewSwitchStyle: this.viewSwitchStyle,
          theme: this.theme,
          accentColor: this.accentColor,
          combatLayout: this.combatLayout,
          combatRole: this.combatRole,
          contentLang: contentLang(),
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
    this.viewSwitchStyle = 'segmented';
    this.theme = 'graphite';
    this.accentColor = '#f97316';
    this.combatLayout = 'panel';
    this.combatRole = 'master';
    setContentLang('pt');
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
   * perfis pessoais (`me`/`her`); no perfil `dnd` só aparece o que é do próprio
   * perfil. O container de Notas é a exceção e vale em todos.
   */
  private isVisibleInProfile(owner: ProjectProfile, isJournal = false): boolean {
    if (isJournal) return true;
    if (this.profile === 'dnd') return owner === 'dnd';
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
    // No acervo da campanha (perfil dnd) não existe coluna Done: um card
    // concluído antigo continuaria na coluna dele em vez de sumir.
    const keepCompleted = this.profile === 'dnd';
    return this.tasks
      .filter((t) => t.section_id === sectionId && (keepCompleted || !t.completed))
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
    // O modo vem do servidor e decide a primeira tela: em `hrpg` a Mesa é o
    // app inteiro, e o perfil fica travado em `dnd`.
    const config = await this.run(() => api.getConfig());
    if (config?.mode === 'hrpg') {
      this.mode = 'hrpg';
      this.profile = 'dnd';
    }
    this.loading = true;
    const projects = await this.run(() => api.listProjects());
    this.loading = false;
    if (!projects) return;

    this.projects = projects;
    void this.loadCanvases();
    // Plantas é módulo pessoal: no modo hrpg nem é carregado.
    if (!this.hrpg) void this.loadPlantas();
    void this.loadCharacters();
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
    if (this.hrpg) {
      // No modo hrpg a Mesa é o app: abre mesmo sem campanha criada.
      await this.openMesa();
    } else if (projects.length > 0) {
      await this.loadCalendarTasks();
      if (this.profile === 'dnd') {
        // O módulo Mesa é o ponto de entrada do perfil dnd.
        await this.openMesa();
      } else {
        // O calendário global é o ponto de entrada ao abrir o app.
        this.showGlobalCalendar = true;
      }
    }
  }

  /**
   * Agenda e Plantas são módulos pessoais: no perfil `dnd` a Mesa é o módulo,
   * sem os dois. As Notas valem em todos os perfis (o container é a exceção
   * em `isVisibleInProfile`).
   */
  get personalModules(): boolean {
    return this.profile !== 'dnd';
  }

  /** Módulo de RPG como app inteiro (sem os módulos pessoais na sidebar). */
  get hrpg(): boolean {
    return this.mode === 'hrpg';
  }

  /**
   * Campanhas da Mesa: projetos do perfil `dnd`. Projetos compartilhados
   * aparecem na sidebar de qualquer perfil, mas não são campanhas.
   */
  get campaigns(): Project[] {
    return this.visibleProjects.filter(
      (p) =>
        !p.is_journal &&
        !p.is_mesa &&
        p.id !== this.plantasProject?.id &&
        p.profile === 'dnd',
    );
  }

  /**
   * Campanha filtrada nas abas da Mesa (`null` = todas). No código antigo era a
   * "campanha em exibição"; hoje é só a etiqueta que filtra o acervo.
   */
  get mesaCampaign(): Project | null {
    return this.campaigns.find((p) => p.id === this.selectedCampaignId) ?? null;
  }

  /** Fichas da Mesa (da campanha filtrada, ou todas): ativas antes, arquivadas no fim. */
  get mesaCharacters(): Character[] {
    const campaignId = this.selectedCampaignId;
    return this.characters
      .filter((c) => !campaignId || c.campaign_id === campaignId)
      .sort((a, b) => Number(a.archived) - Number(b.archived) || a.position - b.position);
  }

  /** Ficha aberta no modal de edição. */
  get editingCharacter(): Character | null {
    if (!this.editingCharacterId) return null;
    return this.characters.find((c) => c.id === this.editingCharacterId) ?? null;
  }

  /** Ficha de NPC de um card (vazio enquanto o card não tiver ficha). */
  npcSheetOf(taskId: string): NpcSheet | null {
    return this.npcSheets.find((sheet) => sheet.task_id === taskId) ?? null;
  }

  /**
   * NPCs cuja ficha aponta para este card: por local (`place_id`) ou por facção
   * (`faction_id`). É o lado que o card do local ou da facção mostra ao abrir.
   */
  npcsLinkedTo(cardId: string): Task[] {
    const taskIds = new Set(
      this.npcSheets
        .filter((sheet) => sheet.place_id === cardId || sheet.faction_id === cardId)
        .map((sheet) => sheet.task_id),
    );
    return this.knownTasks
      .filter((task) => taskIds.has(task.id))
      .sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
  }

  /** Magias da ficha de NPC aberta. */
  npcSpells = $state<NpcSpell[]>([]);

  /** Ficha de NPC aberta no modal (o card em edição). */
  get editingNpcSheet(): NpcSheet | null {
    return this.editingNpcTaskId ? this.npcSheetOf(this.editingNpcTaskId) : null;
  }

  /** Card da ficha de NPC aberta. */
  get editingNpcTask(): Task | null {
    if (!this.editingNpcTaskId) return null;
    return this.tasks.find((t) => t.id === this.editingNpcTaskId) ?? null;
  }

  /**
   * Troca o perfil ativo. Se o projeto selecionado não pertence ao novo perfil,
   * seleciona o primeiro projeto visível (ou limpa a seleção).
   */
  async setProfile(profile: ProjectProfile): Promise<void> {
    if (this.profile === profile) return;
    this.profile = profile;
    this.savePreferences();
    this.selectedTaskId = null;
    this.unlockedSections = null;
    if (profile === 'dnd') {
      // A Mesa é o módulo do perfil: Plantas e a Agenda saem de cena (campanha
      // abre no board, sem calendário). As Notas ficam: sem agenda, são
      // alcançadas pela sidebar.
      this.showJournal = false;
      this.showPlantas = false;
      this.showGlobalCalendar = false;
      this.view = 'board';
    } else {
      this.showMesa = false;
      this.editingCharacterId = null;
    }
    await this.ensureVisibleSelection();
    // O canvas em exibição pode não ser do novo perfil: sai dele.
    if (this.selectedCanvasId && !this.visibleCanvases.some((c) => c.id === this.selectedCanvasId)) {
      this.selectedCanvasId = null;
      this.showCanvas = false;
    }
    // Entrar no perfil dnd cai direto na Mesa.
    if (profile === 'dnd') await this.openMesa();
  }

  /** Garante que o projeto selecionado continua visível no perfil ativo. */
  private async ensureVisibleSelection(): Promise<void> {
    const selected = this.selectedProject;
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
    this.showMesa = false;
    // As colunas Classes e Species do board mostram os catálogos do PHB 2024.
    if (this.profile === 'dnd') {
      void this.loadClasses();
      void this.loadSpecies();
      void this.loadBackgrounds();
      void this.loadFeats();
    }
    await this.refresh();
  }

  setView(view: 'board' | 'calendar'): void {
    this.view = view;
  }

  /**
   * Se as colunas do board podem ser renomeadas, removidas ou criadas. Fora do
   * perfil dnd sempre podem; na campanha, só com o destrave ligado.
   */
  get sectionsEditable(): boolean {
    if (this.profile !== 'dnd') return true;
    return this.unlockedSections !== null && this.unlockedSections === this.selectedProjectId;
  }

  /** Liga/desliga a edição das colunas do projeto informado. */
  toggleSectionsEditing(projectId: string): void {
    this.unlockedSections = this.unlockedSections === projectId ? null : projectId;
  }

  /** Abre a aba do calendário global (acima dos projetos). */
  openGlobalCalendar(): void {
    // A Agenda é módulo pessoal: no perfil dnd (RPG) ela não existe.
    if (!this.personalModules) return;
    this.showGlobalCalendar = true;
    this.showJournal = false;
    this.showCanvas = false;
    this.showPlantas = false;
    this.showMesa = false;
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

  // --- Módulo Mesa (fichas de DnD) -------------------------------------------

  /** Entra no módulo Mesa: troca para o perfil `dnd` e abre a aba. */
  async enterMesa(): Promise<void> {
    if (this.profile !== 'dnd') {
      await this.setProfile('dnd');
      return;
    }
    await this.openMesa();
  }

  /**
   * Abre a aba Mesa: a campanha em exibição vira o projeto selecionado, para
   * que seções e cards dela (o acervo) fiquem carregados.
   */
  async openMesa(): Promise<void> {
    this.showMesa = true;
    this.showGlobalCalendar = false;
    this.showJournal = false;
    this.showCanvas = false;
    this.showPlantas = false;
    this.editingCharacterId = null;
    // A Mesa carrega o próprio projeto (NPCs e encontros); a campanha é filtro.
    const mesa = this.mesaProject;
    if (mesa && this.selectedProjectId !== mesa.id) {
      this.selectedProjectId = mesa.id;
    }
    // As abas da Mesa mostram o acervo inteiro: o filtro de busca do board
    // (aplicado pelo servidor) esconderia cards aqui.
    if (this.filters.q.trim() !== '' || this.filters.status !== 'all') {
      this.filters = { q: '', status: 'all' };
    }
    await this.refresh();
    // Os cards citados nas sessões podem ser de qualquer campanha: o embutido
    // usa a lista completa para mostrar título e metadados.
    void this.loadNoteTasks();
    await this.loadMesaSections();
    await this.loadCampaignSections();
    await this.loadCharacters();
    await this.loadNpcSheets();
    await this.loadCombats(true);
    // Os catálogos são globais e as colunas Classes/Species do board os mostram.
    void this.loadClasses();
    void this.loadSpecies();
    void this.loadBackgrounds();
    void this.loadFeats();
    if (this.mesaView === 'sessoes') await this.loadSessions();
    if (this.mesaView === 'bestiario') await this.loadBestiary();
    if (this.mesaView === 'magias') await this.loadSpells();
    if (this.mesaView === 'itens') await this.loadItems();
  }

  /** Seção usada por uma aba de cards da Mesa (`NPCs`/`Encontros`), pelo nome. */
  mesaSection(type: 'npcs' | 'encontros'): Section | null {
    const sections = this.mesaSections.length > 0
      ? this.mesaSections
      : this.mesaProject
        ? this.sectionsOf(this.mesaProject.id)
        : [];
    return sections.find((s) => normalizeName(s.name) === type) ?? null;
  }

  /** Carrega as seções do projeto interno da Mesa (NPCs e Encontros). */
  async loadMesaSections(): Promise<void> {
    const mesa = this.mesaProject;
    if (!mesa) return;
    const list = await this.run(() => api.listSections(mesa.id));
    if (!list) return;
    this.mesaSections = list;
    this.sectionCache = { ...this.sectionCache, [mesa.id]: list };
  }

  /** Lê as seções de um projeto aberto fora do board (card citado na nota). */
  async loadSectionsFor(projectId: string): Promise<void> {
    if (projectId === this.selectedProjectId || this.sectionCache[projectId]) return;
    const list = await this.run(() => api.listSections(projectId));
    if (list) this.sectionCache = { ...this.sectionCache, [projectId]: list };
  }

  /** Lê as seções de todas as campanhas (locais da Mesa e facções). */
  async loadCampaignSections(): Promise<void> {
    const campaigns = this.campaigns;
    if (campaigns.length === 0) return;
    const lists = await this.run(() => Promise.all(campaigns.map((c) => api.listSections(c.id))));
    if (!lists) return;
    const next = { ...this.sectionCache };
    campaigns.forEach((campaign, index) => {
      next[campaign.id] = lists[index];
    });
    this.sectionCache = next;
  }

  /**
   * Campanha cujos locais alimentam o card aberto: para um encontro/NPC da
   * Mesa, a campanha etiquetada; senão, a campanha filtrada.
   */
  get cardCampaignId(): string | null {
    const task = this.editingTask;
    if (task && this.mesaSection('encontros')?.id === task.section_id) return task.campaign_id;
    if (task && this.mesaSection('npcs')?.id === task.section_id) return task.campaign_id;
    return this.selectedCampaignId;
  }

  /**
   * Cards das colunas de lugar da campanha, na ordem do board: "Locais" (a
   * cidade, numerada como no livro) e depois "Regiões" (o entorno). É a lista
   * do seletor de local do encontro e da ficha de NPC.
   */
  get placeCards(): Task[] {
    const campaignId = this.cardCampaignId;
    return campaignId ? this.placeCardsOfProject(campaignId) : [];
  }

  /** Cards das colunas de lugar de um projeto, na ordem das colunas e do board. */
  placeCardsOfProject(projectId: string): Task[] {
    return PLACE_SECTIONS.flatMap((name) => this.cardsOfSectionInOrder(projectId, name));
  }

  /**
   * Locais de uma campanha, ou de todas quando `campaignId` é `null`: é a lista
   * do filtro de local do encontro (o encontro não fica preso a uma campanha).
   */
  placeCardsOfCampaigns(campaignId: string | null): Task[] {
    const ids = campaignId ? [campaignId] : this.campaigns.map((campaign) => campaign.id);
    return ids.flatMap((id) => this.placeCardsOfProject(id));
  }

  /** Cards abertos de uma coluna do projeto, pelo nome (sem acento e caixa). */
  cardsOfSectionNamed(projectId: string, sectionName: string): Task[] {
    return this.cardsOfSection(sectionName, projectId, (a, b) =>
      a.title.localeCompare(b.title, 'pt-BR'),
    );
  }

  /**
   * Cards abertos de uma coluna, na ordem do board (`position`): num acervo
   * numerado é a ordem do livro, não a alfabética.
   */
  cardsOfSectionInOrder(projectId: string, sectionName: string): Task[] {
    return this.cardsOfSection(sectionName, projectId, (a, b) => a.position - b.position);
  }

  private cardsOfSection(
    sectionName: string,
    projectId: string,
    order: (a: Task, b: Task) => number,
  ): Task[] {
    const wanted = normalizeName(sectionName);
    const section = this.sectionsOf(projectId).find(
      (item) => normalizeName(item.name) === wanted,
    );
    if (!section) return [];
    return this.knownTasks
      .filter((task) => task.section_id === section.id && !task.completed)
      .sort(order);
  }

  /**
   * Local de um encontro e a região dele. A região é o card pai do local (o
   * mesmo vínculo pai/filho do board), `null` quando o local está solto.
   */
  encounterPlace(task: Task): { place: Task; region: Task | null } | null {
    if (!task.place_id) return null;
    const pool = this.knownTasks;
    const place = pool.find((item) => item.id === task.place_id);
    if (!place) return null;
    const region = place.parent_id
      ? (pool.find((item) => item.id === place.parent_id) ?? null)
      : null;
    return { place, region };
  }

  /**
   * Card de encontro: o que mora na coluna Encontros da Mesa. É o único card
   * com os campos de combate (monstros e loot) no modal.
   */
  isEncounter(task: Task): boolean {
    if (this.profile !== 'dnd') return false;
    return task.section_id !== null && task.section_id === this.mesaSection('encontros')?.id;
  }

  /**
   * Card de NPC: o que mora na coluna NPCs da Mesa. É o único card com ficha de
   * NPC (resumo, história e stat block opcional).
   */
  isNpcCard(task: Task): boolean {
    if (this.profile !== 'dnd') return false;
    return task.section_id !== null && task.section_id === this.mesaSection('npcs')?.id;
  }

  /**
   * Seções que a Mesa já mostra nas próprias abas (NPCs e Encontros). Elas
   * ficam fora do board da campanha, que é o acervo de referência.
   */
  isMesaSection(section: Section): boolean {
    const name = normalizeName(section.name);
    return name === 'npcs' || name === 'encontros';
  }

  /**
   * Cards de uma aba da Mesa: os da seção correspondente, abertos primeiro e
   * depois os concluídos, na ordem do board.
   */
  mesaCards(type: 'npcs' | 'encontros'): Task[] {
    const section = this.mesaSection(type);
    if (!section) return [];
    return this.tasks
      .filter((t) => t.section_id === section.id)
      .sort((a, b) => Number(a.completed) - Number(b.completed) || a.position - b.position);
  }

  /**
   * Sessões na ordem de uso: primeiro as que ainda vão acontecer (a mais
   * próxima antes), depois as já jogadas (a mais recente antes).
   */
  get mesaSessions(): JournalEntry[] {
    const today = dateKey();
    const upcoming = this.sessions
      .filter((s) => !s.entry_date || s.entry_date >= today)
      .sort((a, b) => (a.entry_date ?? '9999-12-31').localeCompare(b.entry_date ?? '9999-12-31'));
    const played = this.sessions
      .filter((s) => !!s.entry_date && s.entry_date < today)
      .sort((a, b) => (b.entry_date ?? '').localeCompare(a.entry_date ?? ''));
    return [...upcoming, ...played];
  }

  /** Próxima sessão a jogar (sem data conta como a próxima; arquivada não conta). */
  get nextSession(): JournalEntry | null {
    return this.mesaSessions.find((session) => !session.archived) ?? null;
  }

  /** Sessão arquivada/desarquivada: a lista padrão esconde as arquivadas. */
  async archiveSession(id: string, archived: boolean): Promise<void> {
    await this.updateSession(id, { archived });
  }

  /** Todas as sessões da Mesa (e os vínculos delas). A campanha é filtro na tela. */
  async loadSessions(): Promise<void> {
    const result = await this.run(() =>
      Promise.all([api.listJournal('?kind=session&all=true'), api.listJournalLinks()]),
    );
    if (!result) return;
    this.sessions = result[0];
    this.journalLinks = result[1];

    // O resumo do fim da sessão (XP dos derrotados) vem dos combatentes dos
    // combates encerrados: só dos que ainda não estão no cache.
    await this.loadCombats();
    const sessionIds = new Set(this.sessions.map((session) => session.id));
    const missing = this.combats.filter(
      (combat) =>
        combat.status === 'finished' &&
        !!combat.session_id &&
        sessionIds.has(combat.session_id) &&
        !this.combatDetails[combat.id],
    );
    await Promise.all(missing.map((combat) => this.loadCombatants(combat.id)));
  }

  /** Monstros do encontro (carregados ao abrir o card do encontro). */
  async loadEncounterMonsters(taskId: string): Promise<void> {
    const list = await this.run(() => api.listEncounterMonsters(taskId));
    if (list) this.encounterMonsters = list;
  }

  /** Abre a ficha completa do monstro (stat block) e as magias dele. */
  async openMonster(id: string): Promise<void> {
    const monster = await this.run(() => api.getMonster(id));
    if (!monster) return;
    this.monsterInView = monster;
    this.monsterSpells = (await this.run(() => api.listMonsterSpells(id))) ?? [];
  }

  closeMonster(): void {
    this.monsterInView = null;
    this.monsterSpells = [];
  }

  /** Catálogo de magias da campanha: global mais o homebrew dela. */
  async loadSpells(): Promise<void> {
    const campaign = this.mesaCampaign;
    const query = campaign ? `?project_id=${campaign.id}` : '?all=true';
    const list = await this.run(() => api.listSpells(query));
    if (list) this.spells = list;
  }

  /** Abre a ficha completa da magia. */
  async openSpell(id: string): Promise<void> {
    const spell = await this.run(() => api.getSpell(id));
    if (spell) this.spellInView = spell;
  }

  closeSpell(): void {
    this.spellInView = null;
  }

  /** Notas do mestre na magia (como a magia funciona nesta mesa). */
  async saveSpellNotes(id: string, notes: string): Promise<void> {
    const updated = await this.run(() => api.updateSpell(id, { notes }));
    if (updated) this.spellInView = updated;
  }

  /** Copia a magia global para a campanha em exibição. */
  async duplicateSpellToCampaign(id: string): Promise<Spell | undefined> {
    const campaign = this.mesaCampaign;
    if (!campaign) {
      this.error = 'Crie uma campanha antes de copiar uma magia.';
      return undefined;
    }
    const created = await this.run(() => api.duplicateSpell(id, campaign.id));
    if (!created) return undefined;
    await this.loadSpells();
    this.spellInView = created;
    return created;
  }

  /** Recarrega as magias do monstro aberto. */
  async loadMonsterSpells(id: string): Promise<void> {
    const list = await this.run(() => api.listMonsterSpells(id));
    if (list) this.monsterSpells = list;
  }

  /** Vincula uma magia do catálogo à ficha do monstro. */
  async addMonsterSpell(
    monsterId: string,
    spellId: string,
    usage = 'At Will',
    slots: number | null = null,
  ): Promise<void> {
    const created = await this.run(() =>
      api.addMonsterSpell(monsterId, { spell_id: spellId, usage, slots }),
    );
    if (created) await this.loadMonsterSpells(monsterId);
  }

  /** Tira a magia da ficha (o catálogo não é tocado). */
  async removeMonsterSpell(monsterId: string, linkId: string): Promise<void> {
    await this.run(() => api.deleteMonsterSpell(linkId));
    await this.loadMonsterSpells(monsterId);
  }

  /** Notas do DM: o texto do mestre sobre como rodar aquele monstro. */
  async saveMonsterNotes(id: string, notes: string): Promise<void> {
    const updated = await this.run(() => api.updateMonster(id, { notes }));
    if (updated) this.monsterInView = updated;
  }

  /**
   * Copia o monstro global para a campanha em exibição: a cópia pode levar
   * PV diferente, um ataque novo, nome próprio — sem sujar o original.
   */
  async duplicateMonsterToCampaign(id: string): Promise<Monster | undefined> {
    const campaign = this.mesaCampaign;
    if (!campaign) {
      this.error = 'Crie uma campanha antes de copiar um monstro.';
      return undefined;
    }
    const created = await this.run(() => api.duplicateMonster(id, campaign.id));
    if (!created) return undefined;
    await this.loadBestiary();
    this.monsterInView = created;
    return created;
  }

  /** Bestiário da campanha: global mais o homebrew dela. */
  async loadBestiary(): Promise<void> {
    const campaign = this.mesaCampaign;
    const query = campaign ? `?project_id=${campaign.id}` : '?all=true';
    const list = await this.run(() => api.listMonsters(query));
    if (list) this.bestiary = list;
  }

  /** Catálogo de classes do PHB 2024 (global, sem campanha). */
  async loadClasses(): Promise<void> {
    const list = await this.run(() => api.listClasses());
    if (list) this.classes = list;
  }

  /**
   * Abre o card completo da classe, com a tabela e as subclasses. Com
   * `subclassName`, o card abre com aquela subclasse expandida; com
   * `featureName`, rola até a característica e a destaca (é o caminho da ficha
   * para "abrir no card").
   */
  async openClass(id: string, subclassName?: string, featureName?: string): Promise<void> {
    this.classFocusSubclass = subclassName?.trim() ? subclassName.trim() : null;
    this.classFocusFeature = featureName?.trim() ? featureName.trim() : null;
    const found = this.classes.find((item) => item.id === id);
    if (found) this.classInView = found;
    const fresh = await this.run(() => api.getClass(id));
    if (fresh) this.classInView = fresh;
  }

  closeClass(): void {
    this.classInView = null;
    this.classFocusSubclass = null;
    this.classFocusFeature = null;
  }

  /** Notas do mestre sobre a classe (como rodar, casa com a campanha). */
  async saveClassNotes(id: string, notes: string): Promise<void> {
    const updated = await this.run(() => api.updateClass(id, { notes }));
    if (!updated) return;
    this.classInView = updated;
    this.classes = this.classes.map((item) => (item.id === updated.id ? updated : item));
  }

  /** Catálogo de espécies do PHB 2024 (global, sem campanha). */
  async loadSpecies(): Promise<void> {
    const list = await this.run(() => api.listSpecies());
    if (list) this.species = list;
  }

  /** Abre o card completo da espécie. */
  async openSpecies(id: string): Promise<void> {
    const found = this.species.find((item) => item.id === id);
    if (found) this.speciesInView = found;
    const fresh = await this.run(() => api.getSpecies(id));
    if (fresh) this.speciesInView = fresh;
  }

  closeSpecies(): void {
    this.speciesInView = null;
  }

  /** Notas do mestre sobre a espécie. */
  async saveSpeciesNotes(id: string, notes: string): Promise<void> {
    const updated = await this.run(() => api.updateSpecies(id, { notes }));
    if (!updated) return;
    this.speciesInView = updated;
    this.species = this.species.map((item) => (item.id === updated.id ? updated : item));
  }

  /** Catálogo de antecedentes do PHB 2024 (global, sem campanha). */
  async loadBackgrounds(): Promise<void> {
    const list = await this.run(() => api.listBackgrounds());
    if (list) this.backgrounds = list;
  }

  /** Abre o card completo do antecedente. */
  async openBackground(id: string): Promise<void> {
    const found = this.backgrounds.find((item) => item.id === id);
    if (found) this.backgroundInView = found;
    const fresh = await this.run(() => api.getBackground(id));
    if (fresh) this.backgroundInView = fresh;
  }

  closeBackground(): void {
    this.backgroundInView = null;
  }

  /** Notas do mestre sobre o antecedente. */
  async saveBackgroundNotes(id: string, notes: string): Promise<void> {
    const updated = await this.run(() => api.updateBackground(id, { notes }));
    if (!updated) return;
    this.backgroundInView = updated;
    this.backgrounds = this.backgrounds.map((item) => (item.id === updated.id ? updated : item));
  }

  /** Catálogo de talentos do PHB 2024 (global, sem campanha). */
  async loadFeats(): Promise<void> {
    const list = await this.run(() => api.listFeats());
    if (list) this.feats = list;
  }

  /** Abre o card completo do talento. */
  async openFeat(id: string): Promise<void> {
    const found = this.feats.find((item) => item.id === id);
    if (found) this.featInView = found;
    const fresh = await this.run(() => api.getFeat(id));
    if (fresh) this.featInView = fresh;
  }

  closeFeat(): void {
    this.featInView = null;
  }

  /** Notas do mestre sobre o talento. */
  async saveFeatNotes(id: string, notes: string): Promise<void> {
    const updated = await this.run(() => api.updateFeat(id, { notes }));
    if (!updated) return;
    this.featInView = updated;
    this.feats = this.feats.map((item) => (item.id === updated.id ? updated : item));
  }

  /** Catálogo de itens (equipamento do PHB e item mágico do DMG). */
  async loadItems(): Promise<void> {
    const list = await this.run(() => api.listItems());
    if (!list) return;
    this.items = list;
    this.itemsLoaded = true;
  }

  /** Abre a ficha completa do item, com o texto do livro. */
  async openItem(id: string): Promise<void> {
    const summary = this.items.find((item) => item.id === id);
    if (summary) {
      // A ficha completa chega em seguida; o card abre sem esperar a rede.
      this.itemInView = { ...summary, body: '', notes: '', translation: {} };
    }
    const fresh = await this.run(() => api.getItem(id));
    if (fresh) this.itemInView = fresh;
  }

  closeItem(): void {
    this.itemInView = null;
  }

  /** Notas do mestre sobre o item ("quem carrega", "onde foi achado"). */
  async saveItemNotes(id: string, notes: string): Promise<void> {
    const updated = await this.run(() => api.updateItem(id, { notes }));
    if (updated) this.itemInView = updated;
  }

  /** Total cacheado no card: soma das quantidades dos monstros do encontro. */
  private setMonsterTotal(taskId: string): void {
    const total = this.encounterMonsters
      .filter((monster) => monster.task_id === taskId)
      .reduce((sum, monster) => sum + monster.quantity, 0);
    this.tasks = this.tasks.map((task) =>
      task.id === taskId ? { ...task, monster_count: total } : task,
    );
  }

  /** Adiciona um monstro do bestiário ao encontro (soma se já estiver lá). */
  async addEncounterMonster(taskId: string, monsterId: string): Promise<void> {
    const created = await this.run(() => api.addEncounterMonster(taskId, monsterId));
    if (!created) return;
    this.encounterMonsters = [
      ...this.encounterMonsters.filter((monster) => monster.id !== created.id),
      created,
    ];
    this.setMonsterTotal(taskId);
  }

  async updateEncounterMonsterQuantity(id: string, quantity: number): Promise<void> {
    if (quantity < 1) return;
    const updated = await this.run(() => api.updateEncounterMonster(id, quantity));
    if (!updated) return;
    this.encounterMonsters = this.encounterMonsters.map((monster) =>
      monster.id === id ? updated : monster,
    );
    this.setMonsterTotal(updated.task_id);
  }

  async removeEncounterMonster(id: string): Promise<void> {
    const current = this.encounterMonsters.find((monster) => monster.id === id);
    const done = await this.run(async () => {
      await api.deleteEncounterMonster(id);
      return true;
    });
    if (!done || !current) return;
    this.encounterMonsters = this.encounterMonsters.filter((monster) => monster.id !== id);
    this.setMonsterTotal(current.task_id);
  }

  // --- Combate (encontro ativo) ---------------------------------------------

  /** Combate ativo (`null` = nenhum em andamento). Uma luta por vez, sem campanha. */
  get activeCombat(): Combat | null {
    return this.combats.find((combat) => combat.status === 'active') ?? null;
  }

  /**
   * Combatentes na ordem da iniciativa: maior primeiro, empate pelo bônus de
   * Destreza (a regra do livro) e, no resto, pelo nome.
   */
  get combatantsByInitiative(): Combatant[] {
    return [...this.combatants].sort(
      (a, b) =>
        b.initiative - a.initiative ||
        b.initiative_bonus - a.initiative_bonus ||
        a.name.localeCompare(b.name, 'pt-BR'),
    );
  }

  /** Quem ainda está em pé, na ordem de turno. */
  get combatantsStanding(): Combatant[] {
    return this.combatantsByInitiative.filter((combatant) => !combatant.defeated);
  }

  /** Quantos seguem em pé (cabeçalho do painel). */
  get combatStanding(): { standing: number; total: number } {
    return {
      standing: this.combatants.filter((combatant) => !combatant.defeated).length,
      total: this.combatants.length,
    };
  }

  /** Combatentes de um combate já carregado (o ativo ou um do histórico). */
  combatantsOf(combatId: string): Combatant[] {
    if (this.activeCombat?.id === combatId) return this.combatants;
    return this.combatDetails[combatId] ?? [];
  }

  /** Combates encerrados de uma sessão, do mais antigo ao mais recente. */
  combatsOfSession(entryId: string): Combat[] {
    return this.combats
      .filter((combat) => combat.session_id === entryId && combat.status === 'finished')
      .sort((a, b) => a.started_at.localeCompare(b.started_at));
  }

  /** PCs que entraram no combate (quem divide o XP e recebe o loot). */
  pcsOf(combatId: string): Combatant[] {
    return this.combatantsOf(combatId)
      .filter((combatant) => combatant.kind === 'pc' && !!combatant.character_id)
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }

  /** XP por personagem: o total dividido pelo número de PCs do combate. */
  xpPerPc(combatId: string): number {
    const pcs = this.pcsOf(combatId).length;
    if (pcs === 0) return 0;
    return Math.floor(this.xpOfCombat(combatId) / pcs);
  }

  /**
   * Entrega o loot do encontro a um PC: os itens viram equipamento da ficha e
   * o ouro cai nas moedas dela. Devolve o que foi entregue para a mesa
   * confirmar; o loot do encontro não muda (item é entidade, não "pego").
   */
  async giveCombatLoot(combatId: string, characterId: string): Promise<LootTransfer | undefined> {
    const transfer = await this.run(() => api.giveCombatLoot(combatId, characterId));
    if (!transfer) return undefined;
    await this.loadCharacters();
    return transfer;
  }

  /** XP que os derrotados do combate valem (monstros e NPCs, não fichas). */
  xpOfCombat(combatId: string): number {
    return this.combatantsOf(combatId)
      .filter((combatant) => combatant.defeated && combatant.kind !== 'pc')
      .reduce((sum, combatant) => sum + combatant.xp, 0);
  }

  /**
   * Carrega os combates da Mesa. `openPanel` abre o painel quando há um combate
   * ativo (abrir a Mesa é o momento de ver a luta em andamento); a recarga de
   * fundo não reabre o que o mestre fechou.
   */
  async loadCombats(openPanel = false): Promise<void> {
    const list = await this.run(() => api.listCombats());
    if (!list) return;
    this.combats = list;
    const active = this.activeCombat;
    if (active) {
      await this.loadCombatants(active.id);
      if (openPanel) this.combatOpen = true;
    } else {
      this.combatants = [];
    }
  }

  /** Combatentes de um combate (o painel e o resumo da sessão usam os mesmos). */
  async loadCombatants(combatId: string): Promise<void> {
    const list = await this.run(() => api.listCombatants(combatId));
    if (!list) return;
    this.combatDetails = { ...this.combatDetails, [combatId]: list };
    if (this.activeCombat?.id === combatId) {
      this.combatants = list;
      void this.loadCombatMonsters(list);
    }
  }

  /**
   * Carrega o stat block dos monstros do combate: é dele que sai o resumo de
   * ataques da linha. Um request por monstro distinto, uma vez só.
   */
  private async loadCombatMonsters(units: Combatant[] = this.combatants): Promise<void> {
    const ids = [
      ...new Set(
        units
          .map((unit) => unit.monster_id)
          .filter((id): id is string => !!id && !this.combatMonsters[id]),
      ),
    ];
    if (ids.length === 0) return;
    const list = await this.run(() => Promise.all(ids.map((id) => api.getMonster(id))));
    if (!list) return;
    const next = { ...this.combatMonsters };
    for (const monster of list) next[monster.id] = monster;
    this.combatMonsters = next;
  }

  /**
   * Abre o combate a partir de um encontro. Os monstros já entram com a
   * iniciativa rolada; os PCs ficam em 0 até o mestre digitar o que cada
   * jogador rolou no dado de verdade.
   */
  async startCombat(encounterId: string | null, sessionId: string | null = null): Promise<void> {
    const combat = await this.run(() =>
      api.createCombat({ encounter_id: encounterId, session_id: sessionId }),
    );
    if (!combat) return;
    this.combats = [combat, ...this.combats.filter((item) => item.id !== combat.id)];
    this.combatOpen = true;
    await this.loadCombatants(combat.id);
    await this.rollInitiativeFor((combatant) => combatant.kind !== 'pc');
  }

  /** Abre o painel do combate ativo (sem ele o combate continua no servidor). */
  openCombatPanel(): void {
    if (this.activeCombat) this.combatOpen = true;
  }

  closeCombatPanel(): void {
    this.combatOpen = false;
  }

  /** Rola a iniciativa dos monstros e NPCs que ainda estão sem valor. */
  rollMonstersInitiative(): Promise<void> {
    return this.rollInitiativeFor(
      (combatant) => combatant.kind !== 'pc' && combatant.initiative === 0,
    );
  }

  /** Rola a iniciativa de um combatente só (o dado da linha). */
  rerollInitiative(id: string): Promise<void> {
    return this.rollInitiativeFor((combatant) => combatant.id === id);
  }

  /**
   * O dado roda aqui: o servidor só guarda o resultado. Rolar em lote evita
   * uma requisição por monstro quando o encontro tem oito goblins.
   */
  private async rollInitiativeFor(predicate: (combatant: Combatant) => boolean): Promise<void> {
    const combat = this.activeCombat;
    if (!combat) return;
    const targets = this.combatants.filter(predicate);
    if (targets.length === 0) return;
    const rolls: InitiativeRoll[] = targets.map((combatant) => ({
      combatant_id: combatant.id,
      initiative: rollInitiative(combatant.initiative_bonus),
    }));
    const list = await this.run(() => api.rollInitiative(combat.id, rolls));
    if (!list) return;
    this.combatants = list;
    this.combatDetails = { ...this.combatDetails, [combat.id]: list };
  }

  /**
   * Passa o turno para o próximo em pé. Ao dar a volta, avança a rodada; no
   * começo do turno do afetado, as condições com prazo perdem uma rodada.
   */
  async advanceTurn(): Promise<void> {
    const combat = this.activeCombat;
    if (!combat) return;
    const order = this.combatantsStanding;
    if (order.length === 0) return;

    const index = order.findIndex((combatant) => combatant.id === combat.turn_combatant_id);
    const wrapped = index === order.length - 1;
    const next = order[index === -1 ? 0 : (index + 1) % order.length];

    const updated = await this.run(() =>
      api.updateCombat(combat.id, {
        round: wrapped ? combat.round + 1 : combat.round,
        turn_combatant_id: next.id,
      }),
    );
    if (!updated) return;
    this.combats = this.combats.map((item) => (item.id === updated.id ? updated : item));

    const conditions = tickConditions(next.conditions ?? []);
    if (JSON.stringify(conditions) !== JSON.stringify(next.conditions ?? [])) {
      await this.updateCombatant(next.id, { conditions });
    }
  }

  /** Dano (ou cura) com o PV temporário absorvendo primeiro, no servidor. */
  async changeCombatantHp(id: string, amount: number, heal = false): Promise<void> {
    const before = this.combatants.find((unit) => unit.id === id) ?? null;
    const updated = await this.run(() => api.damageCombatant(id, { amount, heal }));
    if (!updated) return;
    this.replaceCombatant(updated);
    // Recuperar PV acima de 0 encerra os testes de morte do PC.
    if (updated.kind === 'pc' && updated.character_id && updated.hp_current > 0 && before && before.hp_current <= 0) {
      if (this.deathSavesOf(updated.character_id).successes || this.deathSavesOf(updated.character_id).failures) {
        await this.setDeathSaves(updated.character_id, { successes: 0, failures: 0 });
      }
    }
  }

  /** Testes de morte da ficha do PC (o combate só mostra e edita). */
  deathSavesOf(characterId: string): { successes: number; failures: number } {
    const character = this.characters.find((item) => item.id === characterId);
    return {
      successes: character?.death_saves_successes ?? 0,
      failures: character?.death_saves_failures ?? 0,
    };
  }

  /** Grava os testes de morte na ficha (0 a 3 de cada). */
  async setDeathSaves(
    characterId: string,
    saves: { successes?: number; failures?: number },
  ): Promise<void> {
    const patch: UpdateCharacter = {};
    if (saves.successes !== undefined) patch.death_saves_successes = saves.successes;
    if (saves.failures !== undefined) patch.death_saves_failures = saves.failures;
    await this.updateCharacter(characterId, patch);
  }

  async updateCombatant(id: string, patch: UpdateCombatant): Promise<void> {
    const updated = await this.run(() => api.updateCombatant(id, patch));
    if (!updated) return;
    this.replaceCombatant(updated);
  }

  /** Adiciona monstro do bestiário, ficha ou NPC avulso ao combate. */
  async addCombatant(payload: CreateCombatant): Promise<void> {
    const combat = this.activeCombat;
    if (!combat) return;
    const created = await this.run(() => api.createCombatant(combat.id, payload));
    if (!created) return;
    const ids = new Set(created.map((combatant) => combatant.id));
    this.combatants = [...this.combatants.filter((combatant) => !ids.has(combatant.id)), ...created];
    void this.loadCombatMonsters(created);
    this.combatDetails = {
      ...this.combatDetails,
      [combat.id]: [...(this.combatDetails[combat.id] ?? []), ...created],
    };
  }

  async removeCombatant(id: string): Promise<void> {
    const done = await this.run(async () => {
      await api.deleteCombatant(id);
      return true;
    });
    if (!done) return;
    const combat = this.activeCombat;
    this.combatants = this.combatants.filter((combatant) => combatant.id !== id);
    if (combat) {
      this.combatDetails = {
        ...this.combatDetails,
        [combat.id]: (this.combatDetails[combat.id] ?? []).filter(
          (combatant) => combatant.id !== id,
        ),
      };
      if (combat.turn_combatant_id === id) {
        this.combats = this.combats.map((item) =>
          item.id === combat.id ? { ...item, turn_combatant_id: null } : item,
        );
      }
    }
  }

  /** Renomeia o combate (o nome nasce do card do encontro). */
  async setCombatName(id: string, name: string): Promise<void> {
    const updated = await this.run(() => api.updateCombat(id, { name }));
    if (!updated) return;
    this.combats = this.combats.map((item) => (item.id === id ? updated : item));
  }

  /** Avança a rodada sem mexer no turno (quando o mestre pula a contagem). */
  async nextRound(): Promise<void> {
    const combat = this.activeCombat;
    if (!combat) return;
    const updated = await this.run(() =>
      api.updateCombat(combat.id, { round: combat.round + 1 }),
    );
    if (!updated) return;
    this.combats = this.combats.map((item) => (item.id === updated.id ? updated : item));
  }

  /** Apaga o combate (sem deixar histórico na sessão). */
  async discardCombat(id: string): Promise<void> {
    const done = await this.run(async () => {
      await api.deleteCombat(id);
      return true;
    });
    if (!done) return;
    this.combats = this.combats.filter((combat) => combat.id !== id);
    this.combatants = [];
    this.combatOpen = false;
  }

  /** Encerra o combate: ele vira histórico da sessão. */
  async finishCombat(): Promise<void> {
    const combat = this.activeCombat;
    if (!combat) return;
    const updated = await this.run(() =>
      api.updateCombat(combat.id, { status: 'finished', turn_combatant_id: null }),
    );
    if (!updated) return;
    this.combats = this.combats.map((item) => (item.id === updated.id ? updated : item));
    this.combatants = [];
    this.combatOpen = false;
    // Carrega o estado final para o resumo (PV de quem ficou de pé, XP).
    await this.loadCombatants(combat.id);
  }

  /** Troca um combatente na lista e no cache do histórico. */
  private replaceCombatant(combatant: Combatant): void {
    this.combatants = this.combatants.map((item) =>
      item.id === combatant.id ? combatant : item,
    );
    const cached = this.combatDetails[combatant.combat_id];
    if (cached) {
      this.combatDetails = {
        ...this.combatDetails,
        [combatant.combat_id]: cached.map((item) =>
          item.id === combatant.id ? combatant : item,
        ),
      };
    }
  }

  /** Itens de loot do encontro aberto no modal. */
  async loadLootItems(taskId: string): Promise<void> {
    const list = await this.run(() => api.listLootItems(taskId));
    if (list) this.lootItems = list;
  }

  /** Adiciona um item do catálogo ao loot (soma se já estiver lá). */
  async addLootItem(taskId: string, itemId: string, quantity = 1): Promise<void> {
    const created = await this.run(() => api.addLootItem(taskId, { item_id: itemId, quantity }));
    if (!created) return;
    this.lootItems = [
      ...this.lootItems.filter((item) => item.id !== created.id),
      created,
    ];
    this.setLootTotal(taskId);
  }

  async updateLootItemQuantity(id: string, quantity: number): Promise<void> {
    if (quantity < 1) return;
    const updated = await this.run(() => api.updateLootItem(id, { quantity }));
    if (!updated) return;
    this.lootItems = this.lootItems.map((item) => (item.id === id ? updated : item));
    this.setLootTotal(updated.task_id);
  }

  async removeLootItem(id: string): Promise<void> {
    const current = this.lootItems.find((item) => item.id === id);
    const done = await this.run(async () => {
      await api.deleteLootItem(id);
      return true;
    });
    if (!done || !current) return;
    this.lootItems = this.lootItems.filter((item) => item.id !== id);
    this.setLootTotal(current.task_id);
  }

  /** Total cacheado no card: soma das quantidades do loot. */
  private setLootTotal(taskId: string): void {
    const total = this.lootItems
      .filter((item) => item.task_id === taskId)
      .reduce((sum, item) => sum + item.quantity, 0);
    this.tasks = this.tasks.map((task) =>
      task.id === taskId ? { ...task, loot_count: total } : task,
    );
  }

  /** Vínculos de uma anotação: card, ficha, monstro, magia ou item. */
  linksOfEntry(entryId: string): JournalLink[] {
    return this.journalLinks.filter((link) => link.entry_id === entryId);
  }

  /**
   * Se o vínculo aparece no perfil ativo. Card segue a regra dos projetos;
   * ficha e catálogos da Mesa são acervo do perfil `dnd`.
   */
  isLinkVisible(link: JournalLink): boolean {
    if (link.task_id) {
      // Sem o projeto (servidor antigo) não dá para julgar: mostra. Com o
      // servidor atual, o card sempre traz o projeto no join.
      if (!link.task_project_id) return true;
      return this.visibleProjects.some((project) => project.id === link.task_project_id);
    }
    return this.profile === 'dnd';
  }

  /**
   * Se um alvo embutido (`![[card:…]]`) aparece no perfil ativo. O vínculo é a
   * fonte preferida; sem ele, o card segue a regra dos projetos e o resto só
   * existe no perfil `dnd`.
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
    return this.profile === 'dnd';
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

  async linkSessionCharacter(entryId: string, characterId: string): Promise<void> {
    await this.linkEntry(entryId, { character_id: characterId });
  }

  /**
   * Título atual de um alvo de embutido (`![[card:…]]`): o do catálogo, em
   * português quando traduzido, com o rótulo gravado no token como reserva
   * enquanto o alvo não está carregado. É a mesma regra do embutido e do resumo
   * da grade de notas.
   */
  noteTargetTitle(kind: NoteTargetKind, id: string, fallback = ''): string {
    if (kind === 'card') return this.taskById(id)?.title || fallback;
    if (kind === 'ficha') {
      return this.characters.find((candidate) => candidate.id === id)?.name || fallback;
    }
    if (kind === 'monstro') {
      const monster = this.bestiary.find((candidate) => candidate.id === id);
      return monster ? monsterName(monster) : fallback;
    }
    if (kind === 'magia') {
      const spell = this.spells.find((candidate) => candidate.id === id);
      return spell ? spellName(spell) : fallback;
    }
    if (kind === 'item') {
      const item = this.items.find((candidate) => candidate.id === id);
      return item ? itemName(item) : fallback;
    }
    if (kind === 'classe') {
      const cls = this.classes.find((candidate) => candidate.id === id);
      return cls ? className(cls) : fallback;
    }
    if (kind === 'especie') {
      const found = this.species.find((candidate) => candidate.id === id);
      return found ? speciesName(found) : fallback;
    }
    if (kind === 'antecedente') {
      const found = this.backgrounds.find((candidate) => candidate.id === id);
      return found ? backgroundName(found) : fallback;
    }
    const feat = this.feats.find((candidate) => candidate.id === id);
    return feat ? featName(feat) : fallback;
  }

  /** Remove um vínculo (a nota ou a sessão continua). */
  async unlinkEntry(linkId: string): Promise<void> {
    const done = await this.run(async () => {
      await api.deleteJournalLink(linkId);
      return true;
    });
    if (!done) return;
    this.journalLinks = this.journalLinks.filter((l) => l.id !== linkId);
  }

  async createSession(title: string): Promise<JournalEntry | undefined> {
    const entry = await this.run(() =>
      api.createJournal({
        project_id: this.selectedCampaignId ?? undefined,
        kind: 'session',
        title: title.trim(),
      }),
    );
    if (!entry) return undefined;
    this.sessions = [...this.sessions.filter((e) => e.id !== entry.id), entry];
    return entry;
  }

  async updateSession(id: string, patch: UpdateJournalEntry): Promise<void> {
    const updated = await this.run(() => api.updateJournal(id, patch));
    if (!updated) return;
    this.sessions = this.sessions.map((e) => (e.id === id ? updated : e));
  }

  async deleteSession(id: string): Promise<void> {
    const done = await this.run(async () => {
      await api.deleteJournal(id);
      return true;
    });
    if (!done) return;
    this.sessions = this.sessions.filter((e) => e.id !== id);
  }

  /** Troca de aba na Mesa; sessões, encontros e catálogos carregam ao abrir. */
  setMesaView(view: MesaView): void {
    if (this.mesaView !== view) this.mesaActiveId = null;
    // Trocar de aba devolve a listagem: o card maximizado fecha junto.
    if (this.characterInline) this.closeCharacter();
    if (this.npcSheetInline) this.closeNpcSheet();
    this.mesaView = view;
    if (view === 'sessoes') void this.loadSessions();
    if (view === 'bestiario') void this.loadBestiary();
    if (view === 'magias') void this.loadSpells();
    if (view === 'itens') void this.loadItems();
    if (view === 'npcs') void this.loadNpcSheets();
  }

  /**
   * Foca ou alterna as abas de um grupo da Mesa (`p` = PCs/NPCs, `m` =
   * Itens/Bestiário).
   *
   * Fora do grupo ou fora da Mesa, a primeira aba do grupo é focada; dentro
   * dele a tecla avança para a próxima, com ciclo. É o que permite andar entre
   * as abas irmãs sem tirar a mão do teclado.
   */
  async focusMesaTabs(views: MesaView[]): Promise<void> {
    if (views.length === 0) return;
    const index = this.showMesa ? views.indexOf(this.mesaView) : -1;
    const next = index === -1 ? views[0] : views[(index + 1) % views.length];
    if (!this.showMesa) await this.openMesa();
    this.setMesaView(next);
  }

  async loadCharacters(): Promise<void> {
    const list = await this.run(() => api.listCharacters());
    if (list) this.characters = list;
  }

  /**
   * Fichas de NPC da Mesa (opcionalmente de uma campanha). O board de uma
   * campanha também mostra dados da ficha no card.
   */
  async loadNpcSheets(campaignId?: string): Promise<void> {
    const list = await this.run(() => api.listNpcSheets(campaignId));
    if (list) this.npcSheets = list;
  }

  /** Abre a ficha do card de NPC; a ficha nasce no primeiro campo editado. */
  openNpcSheet(taskId: string, inline = false): void {
    this.npcSheetInline = inline;
    this.editingNpcTaskId = taskId;
    void this.loadNpcSpells(taskId);
  }

  closeNpcSheet(): void {
    this.editingNpcTaskId = null;
    this.npcSheetInline = false;
    this.npcSpells = [];
  }

  /** Magias que o NPC conhece (vazio enquanto a ficha não existir). */
  async loadNpcSpells(taskId: string): Promise<void> {
    const list = await this.run(() => api.listNpcSpells(taskId));
    if (list) this.npcSpells = list;
  }

  /** Vincula uma magia do catálogo à ficha do NPC. */
  async addNpcSpell(taskId: string, spellId: string, usage = 'Prepared'): Promise<void> {
    const created = await this.run(() => api.addNpcSpell(taskId, { spell_id: spellId, usage }));
    if (!created) return;
    await this.loadNpcSpells(taskId);
    // A ficha nasce no primeiro vínculo: recarrega para o modal ter o id.
    await this.loadNpcSheets();
  }

  /** Tira a magia da ficha (o catálogo não é tocado). */
  async removeNpcSpell(taskId: string, linkId: string): Promise<void> {
    await this.run(() => api.deleteNpcSpell(linkId));
    await this.loadNpcSpells(taskId);
  }

  /** Salva a ficha de NPC (parcial) e avisa os clientes pelo WebSocket. */
  async updateNpcSheet(
    patch: UpdateNpcSheet,
    taskId: string | null = this.editingNpcTaskId,
  ): Promise<void> {
    if (!taskId) return;
    const saved = await this.run(() => api.updateNpcSheet(taskId, patch));
    if (!saved) return;
    this.npcSheets = [...this.npcSheets.filter((sheet) => sheet.task_id !== taskId), saved];
  }

  /**
   * Campanha usada como filtro nas abas da Mesa (`null` = todas). Só troca a
   * etiqueta: o acervo continua o mesmo e nada é recarregado do servidor, exceto
   * os catálogos (que têm homebrew por campanha).
   */
  selectCampaign(id: string | null): void {
    this.selectedCampaignId = id;
    this.editingCharacterId = null;
    this.editingNpcTaskId = null;
    void this.loadSpells();
    void this.loadBestiary();
  }

  /** Cria uma ficha na Mesa; a campanha do filtro entra como etiqueta. */
  async createCharacter(
    name: string,
    className = '',
    campaignId: string | null = this.selectedCampaignId,
  ): Promise<Character | undefined> {
    const character = await this.run(() =>
      api.createCharacter({
        campaign_id: campaignId,
        name,
        class: className.trim() || undefined,
      }),
    );
    if (!character) return undefined;
    this.characters = [...this.characters.filter((c) => c.id !== character.id), character];
    return character;
  }

  async updateCharacter(id: string, patch: UpdateCharacter): Promise<void> {
    const updated = await this.run(() => api.updateCharacter(id, patch));
    if (!updated) return;
    this.characters = this.characters.map((c) => (c.id === updated.id ? updated : c));
  }

  async deleteCharacter(id: string): Promise<void> {
    const done = await this.run(async () => {
      await api.deleteCharacter(id);
      return true;
    });
    if (!done) return;
    this.characters = this.characters.filter((c) => c.id !== id);
    if (this.editingCharacterId === id) this.closeCharacter();
  }

  /** Alterna arquivada/ativa; fichas arquivadas ficam no fim da lista. */
  async toggleCharacterArchived(id: string): Promise<void> {
    const character = this.characters.find((c) => c.id === id);
    if (!character) return;
    await this.updateCharacter(id, { archived: !character.archived });
  }

  /**
   * Abre a ficha. `inline` estende o card na lista da Mesa, no lugar da grade;
   * sem ele a ficha aparece na modal, como os outros pontos de acesso pedem.
   */
  async openCharacter(id: string, inline = false): Promise<void> {
    // Troca de ficha: limpa os blocos da anterior antes de buscar os novos.
    if (this.editingCharacterId !== id) this.characterEntries = [];
    this.characterInline = inline;
    this.editingCharacterId = id;
    await this.loadCharacterEntries(id);
  }

  closeCharacter(): void {
    this.editingCharacterId = null;
    this.characterInline = false;
    this.characterEntries = [];
  }

  /** Carrega os blocos repetíveis de uma ficha (padrão: a aberta). */
  async loadCharacterEntries(characterId?: string): Promise<void> {
    const id = characterId ?? this.editingCharacterId;
    if (!id) {
      this.characterEntries = [];
      return;
    }
    const list = await this.run(() => api.listCharacterEntries(id));
    if (list && id === this.editingCharacterId) this.characterEntries = list;
  }

  async createCharacterEntry(
    kind: CharacterEntry['kind'],
    name: string,
    extra: Partial<Omit<CharacterEntry, 'id' | 'character_id' | 'kind' | 'name'>> = {},
  ): Promise<CharacterEntry | undefined> {
    const characterId = this.editingCharacterId;
    const value = name.trim();
    // Magia ou item do catálogo chega sem nome: o servidor copia o do livro.
    const linked = extra.spell_id != null || extra.item_id != null || extra.feat_id != null;
    if (!characterId || (!value && !linked)) return undefined;
    const entry = await this.run(() =>
      api.createCharacterEntry(characterId, { kind, name: value, ...extra }),
    );
    if (!entry) return undefined;
    this.characterEntries = [
      ...this.characterEntries.filter((e) => e.id !== entry.id),
      entry,
    ];
    return entry;
  }

  /**
   * Reconcilia as linhas derivadas da ficha aberta (características por nível).
   *
   * O diff é calculado no cliente, que tem o catálogo; o servidor aplica tudo
   * numa transação e devolve a lista pronta.
   */
  async reconcileCharacterEntries(payload: ReconcileCharacterEntries): Promise<void> {
    const characterId = this.editingCharacterId;
    if (!characterId) return;
    const entries = await this.run(() => api.reconcileCharacterEntries(characterId, payload));
    if (entries && characterId === this.editingCharacterId) this.characterEntries = entries;
  }

  async updateCharacterEntry(id: string, patch: UpdateCharacterEntry): Promise<void> {
    const updated = await this.run(() => api.updateCharacterEntry(id, patch));
    if (!updated) return;
    this.characterEntries = this.characterEntries.map((e) => (e.id === id ? updated : e));
  }

  async deleteCharacterEntry(id: string): Promise<void> {
    const done = await this.run(async () => {
      await api.deleteCharacterEntry(id);
      return true;
    });
    if (!done) return;
    this.characterEntries = this.characterEntries.filter((e) => e.id !== id);
  }

  /**
   * Soma equipamento do catálogo na ficha aberta.
   *
   * O chip é do item, não da unidade: item já na ficha soma na quantidade em
   * vez de abrir outra linha. É o mesmo caminho do campo da ficha e da escolha
   * A/B do equipamento inicial do livro.
   */
  async addEquipmentItem(itemId: string, quantity = 1): Promise<void> {
    const amount = Math.max(1, Math.trunc(quantity));
    const existing = this.characterEntries.find(
      (entry) => entry.kind === 'equipment' && entry.item_id === itemId,
    );
    if (existing) {
      await this.updateCharacterEntry(existing.id, {
        quantity: (existing.quantity ?? 1) + amount,
      });
      return;
    }
    await this.createCharacterEntry('equipment', '', { item_id: itemId, quantity: amount });
  }

  // --- Aba Plantas (linha do tempo) ------------------------------------------

  /** Abre o módulo Plantas: lista + timeline da planta selecionada. */
  async openPlantas(): Promise<void> {
    if (!this.personalModules) return;
    this.showPlantas = true;
    this.showGlobalCalendar = false;
    this.showJournal = false;
    this.showCanvas = false;
    this.showMesa = false;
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
   * Plantas na ordem da lista: ativas primeiro, e dentro das ativas as que
   * têm cultivo vêm no começo (destacadas); arquivadas no fim.
   */
  get activePlantas(): Planta[] {
    return [...this.plantas].sort(
      (a, b) =>
        Number(a.archived) - Number(b.archived) ||
        Number(b.has_cultivo) - Number(a.has_cultivo) ||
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

  /**
   * No RPG as Notas não têm dia: só notas gerais, sem anotação diária.
   */
  get journalNotesOnly(): boolean {
    return this.profile === 'dnd';
  }

  /** Prepara a aba "Notas": mostra, seleciona o container e ajusta o dia. */
  private activateJournal(date?: string): boolean {
    this.showJournal = true;
    this.showGlobalCalendar = false;
    this.showCanvas = false;
    this.showPlantas = false;
    this.showMesa = false;
    // Toda entrada nas Notas começa na grade: quem abre uma nota a define depois.
    this.journalOpenNoteId = null;
    // Os vínculos são o índice dos embutidos e dos encontros das sessões:
    // recarregam ao abrir as Notas.
    void this.loadJournalLinks();
    // Os embutidos `![[card:…]]` do texto precisam do card e do catálogo para
    // mostrar título e metadados; o perfil ativo filtra o que aparece.
    void this.loadNoteTargets();
    // No RPG não existe anotação diária: as Notas abrem nas notas gerais.
    if (this.journalNotesOnly) this.journalMode = 'notes';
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

  /**
   * Atalho `f`: no RPG sempre leva à grade de notas (a nota se abre no card);
   * nos outros perfis alterna entre a nota aberta e a grade.
   */
  toggleNotes(): void {
    if (this.journalNotesOnly) {
      // Com uma nota aberta em tela cheia, `f` volta para a grade.
      if (this.showJournal && this.journalOpenNoteId) {
        this.closeNote();
        return;
      }
      void this.openNotes();
      return;
    }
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
    // No RPG só existem notas gerais: o modo Dia não se aplica.
    if (mode === 'day' && this.journalNotesOnly) return;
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

  /**
   * Vai para o board de um projeto comum (sai de Agenda/Notas). Se o projeto
   * selecionado for o container "Notas", escolhe o primeiro projeto comum.
   *
   * No perfil dnd a Mesa não tem board (as seções dela ficam nas abas da Mesa):
   * aqui a tecla leva à primeira campanha e, repetida já sobre o board de uma
   * campanha, cicla entre as campanhas.
   */
  goToBoard(): void {
    // Já no board de uma campanha: `b` passa para a próxima em vez de ficar.
    const cycling =
      this.profile === 'dnd' &&
      !this.showGlobalCalendar &&
      !this.showJournal &&
      !this.showCanvas &&
      !this.showPlantas &&
      !this.showMesa &&
      this.view === 'board';
    this.showGlobalCalendar = false;
    this.showJournal = false;
    this.showCanvas = false;
    this.showPlantas = false;
    this.showMesa = false;
    this.view = 'board';
    if (this.profile === 'dnd') {
      const campaigns = this.campaigns;
      if (campaigns.length === 0) return;
      const current = campaigns.findIndex((p) => p.id === this.selectedProjectId);
      const target =
        cycling && current !== -1
          ? campaigns[(current + 1) % campaigns.length]
          : campaigns[0];
      if (target.id !== this.selectedProjectId) void this.selectProject(target.id);
      return;
    }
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
    this.sessions = this.sessions.map((e) => (e.id === id ? updated : e));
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
   * Carrega o que o `@` das notas busca: todos os cards, as fichas e os
   * catálogos da Mesa (bestiário, magias, itens e o acervo do PHB 2024). Os
   * cards são relidos a cada abertura do menu porque mudam o tempo todo; os
   * catálogos ficam em cache.
   */
  async loadNoteTargets(): Promise<void> {
    const jobs: Promise<void>[] = [this.loadNoteTasks()];
    // Ficha e catálogos são acervo do perfil `dnd`: fora dele o `@` só lista os
    // cards do perfil ativo.
    if (this.profile === 'dnd') {
      if (this.characters.length === 0) jobs.push(this.loadCharacters());
      if (this.bestiary.length === 0) jobs.push(this.loadBestiary());
      if (this.spells.length === 0) jobs.push(this.loadSpells());
      if (!this.itemsLoaded) jobs.push(this.loadItems());
      if (this.classes.length === 0) jobs.push(this.loadClasses());
      if (this.species.length === 0) jobs.push(this.loadSpecies());
      if (this.backgrounds.length === 0) jobs.push(this.loadBackgrounds());
      if (this.feats.length === 0) jobs.push(this.loadFeats());
    }
    await Promise.all(jobs);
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
    this.showMesa = false;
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
    const profile = this.profile === 'shared' ? 'me' : this.profile;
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

  /**
   * Atalho `n`: na Mesa pede o composer da aba em exibição; fora dela vai para
   * o Board e pede o composer de nova tarefa.
   */
  requestNewTask(): void {
    if (this.showMesa) {
      this.pendingMesaComposer = true;
      return;
    }
    this.setView('board');
    // Sem Inbox no acervo da campanha: o card novo vai para a primeira seção.
    this.pendingNewSectionId =
      this.profile === 'dnd' && this.selectedProjectId
        ? (this.sectionsFor(this.selectedProjectId)[0]?.id ?? null)
        : null;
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
    // Os cards de campanha mostram dados da ficha de NPC (local, combatente).
    if (this.profile === 'dnd') void this.loadNpcSheets();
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

    // Combate: recarregar o board inteiro a cada ponto de dano seria pesado —
    // o evento só atualiza o combate e as fichas.
    if (event.entity === 'combat') {
      this.scheduleCombatRefresh();
      return;
    }
    if (event.entity === 'character' && this.combatOpen) {
      void this.loadCharacters();
      return;
    }
    // Catálogos globais: recarrega só eles, não o board.
    if (event.entity === 'dnd_class') {
      void this.loadClasses();
      if (this.classInView?.id === event.id) void this.openClass(event.id);
      return;
    }
    if (event.entity === 'dnd_species') {
      void this.loadSpecies();
      if (this.speciesInView?.id === event.id) void this.openSpecies(event.id);
      return;
    }
    if (event.entity === 'dnd_background') {
      void this.loadBackgrounds();
      if (this.backgroundInView?.id === event.id) void this.openBackground(event.id);
      return;
    }
    if (event.entity === 'dnd_feat') {
      void this.loadFeats();
      if (this.featInView?.id === event.id) void this.openFeat(event.id);
      return;
    }
    if (event.entity === 'dnd_item') {
      if (this.itemsLoaded) void this.loadItems();
      if (this.itemInView?.id === event.id) void this.openItem(event.id);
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
      event.entity === 'character' ||
      event.entity === 'character_entry' ||
      event.entity === 'monster' ||
      event.entity === 'spell' ||
      event.entity === 'npc_sheet' ||
      event.project_id !== null
    ) {
      this.scheduleRefresh();
    }
  }

  /** Recarrega só o combate (vários pontos de dano seguidos viram uma recarga). */
  private scheduleCombatRefresh(): void {
    if (this.combatRefreshTimer !== null) return;
    this.combatRefreshTimer = setTimeout(() => {
      this.combatRefreshTimer = null;
      void this.syncCombat();
    }, 150);
  }

  /** Estado do combate vindo de outro dispositivo (mesa no tablet, etc.). */
  private async syncCombat(): Promise<void> {
    const active = this.activeCombat;
    if (!active) return;
    const [combat, list] = (await this.run(() =>
      Promise.all([api.getCombat(active.id), api.listCombatants(active.id)]),
    )) ?? [null, null];
    if (!combat || !list) return;
    this.combats = this.combats.map((item) => (item.id === combat.id ? combat : item));
    this.combatants = list;
    this.combatDetails = { ...this.combatDetails, [combat.id]: list };
    this.combatOpen = true;
    void this.loadCombatMonsters(list);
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
  private async syncFromServer(): Promise<void> {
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
    if (this.showMesa) {
      await this.loadMesaSections();
      await this.loadCampaignSections();
      await this.loadCharacters();
      await this.loadNpcSheets();
      await this.loadCombats();
      if (this.editingCharacterId && !this.characters.some((c) => c.id === this.editingCharacterId)) {
        this.closeCharacter();
      } else if (this.editingCharacterId) {
        await this.loadCharacterEntries();
      }
      if (this.mesaView === 'sessoes') await this.loadSessions();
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
    const perfil = this.hrpg ? 'dnd' : this.profile;
    const project = await this.run(() => api.createProject({ name, profile: perfil }));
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

  /**
   * Abre o card. `inline` é a listagem da Mesa: o card de NPC maximiza na
   * própria lista em vez de abrir a ficha na modal.
   */
  openTask(id: string, inline = false): void {
    // Card de NPC abre a ficha direto: ela é o editor completo do card.
    const task = this.taskById(id);
    if (task && task.project_id !== this.selectedProjectId) {
      // O modal mostra a coluna do card: carrega as seções do projeto dele.
      void this.loadSectionsFor(task.project_id);
    }
    if (task && this.isNpcCard(task)) {
      this.openNpcSheet(id, inline);
      return;
    }
    this.editingTaskId = id;
  }

  /** Abre uma tarefa de qualquer projeto (ex.: clicada no calendário global). */
  async openTaskInProject(projectId: string, taskId: string, inline = false): Promise<void> {
    if (projectId !== this.selectedProjectId) {
      await this.selectProject(projectId);
    }
    this.openTask(taskId, inline);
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
