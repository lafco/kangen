use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::Json;
use kanb_shared::{Action, ChangeEvent, CreateLabel, Entity, Label, TaskLabel, UpdateLabel};
use sqlx::{Postgres, QueryBuilder};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

const RETURNING: &str = "RETURNING id, project_id, name, color, created_at, updated_at";

/// Lista as etiquetas de um projeto (ordem alfabética).
pub async fn list_labels(
    State(state): State<AppState>,
    Path(project_id): Path<Uuid>,
) -> AppResult<Json<Vec<Label>>> {
    super::ensure_project(&state.pool, project_id).await?;

    let labels = sqlx::query_as::<_, Label>(
        "SELECT id, project_id, name, color, created_at, updated_at \
         FROM labels WHERE project_id = $1 ORDER BY lower(name)",
    )
    .bind(project_id)
    .fetch_all(&state.pool)
    .await?;

    Ok(Json(labels))
}

/// Cria uma etiqueta no projeto.
pub async fn create_label(
    State(state): State<AppState>,
    Path(project_id): Path<Uuid>,
    Json(payload): Json<CreateLabel>,
) -> AppResult<(StatusCode, Json<Label>)> {
    super::ensure_project(&state.pool, project_id).await?;

    let name = payload.name.trim();
    if name.is_empty() {
        return Err(AppError::BadRequest("nome é obrigatório".into()));
    }

    let label = sqlx::query_as::<_, Label>(
        "INSERT INTO labels (id, project_id, name, color) VALUES ($1, $2, $3, $4) \
         RETURNING id, project_id, name, color, created_at, updated_at",
    )
    .bind(Uuid::new_v4())
    .bind(project_id)
    .bind(name)
    .bind(payload.color.unwrap_or_else(|| "#4f8cff".to_string()))
    .fetch_one(&state.pool)
    .await?;

    state.publish(ChangeEvent::new(
        Entity::Label,
        Action::Created,
        Some(project_id),
        label.id,
    ));

    Ok((StatusCode::CREATED, Json(label)))
}

/// Atualiza parcialmente uma etiqueta.
pub async fn update_label(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateLabel>,
) -> AppResult<Json<Label>> {
    let mut qb = QueryBuilder::<Postgres>::new("UPDATE labels SET updated_at = now()");

    if let Some(name) = payload.name {
        let name = name.trim().to_string();
        if name.is_empty() {
            return Err(AppError::BadRequest("nome é obrigatório".into()));
        }
        qb.push(", name = ").push_bind(name);
    }
    if let Some(color) = payload.color {
        qb.push(", color = ").push_bind(color);
    }

    qb.push(" WHERE id = ").push_bind(id);
    qb.push(" ");
    qb.push(RETURNING);

    let label = qb
        .build_query_as::<Label>()
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    state.publish(ChangeEvent::new(
        Entity::Label,
        Action::Updated,
        Some(label.project_id),
        label.id,
    ));

    Ok(Json(label))
}

/// Remove uma etiqueta (some das tarefas por cascata).
pub async fn delete_label(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    let project_id = sqlx::query_scalar::<_, Uuid>(
        "DELETE FROM labels WHERE id = $1 RETURNING project_id",
    )
    .bind(id)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(AppError::NotFound)?;

    state.publish(ChangeEvent::new(
        Entity::Label,
        Action::Deleted,
        Some(project_id),
        id,
    ));

    Ok(StatusCode::NO_CONTENT)
}

/// Lista todas as associações tarefa <-> etiqueta de um projeto.
pub async fn list_task_labels(
    State(state): State<AppState>,
    Path(project_id): Path<Uuid>,
) -> AppResult<Json<Vec<TaskLabel>>> {
    super::ensure_project(&state.pool, project_id).await?;

    let rows = sqlx::query_as::<_, TaskLabel>(
        "SELECT tl.task_id, tl.label_id \
         FROM task_labels tl \
         JOIN tasks t ON t.id = tl.task_id \
         WHERE t.project_id = $1",
    )
    .bind(project_id)
    .fetch_all(&state.pool)
    .await?;

    Ok(Json(rows))
}

/// Aplica uma etiqueta a uma tarefa (idempotente).
pub async fn attach_label(
    State(state): State<AppState>,
    Path((task_id, label_id)): Path<(Uuid, Uuid)>,
) -> AppResult<StatusCode> {
    let project_id = super::project_of_task(&state.pool, task_id).await?;

    let label_project = sqlx::query_scalar::<_, Uuid>("SELECT project_id FROM labels WHERE id = $1")
        .bind(label_id)
        .fetch_optional(&state.pool)
        .await?;

    if label_project != Some(project_id) {
        return Err(AppError::BadRequest(
            "etiqueta não pertence ao projeto".into(),
        ));
    }

    sqlx::query(
        "INSERT INTO task_labels (task_id, label_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
    )
    .bind(task_id)
    .bind(label_id)
    .execute(&state.pool)
    .await?;

    state.publish(ChangeEvent::new(
        Entity::Task,
        Action::Updated,
        Some(project_id),
        task_id,
    ));

    Ok(StatusCode::NO_CONTENT)
}

/// Remove a etiqueta de uma tarefa.
pub async fn detach_label(
    State(state): State<AppState>,
    Path((task_id, label_id)): Path<(Uuid, Uuid)>,
) -> AppResult<StatusCode> {
    let project_id = super::project_of_task(&state.pool, task_id).await?;

    sqlx::query("DELETE FROM task_labels WHERE task_id = $1 AND label_id = $2")
        .bind(task_id)
        .bind(label_id)
        .execute(&state.pool)
        .await?;

    state.publish(ChangeEvent::new(
        Entity::Task,
        Action::Updated,
        Some(project_id),
        task_id,
    ));

    Ok(StatusCode::NO_CONTENT)
}
