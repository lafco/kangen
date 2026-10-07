//! Tipos de domínio e DTOs compartilhados entre o servidor e (futuros) clientes Rust.
//!
//! As entidades derivam `sqlx::FromRow` para serem lidas diretamente do Postgres;
//! os DTOs de entrada derivam apenas `serde`.

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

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
}
