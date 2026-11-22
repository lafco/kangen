use axum::extract::{Path, State};
use axum::Json;
use kangen_shared::{Action, ChangeEvent, DndFeat, DndFeatPatch, Entity};
use serde_json::Value;
use sqlx::{Postgres, QueryBuilder};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// Lista o catálogo de talentos (o livro inteiro, com os benefícios).
///
/// São 77 talentos: cabe mandar a linha completa de uma vez, sem resumo
/// separado como o do bestiário.
pub async fn list_feats(State(state): State<AppState>) -> AppResult<Json<Vec<DndFeat>>> {
    let feats = sqlx::query_as::<_, DndFeat>(
        "SELECT * FROM dnd_feats ORDER BY archived, position, category, lower(name)",
    )
    .fetch_all(&state.pool)
    .await?;

    Ok(Json(feats))
}

/// Um talento com tudo o que o card mostra.
pub async fn get_feat(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<DndFeat>> {
    let feat = sqlx::query_as::<_, DndFeat>("SELECT * FROM dnd_feats WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    Ok(Json(feat))
}

/// Traduz o talento (nome, pré-requisito e benefícios) e devolve o rascunho.
pub async fn translate_feat(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<Value>> {
    if !state.config.translate.enabled() {
        return Err(AppError::BadRequest(
            "tradução não configurada: defina TRANSLATE_API_KEY no .env do servidor".into(),
        ));
    }

    let feat = sqlx::query_as::<_, DndFeat>("SELECT * FROM dnd_feats WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    let translation = crate::translate::translate_feat(&state.config.translate, &feat).await?;

    Ok(Json(translation))
}

/// Atualiza o que é do mestre (notas, cor, ordem, arquivamento).
///
/// Os textos do livro não passam por aqui: o import os sobrescreve.
pub async fn update_feat(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(patch): Json<DndFeatPatch>,
) -> AppResult<Json<DndFeat>> {
    let mut qb = QueryBuilder::<Postgres>::new("UPDATE dnd_feats SET updated_at = now()");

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
        crate::routes::validate_catalog_translation(&translation, &["name", "prerequisite", "body"])?;
        crate::routes::push_translation(&mut qb, translation);
    }

    qb.push(" WHERE id = ").push_bind(id).push(" RETURNING *");

    let feat = qb
        .build_query_as::<DndFeat>()
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    state.publish(ChangeEvent::new(
        Entity::DndFeat,
        Action::Updated,
        None,
        feat.id,
    ));

    Ok(Json(feat))
}
