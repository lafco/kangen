//! Reexporta os erros de `kangen-core`.
//!
//! O tipo vive no crate compartilhado (é usado também pelo vertical do RPG);
//! este módulo existe só para manter os caminhos `crate::error::...` do
//! servidor estáveis.

pub use kangen_core::error::*;
