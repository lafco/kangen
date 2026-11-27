//! Tipos de domínio e DTOs compartilhados entre o servidor e (futuros) clientes Rust.
//!
//! As entidades derivam `sqlx::FromRow` para serem lidas diretamente do Postgres;
//! os DTOs de entrada derivam apenas `serde`.

use chrono::{DateTime, Days, Months, NaiveDate, Utc};
use serde::{Deserialize, Deserializer, Serialize};
use uuid::Uuid;

pub mod combat;

pub use combat::{
    combat_from_blocks, monster_combat, principal_combat, spell_combat, spell_combat_parts,
    weapon_combat, CombatRange, CombatStat,
};

/// Frequências de recorrência aceitas.
pub const RECURRENCE_FREQS: [&str; 4] = ["daily", "weekly", "monthly", "yearly"];

/// Perfis de projeto aceitos.
///
/// `shared` é visível nos dois perfis pessoais; `me`, `her` e `dnd` são
/// exclusivos. `dnd` é um espaço de trabalho (campanhas de RPG), não uma
/// pessoa: seus projetos são campanhas.
pub const PROJECT_PROFILES: [&str; 4] = ["me", "her", "shared", "dnd"];

/// Perfil atribuído a novos projetos quando nenhum é informado.
pub const DEFAULT_PROJECT_PROFILE: &str = "me";

/// Seções criadas junto com uma campanha (projeto do perfil `dnd`).
///
/// São as colunas do acervo do livro. NPCs e Encontros não estão aqui: desde a
/// `0051` os cards deles vivem no projeto interno da Mesa, cada um na própria
/// aba. Equipamento também não: o item é do catálogo (`dnd_items`) e aparece na
/// aba Itens da Mesa.
pub const DND_SECTION_NAMES: [&str; 5] = [
    "Background",
    "Species",
    "Classes",
    "Feats",
    "Misc",
];

/// `true` se a string é uma frequência de recorrência válida.
pub fn is_valid_recurrence_freq(freq: &str) -> bool {
    RECURRENCE_FREQS.contains(&freq)
}

/// `true` se a string é um perfil de projeto válido.
pub fn is_valid_project_profile(profile: &str) -> bool {
    PROJECT_PROFILES.contains(&profile)
}

/// Próxima ocorrência a partir de `from`, dado a frequência e o intervalo
/// ("a cada N"). Retorna `None` para frequência inválida.
///
/// Datas mensais/anuais são limitadas ao último dia do mês quando necessário
/// (ex.: 31/01 + 1 mês → 28/02 ou 29/02).
pub fn next_occurrence(from: NaiveDate, freq: &str, interval: i32) -> Option<NaiveDate> {
    let n = interval.max(1) as u32;
    match freq {
        "daily" => from.checked_add_days(Days::new(u64::from(n))),
        "weekly" => from.checked_add_days(Days::new(7 * u64::from(n))),
        "monthly" => from.checked_add_months(Months::new(n)),
        "yearly" => from.checked_add_months(Months::new(12 * n)),
        _ => None,
    }
}

/// Desserializa distinguindo campo ausente (`None`) de campo nulo (`Some(None)`).
///
/// Use junto de `#[serde(default)]` em campos `Option<Option<T>>` de payloads de
/// atualização parcial (PATCH).
pub fn double_option<'de, T, D>(deserializer: D) -> Result<Option<Option<T>>, D::Error>
where
    T: Deserialize<'de>,
    D: Deserializer<'de>,
{
    Deserialize::deserialize(deserializer).map(Some)
}

// ---------------------------------------------------------------------------
// Project
// ---------------------------------------------------------------------------

/// Um projeto contém seções e tarefas.
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct Project {
    pub id: Uuid,
    pub name: String,
    pub description: String,
    /// Cor em formato CSS (ex.: `#4f8cff`), usada para diferenciar os cards
    /// de cada projeto na Agenda.
    pub color: String,
    /// Posição de ordenação entre projetos (fractional index).
    pub position: f64,
    pub archived: bool,
    /// Projeto especial que guarda os cards das anotações ("Notas").
    pub is_journal: bool,
    /// Projeto interno da Mesa: guarda os NPCs e encontros, fora do board.
    pub is_mesa: bool,
    /// Perfil dono do projeto: `me`, `her` ou `shared` (visível nos dois).
    pub profile: String,
    /// Mostra o catálogo do livro nas colunas do board (perfil `dnd`).
    /// Desligado em campanha com acervo próprio, como o Ghost of Saltmarsh.
    pub show_catalogs: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// Payload para criar um projeto.
#[derive(Debug, Clone, Deserialize)]
pub struct CreateProject {
    pub name: String,
    #[serde(default)]
    pub description: Option<String>,
    /// Cor inicial; quando omitida, o projeto recebe uma cor da paleta padrão.
    #[serde(default)]
    pub color: Option<String>,
    /// Quando omitida, o projeto vai para o fim da lista.
    #[serde(default)]
    pub position: Option<f64>,
    /// Perfil dono (`me`/`her`/`shared`); padrão `me`.
    #[serde(default)]
    pub profile: Option<String>,
}

/// Payload para atualizar um projeto (campos ausentes são mantidos).
#[derive(Debug, Clone, Default, Deserialize)]
pub struct UpdateProject {
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub archived: Option<bool>,
    #[serde(default)]
    pub position: Option<f64>,
    /// Novo perfil dono (`me`/`her`/`shared`).
    #[serde(default)]
    pub profile: Option<String>,
    /// Liga/desliga o catálogo do livro nas colunas do board.
    #[serde(default)]
    pub show_catalogs: Option<bool>,
}

// ---------------------------------------------------------------------------
// Section
// ---------------------------------------------------------------------------

/// Uma seção (coluna do board) dentro de um projeto.
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct Section {
    pub id: Uuid,
    pub project_id: Uuid,
    pub name: String,
    pub position: f64,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateSection {
    pub name: String,
    /// Quando omitida, a seção vai para o fim do projeto.
    #[serde(default)]
    pub position: Option<f64>,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct UpdateSection {
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub position: Option<f64>,
}

// ---------------------------------------------------------------------------
// Task
// ---------------------------------------------------------------------------

/// Uma tarefa (cartão do board). `section_id` nulo = inbox/backlog.
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct Task {
    pub id: Uuid,
    /// Projeto onde o card vive (na Mesa, o projeto interno).
    pub project_id: Uuid,
    /// Campanha do card. Só etiqueta: serve de filtro, não prende o card ao projeto.
    pub campaign_id: Option<Uuid>,
    pub section_id: Option<Uuid>,
    pub title: String,
    pub notes: String,
    pub completed: bool,
    pub due_date: Option<NaiveDate>,
    /// Frequência de recorrência (`daily`/`weekly`/`monthly`/`yearly`) ou `None`.
    pub recurrence_freq: Option<String>,
    /// Intervalo da recorrência ("a cada N"). Sempre >= 1.
    pub recurrence_interval: i32,
    /// Card pai (vínculo pai/filho). `None` = card raiz.
    pub parent_id: Option<Uuid>,
    /// Planta a que o card pertence (módulo Plantas). `None` = sem vínculo.
    pub plant_id: Option<Uuid>,
    /// Fase do cultivo que gerou o card (`None` em cards manuais).
    pub plant_fase_id: Option<Uuid>,
    /// Origem do card na planta: `cultivo` (gerado pelo template) ou `cuidado` (manual).
    pub plant_origin: String,
    /// Item do template de cultivo que gerou o card (`None` em cards manuais).
    pub cultivo_item_id: Option<Uuid>,
    pub position: f64,
    /// Monstros no combate (encontros da campanha); 0 nos demais cards.
    pub monster_count: i32,
    /// Resumo cacheado dos monstros ("3x Goblin, 1x Ogre"); vazio nos demais cards.
    pub encounter_summary: String,
    /// Local onde o encontro acontece: card da coluna "Locais e regiões".
    /// A região sai do pai desse card (`parent_id`).
    pub place_id: Option<Uuid>,
    /// Ouro disponível no encontro (peças de ouro); 0 nos demais cards.
    pub loot_gold: i32,
    /// Itens de loot no encontro (soma das quantidades); 0 nos demais cards.
    pub loot_count: i32,
    /// Ordem manual entre cards com o mesmo `due_date` (calendário/Agenda).
    pub due_position: f64,
    /// Ordem manual dentro da coluna Done do board.
    pub done_position: f64,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateTask {
    pub title: String,
    #[serde(default)]
    pub notes: Option<String>,
    /// Campanha do card (etiqueta de filtro).
    #[serde(default)]
    pub campaign_id: Option<Uuid>,
    #[serde(default)]
    pub section_id: Option<Uuid>,
    #[serde(default)]
    pub due_date: Option<NaiveDate>,
    /// Frequência de recorrência (opcional).
    #[serde(default)]
    pub recurrence_freq: Option<String>,
    /// Intervalo da recorrência ("a cada N"); padrão 1.
    #[serde(default)]
    pub recurrence_interval: Option<i32>,
    /// Card pai, quando este card é criado como filho.
    #[serde(default)]
    pub parent_id: Option<Uuid>,
    /// Planta a que o card pertence (módulo Plantas).
    #[serde(default)]
    pub plant_id: Option<Uuid>,
    /// Quando omitida, a tarefa vai para o fim da seção.
    #[serde(default)]
    pub position: Option<f64>,
    /// Ordem no dia do calendário; quando omitida, vai para o fim do dia.
    #[serde(default)]
    pub due_position: Option<f64>,
    /// Monstros no combate (encontros da campanha).
    #[serde(default)]
    pub monster_count: Option<i32>,
    /// Local onde o encontro acontece (card da coluna "Locais e regiões").
    #[serde(default)]
    pub place_id: Option<Uuid>,
    /// Ouro disponível no encontro (peças de ouro).
    #[serde(default)]
    pub loot_gold: Option<i32>,
}

/// Payload para atualizar uma tarefa. Campos ausentes são mantidos; para os
/// campos nuláveis (`due_date`, `section_id`, `recurrence_freq`), enviar `null`
/// limpa o valor.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct UpdateTask {
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub completed: Option<bool>,
    /// Nova posição (fractional index). Usado ao reordenar/mover de seção.
    #[serde(default)]
    pub position: Option<f64>,
    /// Nova ordem dentro do dia do calendário.
    #[serde(default)]
    pub due_position: Option<f64>,
    /// Nova ordem dentro da coluna Done.
    #[serde(default)]
    pub done_position: Option<f64>,
    /// Monstros no combate (encontros da campanha).
    #[serde(default)]
    pub monster_count: Option<i32>,
    /// Campanha do card; `null` tira a etiqueta.
    #[serde(default, deserialize_with = "double_option")]
    pub campaign_id: Option<Option<Uuid>>,
    /// Local do encontro; `null` remove o vínculo.
    #[serde(default, deserialize_with = "double_option")]
    pub place_id: Option<Option<Uuid>>,
    /// Ouro disponível no encontro (peças de ouro).
    #[serde(default)]
    pub loot_gold: Option<i32>,
    #[serde(default, deserialize_with = "double_option")]
    pub due_date: Option<Option<NaiveDate>>,
    /// Frequência de recorrência; `null` remove a recorrência.
    #[serde(default, deserialize_with = "double_option")]
    pub recurrence_freq: Option<Option<String>>,
    /// Intervalo da recorrência ("a cada N").
    #[serde(default)]
    pub recurrence_interval: Option<i32>,
    /// Card pai; `null` remove o vínculo (torna raiz).
    #[serde(default, deserialize_with = "double_option")]
    pub parent_id: Option<Option<Uuid>>,
    /// Planta do card; `null` remove o vínculo.
    #[serde(default, deserialize_with = "double_option")]
    pub plant_id: Option<Option<Uuid>>,
    /// Move a tarefa para outro projeto: vai para a coluna do destino com o
    /// mesmo nome da coluna atual (Encontros -> Encontros); sem equivalente, cai
    /// na Inbox. Planta e local do card são perdidos (são do projeto de origem).
    #[serde(default)]
    pub project_id: Option<Uuid>,
    #[serde(default, deserialize_with = "double_option")]
    pub section_id: Option<Option<Uuid>>,
}

// ---------------------------------------------------------------------------
// Eventos (WebSocket)
// ---------------------------------------------------------------------------

/// Entidade afetada por uma mudança.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Entity {
    Project,
    Section,
    Task,
    Category,
    Comment,
    ChecklistItem,
    Journal,
    Canvas,
    CanvasNode,
    CanvasEdge,
    CanvasStroke,
    Planta,
    PlantaFase,
    PlantaCultivo,
    Character,
    CharacterEntry,
    Monster,
    NpcSheet,
    DndClass,
    DndSpecies,
    DndBackground,
    DndFeat,
    DndItem,
    Spell,
    Combat,
}

/// Tipo de mudança.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Action {
    Created,
    Updated,
    Deleted,
}

/// Evento publicado via WebSocket para os clientes recarregarem o que mudou.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChangeEvent {
    pub entity: Entity,
    pub action: Action,
    /// Projeto relacionado (para o cliente filtrar).
    pub project_id: Option<Uuid>,
    /// Id da entidade que mudou.
    pub id: Uuid,
}

impl ChangeEvent {
    pub fn new(entity: Entity, action: Action, project_id: Option<Uuid>, id: Uuid) -> Self {
        Self {
            entity,
            action,
            project_id,
            id,
        }
    }
}

// ---------------------------------------------------------------------------
// Category (categoria)
// ---------------------------------------------------------------------------

/// Categoria de um projeto, aplicável aos cards dele.
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct Category {
    pub id: Uuid,
    pub project_id: Uuid,
    pub name: String,
    pub color: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateCategory {
    pub name: String,
    #[serde(default)]
    pub color: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct UpdateCategory {
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub color: Option<String>,
}

/// Associação card <-> categoria.
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct TaskCategory {
    pub task_id: Uuid,
    pub category_id: Uuid,
}

// ---------------------------------------------------------------------------
// Comment (comentário)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct Comment {
    pub id: Uuid,
    pub task_id: Uuid,
    pub body: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateComment {
    pub body: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct UpdateComment {
    #[serde(default)]
    pub body: Option<String>,
}

// ---------------------------------------------------------------------------
// Checklist
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct ChecklistItem {
    pub id: Uuid,
    pub task_id: Uuid,
    pub content: String,
    pub done: bool,
    pub position: f64,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateChecklistItem {
    pub content: String,
    #[serde(default)]
    pub position: Option<f64>,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct UpdateChecklistItem {
    #[serde(default)]
    pub content: Option<String>,
    #[serde(default)]
    pub done: Option<bool>,
    #[serde(default)]
    pub position: Option<f64>,
}

// ---------------------------------------------------------------------------
// Journal (anotações)
// ---------------------------------------------------------------------------

/// Uma anotação markdown: a anotação diária, a sessão de campanha, a nota
/// de mundo da campanha ou a nota solta (sem dia e sem campanha).
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct JournalEntry {
    pub id: Uuid,
    /// Data da anotação diária e da sessão. Nula nas notas (de mundo e soltas).
    pub entry_date: Option<NaiveDate>,
    /// Campanha da sessão/nota (`None` = anotação diária, nota solta ou sessão
    /// sem campanha). É etiqueta: serve de filtro na Mesa.
    pub project_id: Option<Uuid>,
    /// Título da sessão/nota; vazio nas anotações diárias.
    pub title: String,
    /// `session` (planejamento e histórico de uma noite) ou `note` (mundo ou
    /// nota solta).
    pub kind: String,
    /// Sessão arquivada: fora da lista, só aparece com o filtro de arquivadas.
    pub archived: bool,
    pub position: f64,
    pub content: String,
    /// Pontos de retorno marcados no texto (ver `JournalBookmark`).
    pub bookmarks: sqlx::types::Json<Vec<JournalBookmark>>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// Ponto de retorno de uma nota: a posição em caracteres no texto, que o
/// leitor usa para pular entre os trechos que quer reler.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct JournalBookmark {
    pub pos: usize,
}

/// Tipos de anotação aceitos em `journal_entries.kind`.
pub const JOURNAL_KINDS: [&str; 2] = ["session", "note"];

/// `true` se a string é um tipo de anotação válido.
pub fn is_valid_journal_kind(kind: &str) -> bool {
    JOURNAL_KINDS.contains(&kind)
}

/// Vínculo de uma nota com um card, uma ficha ou um alvo do catálogo (monstro,
/// magia, item, classe, espécie, antecedente ou talento): exatamente um dos
/// nove alvos vem preenchido.
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct JournalLink {
    pub id: Uuid,
    pub entry_id: Uuid,
    pub task_id: Option<Uuid>,
    /// Título do card vinculado (para exibir sem carregar as tarefas).
    pub task_title: Option<String>,
    /// Projeto do card vinculado; `None` nos demais alvos. O cliente usa para
    /// filtrar o vínculo pelo perfil ativo.
    pub task_project_id: Option<Uuid>,
    pub character_id: Option<Uuid>,
    /// Nome da ficha vinculada.
    pub character_name: Option<String>,
    pub monster_id: Option<Uuid>,
    /// Nome do monstro do bestiário.
    pub monster_name: Option<String>,
    pub spell_id: Option<Uuid>,
    /// Nome da magia.
    pub spell_name: Option<String>,
    pub item_id: Option<Uuid>,
    /// Nome do item do catálogo.
    pub item_name: Option<String>,
    pub class_id: Option<Uuid>,
    /// Nome da classe do PHB 2024 (o do livro, em inglês).
    pub class_name: Option<String>,
    pub species_id: Option<Uuid>,
    /// Nome da espécie do PHB 2024.
    pub species_name: Option<String>,
    pub background_id: Option<Uuid>,
    /// Nome do antecedente do PHB 2024.
    pub background_name: Option<String>,
    pub feat_id: Option<Uuid>,
    /// Nome do talento do PHB 2024.
    pub feat_name: Option<String>,
    pub created_at: DateTime<Utc>,
}

/// Cria um vínculo: informe um alvo — `task_id`, `character_id`, `monster_id`,
/// `spell_id`, `item_id`, `class_id`, `species_id`, `background_id` ou
/// `feat_id` —, nunca mais de um.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct CreateJournalLink {
    #[serde(default)]
    pub task_id: Option<Uuid>,
    #[serde(default)]
    pub character_id: Option<Uuid>,
    #[serde(default)]
    pub monster_id: Option<Uuid>,
    #[serde(default)]
    pub spell_id: Option<Uuid>,
    #[serde(default)]
    pub item_id: Option<Uuid>,
    #[serde(default)]
    pub class_id: Option<Uuid>,
    #[serde(default)]
    pub species_id: Option<Uuid>,
    #[serde(default)]
    pub background_id: Option<Uuid>,
    #[serde(default)]
    pub feat_id: Option<Uuid>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateJournalEntry {
    /// Data da anotação diária ou da sessão; ausente nas notas.
    #[serde(default)]
    pub entry_date: Option<NaiveDate>,
    /// Quando presente, a nota pertence à campanha.
    #[serde(default)]
    pub project_id: Option<Uuid>,
    #[serde(default)]
    pub title: Option<String>,
    /// `session` ou `note`; sem ele, a nota da campanha é sessão e a anotação
    /// diária é nota. `note` sem campanha e sem data é a nota solta, que só
    /// existe com o tipo explícito.
    #[serde(default)]
    pub kind: Option<String>,
    #[serde(default)]
    pub content: Option<String>,
    #[serde(default)]
    pub position: Option<f64>,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct UpdateJournalEntry {
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub content: Option<String>,
    #[serde(default)]
    pub position: Option<f64>,
    /// Arquiva/desarquiva a sessão.
    #[serde(default)]
    pub archived: Option<bool>,
    /// Campanha da sessão; `null` deixa a sessão sem campanha.
    #[serde(default, deserialize_with = "double_option")]
    pub project_id: Option<Option<Uuid>>,
    /// Data da sessão; `null` deixa a sessão sem data (a planejar).
    #[serde(default, deserialize_with = "double_option")]
    pub entry_date: Option<Option<NaiveDate>>,
    /// Troca entre sessão e nota de mundo.
    #[serde(default)]
    pub kind: Option<String>,
    /// Substitui os bookmarks da nota pela lista enviada.
    #[serde(default)]
    pub bookmarks: Option<sqlx::types::Json<Vec<JournalBookmark>>>,
}

// ---------------------------------------------------------------------------
// Encontro de combate
// ---------------------------------------------------------------------------

/// Um monstro dentro de um encontro, com a quantidade que entra na iniciativa.
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct EncounterMonster {
    pub id: Uuid,
    /// Card do encontro (tarefa da coluna Encontros).
    pub task_id: Uuid,
    pub monster_id: Uuid,
    pub quantity: i32,
    pub position: f64,
    /// Nome, CR e PV vêm do bestiário, para a lista do encontro.
    pub name: String,
    pub cr: String,
    pub hp_average: i32,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// Adiciona um monstro ao encontro. Se ele já estiver lá, soma a quantidade.
#[derive(Debug, Clone, Deserialize)]
pub struct AddEncounterMonster {
    pub monster_id: Uuid,
    /// Quantidade; padrão 1.
    #[serde(default)]
    pub quantity: Option<i32>,
}

/// Atualiza a quantidade de um monstro já no encontro.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct UpdateEncounterMonster {
    #[serde(default)]
    pub quantity: Option<i32>,
    #[serde(default)]
    pub position: Option<f64>,
}

// ---------------------------------------------------------------------------
// Ficha de NPC
// ---------------------------------------------------------------------------

/// Atitudes de um NPC em relação ao grupo.
pub const NPC_ATTITUDES: [&str; 5] = ["ally", "friendly", "neutral", "hostile", "unknown"];

/// Situação do NPC na ficção (independente do `completed` do card).
pub const NPC_STATUSES: [&str; 3] = ["alive", "dead", "missing"];

/// `true` se a string é uma atitude de NPC válida.
pub fn is_valid_npc_attitude(attitude: &str) -> bool {
    NPC_ATTITUDES.contains(&attitude)
}

/// `true` se a string é uma situação de NPC válida.
pub fn is_valid_npc_status(status: &str) -> bool {
    NPC_STATUSES.contains(&status)
}

/// Ficha de um NPC: uma linha por card da coluna `NPCs` da campanha.
///
/// O nome não está aqui: é o título do card (`tasks.title`). `monster_id`
/// apenas aponta para o stat block do bestiário usado quando o NPC entra no
/// combate; a ficha não guarda números próprios.
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct NpcSheet {
    pub id: Uuid,
    /// Card do NPC (tarefa da coluna NPCs).
    pub task_id: Uuid,
    pub alias: String,
    pub portrait_url: String,
    pub color: String,
    pub occupation: String,
    /// Card de facção do acervo (hoje, a coluna Misc guarda as facções).
    pub faction_id: Option<Uuid>,
    /// Título da facção (só leitura: vem do `JOIN`, como os títulos abaixo).
    #[serde(default)]
    pub faction_title: Option<String>,
    /// Card de local (coluna "Locais e regiões"), como o local do encontro.
    pub place_id: Option<Uuid>,
    /// Título do local (só leitura).
    #[serde(default)]
    pub place_title: Option<String>,
    /// `ally`, `friendly`, `neutral`, `hostile` ou `unknown`.
    pub attitude: String,
    /// `alive`, `dead` ou `missing`.
    pub status: String,
    /// Resumo de uma linha, exibido no card.
    pub summary: String,
    pub appearance: String,
    pub personality: String,
    pub motivation: String,
    pub history: String,
    /// Ganchos, vínculos e notas do mestre.
    pub hooks: String,
    pub monster_id: Option<Uuid>,
    /// Nome do stat block do bestiário (só leitura: vem do `JOIN` na consulta,
    /// para o card mostrar o combatente sem carregar o bestiário inteiro).
    #[serde(default)]
    pub monster_name: Option<String>,
    /// ND do stat block (só leitura, como `monster_name`).
    #[serde(default)]
    pub monster_cr: Option<String>,
    /// Espécie do catálogo do PHB 2024; `None` = não definida.
    pub species_id: Option<Uuid>,
    /// Classe do catálogo do PHB 2024 (uma só, sem multiclasse).
    pub class_id: Option<Uuid>,
    /// Nível na classe (1-20); `None` = não definido.
    pub class_level: Option<i32>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

// ---------------------------------------------------------------------------
// Loot do encontro (itens do catálogo + ouro)
// ---------------------------------------------------------------------------

/// Um item de loot: uma ficha do catálogo da Mesa (`dnd_items`), com a
/// quantidade que o grupo pode pegar no encontro.
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct LootItem {
    pub id: Uuid,
    /// Card do encontro.
    pub task_id: Uuid,
    /// Item do catálogo da Mesa.
    pub item_id: Uuid,
    pub quantity: i32,
    pub position: f64,
    /// Nome do item (em português quando já traduzido), para a lista do
    /// encontro.
    pub name: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// Campos ausentes são mantidos; `monster_id: null`, `species_id: null` e
/// `class_id: null` desfazem o vínculo (o nível da classe vai junto quando a
/// classe é removida). Os textos são gravados sem espaços nas pontas.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct UpdateNpcSheet {
    #[serde(default)]
    pub alias: Option<String>,
    #[serde(default)]
    pub portrait_url: Option<String>,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub occupation: Option<String>,
    #[serde(default, deserialize_with = "double_option")]
    pub faction_id: Option<Option<Uuid>>,
    #[serde(default, deserialize_with = "double_option")]
    pub place_id: Option<Option<Uuid>>,
    #[serde(default)]
    pub attitude: Option<String>,
    #[serde(default)]
    pub status: Option<String>,
    #[serde(default)]
    pub summary: Option<String>,
    #[serde(default)]
    pub appearance: Option<String>,
    #[serde(default)]
    pub personality: Option<String>,
    #[serde(default)]
    pub motivation: Option<String>,
    #[serde(default)]
    pub history: Option<String>,
    #[serde(default)]
    pub hooks: Option<String>,
    #[serde(default, deserialize_with = "double_option")]
    pub monster_id: Option<Option<Uuid>>,
    #[serde(default, deserialize_with = "double_option")]
    pub species_id: Option<Option<Uuid>>,
    #[serde(default, deserialize_with = "double_option")]
    pub class_id: Option<Option<Uuid>>,
    #[serde(default, deserialize_with = "double_option")]
    pub class_level: Option<Option<i32>>,
}

/// Adiciona um item ao loot do encontro.
#[derive(Debug, Clone, Deserialize)]
pub struct AddLootItem {
    pub item_id: Uuid,
    /// Quantidade; padrão 1.
    #[serde(default)]
    pub quantity: Option<i32>,
}

/// Entrega o loot do encontro a um PC: os itens viram equipamento da ficha e
/// o ouro vai para as moedas dela.
#[derive(Debug, Clone, Deserialize)]
pub struct GiveLootToCharacter {
    pub character_id: Uuid,
}

/// O que a entrega fez, para a mesa confirmar sem abrir a ficha.
#[derive(Debug, Clone, Serialize)]
pub struct LootTransfer {
    /// Itens criados na ficha (um por linha do loot).
    pub items: i64,
    /// Quantidade total de itens (soma das quantidades).
    pub total_items: i64,
    /// Peças de ouro somadas às moedas do personagem.
    pub gold: i32,
}

/// Atualiza a quantidade/ordem de um item do loot.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct UpdateLootItem {
    #[serde(default)]
    pub quantity: Option<i32>,
    #[serde(default)]
    pub position: Option<f64>,
}

// ---------------------------------------------------------------------------
// Combate (encontro ativo na mesa)
// ---------------------------------------------------------------------------

/// Condições do DnD 2024, como chaves. A `exhaustion` tem nível (fase 2); aqui
/// a lista serve para o menu de condições do combate.
pub const CONDITIONS: [&str; 15] = [
    "blinded",
    "charmed",
    "deafened",
    "exhaustion",
    "frightened",
    "grappled",
    "incapacitated",
    "invisible",
    "paralyzed",
    "petrified",
    "poisoned",
    "prone",
    "restrained",
    "stunned",
    "unconscious",
];

pub fn is_valid_condition(key: &str) -> bool {
    CONDITIONS.contains(&key)
}

/// Combate: a execução de um encontro (o card do encontro é o plano).
///
/// Um combate `active` por campanha; os `finished` ficam como histórico da
/// sessão em que aconteceram.
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct Combat {
    pub id: Uuid,
    /// Sessão em que o combate aconteceu.
    pub session_id: Option<Uuid>,
    /// Card do encontro que originou o combate.
    pub encounter_id: Option<Uuid>,
    pub name: String,
    pub round: i32,
    /// De quem é o turno; `None` = combate recém-criado, ninguém começou.
    pub turn_combatant_id: Option<Uuid>,
    /// `active` ou `finished`.
    pub status: String,
    pub started_at: DateTime<Utc>,
    pub finished_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// Uma criatura no combate: PC (ficha), monstro do bestiário ou NPC avulso.
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct Combatant {
    pub id: Uuid,
    pub combat_id: Uuid,
    /// Ficha do PC; `None` em monstros e NPCs.
    pub character_id: Option<Uuid>,
    /// Monstro do bestiário; `None` em PCs e NPCs.
    pub monster_id: Option<Uuid>,
    /// `pc`, `monster` ou `npc`.
    pub kind: String,
    pub name: String,
    pub initiative: i32,
    pub initiative_bonus: i32,
    pub hp_current: i32,
    pub hp_max: i32,
    pub hp_temp: i32,
    pub ac: i32,
    /// `[{key, rounds}]`; `rounds` nulo = até o mestre tirar.
    pub conditions: serde_json::Value,
    /// Nome da magia em que está concentrando; vazio = não concentra.
    pub concentrating: String,
    pub notes: String,
    pub position: f64,
    pub defeated: bool,
    /// XP da criatura, somado no resumo do fim do combate.
    pub xp: i32,
    /// Nível da magia que convocou esta criatura (0 = não é convocado).
    /// Resolve CA, PV e o dano "summonSpellLevel" do stat block.
    pub summon_level: i32,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// Condição ativa de um combatente.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CombatCondition {
    pub key: String,
    /// Rodadas restantes; `None` = sem prazo (o mestre remove na mão).
    #[serde(default)]
    pub rounds: Option<i32>,
}

/// Abre um combate a partir de um encontro.
#[derive(Debug, Clone, Deserialize)]
pub struct CreateCombat {
    /// Sessão em que o combate acontece (dá o nome e os PCs que entram).
    #[serde(default)]
    pub session_id: Option<Uuid>,
    /// Card do encontro; sem ele o combate nasce vazio.
    #[serde(default)]
    pub encounter_id: Option<Uuid>,
    #[serde(default)]
    pub name: Option<String>,
}

/// Atualiza o combate: nome, rodada, turno e situação.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct UpdateCombat {
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub round: Option<i32>,
    #[serde(default, deserialize_with = "double_option")]
    pub turn_combatant_id: Option<Option<Uuid>>,
    #[serde(default)]
    pub status: Option<String>,
    #[serde(default, deserialize_with = "double_option")]
    pub session_id: Option<Option<Uuid>>,
}

/// Adiciona uma criatura ao combate.
///
/// Com `monster_id`, nome/PV/CA/XP vêm do bestiário e `quantity` cria uma
/// instância por criatura. Com `character_id`, vem tudo da ficha. Sem nenhum
/// dos dois, é um NPC avulso e o nome é obrigatório.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct CreateCombatant {
    #[serde(default)]
    pub monster_id: Option<Uuid>,
    #[serde(default)]
    pub character_id: Option<Uuid>,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub hp_max: Option<i32>,
    #[serde(default)]
    pub hp_temp: Option<i32>,
    #[serde(default)]
    pub ac: Option<i32>,
    #[serde(default)]
    pub initiative: Option<i32>,
    #[serde(default)]
    pub initiative_bonus: Option<i32>,
    #[serde(default)]
    pub xp: Option<i32>,
    #[serde(default)]
    pub notes: Option<String>,
    /// Quantas cópias entram (monstros); padrão 1.
    #[serde(default)]
    pub quantity: Option<i32>,
}

impl CreateCombatant {
    /// Nome que substitui o do bestiário (ex.: o NPC que usa aquele stat block).
    pub fn label(&self) -> Option<String> {
        self.name
            .as_deref()
            .map(str::trim)
            .filter(|name| !name.is_empty())
            .map(str::to_string)
    }
}

/// Atualiza um combatente. Ausente = mantido.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct UpdateCombatant {
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub initiative: Option<i32>,
    #[serde(default)]
    pub initiative_bonus: Option<i32>,
    #[serde(default)]
    pub hp_current: Option<i32>,
    #[serde(default)]
    pub hp_max: Option<i32>,
    #[serde(default)]
    pub hp_temp: Option<i32>,
    #[serde(default)]
    pub ac: Option<i32>,
    /// Lista completa de condições (substitui a atual).
    #[serde(default)]
    pub conditions: Option<Vec<CombatCondition>>,
    #[serde(default)]
    pub concentrating: Option<String>,
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub position: Option<f64>,
    #[serde(default)]
    pub defeated: Option<bool>,
    /// Nível da magia do convocado; `0` = não é convocado.
    #[serde(default)]
    pub summon_level: Option<i32>,
}

/// Dano ou cura rápida. `amount` é sempre positivo; `heal` inverte o sentido.
#[derive(Debug, Clone, Deserialize)]
pub struct ApplyDamage {
    pub amount: i32,
    #[serde(default)]
    pub heal: bool,
}

/// Iniciativa de um combatente, já rolada pelo cliente.
#[derive(Debug, Clone, Deserialize)]
pub struct InitiativeRoll {
    pub combatant_id: Uuid,
    pub initiative: i32,
}

/// Rolagem de iniciativa em lote (o dado roda no cliente).
#[derive(Debug, Clone, Deserialize)]
pub struct RollInitiative {
    pub rolls: Vec<InitiativeRoll>,
}

// ---------------------------------------------------------------------------
// Canvas (mapa mental)
// ---------------------------------------------------------------------------

/// Um quadro livre onde se dispõem cards e notas (mapa mental).
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct Canvas {
    pub id: Uuid,
    pub name: String,
    /// Perfil dono do mapa (`me`, `her`, `shared` ou `dnd`).
    pub profile: String,
    /// Campanha do mapa (perfil `dnd`); `None` = mapa solto no perfil.
    pub project_id: Option<Uuid>,
    /// Posição de ordenação entre canvas (fractional index).
    pub position: f64,
    /// Cadeado: o mapa não aceita mudanças de layout (mover, redimensionar,
    /// ordem, conexões, traços, remoção). Conteúdo continua editável.
    pub locked: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// Um nó do canvas: um card (aponta para uma tarefa) ou uma nota (texto livre).
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct CanvasNode {
    pub id: Uuid,
    pub canvas_id: Uuid,
    /// `card`, `note` ou `image`.
    pub kind: String,
    /// Tarefa referenciada (apenas para `kind = "card"`).
    pub task_id: Option<Uuid>,
    /// Conteúdo da nota (apenas para `kind = "note"`).
    pub text: String,
    /// Cor em formato CSS (opcional).
    pub color: String,
    /// Arquivo enviado da imagem (`/media/...`); vazio fora de `kind = "image"`.
    pub image_url: String,
    /// Tamanho no mundo do canvas (0 fora de imagens, que se medem sozinhas).
    pub width: f64,
    pub height: f64,
    /// Ordem de sobreposição no mapa (menor = mais atrás).
    pub z: f64,
    pub x: f64,
    pub y: f64,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// Uma conexão dirigida entre dois nós do mesmo canvas.
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct CanvasEdge {
    pub id: Uuid,
    pub canvas_id: Uuid,
    pub from_node_id: Uuid,
    pub to_node_id: Uuid,
    pub label: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// Um traço livre desenhado com o lápis no canvas.
///
/// `points` é uma lista achatada de coordenadas do mundo: `[x0, y0, x1, y1, …]`.
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct CanvasStroke {
    pub id: Uuid,
    pub canvas_id: Uuid,
    #[sqlx(json)]
    pub points: Vec<f64>,
    pub color: String,
    pub width: f64,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// Conteúdo completo de um canvas (nós + conexões + traços).
#[derive(Debug, Clone, Serialize)]
pub struct CanvasGraph {
    pub nodes: Vec<CanvasNode>,
    pub edges: Vec<CanvasEdge>,
    pub strokes: Vec<CanvasStroke>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateCanvas {
    pub name: String,
    /// Perfil dono; padrão `me`.
    #[serde(default)]
    pub profile: Option<String>,
    /// Campanha do mapa (perfil `dnd`).
    #[serde(default)]
    pub project_id: Option<Uuid>,
    /// Quando omitida, vai para o fim da lista.
    #[serde(default)]
    pub position: Option<f64>,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct UpdateCanvas {
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub position: Option<f64>,
    /// Campanha do mapa; `null` desliga o vínculo.
    #[serde(default, deserialize_with = "double_option")]
    pub project_id: Option<Option<Uuid>>,
    /// Trava/destrava o layout do mapa.
    #[serde(default)]
    pub locked: Option<bool>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateCanvasNode {
    /// `card`, `note` ou `image`.
    pub kind: String,
    /// Tarefa referenciada; obrigatória quando `kind = "card"`.
    #[serde(default)]
    pub task_id: Option<Uuid>,
    #[serde(default)]
    pub text: Option<String>,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub image_url: Option<String>,
    /// Tamanho da imagem; obrigatório quando `kind = "image"`.
    #[serde(default)]
    pub width: Option<f64>,
    #[serde(default)]
    pub height: Option<f64>,
    #[serde(default)]
    pub z: Option<f64>,
    #[serde(default)]
    pub x: f64,
    #[serde(default)]
    pub y: f64,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct UpdateCanvasNode {
    #[serde(default)]
    pub x: Option<f64>,
    #[serde(default)]
    pub y: Option<f64>,
    #[serde(default)]
    pub text: Option<String>,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub width: Option<f64>,
    #[serde(default)]
    pub height: Option<f64>,
    #[serde(default)]
    pub z: Option<f64>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateCanvasEdge {
    pub from_node_id: Uuid,
    pub to_node_id: Uuid,
    #[serde(default)]
    pub label: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct UpdateCanvasEdge {
    #[serde(default)]
    pub label: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateCanvasStroke {
    /// Coordenadas achatadas `[x0, y0, x1, y1, …]` (pelo menos dois pontos).
    pub points: Vec<f64>,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub width: Option<f64>,
}

// ---------------------------------------------------------------------------
// Planta (módulo Plantas)
// ---------------------------------------------------------------------------

/// Uma planta: agrupa cards numa linha do tempo por dia. A data de início
/// ancora o cultivo (rótulo "Dia +N" e geração automática de cards a partir
/// do template).
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct Planta {
    pub id: Uuid,
    pub name: String,
    pub start_date: Option<NaiveDate>,
    /// Fase atual do cultivo (`None` = ainda não definida). Itens de fases
    /// anteriores à fase atual não geram mais cards futuros.
    pub current_fase_id: Option<Uuid>,
    /// `true` quando a planta tem itens no template de cultivo (usado para
    /// destacar essas plantas na lista).
    #[sqlx(skip)]
    pub has_cultivo: bool,
    pub archived: bool,
    pub position: f64,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreatePlanta {
    pub name: String,
    #[serde(default)]
    pub start_date: Option<NaiveDate>,
    #[serde(default)]
    pub position: Option<f64>,
}

/// Campos ausentes são mantidos; `start_date: null` limpa a data de início.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct UpdatePlanta {
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default, deserialize_with = "double_option")]
    pub start_date: Option<Option<NaiveDate>>,
    /// Fase atual do cultivo; `null` limpa (volta a gerar todas as fases).
    #[serde(default, deserialize_with = "double_option")]
    pub current_fase_id: Option<Option<Uuid>>,
    #[serde(default)]
    pub archived: Option<bool>,
    #[serde(default)]
    pub position: Option<f64>,
}

// ---------------------------------------------------------------------------
// Cultivo (fases e template de geração de cards)
// ---------------------------------------------------------------------------

/// Fase de um cultivo (ex.: plantar, germinar, florescer, colher).
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct PlantaFase {
    pub id: Uuid,
    pub planta_id: Uuid,
    pub name: String,
    pub position: i32,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreatePlantaFase {
    pub name: String,
    #[serde(default)]
    pub position: Option<i32>,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct UpdatePlantaFase {
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub position: Option<i32>,
}

/// Item do template de cultivo: um card gerado `offset_days` dias após o
/// início da planta, repetido `recurrence_count` vezes no total, espaçado por
/// `recurrence_interval` dias.
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct PlantaCultivo {
    pub id: Uuid,
    pub planta_id: Uuid,
    pub fase_id: Uuid,
    pub title: String,
    pub notes: String,
    pub offset_days: i32,
    /// Dias entre repetições. Sempre >= 1.
    pub recurrence_interval: i32,
    /// Quantidade total de cards gerados (1 = ocorrência única). Sempre >= 1.
    pub recurrence_count: i32,
    pub position: i32,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreatePlantaCultivo {
    pub fase_id: Uuid,
    pub title: String,
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub offset_days: Option<i32>,
    /// Dias entre repetições; padrão 1.
    #[serde(default)]
    pub recurrence_interval: Option<i32>,
    /// Quantidade total de cards ("vezes"); padrão 1 (ocorrência única).
    #[serde(default)]
    pub recurrence_count: Option<i32>,
    #[serde(default)]
    pub position: Option<i32>,
}

/// Campos ausentes são mantidos.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct UpdatePlantaCultivo {
    #[serde(default)]
    pub fase_id: Option<Uuid>,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub offset_days: Option<i32>,
    #[serde(default)]
    pub recurrence_interval: Option<i32>,
    #[serde(default)]
    pub recurrence_count: Option<i32>,
    #[serde(default)]
    pub position: Option<i32>,
}

/// Desloca o cultivo de uma planta em `days` dias (positivo = adiar).
/// Com `fase_id`, desloca apenas os itens da fase e das fases seguintes;
/// sem `fase_id`, desloca tudo (início e todos os cards não concluídos).
#[derive(Debug, Clone, Deserialize)]
pub struct ShiftPlanta {
    pub days: i32,
    #[serde(default)]
    pub fase_id: Option<Uuid>,
}

// ---------------------------------------------------------------------------
// Character (módulo Mesa / DnD)
// ---------------------------------------------------------------------------

/// Os seis atributos, na ordem em que aparecem na ficha.
pub const ABILITIES: [&str; 6] = [
    "strength",
    "dexterity",
    "constitution",
    "intelligence",
    "wisdom",
    "charisma",
];

/// As 18 perícias da ficha de 2024, agrupadas por atributo.
pub const SKILLS: [&str; 18] = [
    "athletics",
    "acrobatics",
    "sleight_of_hand",
    "stealth",
    "arcana",
    "history",
    "investigation",
    "nature",
    "religion",
    "animal_handling",
    "insight",
    "medicine",
    "perception",
    "survival",
    "deception",
    "intimidation",
    "performance",
    "persuasion",
];

/// Graus de proficiência de uma perícia.
pub const SKILL_PROFICIENCIES: [&str; 3] = ["none", "prof", "expert"];

/// Categorias de treinamento de armadura ("Equipment training").
pub const ARMOR_TRAINING_KEYS: [&str; 4] = ["light", "medium", "heavy", "shield"];

pub fn is_valid_ability(key: &str) -> bool {
    ABILITIES.contains(&key)
}

pub fn is_valid_skill(key: &str) -> bool {
    SKILLS.contains(&key)
}

pub fn is_valid_skill_proficiency(value: &str) -> bool {
    SKILL_PROFICIENCIES.contains(&value)
}

pub fn is_valid_armor_training(key: &str) -> bool {
    ARMOR_TRAINING_KEYS.contains(&key)
}

/// Moedas da ficha, na ordem da ficha.
pub const COIN_KEYS: [&str; 5] = ["cp", "sp", "ep", "gp", "pp"];

/// Níveis de espaço de magia (1 a 9).
pub const SPELL_LEVELS: i32 = 9;

pub fn is_valid_coin(key: &str) -> bool {
    COIN_KEYS.contains(&key)
}

/// Ficha de personagem: página 1 da ficha oficial de DnD 2024.
///
/// Listas repetíveis (armas, magias, características de classe, traços,
/// talentos, equipamento, sintonia) vivem em `character_entries`.
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct Character {
    pub id: Uuid,
    /// Campanha da ficha (`None` = ficha sem campanha). É etiqueta de filtro.
    pub campaign_id: Option<Uuid>,
    pub name: String,
    pub class: String,
    pub level: i32,
    pub subclass: String,
    pub species: String,
    pub background: String,
    /// Classe do catálogo; `None` = nome escrito à mão (homebrew).
    ///
    /// O texto em `class` continua sendo o que a ficha mostra; o id é a
    /// identidade que sobrevive a renomear ou retraduzir o catálogo.
    pub class_id: Option<Uuid>,
    /// Subclasse pelo nome do livro ("Path of the Berserker"); vazio = sem.
    ///
    /// As subclasses moram dentro do JSONB da classe, sem id: o nome do livro é
    /// o único identificador estável à tradução.
    pub subclass_key: String,
    /// Espécie do catálogo; `None` = escrita à mão.
    pub species_id: Option<Uuid>,
    /// Antecedente do catálogo; `None` = escrito à mão.
    pub background_id: Option<Uuid>,
    /// Memória do preenchimento automático (`0065_ficha_autofill.sql`):
    /// `{version, hp_mode, applied, choices}`.
    pub autofill: serde_json::Value,
    /// Usos gastos dos recursos de classe (`0067_ficha_recursos.sql`):
    /// `{"rage": 2}`. O teto vem do livro e não é gravado.
    pub resources: serde_json::Value,
    pub xp: i32,
    pub size: String,
    /// Texto livre ("9 m", "9 m, voo 18 m").
    pub speed: String,
    /// CA informada na ficha; `shield_bonus` é somado na exibição.
    pub ac: i32,
    pub shield_bonus: i32,
    pub hp_current: i32,
    pub hp_max: i32,
    pub hp_temp: i32,
    pub hit_dice_spent: i32,
    pub hit_dice_max: i32,
    pub death_saves_successes: i32,
    pub death_saves_failures: i32,
    pub heroic_inspiration: bool,
    /// Bônus de proficiência manual; `None` usa o cálculo por nível.
    pub proficiency_bonus: Option<i32>,
    pub initiative_bonus: i32,
    pub strength: i32,
    pub dexterity: i32,
    pub constitution: i32,
    pub intelligence: i32,
    pub wisdom: i32,
    pub charisma: i32,
    /// `{ability: amount}` do aumento de atributo do antecedente já aplicado
    /// (`{"con": 2, "wis": 1}`); `{}` = escolha ainda pendente.
    pub ability_increase: serde_json::Value,
    /// `{ability: bool}` com as resistências proficientes.
    pub saving_throws: serde_json::Value,
    /// `{skill: "none"|"prof"|"expert"}`.
    pub skills: serde_json::Value,
    /// `{light|medium|heavy|shield: bool}`.
    pub armor_training: serde_json::Value,
    pub weapon_profs: String,
    pub tool_profs: String,
    /// Resistências a dano em texto livre ("veneno", "fogo, frio").
    pub resistances: String,
    pub languages: String,
    pub appearance: String,
    pub backstory: String,
    pub alignment: String,
    pub equipment: String,
    /// `{cp, sp, ep, gp, pp}`.
    pub coins: serde_json::Value,
    pub spellcasting_ability: String,
    /// `{level: {total, expended}}` para os níveis 1 a 9.
    pub spell_slots: serde_json::Value,
    pub notes: String,
    pub portrait_url: String,
    pub color: String,
    pub position: f64,
    pub archived: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateCharacter {
    /// Campanha da ficha; opcional.
    #[serde(default)]
    pub campaign_id: Option<Uuid>,
    pub name: String,
    #[serde(default)]
    pub class: Option<String>,
    #[serde(default)]
    pub level: Option<i32>,
}

/// Campos ausentes são mantidos; `null` limpa os nuláveis.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct UpdateCharacter {
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub class: Option<String>,
    #[serde(default)]
    pub level: Option<i32>,
    #[serde(default)]
    pub subclass: Option<String>,
    #[serde(default)]
    pub species: Option<String>,
    #[serde(default)]
    pub background: Option<String>,
    /// `null` volta a ficha para classe escrita à mão.
    #[serde(default, deserialize_with = "double_option")]
    pub class_id: Option<Option<Uuid>>,
    /// Nome da subclasse no livro; string vazia limpa.
    #[serde(default)]
    pub subclass_key: Option<String>,
    /// `null` volta a ficha para espécie escrita à mão.
    #[serde(default, deserialize_with = "double_option")]
    pub species_id: Option<Option<Uuid>>,
    /// `null` volta a ficha para antecedente escrito à mão.
    #[serde(default, deserialize_with = "double_option")]
    pub background_id: Option<Option<Uuid>>,
    /// Snapshot do preenchimento automático; `{}` limpa a memória.
    #[serde(default)]
    pub autofill: Option<serde_json::Value>,
    /// Usos gastos dos recursos de classe; `{}` zera todos.
    #[serde(default)]
    pub resources: Option<serde_json::Value>,
    #[serde(default)]
    pub xp: Option<i32>,
    #[serde(default)]
    pub size: Option<String>,
    #[serde(default)]
    pub speed: Option<String>,
    #[serde(default)]
    pub ac: Option<i32>,
    #[serde(default)]
    pub shield_bonus: Option<i32>,
    #[serde(default)]
    pub hp_current: Option<i32>,
    #[serde(default)]
    pub hp_max: Option<i32>,
    #[serde(default)]
    pub hp_temp: Option<i32>,
    #[serde(default)]
    pub hit_dice_spent: Option<i32>,
    #[serde(default)]
    pub hit_dice_max: Option<i32>,
    #[serde(default)]
    pub death_saves_successes: Option<i32>,
    #[serde(default)]
    pub death_saves_failures: Option<i32>,
    #[serde(default)]
    pub heroic_inspiration: Option<bool>,
    #[serde(default, deserialize_with = "double_option")]
    pub proficiency_bonus: Option<Option<i32>>,
    #[serde(default)]
    pub initiative_bonus: Option<i32>,
    #[serde(default)]
    pub strength: Option<i32>,
    #[serde(default)]
    pub dexterity: Option<i32>,
    #[serde(default)]
    pub constitution: Option<i32>,
    #[serde(default)]
    pub intelligence: Option<i32>,
    #[serde(default)]
    pub wisdom: Option<i32>,
    #[serde(default)]
    pub charisma: Option<i32>,
    /// `{ability: amount}` do aumento de atributo do antecedente; `{}` limpa.
    #[serde(default)]
    pub ability_increase: Option<serde_json::Value>,
    #[serde(default)]
    pub saving_throws: Option<serde_json::Value>,
    #[serde(default)]
    pub skills: Option<serde_json::Value>,
    #[serde(default)]
    pub armor_training: Option<serde_json::Value>,
    #[serde(default)]
    pub weapon_profs: Option<String>,
    #[serde(default)]
    pub tool_profs: Option<String>,
    #[serde(default)]
    pub resistances: Option<String>,
    #[serde(default)]
    pub languages: Option<String>,
    #[serde(default)]
    pub appearance: Option<String>,
    #[serde(default)]
    pub backstory: Option<String>,
    #[serde(default)]
    pub alignment: Option<String>,
    #[serde(default)]
    pub equipment: Option<String>,
    /// `{cp, sp, ep, gp, pp}`.
    #[serde(default)]
    pub coins: Option<serde_json::Value>,
    /// Atributo de conjuração (vazio = não conjura).
    #[serde(default)]
    pub spellcasting_ability: Option<String>,
    /// `{level: {total, expended}}` para os níveis 1 a 9.
    #[serde(default)]
    pub spell_slots: Option<serde_json::Value>,
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub portrait_url: Option<String>,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub position: Option<f64>,
    #[serde(default)]
    pub archived: Option<bool>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateCharacterEntry {
    /// `feature`, `trait`, `feat`, `weapon`, `spell`, `equipment` ou `attunement`.
    pub kind: String,
    /// Vazio quando a magia vem do catálogo (`spell_id`): aí o nome é o do livro.
    #[serde(default)]
    pub name: String,
    /// Magia do catálogo: copia nome, nível, tempo, alcance e marcadores.
    #[serde(default)]
    pub spell_id: Option<Uuid>,
    /// Equipamento do catálogo: copia o nome e entra com quantidade 1.
    #[serde(default)]
    pub item_id: Option<Uuid>,
    /// Talento do catálogo: só vincula (o nome da ficha pode trazer a variante,
    /// como "Iniciado em Magia (Clérigo)").
    #[serde(default)]
    pub feat_id: Option<Uuid>,
    /// Espécie do catálogo que deu origem a um traço da ficha: só vincula.
    #[serde(default)]
    pub species_id: Option<Uuid>,
    /// `manual` (padrão) ou a fonte que derivou a linha do catálogo.
    #[serde(default)]
    pub origin: Option<String>,
    /// Identidade estável da linha derivada; `None` em linha escrita à mão.
    #[serde(default)]
    pub origin_key: Option<String>,
    #[serde(default)]
    pub level: Option<i32>,
    #[serde(default)]
    pub casting_time: Option<String>,
    #[serde(default)]
    pub range: Option<String>,
    #[serde(default)]
    pub concentration: Option<bool>,
    #[serde(default)]
    pub ritual: Option<bool>,
    #[serde(default)]
    pub material: Option<bool>,
    #[serde(default)]
    pub atk_bonus: Option<String>,
    #[serde(default)]
    pub damage: Option<String>,
    #[serde(default)]
    pub quantity: Option<i32>,
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub position: Option<i32>,
}

/// Campos ausentes são mantidos; `null` limpa os nuláveis.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct UpdateCharacterEntry {
    #[serde(default)]
    pub kind: Option<String>,
    #[serde(default)]
    pub name: Option<String>,
    /// `null` desfaz o vínculo e mantém o texto que ficou na ficha.
    #[serde(default, deserialize_with = "double_option")]
    pub spell_id: Option<Option<Uuid>>,
    /// Item do catálogo, quando a linha é equipamento e está vinculada.
    #[serde(default, deserialize_with = "double_option")]
    pub item_id: Option<Option<Uuid>>,
    /// `null` desfaz o vínculo e mantém o nome que ficou na ficha.
    #[serde(default, deserialize_with = "double_option")]
    pub feat_id: Option<Option<Uuid>>,
    /// `null` desfaz o vínculo do traço com a espécie e mantém o texto.
    #[serde(default, deserialize_with = "double_option")]
    pub species_id: Option<Option<Uuid>>,
    #[serde(default, deserialize_with = "double_option")]
    pub level: Option<Option<i32>>,
    #[serde(default, deserialize_with = "double_option")]
    pub casting_time: Option<Option<String>>,
    #[serde(default, deserialize_with = "double_option")]
    pub range: Option<Option<String>>,
    #[serde(default)]
    pub concentration: Option<bool>,
    #[serde(default)]
    pub ritual: Option<bool>,
    #[serde(default)]
    pub material: Option<bool>,
    #[serde(default, deserialize_with = "double_option")]
    pub atk_bonus: Option<Option<String>>,
    #[serde(default, deserialize_with = "double_option")]
    pub damage: Option<Option<String>>,
    #[serde(default, deserialize_with = "double_option")]
    pub quantity: Option<Option<i32>>,
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub position: Option<i32>,
}

/// Bloco repetível da ficha (`character_entries`).
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct CharacterEntry {
    pub id: Uuid,
    pub character_id: Uuid,
    /// `feature`, `trait`, `feat`, `weapon`, `spell`, `equipment` ou `attunement`.
    pub kind: String,
    pub name: String,
    /// Magia do catálogo, quando a linha é uma magia e está vinculada.
    pub spell_id: Option<Uuid>,
    /// Item do catálogo, quando a linha é equipamento e está vinculada.
    pub item_id: Option<Uuid>,
    /// Talento do catálogo, quando a linha é um talento e está vinculada.
    pub feat_id: Option<Uuid>,
    /// Espécie do catálogo, quando a linha é um traço vindo dela.
    pub species_id: Option<Uuid>,
    /// De onde a linha veio: `manual`, `class`, `subclass`, `species` ou
    /// `background`. Derivada do catálogo é recalculada; manual nunca é tocada.
    pub origin: String,
    /// Identidade estável da linha derivada (`class:<uuid>:Rage`); `None` em
    /// linha escrita à mão.
    pub origin_key: Option<String>,
    /// Magias: 0 = truque.
    pub level: Option<i32>,
    pub casting_time: Option<String>,
    pub range: Option<String>,
    pub concentration: bool,
    pub ritual: bool,
    pub material: bool,
    /// Armas: bônus de ataque ou DC.
    pub atk_bonus: Option<String>,
    pub damage: Option<String>,
    /// Equipamento: quantidade.
    pub quantity: Option<i32>,
    pub notes: String,
    pub position: i32,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    /// Resumo de combate da arma (`atk_bonus` + `damage` lidos juntos).
    ///
    /// Vazio nos outros tipos de bloco; é o que a ficha mostra como
    /// "+5 · 1d8 + 3 cortante · 1,5 m".
    #[sqlx(skip)]
    pub combat: Vec<CombatStat>,
}

impl CharacterEntry {
    /// Preenche `combat` (chamado depois do `SELECT`, já que é derivado).
    pub fn with_combat(mut self) -> Self {
        self.combat = weapon_combat(&self);
        self
    }
}

/// Tipos de bloco aceitos em `character_entries`.
pub const CHARACTER_ENTRY_KINDS: [&str; 7] = [
    "feature",
    "trait",
    "feat",
    "weapon",
    "spell",
    "equipment",
    "attunement",
];

pub fn is_valid_character_entry_kind(kind: &str) -> bool {
    CHARACTER_ENTRY_KINDS.contains(&kind)
}

/// De onde um bloco da ficha veio: a mão do jogador ou um catálogo.
pub const CHARACTER_ENTRY_ORIGINS: [&str; 5] =
    ["manual", "class", "subclass", "species", "background"];

pub fn is_valid_character_entry_origin(origin: &str) -> bool {
    CHARACTER_ENTRY_ORIGINS.contains(&origin)
}

/// Uma linha que a projeção do livro quer na ficha.
///
/// O cliente manda o que o catálogo diz (nome traduzido, texto quando é traço
/// curto) e a chave estável; o servidor só cria o que falta.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DerivedEntryInput {
    /// `feature`, `trait` ou `equipment`.
    pub kind: String,
    /// `class`, `subclass`, `species` ou `background`.
    pub origin: String,
    /// Identidade estável da linha (`class:<uuid>:Rage`,
    /// `equipment:class:A:0`).
    pub origin_key: String,
    pub name: String,
    #[serde(default)]
    pub notes: String,
    #[serde(default)]
    pub position: i32,
    /// Equipamento do catálogo: o item que o chip abre na ficha.
    #[serde(default)]
    pub item_id: Option<Uuid>,
    /// Equipamento: quantidade da linha ("4 Adagas").
    #[serde(default)]
    pub quantity: Option<i32>,
    /// Magia concedida: nome do livro em inglês ("cure wounds"). O servidor
    /// resolve no catálogo e copia nome traduzido, nível, tempo e marcadores.
    #[serde(default)]
    pub spell_name: Option<String>,
}

/// Reconciliação dos blocos derivados de uma ficha, numa transação só.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct ReconcileCharacterEntries {
    /// Linhas que devem existir: as que faltam são criadas, as que já existem
    /// não são tocadas (nome e texto podem ter sido editados na ficha).
    #[serde(default)]
    pub upsert: Vec<DerivedEntryInput>,
    /// Linhas derivadas que saem (intocadas e fora da projeção do nível).
    /// Linha escrita à mão (`origin_key` nulo) nunca é apagada por aqui.
    #[serde(default)]
    pub remove: Vec<Uuid>,
}

// ---------------------------------------------------------------------------
// Monster (bestiário da Mesa)
// ---------------------------------------------------------------------------

/// Tamanhos aceitos, como o livro abrevia: T (miúdo), S (pequeno), M (médio),
/// L (grande), H (enorme), G (gigante). O livro imprime combinações quando a
/// criatura tem dois tamanhos ("S/M" = pequena ou média); vazio em homebrew
/// não classificado.
pub const MONSTER_SIZES: [&str; 6] = ["T", "S", "M", "L", "H", "G"];

/// Tipos de criatura do livro. Vazio em homebrew não classificado.
pub const MONSTER_KINDS: [&str; 14] = [
    "aberration",
    "beast",
    "celestial",
    "construct",
    "dragon",
    "elemental",
    "fey",
    "fiend",
    "giant",
    "humanoid",
    "monstrosity",
    "ooze",
    "plant",
    "undead",
];

pub fn is_valid_monster_size(size: &str) -> bool {
    size.is_empty() || size.split('/').all(|part| MONSTER_SIZES.contains(&part))
}

pub fn is_valid_monster_kind(kind: &str) -> bool {
    kind.is_empty() || MONSTER_KINDS.contains(&kind)
}

/// Monstro do bestiário: o stat block do Monster Manual 2024.
///
/// `project_id` nulo é o bestiário global (importado do livro); preenchido, é
/// homebrew daquela campanha. Os blocos de texto (`traits`, `actions`, …) são
/// `[{name, body}]` em Markdown, na ordem do livro; `translation` repete a
/// mesma forma só nos campos já traduzidos.
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct Monster {
    pub id: Uuid,
    /// `None` = bestiário global; `Some` = homebrew da campanha.
    pub project_id: Option<Uuid>,
    pub name: String,
    /// T (miúdo) … G (gigante).
    pub size: String,
    /// humanoid, dragon, fiend, ooze…
    pub kind: String,
    /// Subtipo: `goblinoid`, `demon`, `chromatic`, `lycanthrope`…
    #[sqlx(json)]
    pub type_tags: Vec<String>,
    /// Códigos de alinhamento: `C`, `E`, `N`, `U` (sem alinhamento)…
    #[sqlx(json)]
    pub alignment: Vec<String>,
    /// Família que agrupa as variantes ("Goblins", "Chromatic Dragons").
    pub family: String,
    /// Livro de origem: `XMM` (Monster Manual 2024), `XPHB`, `XDMG`.
    pub source: String,
    pub source_page: Option<i32>,
    /// Nível de desafio como o livro imprime ("1/8", "17").
    pub cr: String,
    /// O mesmo CR em número, para ordenar e filtrar faixa.
    pub cr_value: f64,
    pub xp: i32,
    /// XP no covil, quando difere do normal.
    pub xp_lair: Option<i32>,
    pub proficiency_bonus: i32,
    pub ac: i32,
    /// CA que não é um número ("11 + o nível da magia").
    pub ac_note: String,
    pub hp_average: i32,
    /// Dado de vida ("19d12 + 133") ou a expressão de PV de um convocado.
    pub hp_formula: String,
    pub initiative_bonus: i32,
    /// Deslocamento em pés: `{walk, fly, swim, climb, burrow, hover, note}`.
    pub speed: serde_json::Value,
    pub strength: i32,
    pub dexterity: i32,
    pub constitution: i32,
    pub intelligence: i32,
    pub wisdom: i32,
    pub charisma: i32,
    /// Bônus de resistência só dos atributos proficientes: `{"dex": 6}`.
    pub saves: serde_json::Value,
    /// Bônus de perícia só das treinadas: `{"perception": 13}`.
    pub skills: serde_json::Value,
    pub passive_perception: i32,
    /// `[{kind, note}]`; `note` vazia quando não há exceção.
    pub resistances: serde_json::Value,
    pub immunities: serde_json::Value,
    pub vulnerabilities: serde_json::Value,
    pub condition_immunities: serde_json::Value,
    /// `[{type, range, note}]` com alcance em pés.
    pub senses: serde_json::Value,
    #[sqlx(json)]
    pub languages: Vec<String>,
    #[sqlx(json)]
    pub gear: Vec<String>,
    #[sqlx(json)]
    pub environment: Vec<String>,
    #[sqlx(json)]
    pub treasure: Vec<String>,
    /// `[{name, body}]` em Markdown.
    pub traits: serde_json::Value,
    pub actions: serde_json::Value,
    pub bonus_actions: serde_json::Value,
    pub reactions: serde_json::Value,
    pub legendary_actions: serde_json::Value,
    /// Usos de ação lendária por rodada (0 = não tem).
    pub legendary_uses: i32,
    /// Usos no covil; 0 = igual a `legendary_uses`.
    pub legendary_uses_lair: i32,
    pub lair_actions: String,
    pub regional_effects: String,
    /// Campos já traduzidos para pt-BR, na mesma forma dos originais.
    pub translation: serde_json::Value,
    pub translated_at: Option<DateTime<Utc>>,
    pub notes: String,
    pub portrait_url: String,
    pub color: String,
    pub position: f64,
    pub archived: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    /// Golpes do stat block, derivados de `actions`/`bonus_actions` (com a
    /// tradução no lugar) a cada leitura — não é coluna.
    ///
    /// É o resumo que a mesa consulta no meio da rodada: bônus, dados, tipo de
    /// dano, alcance e resistência, no mesmo formato da magia e da arma.
    #[sqlx(skip)]
    pub combat: Vec<CombatStat>,
}

impl Monster {
    /// Preenche `combat` (chamado depois do `SELECT`, já que é derivado).
    pub fn with_combat(mut self) -> Self {
        self.combat = monster_combat(&self);
        self
    }
}

/// Monstro sem os blocos de texto, para a lista do bestiário.
///
/// A lista carrega centenas de monstros; o stat block inteiro (traços, ações,
/// covil) só vem no `GET /monsters/{id}`, quando o card é aberto.
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct MonsterSummary {
    pub id: Uuid,
    pub project_id: Option<Uuid>,
    pub name: String,
    pub size: String,
    pub kind: String,
    #[sqlx(json)]
    pub type_tags: Vec<String>,
    #[sqlx(json)]
    pub alignment: Vec<String>,
    pub family: String,
    pub source: String,
    pub cr: String,
    pub cr_value: f64,
    pub xp: i32,
    pub xp_lair: Option<i32>,
    pub proficiency_bonus: i32,
    pub ac: i32,
    pub ac_note: String,
    pub hp_average: i32,
    pub hp_formula: String,
    pub initiative_bonus: i32,
    pub speed: serde_json::Value,
    pub passive_perception: i32,
    /// Só para os chips do card compacto.
    pub immunities: serde_json::Value,
    pub resistances: serde_json::Value,
    pub vulnerabilities: serde_json::Value,
    pub condition_immunities: serde_json::Value,
    #[sqlx(json)]
    pub environment: Vec<String>,
    pub legendary_uses: i32,
    pub archived: bool,
    pub color: String,
    pub portrait_url: String,
    pub position: f64,
    /// Quando foi traduzido; `None` = ainda em inglês.
    pub translated_at: Option<DateTime<Utc>>,
    pub updated_at: DateTime<Utc>,
    /// Nome em pt-BR, quando já traduzido (a tradução guarda o nome junto do
    /// stat block desde a primeira rodada de nomes).
    #[sqlx(skip)]
    pub translated_name: Option<String>,
    /// O golpe que representa o monstro no card (o de maior dano médio).
    #[sqlx(skip)]
    pub combat_head: Option<CombatStat>,
    /// Blocos de onde `combat_head` sai: lidos do banco, não vão para a tela.
    #[serde(skip)]
    pub actions: serde_json::Value,
    #[serde(skip)]
    pub bonus_actions: serde_json::Value,
    #[serde(skip)]
    pub translation: serde_json::Value,
}

impl MonsterSummary {
    /// Preenche `combat_head` a partir dos blocos lidos junto da lista.
    pub fn with_combat(mut self) -> Self {
        let stats = combat_from_blocks(&self.actions, &self.bonus_actions, &self.translation);
        self.combat_head = principal_combat(&stats);
        self.translated_name = translated_name(&self.translation);
        self
    }
}

/// Nome em pt-BR guardado dentro da tradução (`{"name": "…"}`), se houver.
pub fn translated_name(translation: &serde_json::Value) -> Option<String> {
    translation
        .get("name")
        .and_then(serde_json::Value::as_str)
        .map(str::trim)
        .filter(|name| !name.is_empty())
        .map(str::to_string)
}

/// Campos editáveis de um monstro. Ausentes são mantidos no PATCH e ficam no
/// padrão da tabela no POST.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct MonsterPatch {
    #[serde(default)]
    pub size: Option<String>,
    #[serde(default)]
    pub kind: Option<String>,
    #[serde(default)]
    pub type_tags: Option<Vec<String>>,
    #[serde(default)]
    pub alignment: Option<Vec<String>>,
    #[serde(default)]
    pub family: Option<String>,
    #[serde(default)]
    pub source: Option<String>,
    #[serde(default, deserialize_with = "double_option")]
    pub source_page: Option<Option<i32>>,
    #[serde(default)]
    pub cr: Option<String>,
    #[serde(default)]
    pub cr_value: Option<f64>,
    #[serde(default)]
    pub xp: Option<i32>,
    #[serde(default, deserialize_with = "double_option")]
    pub xp_lair: Option<Option<i32>>,
    #[serde(default)]
    pub proficiency_bonus: Option<i32>,
    #[serde(default)]
    pub ac: Option<i32>,
    #[serde(default)]
    pub ac_note: Option<String>,
    #[serde(default)]
    pub hp_average: Option<i32>,
    #[serde(default)]
    pub hp_formula: Option<String>,
    #[serde(default)]
    pub initiative_bonus: Option<i32>,
    #[serde(default)]
    pub speed: Option<serde_json::Value>,
    #[serde(default)]
    pub strength: Option<i32>,
    #[serde(default)]
    pub dexterity: Option<i32>,
    #[serde(default)]
    pub constitution: Option<i32>,
    #[serde(default)]
    pub intelligence: Option<i32>,
    #[serde(default)]
    pub wisdom: Option<i32>,
    #[serde(default)]
    pub charisma: Option<i32>,
    #[serde(default)]
    pub saves: Option<serde_json::Value>,
    #[serde(default)]
    pub skills: Option<serde_json::Value>,
    #[serde(default)]
    pub passive_perception: Option<i32>,
    #[serde(default)]
    pub resistances: Option<serde_json::Value>,
    #[serde(default)]
    pub immunities: Option<serde_json::Value>,
    #[serde(default)]
    pub vulnerabilities: Option<serde_json::Value>,
    #[serde(default)]
    pub condition_immunities: Option<serde_json::Value>,
    #[serde(default)]
    pub senses: Option<serde_json::Value>,
    #[serde(default)]
    pub languages: Option<Vec<String>>,
    #[serde(default)]
    pub gear: Option<Vec<String>>,
    #[serde(default)]
    pub environment: Option<Vec<String>>,
    #[serde(default)]
    pub treasure: Option<Vec<String>>,
    #[serde(default)]
    pub traits: Option<serde_json::Value>,
    #[serde(default)]
    pub actions: Option<serde_json::Value>,
    #[serde(default)]
    pub bonus_actions: Option<serde_json::Value>,
    #[serde(default)]
    pub reactions: Option<serde_json::Value>,
    #[serde(default)]
    pub legendary_actions: Option<serde_json::Value>,
    #[serde(default)]
    pub legendary_uses: Option<i32>,
    #[serde(default)]
    pub legendary_uses_lair: Option<i32>,
    #[serde(default)]
    pub lair_actions: Option<String>,
    #[serde(default)]
    pub regional_effects: Option<String>,
    /// Campos traduzidos; ao gravar, `translated_at` passa a `now()`.
    #[serde(default)]
    pub translation: Option<serde_json::Value>,
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub portrait_url: Option<String>,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub position: Option<f64>,
    #[serde(default)]
    pub archived: Option<bool>,
}

/// Criação: `name` e o resto opcional. Sem `project_id`, nasce no bestiário
/// global; com ele, é homebrew da campanha.
#[derive(Debug, Clone, Deserialize)]
pub struct CreateMonster {
    pub name: String,
    #[serde(default)]
    pub project_id: Option<Uuid>,
    #[serde(flatten)]
    pub patch: MonsterPatch,
}

/// Alteração parcial de um monstro.
pub type UpdateMonster = MonsterPatch;

/// Destino de uma cópia do bestiário global para a campanha.
#[derive(Debug, Clone, Deserialize)]
pub struct DuplicateMonster {
    pub project_id: Uuid,
}

/// XP por nível de desafio, como o livro imprime a tabela.
pub const CR_XP: [(f64, i32); 34] = [
    (0.0, 10),
    (0.125, 25),
    (0.25, 50),
    (0.5, 100),
    (1.0, 200),
    (2.0, 450),
    (3.0, 700),
    (4.0, 1100),
    (5.0, 1800),
    (6.0, 2300),
    (7.0, 2900),
    (8.0, 3900),
    (9.0, 5000),
    (10.0, 5900),
    (11.0, 7200),
    (12.0, 8400),
    (13.0, 10000),
    (14.0, 11500),
    (15.0, 13000),
    (16.0, 15000),
    (17.0, 18000),
    (18.0, 20000),
    (19.0, 22000),
    (20.0, 25000),
    (21.0, 33000),
    (22.0, 41000),
    (23.0, 50000),
    (24.0, 62000),
    (25.0, 75000),
    (26.0, 90000),
    (27.0, 105000),
    (28.0, 120000),
    (29.0, 135000),
    (30.0, 155000),
];

/// Converte o CR impresso ("1/8", "17") no número usado para ordenar e
/// filtrar. `None` para CR vazio ou fora da tabela.
pub fn cr_to_value(cr: &str) -> Option<f64> {
    let cr = cr.trim();
    if cr.is_empty() {
        return None;
    }
    if let Some((numerator, denominator)) = cr.split_once('/') {
        let numerator = numerator.trim().parse::<f64>().ok()?;
        let denominator = denominator.trim().parse::<f64>().ok()?;
        if denominator == 0.0 {
            return None;
        }
        return Some(numerator / denominator);
    }
    cr.parse::<f64>().ok()
}

/// XP do CR, pela tabela do livro.
pub fn xp_for_cr(cr_value: f64) -> Option<i32> {
    CR_XP
        .iter()
        .find(|(value, _)| (value - cr_value).abs() < f64::EPSILON)
        .map(|(_, xp)| *xp)
}

/// Bônus de proficiência de um CR: 2 até o CR 4, e 1 a cada 4 CRs depois.
pub fn proficiency_bonus_for_cr(cr_value: f64) -> i32 {
    let step = ((cr_value.max(0.0) - 4.0) / 4.0).ceil() as i32;
    2 + step.max(0)
}

/// Um bloco do stat block já traduzido: nome e texto em Markdown.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct MonsterBlockText {
    pub name: String,
    pub body: String,
}

/// Blocos do stat block em pt-BR, na mesma forma e ordem dos originais.
///
/// Campo ausente volta a ser exibido em inglês: a tradução é por bloco, e o
/// DM pode revisar (e salvar) só o que foi traduzido.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct MonsterTranslation {
    #[serde(default)]
    pub traits: Vec<MonsterBlockText>,
    #[serde(default)]
    pub actions: Vec<MonsterBlockText>,
    #[serde(default)]
    pub bonus_actions: Vec<MonsterBlockText>,
    #[serde(default)]
    pub reactions: Vec<MonsterBlockText>,
    #[serde(default)]
    pub legendary_actions: Vec<MonsterBlockText>,
    #[serde(default)]
    pub lair_actions: String,
    #[serde(default)]
    pub regional_effects: String,
}

// ---------------------------------------------------------------------------
// Classe (catálogo do PHB 2024)
// ---------------------------------------------------------------------------

/// Classe do Player's Handbook 2024, com subclasses, tabela 1-20 e
/// características.
///
/// É catálogo global, como o bestiário: vem do livro pelo import e a campanha
/// só acrescenta `notes`, cor, ordem e arquivamento. `level_table`, `features`
/// e `subclasses` são `jsonb` porque o card abre com tudo junto e ninguém
/// filtra por dentro deles.
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct DndClass {
    pub id: Uuid,
    /// Livro de origem; hoje só `XPHB`.
    pub source: String,
    pub name: String,
    pub source_page: Option<i32>,
    /// Dado de vida: 6, 8, 10 ou 12.
    pub hit_die: i32,
    /// Atributos principais como códigos: `str`, `dex`, `wis`…
    #[sqlx(json)]
    pub primary_abilities: Vec<String>,
    /// Resistências em que a classe é proficiente.
    #[sqlx(json)]
    pub saving_throws: Vec<String>,
    /// Treinamento de armadura: `light`, `medium`, `heavy`, `shield`.
    #[sqlx(json)]
    pub armor_training: Vec<String>,
    /// Armas como o livro imprime (texto, nem toda proficiência vira código).
    #[sqlx(json)]
    pub weapon_proficiencies: Vec<String>,
    #[sqlx(json)]
    pub tool_proficiencies: Vec<String>,
    /// Quantas perícias a classe deixa escolher.
    pub skill_count: i32,
    /// Lista de onde escolher (`animal_handling`…); vazia = qualquer perícia.
    #[sqlx(json)]
    pub skill_options: Vec<String>,
    /// Equipamento inicial em Markdown, com as opções A/B do livro.
    pub starting_equipment: String,
    /// Conjuração: `{ability, progression}`; vazio se a classe não conjura.
    pub spellcasting: serde_json::Value,
    /// Título do livro para a subclasse ("Primal Path").
    pub subclass_title: String,
    /// Níveis em que a subclasse dá característica.
    #[sqlx(json)]
    #[sqlx(json)]
    pub subclass_levels: Vec<i32>,
    pub description: String,
    /// `{groups: [{title, columns, rows}]}`.
    pub level_table: serde_json::Value,
    /// `[{level, name, body}]` em Markdown.
    pub features: serde_json::Value,
    /// `[{name, short_name, page, description, features}]`.
    pub subclasses: serde_json::Value,
    /// Tradução pt-BR com a mesma forma do original; `{}` = só em inglês.
    pub translation: serde_json::Value,
    /// Quando o texto foi traduzido; `None` = ainda em inglês.
    pub translated_at: Option<DateTime<Utc>>,
    pub notes: String,
    pub color: String,
    pub position: f64,
    pub archived: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// Campos editáveis de uma classe. O resto é do livro: reimportar sobrescreve.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct DndClassPatch {
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub position: Option<f64>,
    #[serde(default)]
    pub archived: Option<bool>,
    /// Tradução pt-BR (mesma forma do original). `{}` volta a ficha ao inglês.
    #[serde(default)]
    pub translation: Option<serde_json::Value>,
}

// ---------------------------------------------------------------------------
// Espécie (catálogo do PHB 2024)
// ---------------------------------------------------------------------------

/// Espécie do Player's Handbook 2024, com os traços e o texto do livro.
///
/// Catálogo global, como as classes: o import preenche e a campanha só
/// acrescenta `notes`, cor, ordem e arquivamento. As linhagens (Drow, Alto
/// Elfo, Legado Infernal…) são tabelas dentro dos traços, não fichas à parte.
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct DndSpecies {
    pub id: Uuid,
    /// Livro de origem; hoje só `XPHB`.
    pub source: String,
    pub name: String,
    pub source_page: Option<i32>,
    /// Tipo de criatura: `humanoid` (o livro admite mais de um).
    #[sqlx(json)]
    pub creature_types: Vec<String>,
    /// Tamanho abreviado: `M`, `S` ou a escolha `S/M`.
    pub size: String,
    /// Deslocamento em pés.
    pub speed: i32,
    /// Alcance da visão no escuro em pés; 0 = sem visão no escuro.
    pub darkvision: i32,
    /// Resistências fixas a dano (`poison`).
    #[sqlx(json)]
    pub resist: Vec<String>,
    /// Resistência à escolha (Draconato, Tiefling): os tipos possíveis.
    #[sqlx(json)]
    pub resist_choices: Vec<String>,
    /// Quantas perícias a espécie deixa escolher.
    pub skill_count: i32,
    /// Lista de onde escolher; vazia = qualquer perícia.
    #[sqlx(json)]
    pub skill_options: Vec<String>,
    pub description: String,
    /// `[{name, body}]` em Markdown, na ordem do livro.
    pub traits: serde_json::Value,
    /// Tradução pt-BR com a mesma forma do original; `{}` = só em inglês.
    pub translation: serde_json::Value,
    /// Quando o texto foi traduzido; `None` = ainda em inglês.
    pub translated_at: Option<DateTime<Utc>>,
    pub notes: String,
    pub color: String,
    pub position: f64,
    pub archived: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// Campos editáveis de uma espécie. O resto é do livro: reimportar sobrescreve.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct DndSpeciesPatch {
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub position: Option<f64>,
    #[serde(default)]
    pub archived: Option<bool>,
    /// Tradução pt-BR (mesma forma do original). `{}` volta a ficha ao inglês.
    #[serde(default)]
    pub translation: Option<serde_json::Value>,
}

// ---------------------------------------------------------------------------
// Antecedente (catálogo do PHB 2024)
// ---------------------------------------------------------------------------

/// Antecedente do Player's Handbook 2024, com os traços e o texto do livro.
///
/// Catálogo global, como as classes e as espécies: o import preenche e a
/// campanha só acrescenta `notes`, cor, ordem e arquivamento. A coluna
/// Background do board mostra este catálogo.
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct DndBackground {
    pub id: Uuid,
    /// Livro de origem; hoje só `XPHB`.
    pub source: String,
    pub name: String,
    pub source_page: Option<i32>,
    /// Aumentos de atributo: `[{from: ["int","wis","cha"], weights: [2,1]}]`.
    pub abilities: serde_json::Value,
    /// União dos atributos possíveis, para busca.
    #[sqlx(json)]
    pub ability_options: Vec<String>,
    /// Talento de origem, com a escolha: "Magic Initiate (Cleric)".
    pub feat: String,
    /// Perícias e ferramentas fixas do antecedente.
    #[sqlx(json)]
    pub skills: Vec<String>,
    #[sqlx(json)]
    pub tools: Vec<String>,
    /// Equipamento inicial em Markdown, com as opções A/B do livro.
    pub equipment: String,
    /// Texto de apresentação (o "fluff" do livro).
    pub description: String,
    /// A lista de traços do livro em Markdown.
    pub body: String,
    /// Tradução pt-BR com a mesma forma do original; `{}` = só em inglês.
    pub translation: serde_json::Value,
    /// Quando o texto foi traduzido; `None` = ainda em inglês.
    pub translated_at: Option<DateTime<Utc>>,
    pub notes: String,
    pub color: String,
    pub position: f64,
    pub archived: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// Campos editáveis de um antecedente. O resto é do livro: reimportar
/// sobrescreve.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct DndBackgroundPatch {
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub position: Option<f64>,
    #[serde(default)]
    pub archived: Option<bool>,
    /// Tradução pt-BR (mesma forma do original). `{}` volta a ficha ao inglês.
    #[serde(default)]
    pub translation: Option<serde_json::Value>,
}

// ---------------------------------------------------------------------------
// Talento (catálogo do PHB 2024)
// ---------------------------------------------------------------------------

/// Categorias de talento do livro: O origem, G geral, FS estilo de luta e EB
/// dádiva épica. Vazio em talento de casa ainda não classificado.
pub const FEAT_CATEGORIES: [&str; 4] = ["O", "G", "FS", "EB"];

pub fn is_valid_feat_category(category: &str) -> bool {
    category.is_empty() || FEAT_CATEGORIES.contains(&category)
}

/// Talento do Player's Handbook 2024.
///
/// Catálogo global, como as classes: o import preenche e a campanha só
/// acrescenta `notes`, cor, ordem e arquivamento. A coluna Feats do board
/// mostra este catálogo.
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct DndFeat {
    pub id: Uuid,
    /// Livro de origem; hoje só `XPHB`.
    pub source: String,
    pub name: String,
    pub source_page: Option<i32>,
    /// Código da categoria (`O`, `G`, `FS`, `EB`).
    pub category: String,
    /// Pré-requisito como o livro imprime ("Level 4, Charisma 13").
    pub prerequisite: String,
    /// "Repeatable": pode ser escolhido mais de uma vez.
    pub repeatable: bool,
    /// Benefícios do talento em Markdown.
    pub body: String,
    /// Tradução pt-BR com a mesma forma do original; `{}` = só em inglês.
    pub translation: serde_json::Value,
    /// Quando o texto foi traduzido; `None` = ainda em inglês.
    pub translated_at: Option<DateTime<Utc>>,
    pub notes: String,
    pub color: String,
    pub position: f64,
    pub archived: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// Campos editáveis de um talento. O resto é do livro: reimportar sobrescreve.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct DndFeatPatch {
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub position: Option<f64>,
    #[serde(default)]
    pub archived: Option<bool>,
    /// Tradução pt-BR (mesma forma do original). `{}` volta a ficha ao inglês.
    #[serde(default)]
    pub translation: Option<serde_json::Value>,
}

// ---------------------------------------------------------------------------
// Item (catálogo de equipamento e itens mágicos da Mesa)
// ---------------------------------------------------------------------------

/// Tipos de item do catálogo: `gear` (equipamento do PHB 2024) e `magic`
/// (item mágico do DMG 2024).
pub const ITEM_KINDS: [&str; 2] = ["gear", "magic"];

pub fn is_valid_item_kind(kind: &str) -> bool {
    ITEM_KINDS.contains(&kind)
}

/// Equipamento ou item mágico do livro.
///
/// Mesma forma dos outros catálogos: global, vem do import e o mestre só
/// acrescenta `notes`, cor, ordem e arquivamento. Aparece na aba Itens da Mesa
/// e é daqui que sai o loot dos encontros — o equipamento é o item.
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct DndItem {
    pub id: Uuid,
    /// Livro de origem: `XPHB` (equipamento) ou `XDMG` (item mágico).
    pub source: String,
    pub name: String,
    pub source_page: Option<i32>,
    /// `gear` ou `magic`.
    pub kind: String,
    /// Código do tipo no livro (`M`, `MA`, `WD`, `RG`…).
    pub type_code: String,
    /// Rótulo do tipo por extenso ("Melee Weapon", "Wand").
    pub item_type: String,
    /// Raridade como o livro imprime; vazio no equipamento mundano.
    pub rarity: String,
    /// Sintonização impressa ("Requires Attunement by a Spellcaster"); vazio
    /// quando o item não pede sintonização.
    pub attunement: String,
    /// Peso em libras; `None` quando o livro não imprime.
    pub weight: Option<f64>,
    /// Preço em moedas de cobre (1500 = 15 PO); `None` no item sem preço.
    pub value_cp: Option<i32>,
    /// Dano da arma: "1d8 slashing" (com "1d10 versatile" quando há).
    pub damage: String,
    /// Alcance da arma à distância: "150/600 feet".
    pub range: String,
    /// Propriedades da arma por extenso: Finesse, Light, Two-Handed…
    #[sqlx(json)]
    pub properties: Vec<String>,
    /// Maestria de arma do PHB 2024: Cleave, Graze, Nick, Push, Sap…
    #[sqlx(json)]
    pub mastery: Vec<String>,
    /// CA da armadura/escudo: "11 + Dex modifier", "16", "+2".
    pub armor_class: String,
    /// Força mínima da armadura pesada.
    pub strength_req: Option<i32>,
    /// Desvantagem em Furtividade com a armadura.
    pub stealth_disadvantage: bool,
    /// Texto do livro em Markdown.
    pub body: String,
    /// Tradução pt-BR com a mesma forma do original; `{}` = só em inglês.
    pub translation: serde_json::Value,
    /// Quando o texto foi traduzido; `None` = ainda em inglês.
    pub translated_at: Option<DateTime<Utc>>,
    pub notes: String,
    pub color: String,
    pub position: f64,
    pub archived: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// Campos editáveis de um item. O resto é do livro: reimportar sobrescreve.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct DndItemPatch {
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub position: Option<f64>,
    #[serde(default)]
    pub archived: Option<bool>,
    /// Tradução pt-BR (mesma forma do original). `{}` volta a ficha ao inglês.
    #[serde(default)]
    pub translation: Option<serde_json::Value>,
}

/// Item sem o texto, para a lista da aba Itens.
///
/// São 682 fichas e o texto do livro é o grosso delas: o `body` só vem no
/// `GET /items/{id}`, quando o card é aberto — como no bestiário.
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct DndItemSummary {
    pub id: Uuid,
    pub source: String,
    pub name: String,
    pub source_page: Option<i32>,
    pub kind: String,
    pub type_code: String,
    pub item_type: String,
    pub rarity: String,
    pub attunement: String,
    pub weight: Option<f64>,
    pub value_cp: Option<i32>,
    pub damage: String,
    pub range: String,
    #[sqlx(json)]
    pub properties: Vec<String>,
    #[sqlx(json)]
    pub mastery: Vec<String>,
    pub armor_class: String,
    pub strength_req: Option<i32>,
    pub stealth_disadvantage: bool,
    pub color: String,
    pub position: f64,
    pub archived: bool,
    pub updated_at: DateTime<Utc>,
    /// Quando o item foi traduzido; `None` = ainda em inglês.
    pub translated_at: Option<DateTime<Utc>>,
    /// Nome em pt-BR já resolvido na consulta, para o card da aba Itens.
    pub translated_name: Option<String>,
}

// ---------------------------------------------------------------------------
// Spell (catálogo de magias da Mesa)
// ---------------------------------------------------------------------------

/// Escolas de magia nos códigos do livro: A abjuração, C conjuração,
/// D adivinhação, E encantamento, I ilusão, N necromancia, T transmutação e
/// V evocação. Vazio em magia de casa ainda não classificada.
pub const SPELL_SCHOOLS: [&str; 8] = ["A", "C", "D", "E", "I", "N", "T", "V"];

pub fn is_valid_spell_school(school: &str) -> bool {
    school.is_empty() || SPELL_SCHOOLS.contains(&school)
}

/// Nível da magia: 0 é truque, 9 é o topo.
pub fn is_valid_spell_level(level: i32) -> bool {
    (0..=9).contains(&level)
}

/// Magia do catálogo: a ficha inteira (tempo, alcance, componentes, texto).
///
/// `project_id` nulo é o catálogo global (importado do Player's Handbook);
/// preenchido, é magia de casa daquela campanha. `body` e `higher_level` são
/// Markdown na ordem do livro, e `translation` repete só o que já foi
/// traduzido para pt-BR.
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct Spell {
    pub id: Uuid,
    /// `None` = catálogo global; `Some` = magia de casa da campanha.
    pub project_id: Option<Uuid>,
    pub name: String,
    /// Livro de origem: `XPHB` (PHB 2024) ou `PHB` (PHB 2014).
    pub source: String,
    pub source_page: Option<i32>,
    /// 0 = truque.
    pub level: i32,
    /// Código da escola (`A`…`V`).
    pub school: String,
    /// "1 action", "1 reaction, which you take when…".
    pub casting_time: String,
    /// Alcance como o livro imprime, em pés ("Self", "Touch", "150 feet").
    pub range: String,
    /// Componentes impressos: "V, S, M (a ball of bat guano and sulfur)".
    pub components: String,
    /// Só o texto do material.
    pub material: String,
    pub duration: String,
    pub concentration: bool,
    pub ritual: bool,
    /// `ranged`/`melee` quando a magia pede teste de ataque.
    #[sqlx(json)]
    pub attack: Vec<String>,
    /// Atributos do teste de resistência: `dexterity`.
    #[sqlx(json)]
    pub saving_throw: Vec<String>,
    #[sqlx(json)]
    pub damage_types: Vec<String>,
    #[sqlx(json)]
    pub conditions: Vec<String>,
    /// Classes com a magia na lista, como o livro as nomeia ("Wizard").
    #[sqlx(json)]
    pub classes: Vec<String>,
    /// Subclasses com a magia na lista, com a classe junto:
    /// "Fighter (Eldritch Knight)".
    #[sqlx(json)]
    pub subclasses: Vec<String>,
    pub body: String,
    /// "Using a Higher-Level Spell Slot".
    pub higher_level: String,
    /// `{name, body, higher_level}` nos campos já traduzidos.
    pub translation: serde_json::Value,
    pub translated_at: Option<DateTime<Utc>>,
    pub notes: String,
    pub color: String,
    pub position: f64,
    pub archived: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    /// Resumo de combate (dano, tipo, resistência, alcance), derivado do corpo
    /// e das colunas a cada leitura — não é coluna.
    #[sqlx(skip)]
    pub combat: Vec<CombatStat>,
}

impl Spell {
    /// Preenche `combat` (chamado depois do `SELECT`, já que é derivado).
    pub fn with_combat(mut self) -> Self {
        self.combat = spell_combat(&self);
        self
    }
}

/// Magia sem o texto, para a lista do catálogo.
///
/// A lista carrega o livro inteiro; o texto da magia (que é o grosso da ficha)
/// só vem no `GET /spells/{id}`, quando o card é aberto — como no bestiário.
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct SpellSummary {
    pub id: Uuid,
    pub project_id: Option<Uuid>,
    pub name: String,
    pub source: String,
    pub source_page: Option<i32>,
    pub level: i32,
    pub school: String,
    pub casting_time: String,
    pub range: String,
    pub duration: String,
    pub concentration: bool,
    pub ritual: bool,
    #[sqlx(json)]
    pub damage_types: Vec<String>,
    #[sqlx(json)]
    pub saving_throw: Vec<String>,
    #[sqlx(json)]
    pub classes: Vec<String>,
    #[sqlx(json)]
    pub subclasses: Vec<String>,
    pub color: String,
    pub position: f64,
    pub archived: bool,
    /// Quando foi traduzida; `None` = ainda em inglês.
    pub translated_at: Option<DateTime<Utc>>,
    pub updated_at: DateTime<Utc>,
    /// Nome em pt-BR, quando a magia já foi traduzida. Vem da tradução (jsonb)
    /// e não do texto inteiro, que só é lido no `GET /spells/{id}`.
    #[sqlx(default)]
    pub translated_name: Option<String>,
    /// Resumo de combate do card (o de maior dano médio).
    #[sqlx(skip)]
    pub combat_head: Option<CombatStat>,
    /// Corpo de onde o resumo sai: lido do banco, não vai para a tela.
    #[serde(skip)]
    pub body: String,
    #[serde(skip)]
    #[sqlx(json)]
    pub attack: Vec<String>,
}

impl SpellSummary {
    /// Preenche `combat_head` a partir do corpo lido junto da lista.
    pub fn with_combat(mut self) -> Self {
        let stats = spell_combat_parts(
            &self.name,
            &self.body,
            &self.damage_types,
            &self.saving_throw,
            &self.attack,
            &self.range,
        );
        self.combat_head = principal_combat(&stats);
        self
    }
}

/// Campos editáveis de uma magia. Ausentes são mantidos no PATCH e ficam no
/// padrão da tabela no POST.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct SpellPatch {
    #[serde(default)]
    pub source: Option<String>,
    #[serde(default, deserialize_with = "double_option")]
    pub source_page: Option<Option<i32>>,
    #[serde(default)]
    pub level: Option<i32>,
    #[serde(default)]
    pub school: Option<String>,
    #[serde(default)]
    pub casting_time: Option<String>,
    #[serde(default)]
    pub range: Option<String>,
    #[serde(default)]
    pub components: Option<String>,
    #[serde(default)]
    pub material: Option<String>,
    #[serde(default)]
    pub duration: Option<String>,
    #[serde(default)]
    pub concentration: Option<bool>,
    #[serde(default)]
    pub ritual: Option<bool>,
    #[serde(default)]
    pub attack: Option<Vec<String>>,
    #[serde(default)]
    pub saving_throw: Option<Vec<String>>,
    #[serde(default)]
    pub damage_types: Option<Vec<String>>,
    #[serde(default)]
    pub conditions: Option<Vec<String>>,
    #[serde(default)]
    pub classes: Option<Vec<String>>,
    #[serde(default)]
    pub subclasses: Option<Vec<String>>,
    #[serde(default)]
    pub body: Option<String>,
    #[serde(default)]
    pub higher_level: Option<String>,
    /// Campos traduzidos; ao gravar, `translated_at` passa a `now()`.
    #[serde(default)]
    pub translation: Option<serde_json::Value>,
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub position: Option<f64>,
    #[serde(default)]
    pub archived: Option<bool>,
}

/// Criação: `name` e o resto opcional. Sem `project_id`, nasce no catálogo
/// global; com ele, é magia de casa da campanha.
#[derive(Debug, Clone, Deserialize)]
pub struct CreateSpell {
    pub name: String,
    #[serde(default)]
    pub project_id: Option<Uuid>,
    #[serde(flatten)]
    pub patch: SpellPatch,
}

/// Destino de uma cópia da magia global para a campanha.
#[derive(Debug, Clone, Deserialize)]
pub struct DuplicateSpell {
    pub project_id: Uuid,
}

/// Nome e texto da magia em pt-BR. Campo ausente cai no inglês, como no
/// bestiário: o DM pode revisar e salvar só o que foi traduzido.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct SpellTranslation {
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub body: String,
    #[serde(default)]
    pub higher_level: String,
}

/// Magia que uma ficha do bestiário conjura, com o que é do monstro.
///
/// A magia em si (texto, nível, escola) fica no catálogo; aqui mora só a
/// frequência com que aquele monstro a usa e os espaços do nível, que o livro
/// imprime junto da lista de preparadas.
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct MonsterSpell {
    pub id: Uuid,
    pub monster_id: Uuid,
    pub spell_id: Uuid,
    /// "At Will", "1/Day", "2/Day Each", "After a Long Rest", "Prepared"…
    pub usage: String,
    /// Espaços do nível, quando a conjuração gasta espaço.
    pub slots: Option<i32>,
    pub position: f64,
    /// Do catálogo, para o chip do stat block.
    pub name: String,
    pub level: i32,
    pub school: String,
    pub concentration: bool,
    pub ritual: bool,
    /// Nome em pt-BR, quando a magia já foi traduzida.
    pub translated_name: Option<String>,
}

/// Vínculo novo entre monstro e magia.
#[derive(Debug, Clone, Deserialize)]
pub struct AddMonsterSpell {
    pub spell_id: Uuid,
    #[serde(default)]
    pub usage: Option<String>,
    #[serde(default)]
    pub slots: Option<i32>,
}

/// Alteração da frequência de um vínculo.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct UpdateMonsterSpell {
    #[serde(default)]
    pub usage: Option<String>,
    #[serde(default, deserialize_with = "double_option")]
    pub slots: Option<Option<i32>>,
    #[serde(default)]
    pub position: Option<f64>,
}

/// Magia que uma ficha de NPC conhece, com o que é do NPC.
///
/// A magia em si fica no catálogo (`spells`); aqui mora a frequência com que
/// aquele NPC a usa.
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct NpcSpell {
    pub id: Uuid,
    pub npc_sheet_id: Uuid,
    pub spell_id: Uuid,
    /// "At Will", "1/Day", "2/Day Each", "Prepared"…
    pub usage: String,
    pub position: f64,
    /// Do catálogo, para o chip da ficha.
    pub name: String,
    pub level: i32,
    pub school: String,
    pub concentration: bool,
    pub ritual: bool,
    /// Nome em pt-BR, quando a magia já foi traduzida.
    pub translated_name: Option<String>,
}

/// Vínculo novo entre ficha de NPC e magia.
#[derive(Debug, Clone, Deserialize)]
pub struct AddNpcSpell {
    pub spell_id: Uuid,
    #[serde(default)]
    pub usage: Option<String>,
}

/// Alteração da frequência de um vínculo da ficha.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct UpdateNpcSpell {
    #[serde(default)]
    pub usage: Option<String>,
    #[serde(default)]
    pub position: Option<f64>,
}
