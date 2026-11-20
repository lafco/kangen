use axum::extract::{Path, State};
use axum::Json;
use kangen_shared::{Action, ChangeEvent, DndItem, DndItemPatch, DndItemSummary, Entity};
use sqlx::{Postgres, QueryBuilder};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// Lista o catálogo de itens sem o texto do livro.
///
/// São 682 fichas (equipamento do PHB 2024 e itens mágicos do DMG 2024) e o
/// texto é o grosso de cada uma: a lista traz só o que o card da aba mostra,
/// e o `body` vem no `GET /items/{id}`.
pub async fn list_items(State(state): State<AppState>) -> AppResult<Json<Vec<DndItemSummary>>> {
    let items = sqlx::query_as::<_, DndItemSummary>(
        "SELECT id, source, name, source_page, kind, type_code, item_type, rarity,
                attunement, weight, value_cp, damage, range, properties, mastery,
                armor_class, strength_req, stealth_disadvantage, color, position,
                archived, updated_at
           FROM dnd_items
          ORDER BY archived, position, kind, item_type, lower(name)",
    )
    .fetch_all(&state.pool)
    .await?;

    Ok(Json(items))
}

/// Um item com o texto do livro.
pub async fn get_item(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<DndItem>> {
    let item = sqlx::query_as::<_, DndItem>("SELECT * FROM dnd_items WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    Ok(Json(item))
}

/// Atualiza o que é do mestre (notas, cor, ordem, arquivamento).
///
/// Os textos do livro não passam por aqui: o import os sobrescreve.
pub async fn update_item(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(patch): Json<DndItemPatch>,
) -> AppResult<Json<DndItem>> {
    let mut qb = QueryBuilder::<Postgres>::new("UPDATE dnd_items SET updated_at = now()");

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

    let item = qb
        .build_query_as::<DndItem>()
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    state.publish(ChangeEvent::new(
        Entity::DndItem,
        Action::Updated,
        None,
        item.id,
    ));

    Ok(Json(item))
}
