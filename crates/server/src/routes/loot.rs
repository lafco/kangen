use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::Json;
use kangen_shared::{
    Action, AddLootItem, ChangeEvent, Entity, LootItem, UpdateLootItem,
};
use sqlx::Postgres;
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// Colunas do item de loot, já com o título do card de equipamento.
const COLUMNS: &str = "li.id, li.task_id, li.item_id, li.quantity, li.position, \
     t.title AS name, t.completed AS taken, li.created_at, li.updated_at";

/// Lista o loot do encontro, na ordem em que foi montado.
pub async fn list_loot_items(
    State(state): State<AppState>,
    Path(task_id): Path<Uuid>,
) -> AppResult<Json<Vec<LootItem>>> {
    super::project_of_task(&state.pool, task_id).await?;

    let query = format!(
        "SELECT {COLUMNS} FROM loot_items li \
         JOIN tasks t ON t.id = li.item_id \
         WHERE li.task_id = $1 ORDER BY li.position, lower(t.title)"
    );
    let rows = sqlx::query_as::<_, LootItem>(&query)
        .bind(task_id)
        .fetch_all(&state.pool)
        .await?;

    Ok(Json(rows))
}

/// Adiciona um card de equipamento ao loot do encontro.
///
/// Se o item já estiver no loot, a quantidade é somada (o mestre marca "mais
/// uma poção" sem criar linha nova).
pub async fn add_loot_item(
    State(state): State<AppState>,
    Path(task_id): Path<Uuid>,
    Json(payload): Json<AddLootItem>,
) -> AppResult<(StatusCode, Json<LootItem>)> {
    let project_id = super::project_of_task(&state.pool, task_id).await?;

    let quantity = payload.quantity.unwrap_or(1);
    if quantity < 1 {
        return Err(AppError::BadRequest(
            "quantidade precisa ser pelo menos 1".into(),
        ));
    }

    // O item precisa ser um card do mesmo projeto (o acervo da campanha).
    let item: Option<Uuid> =
        sqlx::query_scalar("SELECT id FROM tasks WHERE id = $1 AND project_id = $2")
            .bind(payload.item_id)
            .bind(project_id)
            .fetch_optional(&state.pool)
            .await?;
    if item.is_none() {
        return Err(AppError::BadRequest(
            "o item é de outra campanha".into(),
        ));
    }

    let id: Uuid = sqlx::query_scalar(
        "INSERT INTO loot_items (id, task_id, item_id, quantity, position) \
         VALUES ($1, $2, $3, $4, \
             (SELECT COALESCE(MAX(position), 0) + 1 FROM loot_items WHERE task_id = $2)) \
         ON CONFLICT (task_id, item_id) \
         DO UPDATE SET quantity = loot_items.quantity + EXCLUDED.quantity, \
                       updated_at = now() \
         RETURNING id",
    )
    .bind(Uuid::new_v4())
    .bind(task_id)
    .bind(payload.item_id)
    .bind(quantity)
    .fetch_one(&state.pool)
    .await?;

    let row = fetch_row(&state, id).await?;
    refresh_total(&state, task_id, project_id).await?;
    Ok((StatusCode::CREATED, Json(row)))
}

/// Atualiza a quantidade de um item do loot.
pub async fn update_loot_item(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateLootItem>,
) -> AppResult<Json<LootItem>> {
    let mut qb = sqlx::QueryBuilder::<Postgres>::new("UPDATE loot_items SET updated_at = now()");
    if let Some(quantity) = payload.quantity {
        if quantity < 1 {
            return Err(AppError::BadRequest(
                "quantidade precisa ser pelo menos 1".into(),
            ));
        }
        qb.push(", quantity = ").push_bind(quantity);
    }
    if let Some(position) = payload.position {
        qb.push(", position = ").push_bind(position);
    }
    qb.push(" WHERE id = ").push_bind(id).push(" RETURNING task_id");

    let task_id: Uuid = qb
        .build_query_scalar::<Uuid>()
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    let project_id = super::project_of_task(&state.pool, task_id).await?;
    let row = fetch_row(&state, id).await?;
    refresh_total(&state, task_id, project_id).await?;
    Ok(Json(row))
}

/// Tira o item do loot (os dois cards ficam).
pub async fn delete_loot_item(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    let task_id: Option<Uuid> =
        sqlx::query_scalar("DELETE FROM loot_items WHERE id = $1 RETURNING task_id")
            .bind(id)
            .fetch_optional(&state.pool)
            .await?;
    let task_id = task_id.ok_or(AppError::NotFound)?;

    let project_id = super::project_of_task(&state.pool, task_id).await?;
    refresh_total(&state, task_id, project_id).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Busca o item do loot já com o título do equipamento.
async fn fetch_row(state: &AppState, id: Uuid) -> AppResult<LootItem> {
    let query = format!(
        "SELECT {COLUMNS} FROM loot_items li \
         JOIN tasks t ON t.id = li.item_id WHERE li.id = $1"
    );
    sqlx::query_as::<_, LootItem>(&query)
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)
}

/// Recalcula o total cacheado no card do encontro e avisa os clientes.
async fn refresh_total(state: &AppState, task_id: Uuid, project_id: Uuid) -> AppResult<()> {
    sqlx::query(
        "UPDATE tasks SET loot_count = COALESCE( \
             (SELECT SUM(quantity) FROM loot_items WHERE task_id = $1), 0), \
         updated_at = now() \
         WHERE id = $1",
    )
    .bind(task_id)
    .execute(&state.pool)
    .await?;

    state.publish(ChangeEvent::new(
        Entity::Task,
        Action::Updated,
        Some(project_id),
        task_id,
    ));
    Ok(())
}
