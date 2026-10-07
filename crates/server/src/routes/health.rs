use axum::extract::State;
use axum::Json;
use serde_json::json;

use crate::state::AppState;

/// Verifica o processo e a conectividade com o banco.
pub async fn health(State(state): State<AppState>) -> Json<serde_json::Value> {
    let database_ok = sqlx::query_scalar::<_, i32>("SELECT 1")
        .fetch_one(&state.pool)
        .await
        .is_ok();

    let status = if database_ok { "ok" } else { "degraded" };

    Json(json!({
        "status": status,
        "database": database_ok,
        "auth_enabled": state.config.auth_enabled(),
        "version": env!("CARGO_PKG_VERSION"),
    }))
}
