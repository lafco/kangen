use axum::extract::{Path, State};
use axum::Json;
use kanb_shared::Activity;
use uuid::Uuid;

use crate::error::AppResult;
use crate::state::AppState;

/// Histórico de uma tarefa (mais recente primeiro).
pub async fn list_activities(
    State(state): State<AppState>,
    Path(task_id): Path<Uuid>,
) -> AppResult<Json<Vec<Activity>>> {
    let activities = sqlx::query_as::<_, Activity>(
        "SELECT id, task_id, project_id, kind, detail, created_at \
         FROM activities WHERE task_id = $1 ORDER BY created_at DESC",
    )
    .bind(task_id)
    .fetch_all(&state.pool)
    .await?;

    Ok(Json(activities))
}
