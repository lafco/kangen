// Espelha os DTOs de `crates/shared/src/lib.rs`.

/** Perfil dono do projeto; `shared` aparece nos perfis pessoais. */
export type ProjectProfile = 'me' | 'her' | 'shared';

export interface Project {
  id: string;
  name: string;
  description: string;
  /** Cor em formato CSS (ex.: `#4f8cff`), usada na Agenda e no sidebar. */
  color: string;
  position: number;
  archived: boolean;
  /** Projeto especial que guarda os cards das anotações ("Notas"). */
  is_journal: boolean;
  /** Projeto interno da Mesa: guarda NPCs e encontros, fora do board. */
  is_mesa: boolean;
  /**
   * Perfil dono do projeto; `shared` aparece nos perfis pessoais e `dnd` é o
   * espaço de trabalho das campanhas de RPG.
   */
  profile: ProjectProfile;
  /**
   * Mostra o catálogo do livro nas colunas do board (perfil `dnd`).
   * Desligado em campanha com acervo próprio, como o Ghost of Saltmarsh.
   */
  show_catalogs: boolean;
  created_at: string;
  updated_at: string;
}

export interface Section {
  id: string;
  project_id: string;
  name: string;
  position: number;
  created_at: string;
  updated_at: string;
}

export interface Task {
  id: string;
  /** Projeto onde o card vive (na Mesa, o projeto interno). */
  project_id: string;
  /** Campanha do card: etiqueta de filtro, não vínculo ao projeto. */
  campaign_id: string | null;
  section_id: string | null;
  title: string;
  notes: string;
  completed: boolean;
  due_date: string | null;
  recurrence_freq: string | null;
  recurrence_interval: number;
  /** Card pai (vínculo pai/filho); `null` = card raiz. */
  parent_id: string | null;
  /** Planta a que o card pertence (módulo Plantas); `null` = sem vínculo. */
  plant_id: string | null;
  /** Fase do cultivo que gerou o card (`null` em cards manuais). */
  plant_fase_id: string | null;
  /** Origem do card na planta: `cultivo` (gerado pelo template) ou `cuidado` (manual). */
  plant_origin: string;
  /** Item do template de cultivo que gerou o card (`null` em cards manuais). */
  cultivo_item_id: string | null;
  /** Monstros no combate (encontros da campanha); 0 nos demais cards. */
  monster_count: number;
  /** Resumo cacheado dos monstros ("3x Goblin, 1x Ogre"); vazio nos demais cards. */
  encounter_summary: string;
  /**
   * Local onde o encontro acontece: card das colunas "Locais" ou "Regiões". A
   * região sai do pai desse card (`parent_id`).
   */
  place_id: string | null;
  /** Ouro disponível no encontro (peças de ouro); 0 nos demais cards. */
  loot_gold: number;
  /** Itens de loot no encontro (soma das quantidades). */
  loot_count: number;
  position: number;
  /** Ordem manual entre cards com o mesmo vencimento (calendário/Agenda). */
  due_position: number;
  /** Ordem manual dentro da coluna Done do board. */
  done_position: number;
  created_at: string;
  updated_at: string;
}

export interface CreateProject {
  name: string;
  description?: string;
  color?: string;
  position?: number;
  /** Perfil dono; quando omitido, o servidor usa `me`. */
  profile?: ProjectProfile;
}

export interface UpdateProject {
  name?: string;
  description?: string;
  color?: string;
  archived?: boolean;
  position?: number;
  /** Move o projeto entre os perfis (`me`/`her`) ou o compartilha (`shared`). */
  profile?: ProjectProfile;
  /** Liga/desliga o catálogo do livro nas colunas do board. */
  show_catalogs?: boolean;
}

export interface CreateSection {
  name: string;
  position?: number;
}

export interface UpdateSection {
  name?: string;
  position?: number;
}

export interface CreateTask {
  title: string;
  notes?: string;
  /** Campanha do card (etiqueta de filtro). */
  campaign_id?: string | null;
  section_id?: string | null;
  due_date?: string | null;
  recurrence_freq?: string | null;
  recurrence_interval?: number;
  /** Cria o card já como filho deste card. */
  parent_id?: string | null;
  /** Planta a que o card pertence (módulo Plantas). */
  plant_id?: string | null;
  position?: number;
  /** Ordem no dia do calendário; quando omitida, vai para o fim do dia. */
  due_position?: number;
  /** Monstros no combate (encontros da campanha). */
  monster_count?: number;
  /** Local onde o encontro acontece (card das colunas "Locais" ou "Regiões"). */
  place_id?: string | null;
  /** Ouro disponível no encontro (peças de ouro). */
  loot_gold?: number;
}

/** Campos ausentes são mantidos; `null` limpa um campo nulável. */
export interface UpdateTask {
  title?: string;
  notes?: string;
  completed?: boolean;
  position?: number;
  /** Nova ordem dentro do dia do calendário. */
  due_position?: number;
  /** Nova ordem dentro da coluna Done. */
  done_position?: number;
  /** Monstros no combate (encontros da campanha). */
  monster_count?: number;
  /** Campanha do card; `null` tira a etiqueta. */
  campaign_id?: string | null;
  /** Local do encontro; `null` remove o vínculo. */
  place_id?: string | null;
  /** Ouro disponível no encontro (peças de ouro). */
  loot_gold?: number;
  due_date?: string | null;
  recurrence_freq?: string | null;
  recurrence_interval?: number;
  /** Card pai; `null` remove o vínculo (torna raiz). */
  parent_id?: string | null;
  /** Planta do card; `null` remove o vínculo. */
  plant_id?: string | null;
  /**
   * Move a tarefa para outro projeto: vai para a coluna do destino com o
   * mesmo nome da coluna atual (Encontros -> Encontros); sem equivalente, cai
   * na Inbox. Planta e local do card são perdidos (são do projeto de origem).
   */
  project_id?: string;
  section_id?: string | null;
}

export type Entity =
  | 'project'
  | 'section'
  | 'task'
  | 'category'
  | 'comment'
  | 'checklist_item'
  | 'journal'
  | 'canvas'
  | 'canvas_node'
  | 'canvas_edge'
  | 'canvas_stroke'
  | 'planta'
  | 'planta_fase'
  | 'planta_cultivo'
  | 'character'
  | 'character_entry'
  | 'monster'
  | 'spell'
  | 'npc_sheet'
  | 'dnd_class'
  | 'dnd_species'
  | 'dnd_background'
  | 'dnd_feat'
  | 'dnd_item'
  | 'combat';
export type Action = 'created' | 'updated' | 'deleted';

/** Evento enviado pelo servidor via WebSocket. */
export interface ChangeEvent {
  entity: Entity;
  action: Action;
  project_id: string | null;
  id: string;
}

// --- Categorias -------------------------------------------------------------

/** Categoria de um projeto, aplicável aos cards dele. */
export interface Category {
  id: string;
  project_id: string;
  name: string;
  /** Cor em formato CSS (ex.: `#4f8cff`). */
  color: string;
  created_at: string;
  updated_at: string;
}

export interface CreateCategory {
  name: string;
  color?: string;
}

export interface UpdateCategory {
  name?: string;
  color?: string;
}

/** Associação card <-> categoria. */
export interface TaskCategory {
  task_id: string;
  category_id: string;
}

// --- Fase 4 -----------------------------------------------------------------

export interface Comment {
  id: string;
  task_id: string;
  body: string;
  created_at: string;
  updated_at: string;
}

export interface ChecklistItem {
  id: string;
  task_id: string;
  content: string;
  done: boolean;
  position: number;
  created_at: string;
  updated_at: string;
}

export interface UpdateChecklistItem {
  content?: string;
  done?: boolean;
  position?: number;
}

export type JournalKind = 'session' | 'note';

export interface JournalEntry {
  id: string;
  /** Data da anotação diária e da sessão; `null` nas notas. */
  entry_date: string | null;
  /** Campanha da sessão/nota; `null` na anotação diária, na nota solta e na
   * sessão sem etiqueta. */
  project_id: string | null;
  /** Título da sessão/nota (vazio na anotação diária). */
  title: string;
  kind: JournalKind;
  /** Sessão arquivada: fora da lista, só aparece com o filtro de arquivadas. */
  archived: boolean;
  position: number;
  content: string;
  /** Pontos de retorno marcados no texto, em ordem de leitura. */
  bookmarks: JournalBookmark[];
  created_at: string;
  updated_at: string;
}

/** Ponto de retorno da nota: posição em caracteres no texto. */
export interface JournalBookmark {
  pos: number;
}

/** Vínculo de uma sessão com um card, uma ficha ou um alvo do catálogo. */
export interface JournalLink {
  id: string;
  entry_id: string;
  task_id: string | null;
  /** Título do card vinculado. */
  task_title: string | null;
  /** Projeto do card vinculado; `null` nos demais alvos. */
  task_project_id: string | null;
  character_id: string | null;
  /** Nome da ficha vinculada. */
  character_name: string | null;
  monster_id: string | null;
  /** Nome do monstro do bestiário. */
  monster_name: string | null;
  spell_id: string | null;
  /** Nome da magia. */
  spell_name: string | null;
  item_id: string | null;
  /** Nome do item do catálogo. */
  item_name: string | null;
  class_id: string | null;
  /** Nome da classe do PHB 2024 (o do livro, em inglês). */
  class_name: string | null;
  species_id: string | null;
  /** Nome da espécie do PHB 2024. */
  species_name: string | null;
  background_id: string | null;
  /** Nome do antecedente do PHB 2024. */
  background_name: string | null;
  feat_id: string | null;
  /** Nome do talento do PHB 2024. */
  feat_name: string | null;
  created_at: string;
}

/**
 * Informe um alvo — card, ficha, monstro, magia, item, classe, espécie,
 * antecedente ou talento —, nunca mais de um.
 */
export interface CreateJournalLink {
  task_id?: string;
  character_id?: string;
  monster_id?: string;
  spell_id?: string;
  item_id?: string;
  class_id?: string;
  species_id?: string;
  background_id?: string;
  feat_id?: string;
}

export interface CreateJournalEntry {
  /** Data da anotação diária ou da sessão. */
  entry_date?: string;
  /** Quando presente, a nota pertence à campanha. */
  project_id?: string;
  title?: string;
  /**
   * `session` (padrão na campanha) ou `note`. `note` sem campanha e sem data
   * cria a nota solta, que só existe com o tipo explícito.
   */
  kind?: JournalKind;
  content?: string;
  position?: number;
}

export interface UpdateJournalEntry {
  title?: string;
  content?: string;
  position?: number;
  /** Data da sessão; `null` deixa a sessão sem data (a planejar). */
  entry_date?: string | null;
  kind?: JournalKind;
  /** Arquiva/desarquiva a sessão. */
  archived?: boolean;
  /** Campanha da sessão; `null` deixa a sessão sem campanha. */
  project_id?: string | null;
  /** Substitui os bookmarks da nota pela lista enviada. */
  bookmarks?: JournalBookmark[];
}

// --- Canvas (mapa mental) ---------------------------------------------------

/** Um quadro livre onde se dispõem cards e notas. */
export interface Canvas {
  id: string;
  name: string;
  /** Perfil dono do mapa. */
  profile: ProjectProfile;
  /** Campanha do mapa (perfil dnd); `null` = mapa solto no perfil. */
  project_id: string | null;
  position: number;
  /** Cadeado do layout: mover, redimensionar, ordem, conexões e traços ficam
   *  bloqueados; leitura e edição de conteúdo continuam. */
  locked: boolean;
  created_at: string;
  updated_at: string;
}

/** Tipo de nó do canvas: card (tarefa), nota (texto livre) ou imagem. */
export type CanvasNodeKind = 'card' | 'note' | 'image';

/** Um nó posicionado no canvas. */
export interface CanvasNode {
  id: string;
  canvas_id: string;
  kind: CanvasNodeKind;
  /** Tarefa referenciada (apenas para `kind = 'card'`). */
  task_id: string | null;
  /** Texto da nota (apenas para `kind = 'note'`). */
  text: string;
  color: string;
  /** Arquivo enviado (`/media/...`), apenas em imagens. */
  image_url: string;
  /** Tamanho no mundo, apenas em imagens (0 nos outros tipos). */
  width: number;
  height: number;
  /** Ordem de sobreposição no mapa; menor fica atrás. */
  z: number;
  x: number;
  y: number;
  created_at: string;
  updated_at: string;
}

/** Uma conexão dirigida entre dois nós. */
export interface CanvasEdge {
  id: string;
  canvas_id: string;
  from_node_id: string;
  to_node_id: string;
  label: string;
  created_at: string;
  updated_at: string;
}

/** Um traço livre desenhado com o lápis (`points` achatado: x0, y0, x1, y1, …). */
export interface CanvasStroke {
  id: string;
  canvas_id: string;
  points: number[];
  color: string;
  width: number;
  created_at: string;
  updated_at: string;
}

/** Nós, conexões e traços de um canvas. */
export interface CanvasGraph {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  strokes: CanvasStroke[];
}

export interface CreateCanvas {
  name: string;
  profile?: ProjectProfile;
  /** Campanha do mapa (perfil dnd). */
  project_id?: string;
  position?: number;
}

export interface UpdateCanvas {
  name?: string;
  position?: number;
  /** Campanha do mapa; `null` desliga o vínculo. */
  project_id?: string | null;
  /** Trava/destrava o layout do mapa. */
  locked?: boolean;
}

export interface CreateCanvasNode {
  kind: CanvasNodeKind;
  task_id?: string | null;
  text?: string;
  color?: string;
  image_url?: string;
  width?: number;
  height?: number;
  z?: number;
  x?: number;
  y?: number;
}

/** Campos ausentes são mantidos. */
export interface UpdateCanvasNode {
  x?: number;
  y?: number;
  text?: string;
  color?: string;
  width?: number;
  height?: number;
  z?: number;
}

export interface CreateCanvasEdge {
  from_node_id: string;
  to_node_id: string;
  label?: string;
}

export interface UpdateCanvasEdge {
  label?: string;
}

export interface CreateCanvasStroke {
  /** Coordenadas achatadas `[x0, y0, x1, y1, …]`. */
  points: number[];
  color?: string;
  width?: number;
}

// --- Plantas ----------------------------------------------------------------

/** Uma planta: agrupa cards numa linha do tempo por dia. */
export interface Planta {
  id: string;
  name: string;
  /** Data de início informativa (rótulo "Dia +N" na timeline). */
  start_date: string | null;
  /** Fase atual do cultivo; fases anteriores não geram mais cards futuros. */
  current_fase_id: string | null;
  /** `true` quando a planta tem itens no template de cultivo. */
  has_cultivo: boolean;
  archived: boolean;
  position: number;
  created_at: string;
  updated_at: string;
}

export interface CreatePlanta {
  name: string;
  start_date?: string | null;
  position?: number;
}

/** Campos ausentes são mantidos; `start_date: null` limpa a data de início. */
export interface UpdatePlanta {
  name?: string;
  start_date?: string | null;
  /** Fase atual do cultivo; `null` limpa. */
  current_fase_id?: string | null;
  archived?: boolean;
  position?: number;
}

// --- Cultivo (fases e template de geração de cards) -------------------------

/** Fase de um cultivo (ex.: plantar, germinar, florescer, colher). */
export interface PlantaFase {
  id: string;
  planta_id: string;
  name: string;
  position: number;
  created_at: string;
  updated_at: string;
}

export interface CreatePlantaFase {
  name: string;
  position?: number;
}

export interface UpdatePlantaFase {
  name?: string;
  position?: number;
}

/** Item do template de cultivo: um card gerado `offset_days` dias após o
 * início, repetido `recurrence_count` vezes no total, a cada
 * `recurrence_interval` dias. */
export interface PlantaCultivo {
  id: string;
  planta_id: string;
  fase_id: string;
  title: string;
  notes: string;
  offset_days: number;
  /** Dias entre repetições. */
  recurrence_interval: number;
  /** Quantidade total de cards (1 = ocorrência única). */
  recurrence_count: number;
  position: number;
  created_at: string;
  updated_at: string;
}

export interface CreatePlantaCultivo {
  fase_id: string;
  title: string;
  notes?: string;
  offset_days?: number;
  recurrence_interval?: number;
  recurrence_count?: number;
  position?: number;
}

/** Campos ausentes são mantidos. */
export interface UpdatePlantaCultivo {
  fase_id?: string;
  title?: string;
  notes?: string;
  offset_days?: number;
  recurrence_interval?: number;
  recurrence_count?: number;
  position?: number;
}

