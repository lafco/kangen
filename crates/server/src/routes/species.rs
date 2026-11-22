use axum::extract::{Path, State};
use axum::Json;
use kangen_shared::{Action, ChangeEvent, DndSpecies, DndSpeciesPatch, Entity};
use serde_json::Value;
use sqlx::{Postgres, QueryBuilder};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// Lista o catálogo de espécies (o livro inteiro, com os traços).
///
/// São 10 espécies: cabe mandar a linha completa de uma vez, sem um resumo
/// separado como o do bestiário.
pub async fn list_species(State(state): State<AppState>) -> AppResult<Json<Vec<DndSpecies>>> {
    let species = sqlx::query_as::<_, DndSpecies>(
        "SELECT * FROM dnd_species ORDER BY archived, position, lower(name)",
    )
    .fetch_all(&state.pool)
    .await?;

    Ok(Json(species))
}

/// Uma espécie com tudo o que o card mostra.
pub async fn get_species(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<DndSpecies>> {
    let species = sqlx::query_as::<_, DndSpecies>("SELECT * FROM dnd_species WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    Ok(Json(species))
}

/// Traduz a espécie (apresentação e traços) e devolve o rascunho.
pub async fn translate_species(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<Value>> {
    if !state.config.translate.enabled() {
        return Err(AppError::BadRequest(
            "tradução não configurada: defina TRANSLATE_API_KEY no .env do servidor".into(),
        ));
    }

    let species = sqlx::query_as::<_, DndSpecies>("SELECT * FROM dnd_species WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    let translation =
        crate::translate::translate_species(&state.config.translate, &species).await?;

    Ok(Json(translation))
}

/// Atualiza o que é do mestre (notas, cor, ordem, arquivamento).
///
/// Os textos do livro não passam por aqui: o import os sobrescreve.
pub async fn update_species(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(patch): Json<DndSpeciesPatch>,
) -> AppResult<Json<DndSpecies>> {
    let mut qb = QueryBuilder::<Postgres>::new("UPDATE dnd_species SET updated_at = now()");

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
            &["name", "description", "traits"],
        )?;
        crate::routes::push_translation(&mut qb, translation);
    }

    qb.push(" WHERE id = ").push_bind(id).push(" RETURNING *");

    let species = qb
        .build_query_as::<DndSpecies>()
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    state.publish(ChangeEvent::new(
        Entity::DndSpecies,
        Action::Updated,
        None,
        species.id,
    ));

    Ok(Json(species))
}
