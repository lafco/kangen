use axum::extract::{Path, State};
use axum::Json;
use kangen_shared::{Action, ChangeEvent, DndClass, DndClassPatch, Entity};
use serde_json::Value;
use sqlx::{Postgres, QueryBuilder};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// Lista o catálogo de classes (o livro inteiro, com subclasses e features).
///
/// São 12 classes: cabe mandar a linha completa de uma vez, sem um resumo
/// separado como o do bestiário.
pub async fn list_classes(State(state): State<AppState>) -> AppResult<Json<Vec<DndClass>>> {
    let classes = sqlx::query_as::<_, DndClass>(
        "SELECT * FROM dnd_classes ORDER BY archived, position, lower(name)",
    )
    .fetch_all(&state.pool)
    .await?;

    Ok(Json(classes))
}

/// Uma classe com tudo o que o card mostra.
pub async fn get_class(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<DndClass>> {
    let class = sqlx::query_as::<_, DndClass>("SELECT * FROM dnd_classes WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    Ok(Json(class))
}

/// Traduz a classe inteira (apresentação, tabelas, características e
/// subclasses) e devolve o rascunho.
pub async fn translate_class(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<Value>> {
    if !state.config.translate.enabled() {
        return Err(AppError::BadRequest(
            "tradução não configurada: defina TRANSLATE_API_KEY no .env do servidor".into(),
        ));
    }

    let class = sqlx::query_as::<_, DndClass>("SELECT * FROM dnd_classes WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    let translation = crate::translate::translate_class(&state.config.translate, &class).await?;

    Ok(Json(translation))
}

/// Atualiza o que é do mestre (notas, cor, ordem, arquivamento).
///
/// Os textos do livro não passam por aqui: o import os sobrescreve.
pub async fn update_class(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(patch): Json<DndClassPatch>,
) -> AppResult<Json<DndClass>> {
    let mut qb = QueryBuilder::<Postgres>::new("UPDATE dnd_classes SET updated_at = now()");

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
    if let Some(translation) = patch.translation {
        crate::routes::validate_catalog_translation(
            &translation,
            &[
                "name",
                "description",
                "starting_equipment",
                "subclass_title",
                "level_table",
                "features",
                "subclasses",
            ],
        )?;
        crate::routes::push_translation(&mut qb, translation);
    }

    qb.push(" WHERE id = ").push_bind(id).push(" RETURNING *");

    let class = qb
        .build_query_as::<DndClass>()
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    state.publish(ChangeEvent::new(
        Entity::DndClass,
        Action::Updated,
        None,
        class.id,
    ));

    Ok(Json(class))
}
