// Espelha os DTOs de `crates/shared/src/lib.rs`.

/** Perfil dono do projeto; `shared` aparece nos perfis pessoais. */
export type ProjectProfile = 'me' | 'her' | 'shared' | 'dnd';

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

// --- Notas/Diário -----------------------------------------------------------

/** Uma anotação markdown de um dia (várias por data). */
/** Um monstro dentro de um encontro, com a quantidade que entra no combate. */
export interface EncounterMonster {
  id: string;
  /** Card do encontro. */
  task_id: string;
  monster_id: string;
  quantity: number;
  position: number;
  /** Nome, CR e PV vêm do bestiário. */
  name: string;
  cr: string;
  hp_average: number;
  created_at: string;
  updated_at: string;
}

/** Atitude do NPC em relação ao grupo. */
export type NpcAttitude = 'ally' | 'friendly' | 'neutral' | 'hostile' | 'unknown';

/** Situação do NPC na ficção (não mexe no `completed` do card). */
export type NpcStatus = 'alive' | 'dead' | 'missing';

/**
 * Ficha de um NPC: uma por card da coluna `NPCs` da campanha.
 *
 * O nome é o título do card; `monster_id` só aponta para o stat block usado
 * quando o NPC entra no combate.
 */
export interface NpcSheet {
  id: string;
  task_id: string;
  alias: string;
  portrait_url: string;
  color: string;
  occupation: string;
  /** Card de facção do acervo (hoje, a coluna Misc guarda as facções). */
  faction_id: string | null;
  /** Título da facção (só leitura, vem do servidor). */
  faction_title: string | null;
  /** Card de local, no mesmo formato do local do encontro. */
  place_id: string | null;
  /** Título do local (só leitura, vem do servidor). */
  place_title: string | null;
  attitude: NpcAttitude;
  status: NpcStatus;
  /** Resumo de uma linha, exibido no card. */
  summary: string;
  appearance: string;
  personality: string;
  motivation: string;
  history: string;
  /** Ganchos, vínculos e notas do mestre. */
  hooks: string;
  monster_id: string | null;
  /** Nome do stat block do bestiário (só leitura, vem do servidor). */
  monster_name: string | null;
  /** ND do stat block (só leitura, como `monster_name`). */
  monster_cr: string | null;
  /** Espécie do catálogo do PHB 2024; `null` = não definida. */
  species_id: string | null;
  /** Classe do catálogo do PHB 2024 (uma só). */
  class_id: string | null;
  /** Nível na classe (1-20); `null` = não definido. */
  class_level: number | null;
  created_at: string;
  updated_at: string;
}

/** Um item do loot: item do catálogo da Mesa com a quantidade no encontro. */
export interface LootItem {
  id: string;
  /** Card do encontro. */
  task_id: string;
  /** Item do catálogo (`dnd_items`). */
  item_id: string;
  quantity: number;
  position: number;
  /** Título do card de equipamento. */
  name: string;
  created_at: string;
  updated_at: string;
}

/**
 * Campos ausentes são mantidos; `null` em `monster_id`, `species_id` ou
 * `class_id` desfaz o vínculo. Remover a classe remove o nível junto.
 */
export interface UpdateNpcSheet {
  alias?: string;
  portrait_url?: string;
  color?: string;
  occupation?: string;
  faction_id?: string | null;
  place_id?: string | null;
  attitude?: NpcAttitude;
  status?: NpcStatus;
  summary?: string;
  appearance?: string;
  personality?: string;
  motivation?: string;
  history?: string;
  hooks?: string;
  monster_id?: string | null;
  species_id?: string | null;
  class_id?: string | null;
  class_level?: number | null;
}

/** Adiciona um item ao loot (soma se o item já estiver lá). */
export interface AddLootItem {
  item_id: string;
  quantity?: number;
}

export interface UpdateLootItem {
  quantity?: number;
  position?: number;
}

/** Entrega o loot do encontro a um PC. */
export interface GiveLootToCharacter {
  character_id: string;
}

/** O que a entrega do loot fez (para a mesa confirmar). */
export interface LootTransfer {
  items: number;
  total_items: number;
  gold: number;
}

// --- Combate (encontro ativo) -----------------------------------------------

/** Situação de um combate: em andamento ou encerrado (histórico da sessão). */
export type CombatStatus = 'active' | 'finished';

/** De onde vem um combatente: ficha, bestiário ou criatura avulsa. */
export type CombatantKind = 'pc' | 'monster' | 'npc';

/** Condição ativa de um combatente. */
export interface CombatCondition {
  /** Chave da condição (`prone`, `poisoned`…). */
  key: string;
  /** Rodadas restantes; `null` = sem prazo, o mestre remove na mão. */
  rounds?: number | null;
}

/**
 * Combate: a execução de um encontro. O card do encontro é o plano (quais
 * monstros entram); o combate é a noite (iniciativa, PV, rodada, turno).
 */
export interface Combat {
  id: string;
  /** Sessão em que aconteceu. */
  session_id: string | null;
  /** Card do encontro que originou o combate. */
  encounter_id: string | null;
  name: string;
  round: number;
  /** De quem é o turno; `null` = ninguém começou. */
  turn_combatant_id: string | null;
  status: CombatStatus;
  started_at: string;
  finished_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Uma criatura no combate. */
export interface Combatant {
  id: string;
  combat_id: string;
  /** Ficha do PC; `null` em monstros e NPCs. */
  character_id: string | null;
  /** Monstro do bestiário; `null` em PCs e NPCs. */
  monster_id: string | null;
  kind: CombatantKind;
  name: string;
  initiative: number;
  initiative_bonus: number;
  hp_current: number;
  hp_max: number;
  hp_temp: number;
  ac: number;
  conditions: CombatCondition[];
  /** Magia em que está concentrando; vazio = não concentra. */
  concentrating: string;
  notes: string;
  position: number;
  /** Fora do combate (morto, caído, fugiu). */
  defeated: boolean;
  /** XP que a criatura vale. */
  xp: number;
  /** Nível da magia que convocou a criatura; 0 = não é convocado. */
  summon_level: number;
  created_at: string;
  updated_at: string;
}

/** Abre um combate a partir de um encontro. */
export interface CreateCombat {
  /** Sessão do combate: dá os PCs que entram pelo vínculo dela. */
  session_id?: string | null;
  encounter_id?: string | null;
  name?: string;
}

export interface UpdateCombat {
  name?: string;
  round?: number;
  /** `null` limpa o turno. */
  turn_combatant_id?: string | null;
  status?: CombatStatus;
  session_id?: string | null;
}

/** Adiciona criatura: bestiário (`monster_id`), ficha (`character_id`) ou NPC. */
export interface CreateCombatant {
  monster_id?: string;
  character_id?: string;
  name?: string;
  hp_max?: number;
  hp_temp?: number;
  ac?: number;
  initiative?: number;
  initiative_bonus?: number;
  xp?: number;
  notes?: string;
  /** Cópias que entram (monstros); padrão 1. */
  quantity?: number;
}

export interface UpdateCombatant {
  name?: string;
  initiative?: number;
  initiative_bonus?: number;
  hp_current?: number;
  hp_max?: number;
  hp_temp?: number;
  ac?: number;
  /** Lista completa (substitui a atual). */
  conditions?: CombatCondition[];
  concentrating?: string;
  notes?: string;
  position?: number;
  defeated?: boolean;
  /** Nível da magia do convocado (`0` = não é convocado). */
  summon_level?: number;
}

/** Dano (`amount` positivo) ou cura (`heal: true`). */
export interface ApplyDamage {
  amount: number;
  heal?: boolean;
}

/** Iniciativa já rolada, para gravar em lote. */
export interface InitiativeRoll {
  combatant_id: string;
  initiative: number;
}

/** Alcance de um golpe: a distância em pés, ou o texto do livro. */
export interface CombatRange {
  /** Distância curta em pés ("reach 5 ft." → 5); `null` quando não há número. */
  feet: number | null;
  /** Alcance longo das armas ("range 80/320 ft." → 320). */
  long_feet: number | null;
  /** `reach`, `range`, `self` ou `special`. */
  kind: string;
  /** Texto do livro quando não vira número ("Self (60-foot Cone)"). */
  note: string;
}

/**
 * Um golpe resumido: o que a mesa consulta no meio da rodada.
 *
 * O mesmo formato serve para monstro, magia e arma — quem monta é o servidor
 * (`crates/shared/src/combat.rs`) a partir da prosa do livro ou das colunas.
 */
export interface CombatStat {
  name: string;
  /** `action`, `bonus_action`, `spell` ou `weapon`. */
  from: string;
  /** Bônus de ataque ("+5"); `null` quando o livro não imprime um número. */
  attack: string | null;
  /** CD do teste de resistência, quando a ação pede um. */
  dc: number | null;
  /** Dados de dano ("1d8 + 3 + 2d10"); convocados trazem variáveis. */
  damage: string | null;
  /** Códigos do livro: `fire`, `slashing`… */
  damage_types: string[];
  /** Atributos do teste de resistência: `dexterity`… */
  save: string[];
  range: CombatRange;
  /** Ressalva do livro: recarga, forma, condição de uso. */
  note: string;
}

/** Resumo do bestiário (lista, filtros e escolha no encontro). */
export interface MonsterSummary {
  id: string;
  /** `null` = bestiário global; preenchido = homebrew da campanha. */
  project_id: string | null;
  name: string;
  /** Tamanho abreviado do livro: T, S, M, L, H, G (ou "S/M"). */
  size: string;
  /** Tipo de criatura: undead, dragon, fiend… */
  kind: string;
  /** Subtipo: goblinoid, demon, chromatic… */
  type_tags: string[];
  alignment: string[];
  family: string;
  source: string;
  cr: string;
  /** O mesmo ND em número, para ordenar e filtrar faixa. */
  cr_value: number;
  xp: number;
  xp_lair: number | null;
  proficiency_bonus: number;
  ac: number;
  hp_average: number;
  hp_formula: string;
  initiative_bonus: number;
  /** Deslocamento em pés: `{walk, fly…, hover: true, note}`. */
  speed: Record<string, number | string | boolean>;
  passive_perception: number;
  immunities: MonsterSource[];
  resistances: MonsterSource[];
  vulnerabilities: MonsterSource[];
  condition_immunities: MonsterSource[];
  environment: string[];
  legendary_uses: number;
  archived: boolean;
  /** Quando foi traduzido; `null` = ainda em inglês. */
  translated_at: string | null;
  /** Nome em pt-BR, quando já traduzido. */
  translated_name: string | null;
  /** O golpe que representa o monstro no card (o de maior dano médio). */
  combat_head: CombatStat | null;
}

/** Uma entrada de stat block (traço, ação): nome e texto em Markdown. */
export interface MonsterEntry {
  name: string;
  body: string;
}

/** Resistência/imunidade: o tipo e a exceção que o livro anota. */
export interface MonsterSource {
  kind: string;
  note: string;
}

/** Sentido com alcance em pés. */
export interface MonsterSense {
  type: string;
  range: number;
  note?: string;
}

/** Campos já traduzidos do stat block (mesma forma dos originais). */
export interface MonsterTranslation {
  /** Nome em pt-BR (traduzido à parte do stat block). */
  name?: string;
  traits?: MonsterEntry[];
  actions?: MonsterEntry[];
  bonus_actions?: MonsterEntry[];
  reactions?: MonsterEntry[];
  legendary_actions?: MonsterEntry[];
  lair_actions?: string;
  regional_effects?: string;
}

/** O monstro do bestiário com o stat block inteiro. */
export interface Monster {
  id: string;
  project_id: string | null;
  name: string;
  size: string;
  kind: string;
  type_tags: string[];
  alignment: string[];
  family: string;
  source: string;
  source_page: number | null;
  cr: string;
  cr_value: number;
  xp: number;
  xp_lair: number | null;
  proficiency_bonus: number;
  ac: number;
  /** CA que não é um número ("11 + o nível da magia"). */
  ac_note?: string;
  hp_average: number;
  hp_formula: string;
  initiative_bonus: number;
  /** Deslocamento em pés: `{walk, fly…, hover: true, note}`. */
  speed: Record<string, number | string | boolean>;
  strength: number;
  dexterity: number;
  constitution: number;
  intelligence: number;
  wisdom: number;
  charisma: number;
  saves: Record<string, number>;
  skills: Record<string, number>;
  passive_perception: number;
  resistances: MonsterSource[];
  immunities: MonsterSource[];
  vulnerabilities: MonsterSource[];
  condition_immunities: MonsterSource[];
  senses: MonsterSense[];
  languages: string[];
  gear: string[];
  environment: string[];
  treasure: string[];
  traits: MonsterEntry[];
  actions: MonsterEntry[];
  bonus_actions: MonsterEntry[];
  reactions: MonsterEntry[];
  legendary_actions: MonsterEntry[];
  /** Ações lendárias por rodada (0 = não tem). */
  legendary_uses: number;
  /** Usos no covil; 0 = igual ao normal. */
  legendary_uses_lair: number;
  lair_actions: string;
  regional_effects: string;
  notes: string;
  /** Campos já traduzidos para pt-BR; vazio no import original. */
  translation: MonsterTranslation;
  translated_at: string | null;
  portrait_url: string;
  color: string;
  archived: boolean;
  /** Golpes do stat block, derivados das ações (com a tradução no lugar). */
  combat: CombatStat[];
}

/** Magia sem o texto, para a lista do catálogo. */
export interface SpellSummary {
  id: string;
  /** `null` = catálogo global; preenchido = magia de casa da campanha. */
  project_id: string | null;
  name: string;
  /** Livro de origem: `XPHB` (PHB 2024) ou `PHB` (PHB 2014). */
  source: string;
  source_page: number | null;
  /** 0 = truque. */
  level: number;
  /** Código da escola: A, C, D, E, I, N, T, V. */
  school: string;
  /** "1 action", "1 reaction, which you take when…" (em inglês, do livro). */
  casting_time: string;
  /** Alcance como o livro imprime, em pés: "150 feet", "Self". */
  range: string;
  duration: string;
  concentration: boolean;
  ritual: boolean;
  damage_types: string[];
  saving_throw: string[];
  /** Classes com a magia na lista, como o livro as nomeia ("Wizard"). */
  classes: string[];
  /** Subclasses com a magia na lista, com a classe junto:
   * "Fighter (Eldritch Knight)". */
  subclasses: string[];
  color: string;
  position: number;
  archived: boolean;
  /** Quando foi traduzida; `null` = ainda em inglês. */
  translated_at: string | null;
  /** Nome em pt-BR, quando já traduzida (vem da tradução, não do `body`). */
  translated_name: string | null;
  updated_at: string;
  /** Resumo de combate do card (o de maior dano médio). */
  combat_head: CombatStat | null;
}

/** Campos já traduzidos da magia. */
export interface SpellTranslation {
  name?: string;
  body?: string;
  higher_level?: string;
}

/** A magia do catálogo com a ficha inteira. */
export interface Spell extends SpellSummary {
  /** Componentes impressos: "V, S, M (a ball of bat guano and sulfur)". */
  components: string;
  /** Só o texto do material. */
  material: string;
  /** `ranged`/`melee` quando a magia pede teste de ataque. */
  attack: string[];
  conditions: string[];
  body: string;
  /** "Using a Higher-Level Spell Slot" (nos truques, "Cantrip Upgrade"). */
  higher_level: string;
  translation: SpellTranslation;
  notes: string;
  /** Resumo de combate: dados do corpo, tipo, resistência e alcance. */
  combat: CombatStat[];
}

/** Magia que uma ficha do bestiário conjura, com o que é do monstro. */
export interface MonsterSpell {
  id: string;
  monster_id: string;
  spell_id: string;
  /** "At Will", "1/Day", "2/Day Each", "Prepared"… */
  usage: string;
  /** Espaços do nível, quando a conjuração gasta espaço. */
  slots: number | null;
  position: number;
  name: string;
  level: number;
  school: string;
  concentration: boolean;
  ritual: boolean;
  /** Nome em pt-BR, quando a magia já foi traduzida. */
  translated_name: string | null;
}

/** Magia que uma ficha de NPC conhece, com o que é do NPC. */
export interface NpcSpell {
  id: string;
  npc_sheet_id: string;
  spell_id: string;
  /** "At Will", "1/Day", "2/Day Each", "Prepared"… */
  usage: string;
  position: number;
  name: string;
  level: number;
  school: string;
  concentration: boolean;
  ritual: boolean;
  /** Nome em pt-BR, quando a magia já foi traduzida. */
  translated_name: string | null;
}

/** Aba da Mesa: PCs/NPCs, Encontros, Sessões, Magias e Itens/Bestiário. */
export type MesaView =
  | 'pcs'
  | 'npcs'
  | 'encontros'
  | 'sessoes'
  | 'magias'
  | 'itens'
  | 'bestiario';

/** Uma característica de classe ou de subclasse, com o texto do livro. */
export interface DndFeature {
  level: number;
  name: string;
  body: string;
}

/**
 * Magias que a subclasse concede, por nível de personagem.
 *
 * Vem de `additionalSpells` do livro, não do texto da característica: o
 * `prepared` é sempre preparada (domínio, juramento, patrono, círculo), o
 * `known` é conhecida (o livro a dá, mas não é "sempre preparada") e o
 * `expanded` é só a lista de onde escolher (Cavaleiro Arcano) — não é concessão.
 *
 * `name` existe quando a concessão depende de uma variante (Círculo da Terra:
 * "Arid Land", "Polar Land"…); nesse caso só as magias da variante escolhida
 * entram na ficha.
 */
export interface DndSubclassSpells {
  name?: string;
  prepared?: Record<string, string[]>;
  known?: Record<string, string[]>;
  expanded?: Record<string, string[]>;
}

/** Uma subclasse do PHB 2024, com as características por nível. */
export interface DndSubclass {
  name: string;
  short_name: string;
  page: number | null;
  description: string;
  features: DndFeature[];
  /**
   * Conjuração própria da subclasse (Cavaleiro Arcano, Ladino Arcano):
   * `{ability: "int", progression: "1/3"}`. Sem isto, esses dois não conjuram
   * na ficha, porque a classe não conjura.
   */
  caster?: { ability?: string; progression?: string };
  /** Magias concedidas por nível (com variante, quando há). */
  spells?: DndSubclassSpells[];
  /**
   * Tabelas da subclasse, no mesmo formato da tabela da classe: os espaços do
   * Cavaleiro Arcano/Ladino Arcano e os dados de energia do Guerreiro Psíquico e
   * do Soulknife.
   */
  tables?: { groups: DndTableGroup[] };
}

/** Um grupo da tabela de níveis (a classe e, para conjuradores, as magias). */
export interface DndTableGroup {
  title: string;
  columns: string[];
  /** 20 linhas já em texto; cada linha é o nível 1-20. */
  rows: string[][];
}

/** Conjuração da classe: atributo e progressão (`full`, `pact`…). */
export interface DndSpellcasting {
  ability?: string;
  progression?: string;
}

/**
 * Classe do PHB 2024: catálogo global, como o bestiário.
 *
 * Subclasses, tabela e características vêm juntas: são 12 classes, e o card
 * abre com o livro inteiro sem uma segunda requisição.
 */
export interface DndClass {
  id: string;
  source: string;
  name: string;
  source_page: number | null;
  hit_die: number;
  primary_abilities: string[];
  saving_throws: string[];
  armor_training: string[];
  weapon_proficiencies: string[];
  tool_proficiencies: string[];
  skill_count: number;
  skill_options: string[];
  starting_equipment: string;
  spellcasting: DndSpellcasting;
  subclass_title: string;
  subclass_levels: number[];
  description: string;
  level_table: { groups: DndTableGroup[] };
  features: DndFeature[];
  subclasses: DndSubclass[];
  /** Texto traduzido do livro; `{}` = ainda em inglês. */
  translation: ClassTranslation;
  /** Quando foi traduzido; `null` = ainda em inglês. */
  translated_at: string | null;
  notes: string;
  color: string;
  position: number;
  archived: boolean;
}

/** O que o mestre pode editar numa classe; o resto é do livro. */
export interface UpdateDndClass {
  notes?: string;
  color?: string;
  position?: number;
  archived?: boolean;
  /** Tradução pt-BR; `{}` volta a ficha ao inglês. */
  translation?: ClassTranslation;
}

/** Um traço de espécie (Darkvision, Elven Lineage…). */
export interface DndSpeciesTrait {
  name: string;
  body: string;
}

/** Espécie do PHB 2024: catálogo global, como as classes. */
export interface DndSpecies {
  id: string;
  source: string;
  name: string;
  source_page: number | null;
  /** Tipo de criatura: `humanoid` hoje. */
  creature_types: string[];
  /** Tamanho abreviado: `M`, `S` ou a escolha `S/M`. */
  size: string;
  /** Deslocamento em pés. */
  speed: number;
  /** Visão no escuro em pés; 0 = nenhuma. */
  darkvision: number;
  /** Resistências fixas a dano. */
  resist: string[];
  /** Resistência à escolha (Draconato, Tiefling). */
  resist_choices: string[];
  skill_count: number;
  skill_options: string[];
  description: string;
  traits: DndSpeciesTrait[];
  /** Texto traduzido do livro; `{}` = ainda em inglês. */
  translation: SpeciesTranslation;
  /** Quando foi traduzido; `null` = ainda em inglês. */
  translated_at: string | null;
  notes: string;
  color: string;
  position: number;
  archived: boolean;
}

/** O que o mestre pode editar numa espécie; o resto é do livro. */
export interface UpdateDndSpecies {
  notes?: string;
  color?: string;
  position?: number;
  archived?: boolean;
  /** Tradução pt-BR; `{}` volta a ficha ao inglês. */
  translation?: SpeciesTranslation;
}

/** Um bloco de aumento de atributo do antecedente (`+2/+1` ou `+1/+1/+1`). */
export interface DndAbilityBlock {
  from: string[];
  weights: number[];
}

/** Antecedente do PHB 2024: catálogo global, como as classes e espécies. */
export interface DndBackground {
  id: string;
  source: string;
  name: string;
  source_page: number | null;
  /** Aumentos de atributo, com os dois blocos do livro. */
  abilities: DndAbilityBlock[];
  /** União dos atributos possíveis, para busca. */
  ability_options: string[];
  /** Talento de origem, com a escolha: "Magic Initiate (Cleric)". */
  feat: string;
  /** Perícias e ferramentas fixas. */
  skills: string[];
  tools: string[];
  /** Equipamento inicial em Markdown, com as opções A/B do livro. */
  equipment: string;
  description: string;
  /** A lista de traços do livro em Markdown. */
  body: string;
  /** Texto traduzido do livro; `{}` = ainda em inglês. */
  translation: BackgroundTranslation;
  /** Quando foi traduzido; `null` = ainda em inglês. */
  translated_at: string | null;
  notes: string;
  color: string;
  position: number;
  archived: boolean;
}

/** O que o mestre pode editar num antecedente; o resto é do livro. */
export interface UpdateDndBackground {
  notes?: string;
  color?: string;
  position?: number;
  archived?: boolean;
  /** Tradução pt-BR; `{}` volta a ficha ao inglês. */
  translation?: BackgroundTranslation;
}

/** Categoria de talento, no código do livro. */
export type FeatCategory = '' | 'O' | 'G' | 'FS' | 'EB';

/** Talento do PHB 2024: catálogo global, como as classes. */
export interface DndFeat {
  id: string;
  source: string;
  name: string;
  source_page: number | null;
  category: FeatCategory;
  /** Pré-requisito como o livro imprime ("Level 4, Charisma 13"). */
  prerequisite: string;
  repeatable: boolean;
  body: string;
  /** Texto traduzido do livro; `{}` = ainda em inglês. */
  translation: FeatTranslation;
  /** Quando foi traduzido; `null` = ainda em inglês. */
  translated_at: string | null;
  notes: string;
  color: string;
  position: number;
  archived: boolean;
}

/** O que o mestre pode editar num talento; o resto é do livro. */
export interface UpdateDndFeat {
  notes?: string;
  color?: string;
  position?: number;
  archived?: boolean;
  /** Tradução pt-BR; `{}` volta a ficha ao inglês. */
  translation?: FeatTranslation;
}

/** `gear` = equipamento do PHB 2024; `magic` = item mágico do DMG 2024. */
export type ItemKind = 'gear' | 'magic';

/**
 * Item do catálogo sem o texto do livro, para a lista da aba Itens.
 *
 * São 682 fichas e o texto é o grosso delas: o `body` só vem no `getItem`,
 * quando o card é aberto.
 */
export interface DndItemSummary {
  id: string;
  source: string;
  name: string;
  source_page: number | null;
  kind: ItemKind;
  /** Código do tipo no livro (`M`, `MA`, `WD`…). */
  type_code: string;
  /** Rótulo do tipo por extenso ("Melee Weapon", "Wand"). */
  item_type: string;
  /** Raridade do livro; vazio no equipamento mundano. */
  rarity: string;
  /** Sintonização impressa; vazio quando não pede. */
  attunement: string;
  /** Peso em libras; `null` quando o livro não imprime. */
  weight: number | null;
  /** Preço em moedas de cobre (1500 = 15 PO). */
  value_cp: number | null;
  /** Dano da arma: "1d8 slashing" (com "1d10 versatile" quando há). */
  damage: string;
  /** Alcance da arma à distância: "150/600". */
  range: string;
  properties: string[];
  mastery: string[];
  /** CA da armadura/escudo: "11 + Dex modifier", "16", "+2". */
  armor_class: string;
  strength_req: number | null;
  stealth_disadvantage: boolean;
  color: string;
  position: number;
  archived: boolean;
  updated_at: string;
  /** Quando o item foi traduzido; `null` = ainda em inglês. */
  translated_at: string | null;
  /** Nome em pt-BR já resolvido pelo servidor, para o card da aba. */
  translated_name: string | null;
}

/** Item com o texto do livro. */
export interface DndItem extends DndItemSummary {
  body: string;
  notes: string;
  /** Texto traduzido do livro; `{}` = ainda em inglês. */
  translation: ItemTranslation;
}

/** O que o mestre pode editar num item; o resto é do livro. */
export interface UpdateDndItem {
  notes?: string;
  color?: string;
  position?: number;
  archived?: boolean;
  /** Tradução pt-BR; `{}` volta a ficha ao inglês. */
  translation?: ItemTranslation;
}

// ---------------------------------------------------------------------------
// Tradução dos catálogos do livro
// ---------------------------------------------------------------------------
//
// A linha guarda o texto do livro em inglês e `translation` guarda o que já foi
// traduzido, com a mesma forma do original: a tela mescla os dois, e o que
// estiver traduzido vence o inglês. `translated_at` nulo = ainda em inglês.

/** Campos já traduzidos do item. */
export interface ItemTranslation {
  name?: string;
  /** Sintonização impressa ("Requires Attunement by a Spellcaster"). */
  attunement?: string;
  body?: string;
}

/** Campos já traduzidos do talento. */
export interface FeatTranslation {
  name?: string;
  prerequisite?: string;
  body?: string;
}

/** Cabeçalho de uma tabela de nível traduzido (as linhas ficam no original). */
export interface TranslatedTableGroup {
  title: string;
  columns: string[];
}

/** Campos já traduzidos da subclasse. */
export interface ClassSubclassTranslation {
  name?: string;
  description?: string;
  /** Características na mesma ordem de `DndSubclass.features`. */
  features?: DndSpeciesTrait[];
}

/** Campos já traduzidos da classe. */
export interface ClassTranslation {
  name?: string;
  description?: string;
  starting_equipment?: string;
  subclass_title?: string;
  /** Um item por grupo de `level_table.groups`, na mesma ordem. */
  level_table?: TranslatedTableGroup[];
  /** Características na mesma ordem de `DndClass.features`. */
  features?: DndSpeciesTrait[];
  /** Subclasses na mesma ordem de `DndClass.subclasses`. */
  subclasses?: ClassSubclassTranslation[];
}

/** Campos já traduzidos da espécie. */
export interface SpeciesTranslation {
  name?: string;
  description?: string;
  /** Traços na mesma ordem de `DndSpecies.traits`. */
  traits?: DndSpeciesTrait[];
}

/** Campos já traduzidos do antecedente. */
export interface BackgroundTranslation {
  name?: string;
  feat?: string;
  description?: string;
  body?: string;
  equipment?: string;
}

/** Tipo de anotação: sessão de campanha ou nota de mundo. */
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

// ---------------------------------------------------------------------------
// Ficha de personagem (módulo Mesa / DnD 2024)
// ---------------------------------------------------------------------------

/** Atributo da ficha. */
export type Ability =
  | 'strength'
  | 'dexterity'
  | 'constitution'
  | 'intelligence'
  | 'wisdom'
  | 'charisma';

/** Grau de proficiência de uma perícia. */
export type SkillProficiency = 'none' | 'prof' | 'expert';

/** As 18 perícias da ficha, na ordem em que aparecem nela. */
export type SkillKey =
  | 'athletics'
  | 'acrobatics'
  | 'sleight_of_hand'
  | 'stealth'
  | 'arcana'
  | 'history'
  | 'investigation'
  | 'nature'
  | 'religion'
  | 'animal_handling'
  | 'insight'
  | 'medicine'
  | 'perception'
  | 'survival'
  | 'deception'
  | 'intimidation'
  | 'performance'
  | 'persuasion';

/** Categoria de treinamento de armadura da ficha. */
export type ArmorTraining = 'light' | 'medium' | 'heavy' | 'shield';

/** Moedas da ficha, na ordem em que aparecem nela. */
export type CoinKey = 'cp' | 'sp' | 'ep' | 'gp' | 'pp';

/** Espaço de magia de um nível: total e quantos foram gastos. */
export interface SpellSlot {
  total: number;
  expended: number;
}

/** Tipos de bloco repetível da ficha. */
export type EntryKind =
  | 'feature'
  | 'trait'
  | 'feat'
  | 'weapon'
  | 'spell'
  | 'equipment'
  | 'attunement';

/**
 * Ficha de personagem: página 1 da ficha oficial de DnD 2024.
 * Listas repetíveis (armas, magias, características) ficam em `CharacterEntry`.
 */
/**
 * Memória do preenchimento automático da ficha.
 *
 * `applied` é o snapshot do último valor **derivado** por campo, e é o que
 * separa "campo intocado" de "campo editado à mão" no recalculo. Por isso ele
 * guarda o que o livro queria, não o que a ficha ficou.
 */
/** O que o jogador escolheu onde o livro oferece opções. */
export interface AutofillChoices {
  /**
   * Equipamento inicial: `{class: 'A'}` — a marca da alternativa escolhida,
   * por fonte (classe e antecedente têm a sua).
   */
  equipment?: Partial<Record<'class' | 'background', string>>;
  /** Perícia de classe: a fonte que a pediu -> as chaves escolhidas. */
  skills?: Partial<Record<'class' | 'species', SkillKey[]>>;
  /**
   * Variante de magias concedidas pela subclasse (Círculo da Terra):
   * `<classe>:<subclasse>` -> "Arid Land".
   */
  subclassSpells?: Record<string, string>;
  /**
   * Avisos do livro que o jogador já resolveu por fora: ids como
   * `class:tools`, `species:resist`. Saem da lista, mas continuam computáveis.
   */
  dismissed?: string[];
  /** Talento de origem: a fonte que o concede -> o id do talento. */
  feat?: Partial<Record<'background', string>>;
}

export interface AutofillState {
  /** Versão do formato, para poder evoluir sem adivinhar. */
  version?: number;
  /** `average` = média do livro; `rolled` = o jogador rolou o PV. */
  hp_mode?: 'average' | 'rolled';
  applied?: Record<string, unknown>;
  /** Escolhas do jogador (equipamento A/B, perícia de classe…). */
  choices?: AutofillChoices;
}

export interface Character {
  id: string;
  /** Campanha da ficha; `null` = sem campanha. É etiqueta de filtro. */
  campaign_id: string | null;
  name: string;
  class: string;
  level: number;
  subclass: string;
  species: string;
  background: string;
  /** Classe do catálogo; `null` = nome escrito à mão (homebrew). */
  class_id: string | null;
  /**
   * Subclasse pelo nome do livro ("Path of the Berserker"); vazio = sem.
   * As subclasses moram dentro do JSONB da classe, sem id próprio.
   */
  subclass_key: string;
  /** Espécie do catálogo; `null` = escrita à mão. */
  species_id: string | null;
  /** Antecedente do catálogo; `null` = escrito à mão. */
  background_id: string | null;
  /**
   * Memória do preenchimento automático: modo de PV, último valor derivado por
   * campo e as escolhas do jogador. Ver `sheet/apply.ts` (merge de três vias).
   */
  autofill: AutofillState;
  /**
   * Usos gastos dos recursos de classe (`{"rage": 2}`); o teto vem do livro.
   * A chave é o rótulo da coluna da tabela de níveis, normalizado.
   */
  resources: Record<string, number>;
  xp: number;
  size: string;
  /** Texto livre ("9 m", "9 m, voo 18 m"). */
  speed: string;
  /** CA informada na ficha; o escudo é somado na exibição. */
  ac: number;
  shield_bonus: number;
  hp_current: number;
  hp_max: number;
  hp_temp: number;
  hit_dice_spent: number;
  hit_dice_max: number;
  death_saves_successes: number;
  death_saves_failures: number;
  heroic_inspiration: boolean;
  /** Bônus de proficiência manual; `null` usa o cálculo por nível. */
  proficiency_bonus: number | null;
  initiative_bonus: number;
  strength: number;
  dexterity: number;
  constitution: number;
  intelligence: number;
  wisdom: number;
  charisma: number;
  /**
   * `{ability: amount}` do aumento de atributo do antecedente já aplicado
   * (`{con: 2, wis: 1}`); `{}` = escolha ainda pendente na ficha.
   */
  ability_increase: Partial<Record<Ability, number>>;
  /** `{ability: boolean}` com as resistências proficientes. */
  saving_throws: Partial<Record<Ability, boolean>>;
  /** `{skill: grau}`. Perícia ausente conta como `none`. */
  skills: Partial<Record<SkillKey, SkillProficiency>>;
  /** `{armor: boolean}`. */
  armor_training: Partial<Record<ArmorTraining, boolean>>;
  weapon_profs: string;
  tool_profs: string;
  /** Resistências a dano em texto livre ("veneno", "fogo, frio"). */
  resistances: string;
  languages: string;
  appearance: string;
  backstory: string;
  alignment: string;
  equipment: string;
  /** `{cp, sp, ep, gp, pp}`. */
  coins: Partial<Record<CoinKey, number>>;
  /** Atributo de conjuração (vazio = não conjura). */
  spellcasting_ability: string;
  /** `{nivel: {total, expended}}` para os níveis 1 a 9. */
  spell_slots: Record<string, SpellSlot>;
  notes: string;
  portrait_url: string;
  color: string;
  position: number;
  archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface CreateCharacter {
  /** Campanha da ficha; opcional. */
  campaign_id?: string | null;
  name: string;
  class?: string;
  level?: number;
}

/** Campos ausentes são mantidos; `null` limpa os nuláveis. */
export interface UpdateCharacter {
  name?: string;
  class?: string;
  level?: number;
  subclass?: string;
  species?: string;
  background?: string;
  /** `null` volta a ficha para classe escrita à mão. */
  class_id?: string | null;
  /** Nome da subclasse no livro; string vazia limpa. */
  subclass_key?: string;
  /** `null` volta a ficha para espécie escrita à mão. */
  species_id?: string | null;
  /** `null` volta a ficha para antecedente escrito à mão. */
  background_id?: string | null;
  /** Snapshot do preenchimento automático; `{}` limpa a memória. */
  autofill?: AutofillState;
  /** Usos gastos dos recursos de classe; `{}` zera todos. */
  resources?: Record<string, number>;
  xp?: number;
  size?: string;
  speed?: string;
  ac?: number;
  shield_bonus?: number;
  hp_current?: number;
  hp_max?: number;
  hp_temp?: number;
  hit_dice_spent?: number;
  hit_dice_max?: number;
  death_saves_successes?: number;
  death_saves_failures?: number;
  heroic_inspiration?: boolean;
  proficiency_bonus?: number | null;
  initiative_bonus?: number;
  strength?: number;
  dexterity?: number;
  constitution?: number;
  intelligence?: number;
  wisdom?: number;
  charisma?: number;
  /** `{ability: amount}` do aumento de atributo do antecedente; `{}` limpa. */
  ability_increase?: Partial<Record<Ability, number>>;
  saving_throws?: Partial<Record<Ability, boolean>>;
  skills?: Partial<Record<SkillKey, SkillProficiency>>;
  armor_training?: Partial<Record<ArmorTraining, boolean>>;
  weapon_profs?: string;
  tool_profs?: string;
  resistances?: string;
  languages?: string;
  appearance?: string;
  backstory?: string;
  alignment?: string;
  equipment?: string;
  coins?: Partial<Record<CoinKey, number>>;
  spellcasting_ability?: string;
  spell_slots?: Record<string, SpellSlot>;
  notes?: string;
  portrait_url?: string;
  color?: string;
  position?: number;
  archived?: boolean;
}

/** Bloco repetível da ficha (`character_entries`). */
export interface CharacterEntry {
  id: string;
  character_id: string;
  kind: EntryKind;
  name: string;
  /** Magia do catálogo, quando a linha é uma magia e está vinculada. */
  spell_id: string | null;
  /** Item do catálogo, quando a linha é equipamento e está vinculada. */
  item_id: string | null;
  /** Talento do catálogo, quando a linha é um talento e está vinculada. */
  feat_id: string | null;
  /** Espécie do catálogo, quando a linha é um traço vindo dela. */
  species_id: string | null;
  /**
   * De onde a linha veio: `manual`, `class`, `subclass`, `species` ou
   * `background`. Derivada do catálogo pode ser recalculada; manual não.
   */
  origin: EntryOrigin;
  /** Identidade estável da linha derivada (`class:<uuid>:Rage`). */
  origin_key: string | null;
  /** Magias: 0 = truque; `null` nos outros tipos. */
  level: number | null;
  casting_time: string | null;
  range: string | null;
  concentration: boolean;
  ritual: boolean;
  material: boolean;
  /** Armas: bônus de ataque ou DC. */
  atk_bonus: string | null;
  damage: string | null;
  /** Equipamento: quantidade. */
  quantity: number | null;
  notes: string;
  position: number;
  created_at: string;
  updated_at: string;
  /** Resumo de combate da arma (`atk_bonus` + `damage` lidos juntos). */
  combat: CombatStat[];
}

/** De onde um bloco da ficha veio: a mão do jogador ou um catálogo. */
export type EntryOrigin = 'manual' | 'class' | 'subclass' | 'species' | 'background';

/** Uma linha que a projeção do livro quer na ficha. */
export interface DerivedEntryInput {
  /** `feature`, `trait`, `equipment` ou `spell` (magia concedida). */
  kind: 'feature' | 'trait' | 'equipment' | 'spell';
  origin: EntryOrigin;
  /** Identidade estável (`class:<uuid>:Rage`, `equipment:class:A:0`). */
  origin_key: string;
  name: string;
  notes?: string;
  position?: number;
  /** Equipamento: item do catálogo que o chip abre. */
  item_id?: string | null;
  /**
   * Magia: nome do livro em inglês. O servidor resolve o catálogo e copia nome
   * traduzido, nível, tempo e marcadores — o cliente não precisa carregar as
   * 393 magias só para criar a linha.
   */
  spell_name?: string | null;
  /** Equipamento: quantidade da linha. */
  quantity?: number | null;
}

/** Reconciliação dos blocos derivados, numa transação no servidor. */
export interface ReconcileCharacterEntries {
  upsert?: DerivedEntryInput[];
  /** Ids de linhas derivadas que saem (intocadas e fora da projeção). */
  remove?: string[];
}

export interface CreateCharacterEntry {
  kind: EntryKind;
  name: string;
  /** Magia do catálogo: o servidor copia nome, nível, tempo e marcadores. */
  spell_id?: string | null;
  /** Item do catálogo: o servidor copia o nome e entra com quantidade 1. */
  item_id?: string | null;
  /** Talento do catálogo: só vincula; o nome digitado (a variante) vale mais. */
  feat_id?: string | null;
  /** `manual` (padrão) ou a fonte que derivou a linha do catálogo. */
  origin?: EntryOrigin;
  /** Identidade estável da linha derivada; ausente em linha manual. */
  origin_key?: string | null;
  /** Espécie do catálogo que deu origem a um traço: só vincula. */
  species_id?: string | null;
  level?: number | null;
  casting_time?: string | null;
  range?: string | null;
  concentration?: boolean;
  ritual?: boolean;
  material?: boolean;
  atk_bonus?: string | null;
  damage?: string | null;
  quantity?: number | null;
  notes?: string;
  position?: number;
}

/** Campos ausentes são mantidos; `null` limpa os nuláveis. */
export interface UpdateCharacterEntry {
  kind?: EntryKind;
  name?: string;
  /** `null` desfaz o vínculo e mantém o texto da ficha. */
  spell_id?: string | null;
  /** `null` desfaz o vínculo e mantém o nome que ficou na ficha. */
  item_id?: string | null;
  /** `null` desfaz o vínculo e mantém o nome que ficou na ficha. */
  feat_id?: string | null;
  /** `null` desfaz o vínculo do traço com a espécie e mantém o texto. */
  species_id?: string | null;
  level?: number | null;
  casting_time?: string | null;
  range?: string | null;
  concentration?: boolean;
  ritual?: boolean;
  material?: boolean;
  atk_bonus?: string | null;
  damage?: string | null;
  quantity?: number | null;
  notes?: string;
  position?: number;
}
