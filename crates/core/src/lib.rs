//! Infraestrutura compartilhada entre os crates do kangen.
//!
//! Este crate é a "cola" de runtime: estado da aplicação, erros, configuração,
//! helpers de banco e os tipos de evento. Os tipos de domínio continuam em
//! `kangen-shared`; aqui só mora o que um handler precisa para existir.

pub mod config;
pub mod db;
pub mod error;
pub mod state;

pub use config::Config;
pub use db::{
    ensure_project, project_of_checklist_item, project_of_comment, project_of_task,
};
pub use error::{AppError, AppResult};
pub use state::AppState;
