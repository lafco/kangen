import type {
  Canvas,
  CanvasEdge,
  CanvasGraph,
  CanvasNode,
  CanvasStroke,
  Category,
  Character,
  CharacterEntry,
  ChecklistItem,
  CreateCanvas,
  CreateCanvasEdge,
  CreateCanvasNode,
  CreateCanvasStroke,
  CreateCategory,
  CreateCharacter,
  CreateCharacterEntry,
  ReconcileCharacterEntries,
  CreateJournalEntry,
  CreateJournalLink,
  CreatePlanta,
  CreatePlantaCultivo,
  CreatePlantaFase,
  CreateProject,
  CreateSection,
  CreateTask,
  ApplyDamage,
  Combat,
  Combatant,
  CreateCombat,
  CreateCombatant,
  DndClass,
  DndSpecies,
  DndBackground,
  DndFeat,
  DndItem,
  DndItemSummary,
  AddLootItem,
  EncounterMonster,
  InitiativeRoll,
  LootItem,
  LootTransfer,
  JournalEntry,
  JournalLink,
  Monster,
  MonsterSpell,
  MonsterSummary,
  NpcSheet,
  NpcSpell,
  Spell,
  SpellSummary,
  Planta,
  PlantaCultivo,
  PlantaFase,
  Project,
  Section,
  Task,
  TaskCategory,
  UpdateCanvas,
  UpdateCanvasEdge,
  UpdateCharacter,
  UpdateCharacterEntry,
  UpdateCombat,
  UpdateCombatant,
  UpdateCanvasNode,
  UpdateCategory,
  UpdateChecklistItem,
  UpdateDndClass,
  UpdateDndSpecies,
  UpdateDndBackground,
  UpdateDndFeat,
  UpdateDndItem,
  UpdateJournalEntry,
  UpdateNpcSheet,
  UpdateLootItem,
  UpdatePlanta,
  UpdatePlantaCultivo,
  UpdatePlantaFase,
  UpdateProject,
  UpdateSection,
  UpdateTask,
} from './types';

const BASE = import.meta.env.VITE_API_BASE ?? '/api/v1';
const TOKEN = import.meta.env.VITE_APP_TOKEN;

/**
 * Tempo máximo de espera por resposta da API. Sem isso, uma conexão que
 * "engasga" (ex.: túnel do Tailscale caindo no meio do request) deixa o
 * app preso em "Carregando…" para sempre — o fetch nunca resolve nem
 * rejeita. Com o abort, vira um erro visível e o usuário pode tentar de novo.
 */
const REQUEST_TIMEOUT_MS = 15_000;

function headers(): Record<string, string> {
  const h: Record<string, string> = { 'content-type': 'application/json' };
  if (TOKEN) h['authorization'] = `Bearer ${TOKEN}`;
  return h;
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: headers(),
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Tempo esgotado ao falar com o servidor — tente de novo.');
    }
    throw err;
  }
  clearTimeout(timer);

  // `DELETE` é idempotente: apagar algo que já não existe não é erro.
  // (evita ruído de 404, ex.: apagar o mesmo item várias vezes em sequência)
  if (res.status === 404 && method === 'DELETE') return undefined as T;

  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`;
    try {
      const data = await res.json();
      if (data && typeof data.error === 'string') message = data.error;
    } catch {
      // corpo não-JSON: mantém a mensagem padrão
    }
    throw new Error(message);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/**
 * Envia uma imagem para o servidor e devolve o caminho servido em `/media`.
 * Upload usa multipart, então não passa pelo `request` (que serializa JSON).
 */
async function uploadImage(file: File): Promise<{ url: string }> {
  const form = new FormData();
  form.append('file', file, file.name);
  const h: Record<string, string> = {};
  if (TOKEN) h['authorization'] = `Bearer ${TOKEN}`;

  const res = await fetch(`${BASE}/uploads`, { method: 'POST', headers: h, body: form });
  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`;
    try {
      const data = await res.json();
      if (data && typeof data.error === 'string') message = data.error;
    } catch {
      // corpo não-JSON: mantém a mensagem padrão
    }
    throw new Error(message);
  }
  return (await res.json()) as { url: string };
}

export const api = {
  /** Modo em que o servidor roda: `full` (planejador + RPG) ou `hrpg` (só RPG). */
  getConfig: () => request<{ mode: 'full' | 'hrpg' }>('GET', '/config'),
  listProjects: () => request<Project[]>('GET', '/projects'),
  createProject: (body: CreateProject) => request<Project>('POST', '/projects', body),
  updateProject: (id: string, body: UpdateProject) =>
    request<Project>('PATCH', `/projects/${id}`, body),
  deleteProject: (id: string) => request<void>('DELETE', `/projects/${id}`),

  listSections: (projectId: string) => request<Section[]>('GET', `/projects/${projectId}/sections`),
  createSection: (projectId: string, body: CreateSection) =>
    request<Section>('POST', `/projects/${projectId}/sections`, body),
  updateSection: (id: string, body: UpdateSection) =>
    request<Section>('PATCH', `/sections/${id}`, body),
  deleteSection: (id: string) => request<void>('DELETE', `/sections/${id}`),

  listTasks: (projectId: string, query = '') =>
    request<Task[]>('GET', `/projects/${projectId}/tasks${query}`),
  listAllTasks: () => request<Task[]>('GET', '/tasks'),
  createTask: (projectId: string, body: CreateTask) =>
    request<Task>('POST', `/projects/${projectId}/tasks`, body),
  updateTask: (id: string, body: UpdateTask) => request<Task>('PATCH', `/tasks/${id}`, body),
  deleteTask: (id: string) => request<void>('DELETE', `/tasks/${id}`),

  // Categorias por projeto
  listCategories: () => request<Category[]>('GET', '/categories'),
  listProjectCategories: (projectId: string) =>
    request<Category[]>('GET', `/projects/${projectId}/categories`),
  createCategory: (projectId: string, body: CreateCategory) =>
    request<Category>('POST', `/projects/${projectId}/categories`, body),
  updateCategory: (id: string, body: UpdateCategory) =>
    request<Category>('PATCH', `/categories/${id}`, body),
  deleteCategory: (id: string) => request<void>('DELETE', `/categories/${id}`),
  listTaskCategories: () => request<TaskCategory[]>('GET', '/task-categories'),
  attachCategory: (taskId: string, categoryId: string) =>
    request<void>('PUT', `/tasks/${taskId}/categories/${categoryId}`),
  detachCategory: (taskId: string, categoryId: string) =>
    request<void>('DELETE', `/tasks/${taskId}/categories/${categoryId}`),

  // Fase 4: checklist
  listChecklist: (taskId: string) =>
    request<ChecklistItem[]>('GET', `/tasks/${taskId}/checklist`),
  listProjectChecklist: (projectId: string) =>
    request<ChecklistItem[]>('GET', `/projects/${projectId}/checklist-items`),
  listAllChecklist: () => request<ChecklistItem[]>('GET', '/checklist-items'),
  createChecklistItem: (taskId: string, body: { content: string }) =>
    request<ChecklistItem>('POST', `/tasks/${taskId}/checklist`, body),
  updateChecklistItem: (id: string, body: UpdateChecklistItem) =>
    request<ChecklistItem>('PATCH', `/checklist/${id}`, body),
  deleteChecklistItem: (id: string) => request<void>('DELETE', `/checklist/${id}`),

  // Notas/Diário
  listJournal: (query = '') => request<JournalEntry[]>('GET', `/journal${query}`),
  createJournal: (body: CreateJournalEntry) => request<JournalEntry>('POST', '/journal', body),
  updateJournal: (id: string, body: UpdateJournalEntry) =>
    request<JournalEntry>('PATCH', `/journal/${id}`, body),
  deleteJournal: (id: string) => request<void>('DELETE', `/journal/${id}`),
  listJournalLinks: (projectId?: string) =>
    request<JournalLink[]>(
      'GET',
      projectId ? `/journal-links?project_id=${projectId}` : '/journal-links',
    ),
  createJournalLink: (entryId: string, body: CreateJournalLink) =>
    request<JournalLink>('POST', `/journal/${entryId}/links`, body),
  deleteJournalLink: (id: string) => request<void>('DELETE', `/journal-links/${id}`),

  // Encontro de combate (monstros do bestiário no card do encontro)
  listEncounterMonsters: (taskId: string) =>
    request<EncounterMonster[]>('GET', `/tasks/${taskId}/monsters`),
  addEncounterMonster: (taskId: string, monsterId: string, quantity = 1) =>
    request<EncounterMonster>('POST', `/tasks/${taskId}/monsters`, {
      monster_id: monsterId,
      quantity,
    }),
  updateEncounterMonster: (id: string, quantity: number) =>
    request<EncounterMonster>('PATCH', `/encounter-monsters/${id}`, { quantity }),
  deleteEncounterMonster: (id: string) => request<void>('DELETE', `/encounter-monsters/${id}`),

  // Loot do encontro (itens do acervo + ouro)
  listLootItems: (taskId: string) => request<LootItem[]>('GET', `/tasks/${taskId}/loot`),
  addLootItem: (taskId: string, body: AddLootItem) =>
    request<LootItem>('POST', `/tasks/${taskId}/loot`, body),
  updateLootItem: (id: string, body: UpdateLootItem) =>
    request<LootItem>('PATCH', `/loot-items/${id}`, body),
  deleteLootItem: (id: string) => request<void>('DELETE', `/loot-items/${id}`),
  /** Entrega o loot do encontro a um PC (itens + ouro). */
  giveCombatLoot: (combatId: string, characterId: string) =>
    request<LootTransfer>('POST', `/combats/${combatId}/loot`, { character_id: characterId }),

  // Combate (encontro ativo)
  listCombats: () => request<Combat[]>('GET', '/combats'),
  getCombat: (id: string) => request<Combat>('GET', `/combats/${id}`),
  createCombat: (body: CreateCombat) => request<Combat>('POST', '/combats', body),
  updateCombat: (id: string, body: UpdateCombat) =>
    request<Combat>('PATCH', `/combats/${id}`, body),
  deleteCombat: (id: string) => request<void>('DELETE', `/combats/${id}`),
  listCombatants: (id: string) => request<Combatant[]>('GET', `/combats/${id}/combatants`),
  createCombatant: (id: string, body: CreateCombatant) =>
    request<Combatant[]>('POST', `/combats/${id}/combatants`, body),
  rollInitiative: (id: string, rolls: InitiativeRoll[]) =>
    request<Combatant[]>('POST', `/combats/${id}/initiative`, { rolls }),
  updateCombatant: (id: string, body: UpdateCombatant) =>
    request<Combatant>('PATCH', `/combatants/${id}`, body),
  deleteCombatant: (id: string) => request<void>('DELETE', `/combatants/${id}`),
  damageCombatant: (id: string, body: ApplyDamage) =>
    request<Combatant>('POST', `/combatants/${id}/damage`, body),

  // Bestiário
  listMonsters: (query = '') => request<MonsterSummary[]>('GET', `/monsters${query}`),
  getMonster: (id: string) => request<Monster>('GET', `/monsters/${id}`),
  updateMonster: (id: string, body: Record<string, unknown>) =>
    request<Monster>('PATCH', `/monsters/${id}`, body),
  duplicateMonster: (id: string, projectId: string) =>
    request<Monster>('POST', `/monsters/${id}/duplicate`, { project_id: projectId }),
  // Magias que a ficha conjura
  listMonsterSpells: (monsterId: string) =>
    request<MonsterSpell[]>('GET', `/monsters/${monsterId}/spells`),
  addMonsterSpell: (monsterId: string, body: { spell_id: string; usage?: string; slots?: number | null }) =>
    request<MonsterSpell>('POST', `/monsters/${monsterId}/spells`, body),
  updateMonsterSpell: (id: string, body: Record<string, unknown>) =>
    request<MonsterSpell>('PATCH', `/monster-spells/${id}`, body),
  deleteMonsterSpell: (id: string) => request<void>('DELETE', `/monster-spells/${id}`),

  // Magias que a ficha de NPC conhece
  listNpcSpells: (taskId: string) => request<NpcSpell[]>('GET', `/npcs/${taskId}/spells`),
  addNpcSpell: (taskId: string, body: { spell_id: string; usage?: string }) =>
    request<NpcSpell>('POST', `/npcs/${taskId}/spells`, body),
  updateNpcSpell: (id: string, body: Record<string, unknown>) =>
    request<NpcSpell>('PATCH', `/npc-spells/${id}`, body),
  deleteNpcSpell: (id: string) => request<void>('DELETE', `/npc-spells/${id}`),

  // Catálogo de magias
  listSpells: (query = '') => request<SpellSummary[]>('GET', `/spells${query}`),
  getSpell: (id: string) => request<Spell>('GET', `/spells/${id}`),
  createSpell: (body: Record<string, unknown>) => request<Spell>('POST', '/spells', body),
  updateSpell: (id: string, body: Record<string, unknown>) =>
    request<Spell>('PATCH', `/spells/${id}`, body),
  deleteSpell: (id: string) => request<void>('DELETE', `/spells/${id}`),
  duplicateSpell: (id: string, projectId: string) =>
    request<Spell>('POST', `/spells/${id}/duplicate`, { project_id: projectId }),
  // Classes (catálogo do PHB 2024)
  listClasses: () => request<DndClass[]>('GET', '/classes'),
  getClass: (id: string) => request<DndClass>('GET', `/classes/${id}`),
  updateClass: (id: string, body: UpdateDndClass) =>
    request<DndClass>('PATCH', `/classes/${id}`, body),

  // Espécies (catálogo do PHB 2024)
  listSpecies: () => request<DndSpecies[]>('GET', '/species'),
  getSpecies: (id: string) => request<DndSpecies>('GET', `/species/${id}`),
  updateSpecies: (id: string, body: UpdateDndSpecies) =>
    request<DndSpecies>('PATCH', `/species/${id}`, body),

  // Antecedentes (catálogo do PHB 2024)
  listBackgrounds: () => request<DndBackground[]>('GET', '/backgrounds'),
  getBackground: (id: string) => request<DndBackground>('GET', `/backgrounds/${id}`),
  updateBackground: (id: string, body: UpdateDndBackground) =>
    request<DndBackground>('PATCH', `/backgrounds/${id}`, body),

  // Talentos (catálogo do PHB 2024)
  listFeats: () => request<DndFeat[]>('GET', '/feats'),
  getFeat: (id: string) => request<DndFeat>('GET', `/feats/${id}`),
  updateFeat: (id: string, body: UpdateDndFeat) =>
    request<DndFeat>('PATCH', `/feats/${id}`, body),

  // Itens (equipamento do PHB 2024 + itens mágicos do DMG 2024)
  listItems: () => request<DndItemSummary[]>('GET', '/items'),
  getItem: (id: string) => request<DndItem>('GET', `/items/${id}`),
  updateItem: (id: string, body: UpdateDndItem) =>
    request<DndItem>('PATCH', `/items/${id}`, body),

  // Canvas (mapa mental)
  uploadImage,
  listCanvases: () => request<Canvas[]>('GET', '/canvases'),
  createCanvas: (body: CreateCanvas) => request<Canvas>('POST', '/canvases', body),
  updateCanvas: (id: string, body: UpdateCanvas) =>
    request<Canvas>('PATCH', `/canvases/${id}`, body),
  deleteCanvas: (id: string) => request<void>('DELETE', `/canvases/${id}`),
  getCanvasGraph: (id: string) => request<CanvasGraph>('GET', `/canvases/${id}/graph`),
  createCanvasNode: (canvasId: string, body: CreateCanvasNode) =>
    request<CanvasNode>('POST', `/canvases/${canvasId}/nodes`, body),
  updateCanvasNode: (id: string, body: UpdateCanvasNode) =>
    request<CanvasNode>('PATCH', `/canvas-nodes/${id}`, body),
  deleteCanvasNode: (id: string) => request<void>('DELETE', `/canvas-nodes/${id}`),
  createCanvasEdge: (canvasId: string, body: CreateCanvasEdge) =>
    request<CanvasEdge>('POST', `/canvases/${canvasId}/edges`, body),
  updateCanvasEdge: (id: string, body: UpdateCanvasEdge) =>
    request<CanvasEdge>('PATCH', `/canvas-edges/${id}`, body),
  deleteCanvasEdge: (id: string) => request<void>('DELETE', `/canvas-edges/${id}`),
  createCanvasStroke: (canvasId: string, body: CreateCanvasStroke) =>
    request<CanvasStroke>('POST', `/canvases/${canvasId}/strokes`, body),
  deleteCanvasStroke: (id: string) => request<void>('DELETE', `/canvas-strokes/${id}`),

  // Fichas de personagem (módulo Mesa)
  listCharacters: () => request<Character[]>('GET', '/characters'),
  createCharacter: (body: CreateCharacter) =>
    request<Character>('POST', '/characters', body),
  updateCharacter: (id: string, body: UpdateCharacter) =>
    request<Character>('PATCH', `/characters/${id}`, body),
  deleteCharacter: (id: string) => request<void>('DELETE', `/characters/${id}`),
  listCharacterEntries: (characterId: string) =>
    request<CharacterEntry[]>('GET', `/characters/${characterId}/entries`),
  createCharacterEntry: (characterId: string, body: CreateCharacterEntry) =>
    request<CharacterEntry>('POST', `/characters/${characterId}/entries`, body),
  /** Reconcilia as linhas derivadas (características por nível) numa transação. */
  reconcileCharacterEntries: (characterId: string, body: ReconcileCharacterEntries) =>
    request<CharacterEntry[]>('POST', `/characters/${characterId}/entries/reconcile`, body),
  updateCharacterEntry: (id: string, body: UpdateCharacterEntry) =>
    request<CharacterEntry>('PATCH', `/character-entries/${id}`, body),
  deleteCharacterEntry: (id: string) =>
    request<void>('DELETE', `/character-entries/${id}`),

  // Ficha de NPC (cards da coluna NPCs da Mesa)
  listNpcSheets: (campaignId?: string) =>
    request<NpcSheet[]>(
      'GET',
      campaignId ? `/npcs?project_id=${campaignId}` : '/npcs',
    ),
  updateNpcSheet: (taskId: string, body: UpdateNpcSheet) =>
    request<NpcSheet>('PUT', `/npcs/${taskId}`, body),

  // Plantas (linha do tempo)
  listPlantas: () => request<Planta[]>('GET', '/plantas'),
  createPlanta: (body: CreatePlanta) => request<Planta>('POST', '/plantas', body),
  updatePlanta: (id: string, body: UpdatePlanta) =>
    request<Planta>('PATCH', `/plantas/${id}`, body),
  deletePlanta: (id: string) => request<void>('DELETE', `/plantas/${id}`),

  // Cultivo (fases e template de geração de cards)
  listFases: (plantaId: string) =>
    request<PlantaFase[]>('GET', `/plantas/${plantaId}/fases`),
  createFase: (plantaId: string, body: CreatePlantaFase) =>
    request<PlantaFase>('POST', `/plantas/${plantaId}/fases`, body),
  updateFase: (plantaId: string, faseId: string, body: UpdatePlantaFase) =>
    request<PlantaFase>('PATCH', `/plantas/${plantaId}/fases/${faseId}`, body),
  deleteFase: (plantaId: string, faseId: string) =>
    request<void>('DELETE', `/plantas/${plantaId}/fases/${faseId}`),
  listCultivos: (plantaId: string) =>
    request<PlantaCultivo[]>('GET', `/plantas/${plantaId}/cultivos`),
  createCultivo: (plantaId: string, body: CreatePlantaCultivo) =>
    request<PlantaCultivo>('POST', `/plantas/${plantaId}/cultivos`, body),
  updateCultivo: (plantaId: string, itemId: string, body: UpdatePlantaCultivo) =>
    request<PlantaCultivo>('PATCH', `/plantas/${plantaId}/cultivos/${itemId}`, body),
  deleteCultivo: (plantaId: string, itemId: string) =>
    request<void>('DELETE', `/plantas/${plantaId}/cultivos/${itemId}`),
  shiftPlanta: (plantaId: string, body: { days: number; fase_id?: string }) =>
    request<Planta>('POST', `/plantas/${plantaId}/shift`, body),
};

/** URL do WebSocket de eventos, respeitando `VITE_API_BASE` e o token. */
export function wsUrl(): string {
  const base = BASE.replace(/\/$/, '');
  const token = import.meta.env.VITE_APP_TOKEN;
  const query = token ? `?token=${encodeURIComponent(token)}` : '';

  if (/^https?:\/\//.test(base)) {
    const url = new URL(base);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    url.pathname = `${url.pathname}/ws`;
    url.search = query;
    return url.toString();
  }

  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${location.host}${base}/ws${query}`;
}
