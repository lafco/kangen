//! Helpers de banco usados pelos dois lados da fronteira (núcleo e RPG).
//!
//! São consultas pequenas, sem regra de negócio: existência de projeto e
//! projeto de uma tarefa/comentário/item de checklist. Ficam aqui para não
//! duplicar SQL nem acoplar o crate do RPG a tabelas do núcleo.

use sqlx::SqlitePool;
use uuid::Uuid;

use crate::error::{AppError, AppResult};

/// Objeto de tradução vazio (`{}`): a ficha voltou a ser só inglês.
pub fn is_empty_object(value: &serde_json::Value) -> bool {
    value
        .as_object()
        .map(|object| object.is_empty())
        .unwrap_or(true)
}

/// Confere que a tradução de um catálogo só tem as chaves conhecidas daquele
/// catálogo, e que cada uma é texto, lista ou objeto (a forma fina é conferida
/// na hora de traduzir, contra o original).
pub fn validate_catalog_translation(
    value: &serde_json::Value,
    allowed: &[&str],
) -> AppResult<()> {
    let object = value
        .as_object()
        .ok_or_else(|| AppError::BadRequest("tradução deve ser um objeto".into()))?;
    for (key, field) in object {
        if !allowed.contains(&key.as_str()) {
            return Err(AppError::BadRequest(format!(
                "campo de tradução desconhecido: {key}"
            )));
        }
        if !field.is_string() && !field.is_array() && !field.is_object() {
            return Err(AppError::BadRequest(format!(
                "{key} traduzido deve ser texto, lista ou objeto"
            )));
        }
    }
    Ok(())
}

/// Grava a tradução no `UPDATE` em construção e acerta o `translated_at`.
///
/// `AT` vazio significa que o DM apagou tudo: a ficha volta a ser só inglês e
/// a data tem que voltar a nulo, senão a lista mostra "traduzido" para uma
/// ficha em inglês.
pub fn push_translation(
    qb: &mut sqlx::QueryBuilder<'_, sqlx::Sqlite>,
    translation: serde_json::Value,
) {
    let empty = is_empty_object(&translation);
    qb.push(", translation = ").push_bind(translation);
    if empty {
        qb.push(", translated_at = NULL");
    } else {
        qb.push(", translated_at = CURRENT_TIMESTAMP");
    }
}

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
