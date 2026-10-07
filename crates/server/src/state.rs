use std::sync::Arc;

use sqlx::PgPool;

use crate::config::Config;

/// Estado compartilhado entre os handlers.
#[derive(Clone)]
pub struct AppState {
    pub pool: PgPool,
    pub config: Arc<Config>,
}
