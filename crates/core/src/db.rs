//! Helpers de banco do núcleo.
//!
//! São consultas pequenas, sem regra de negócio: existência de projeto e
//! projeto de uma tarefa/comentário/item de checklist.

use sqlx::SqlitePool;
use uuid::Uuid;

use crate::error::{AppError, AppResult};

/// Garante que um projeto existe, devolvendo `404` caso contrário.
pub async fn ensure_project(pool: &SqlitePool, project_id: Uuid) -> AppResult<()> {
    let exists =
        sqlx::query_scalar::<_, bool>("SELECT EXISTS(SELECT 1 FROM projects WHERE id = $1)")
            .bind(project_id)
            .fetch_one(pool)
            .await?;

    if !exists {
        return Err(AppError::NotFound);
    }
    Ok(())
}

/// Projeto de uma tarefa (para publicar eventos e validar).
pub async fn project_of_task(pool: &SqlitePool, task_id: Uuid) -> AppResult<Uuid> {
    sqlx::query_scalar::<_, Uuid>("SELECT project_id FROM tasks WHERE id = $1")
        .bind(task_id)
        .fetch_optional(pool)
        .await?
        .ok_or(AppError::NotFound)
}

/// Projeto de um comentário.
pub async fn project_of_comment(pool: &SqlitePool, comment_id: Uuid) -> AppResult<Uuid> {
    sqlx::query_scalar::<_, Uuid>(
        "SELECT t.project_id FROM comments c JOIN tasks t ON t.id = c.task_id WHERE c.id = $1",
    )
    .bind(comment_id)
    .fetch_optional(pool)
    .await?
    .ok_or(AppError::NotFound)
}

/// Projeto de um item de checklist.
pub async fn project_of_checklist_item(pool: &SqlitePool, item_id: Uuid) -> AppResult<Uuid> {
    sqlx::query_scalar::<_, Uuid>(
        "SELECT t.project_id FROM checklist_items ci \
         JOIN tasks t ON t.id = ci.task_id WHERE ci.id = $1",
    )
    .bind(item_id)
    .fetch_optional(pool)
    .await?
    .ok_or(AppError::NotFound)
}
