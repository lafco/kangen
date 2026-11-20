use axum::extract::{Path, State};
use axum::Json;
use kangen_shared::{Action, ChangeEvent, DndBackground, DndBackgroundPatch, Entity};
use sqlx::{Postgres, QueryBuilder};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// Lista o catálogo de antecedentes (o livro inteiro, com o texto).
///
/// São 16 antecedentes: cabe mandar a linha completa de uma vez, sem resumo
/// separado como o do bestiário.
pub async fn list_backgrounds(
    State(state): State<AppState>,
) -> AppResult<Json<Vec<DndBackground>>> {
    let backgrounds = sqlx::query_as::<_, DndBackground>(
        "SELECT * FROM dnd_backgrounds ORDER BY archived, position, lower(name)",
    )
    .fetch_all(&state.pool)
    .await?;

    Ok(Json(backgrounds))
}

/// Um antecedente com tudo o que o card mostra.
pub async fn get_background(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<DndBackground>> {
    let background =
        sqlx::query_as::<_, DndBackground>("SELECT * FROM dnd_backgrounds WHERE id = $1")
            .bind(id)
            .fetch_optional(&state.pool)
            .await?
            .ok_or(AppError::NotFound)?;

    Ok(Json(background))
}

/// Atualiza o que é do mestre (notas, cor, ordem, arquivamento).
///
/// Os textos do livro não passam por aqui: o import os sobrescreve.
pub async fn update_background(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(patch): Json<DndBackgroundPatch>,
) -> AppResult<Json<DndBackground>> {
    let mut qb = QueryBuilder::<Postgres>::new("UPDATE dnd_backgrounds SET updated_at = now()");

    if let Some(notes) = patch.notes {
        qb.push(", notes = ").push_bind(notes);
    }
    if let Some(color) = patch.color {
        qb.push(", color = ").push_bind(color.trim().to_string());
    }
    if let Some(position) = patch.position {
        qb.push(", position = ").push_bind(position);
    }
    if let Some(archived) = patch.archived {
        qb.push(", archived = ").push_bind(archived);
    }

    qb.push(" WHERE id = ").push_bind(id).push(" RETURNING *");

    let background = qb
        .build_query_as::<DndBackground>()
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    state.publish(ChangeEvent::new(
        Entity::DndBackground,
        Action::Updated,
        None,
        background.id,
    ));

    Ok(Json(background))
}
