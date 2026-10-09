//! Tipos de domínio e DTOs compartilhados entre o servidor e (futuros) clientes Rust.
//!
//! As entidades derivam `sqlx::FromRow` para serem lidas diretamente do Postgres;
//! os DTOs de entrada derivam apenas `serde`.

use chrono::{DateTime, NaiveDate, Utc};
use serde::{Deserialize, Deserializer, Serialize};
use uuid::Uuid;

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
    /// Posição de ordenação entre projetos (fractional index).
    pub position: f64,
    pub archived: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// Payload para criar um projeto.
#[derive(Debug, Clone, Deserialize)]
pub struct CreateProject {
    pub name: String,
    #[serde(default)]
    pub description: Option<String>,
    /// Quando omitida, o projeto vai para o fim da lista.
    #[serde(default)]
    pub position: Option<f64>,
}

/// Payload para atualizar um projeto (campos ausentes são mantidos).
#[derive(Debug, Clone, Default, Deserialize)]
pub struct UpdateProject {
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub archived: Option<bool>,
    #[serde(default)]
    pub position: Option<f64>,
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
    pub project_id: Uuid,
    pub section_id: Option<Uuid>,
    /// Tarefa-mãe quando esta é uma subtarefa.
    pub parent_id: Option<Uuid>,
    pub title: String,
    pub notes: String,
    pub completed: bool,
    pub priority: i16,
    pub due_date: Option<NaiveDate>,
    pub position: f64,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateTask {
    pub title: String,
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub section_id: Option<Uuid>,
    #[serde(default)]
    pub parent_id: Option<Uuid>,
    #[serde(default)]
    pub priority: Option<i16>,
    #[serde(default)]
    pub due_date: Option<NaiveDate>,
    /// Quando omitida, a tarefa vai para o fim da seção.
    #[serde(default)]
    pub position: Option<f64>,
}

/// Payload para atualizar uma tarefa. Campos ausentes são mantidos; para os
/// campos nuláveis (`due_date`, `section_id`, `parent_id`), enviar `null`
/// limpa o valor.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct UpdateTask {
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub completed: Option<bool>,
    #[serde(default)]
    pub priority: Option<i16>,
    /// Nova posição (fractional index). Usado ao reordenar/mover de seção.
    #[serde(default)]
    pub position: Option<f64>,
    #[serde(default, deserialize_with = "double_option")]
    pub due_date: Option<Option<NaiveDate>>,
    #[serde(default, deserialize_with = "double_option")]
    pub section_id: Option<Option<Uuid>>,
    #[serde(default, deserialize_with = "double_option")]
    pub parent_id: Option<Option<Uuid>>,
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
    Label,
    Comment,
    ChecklistItem,
    Activity,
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
// Label (etiqueta)
// ---------------------------------------------------------------------------

/// Etiqueta de um projeto, aplicável a tarefas.
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct Label {
    pub id: Uuid,
    pub project_id: Uuid,
    pub name: String,
    pub color: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateLabel {
    pub name: String,
    #[serde(default)]
    pub color: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct UpdateLabel {
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub color: Option<String>,
}

/// Associação tarefa <-> etiqueta.
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct TaskLabel {
    pub task_id: Uuid,
    pub label_id: Uuid,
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
// Activity (histórico)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct Activity {
    pub id: Uuid,
    pub task_id: Uuid,
    pub project_id: Uuid,
    pub kind: String,
    pub detail: String,
    pub created_at: DateTime<Utc>,
}
