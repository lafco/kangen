use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::Json;
use kangen_shared::{
    Action, ChangeEvent, ChecklistItem, CreateChecklistItem, Entity, UpdateChecklistItem,
};
use sqlx::{Sqlite, QueryBuilder};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

const RETURNING: &str =
    "RETURNING id, task_id, content, done, position, created_at, updated_at";

/// Lista os itens de checklist de uma tarefa.
pub async fn list_checklist(
    State(state): State<AppState>,
    Path(task_id): Path<Uuid>,
) -> AppResult<Json<Vec<ChecklistItem>>> {
    let items = sqlx::query_as::<_, ChecklistItem>(
        "SELECT id, task_id, content, done, position, created_at, updated_at \
         FROM checklist_items WHERE task_id = $1 ORDER BY position, created_at",
    )
    .bind(task_id)
    .fetch_all(&state.pool)
    .await?;

    Ok(Json(items))
}

/// Lista todos os itens de checklist das tarefas de um projeto.
/// Usado pelo front para mostrar o progresso do checklist nos cards.
pub async fn list_project_checklist(
    State(state): State<AppState>,
    Path(project_id): Path<Uuid>,
) -> AppResult<Json<Vec<ChecklistItem>>> {
    super::ensure_project(&state.pool, project_id).await?;

    let items = sqlx::query_as::<_, ChecklistItem>(
        "SELECT ci.id, ci.task_id, ci.content, ci.done, ci.position, ci.created_at, ci.updated_at \
         FROM checklist_items ci \
         JOIN tasks t ON t.id = ci.task_id \
         WHERE t.project_id = $1 \
         ORDER BY ci.task_id, ci.position, ci.created_at",
    )
    .bind(project_id)
    .fetch_all(&state.pool)
    .await?;

    Ok(Json(items))
}

/// Lista todos os itens de checklist de todas as tarefas.
/// Usado pela Agenda, que exibe tarefas de todos os projetos.
pub async fn list_all_checklist(
    State(state): State<AppState>,
) -> AppResult<Json<Vec<ChecklistItem>>> {
    let items = sqlx::query_as::<_, ChecklistItem>(
        "SELECT id, task_id, content, done, position, created_at, updated_at \
         FROM checklist_items ORDER BY task_id, position, created_at",
    )
    .fetch_all(&state.pool)
    .await?;

    Ok(Json(items))
}

/// Adiciona um item ao checklist (no fim, sem `position`).
pub async fn create_checklist_item(
    State(state): State<AppState>,
    Path(task_id): Path<Uuid>,
    Json(payload): Json<CreateChecklistItem>,
) -> AppResult<(StatusCode, Json<ChecklistItem>)> {
    let project_id = super::project_of_task(&state.pool, task_id).await?;

    // Escrita offline: reenvio do mesmo create devolve o item que já existe.
    let id = payload.id.unwrap_or_else(Uuid::new_v4);
    if let Some(existing) = sqlx::query_as::<_, ChecklistItem>(
        "SELECT id, task_id, content, done, position, created_at, updated_at \
         FROM checklist_items WHERE id = $1",
    )
    .bind(id)
    .fetch_optional(&state.pool)
    .await?
    {
        if existing.task_id == task_id {
            return Ok((StatusCode::OK, Json(existing)));
        }
        return Err(AppError::Conflict("id já usado por outro item".into()));
    }

    let content = payload.content.trim();
    if content.is_empty() {
        return Err(AppError::BadRequest("conteúdo é obrigatório".into()));
    }

    let position = match payload.position {
        Some(position) => position,
        None => {
            sqlx::query_scalar::<_, f64>(
                "SELECT CAST(COALESCE(MAX(position), 0) AS REAL) + 1 FROM checklist_items WHERE task_id = $1",
            )
            .bind(task_id)
            .fetch_one(&state.pool)
            .await?
        }
    };

    let item = sqlx::query_as::<_, ChecklistItem>(
        "INSERT INTO checklist_items (id, task_id, content, position) VALUES ($1, $2, $3, $4) \
         RETURNING id, task_id, content, done, position, created_at, updated_at",
    )
    .bind(id)
    .bind(task_id)
    .bind(content)
    .bind(position)
    .fetch_one(&state.pool)
    .await?;

    state.publish(ChangeEvent::new(
        Entity::ChecklistItem,
        Action::Created,
        Some(project_id),
        item.id,
    ));

    Ok((StatusCode::CREATED, Json(item)))
}

/// Atualiza um item (conteúdo, `done`, `position`).
pub async fn update_checklist_item(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateChecklistItem>,
) -> AppResult<Json<ChecklistItem>> {
    let mut qb = QueryBuilder::<Sqlite>::new("UPDATE checklist_items SET updated_at = CURRENT_TIMESTAMP");

    if let Some(content) = payload.content {
        let content = content.trim().to_string();
        if content.is_empty() {
            return Err(AppError::BadRequest("conteúdo é obrigatório".into()));
        }
        qb.push(", content = ").push_bind(content);
    }
    if let Some(done) = payload.done {
        qb.push(", done = ").push_bind(done);
    }
    if let Some(position) = payload.position {
        qb.push(", position = ").push_bind(position);
    }

    qb.push(" WHERE id = ").push_bind(id);
    qb.push(" ");
    qb.push(RETURNING);

    let item = qb
        .build_query_as::<ChecklistItem>()
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    let project_id = super::project_of_task(&state.pool, item.task_id).await?;
    state.publish(ChangeEvent::new(
        Entity::ChecklistItem,
        Action::Updated,
        Some(project_id),
        item.id,
    ));

    Ok(Json(item))
}

/// Remove um item do checklist.
pub async fn delete_checklist_item(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    let project_id = super::project_of_checklist_item(&state.pool, id).await?;

    let result = sqlx::query("DELETE FROM checklist_items WHERE id = $1")
        .bind(id)
        .execute(&state.pool)
        .await?;

    if result.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }

    state.publish(ChangeEvent::new(
        Entity::ChecklistItem,
        Action::Deleted,
        Some(project_id),
        id,
    ));

    Ok(StatusCode::NO_CONTENT)
}
