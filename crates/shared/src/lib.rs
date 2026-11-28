//! Tipos de domínio e DTOs compartilhados entre o servidor e (futuros) clientes Rust.
//!
//! As entidades derivam `sqlx::FromRow` para serem lidas diretamente do Postgres;
//! os DTOs de entrada derivam apenas `serde`.

use chrono::{DateTime, Days, Months, NaiveDate, Utc};
use serde::{Deserialize, Deserializer, Serialize};
use uuid::Uuid;

/// Frequências de recorrência aceitas.
pub const RECURRENCE_FREQS: [&str; 4] = ["daily", "weekly", "monthly", "yearly"];

/// Perfis de projeto aceitos.
///
/// `shared` é visível nos dois perfis pessoais; `me` e `her` são exclusivos.
/// `dnd` fica na lista só por compatibilidade: existem projetos antigos com
/// esse perfil no banco (as campanhas do RPG) e recusá-los quebraria um PATCH
/// que reenvie o perfil atual. O app não cria nem oferece esse perfil.
pub const PROJECT_PROFILES: [&str; 4] = ["me", "her", "shared", "dnd"];

/// Perfil atribuído a novos projetos quando nenhum é informado.
pub const DEFAULT_PROJECT_PROFILE: &str = "me";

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

