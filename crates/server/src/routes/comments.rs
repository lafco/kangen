use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::Json;
use kangen_shared::{Action, ChangeEvent, Comment, CreateComment, Entity, UpdateComment};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// Lista os comentários de uma tarefa (mais antigos primeiro).
pub async fn list_comments(
    State(state): State<AppState>,
    Path(task_id): Path<Uuid>,
) -> AppResult<Json<Vec<Comment>>> {
    let comments = sqlx::query_as::<_, Comment>(
        "SELECT id, task_id, body, created_at, updated_at \
         FROM comments WHERE task_id = $1 ORDER BY created_at",
    )
    .bind(task_id)
    .fetch_all(&state.pool)
    .await?;

    Ok(Json(comments))
}

/// Adiciona um comentário.
pub async fn create_comment(
    State(state): State<AppState>,
    Path(task_id): Path<Uuid>,
    Json(payload): Json<CreateComment>,
) -> AppResult<(StatusCode, Json<Comment>)> {
    let project_id = super::project_of_task(&state.pool, task_id).await?;

    let body = payload.body.trim();
    if body.is_empty() {
        return Err(AppError::BadRequest("comentário vazio".into()));
    }

    let comment = sqlx::query_as::<_, Comment>(
        "INSERT INTO comments (id, task_id, body) VALUES ($1, $2, $3) \
         RETURNING id, task_id, body, created_at, updated_at",
    )
    .bind(Uuid::new_v4())
    .bind(task_id)
    .bind(body)
    .fetch_one(&state.pool)
    .await?;

    state.publish(ChangeEvent::new(
        Entity::Comment,
        Action::Created,
        Some(project_id),
        comment.id,
    ));

    Ok((StatusCode::CREATED, Json(comment)))
}

/// Edita o corpo de um comentário.
pub async fn update_comment(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateComment>,
) -> AppResult<Json<Comment>> {
    let Some(body) = payload.body else {
        return Err(AppError::BadRequest("nada para atualizar".into()));
    };
    let body = body.trim();
    if body.is_empty() {
        return Err(AppError::BadRequest("comentário vazio".into()));
    }

    let comment = sqlx::query_as::<_, Comment>(
        "UPDATE comments SET body = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $1 \
         RETURNING id, task_id, body, created_at, updated_at",
    )
    .bind(id)
    .bind(body)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(AppError::NotFound)?;

    let project_id = super::project_of_task(&state.pool, comment.task_id).await?;
    state.publish(ChangeEvent::new(
        Entity::Comment,
        Action::Updated,
        Some(project_id),
        comment.id,
    ));

    Ok(Json(comment))
}

/// Remove um comentário.
pub async fn delete_comment(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    let project_id = super::project_of_comment(&state.pool, id).await?;

    let result = sqlx::query("DELETE FROM comments WHERE id = $1")
        .bind(id)
        .execute(&state.pool)
        .await?;

    if result.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }

    state.publish(ChangeEvent::new(
        Entity::Comment,
        Action::Deleted,
        Some(project_id),
        id,
    ));

    Ok(StatusCode::NO_CONTENT)
}
