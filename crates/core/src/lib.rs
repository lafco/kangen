//! Infraestrutura compartilhada entre o núcleo do kangen e o vertical do RPG.
//!
//! Este crate é a "cola" de runtime: estado da aplicação, erros, configuração,
//! helpers de banco e os tipos de evento. Os tipos de domínio continuam em
//! `kangen-shared`; aqui só mora o que um handler precisa para existir.
//!
//! Regra: nada de regra de negócio de um vertical específico (RPG, Agenda,
//! Plantas). Se só um lado usa, fica do lado dele.

pub mod config;
pub mod db;
pub mod error;
pub mod state;

pub use config::{Config, TranslateConfig};
pub use db::{
    ensure_project, is_empty_object, project_of_checklist_item, project_of_comment,
    project_of_task, push_translation, validate_catalog_translation,
};
pub use error::{AppError, AppResult};
pub use state::AppState;
