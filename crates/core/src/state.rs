use std::sync::Arc;

use kangen_shared::ChangeEvent;
use sqlx::SqlitePool;
use tokio::sync::broadcast;

use crate::config::Config;

/// Estado compartilhado entre os handlers.
#[derive(Clone)]
pub struct AppState {
    pub pool: SqlitePool,
    pub config: Arc<Config>,
    /// Canal de eventos para o WebSocket (tempo real).
    pub events: broadcast::Sender<ChangeEvent>,
}

impl AppState {
    /// Publica um evento; ignora quando não há assinantes conectados.
    pub fn publish(&self, event: ChangeEvent) {
        let _ = self.events.send(event);
    }
}
