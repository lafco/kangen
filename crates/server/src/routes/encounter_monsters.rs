use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::Json;
use kangen_shared::{
    Action, AddEncounterMonster, ChangeEvent, EncounterMonster, Entity, UpdateEncounterMonster,
};
use sqlx::Postgres;
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// Colunas do monstro do encontro, já com o nome/CR/PV do bestiário.
const COLUMNS: &str = "em.id, em.task_id, em.monster_id, em.quantity, em.position, \
     m.name, m.cr, m.hp_average, em.created_at, em.updated_at";

/// Lista os monstros de um encontro, na ordem da iniciativa.
pub async fn list_encounter_monsters(
    State(state): State<AppState>,
    Path(task_id): Path<Uuid>,
) -> AppResult<Json<Vec<EncounterMonster>>> {
    super::project_of_task(&state.pool, task_id).await?;

    let query = format!(
        "SELECT {COLUMNS} FROM encounter_monsters em \
         JOIN monsters m ON m.id = em.monster_id \
         WHERE em.task_id = $1 ORDER BY em.position, lower(m.name)"
    );
    let rows = sqlx::query_as::<_, EncounterMonster>(&query)
        .bind(task_id)
        .fetch_all(&state.pool)
        .await?;

    Ok(Json(rows))
}

/// Adiciona um monstro do bestiário ao encontro.
///
/// Se o monstro já estiver no encontro, a quantidade é somada.
pub async fn add_encounter_monster(
    State(state): State<AppState>,
    Path(task_id): Path<Uuid>,
    Json(payload): Json<AddEncounterMonster>,
) -> AppResult<(StatusCode, Json<EncounterMonster>)> {
    let project_id = super::project_of_task(&state.pool, task_id).await?;

    let quantity = payload.quantity.unwrap_or(1);
    if quantity < 1 {
        return Err(AppError::BadRequest(
            "quantidade precisa ser pelo menos 1".into(),
        ));
    }

    let exists: Option<Uuid> = sqlx::query_scalar("SELECT id FROM monsters WHERE id = $1")
        .bind(payload.monster_id)
        .fetch_optional(&state.pool)
        .await?;
    if exists.is_none() {
        return Err(AppError::NotFound);
    }

    let id: Uuid = sqlx::query_scalar(
        "INSERT INTO encounter_monsters (id, task_id, monster_id, quantity, position) \
         VALUES ($1, $2, $3, $4, \
             (SELECT COALESCE(MAX(position), 0) + 1 FROM encounter_monsters WHERE task_id = $2)) \
         ON CONFLICT (task_id, monster_id) \
         DO UPDATE SET quantity = encounter_monsters.quantity + EXCLUDED.quantity, \
                       updated_at = now() \
         RETURNING id",
    )
    .bind(Uuid::new_v4())
    .bind(task_id)
    .bind(payload.monster_id)
    .bind(quantity)
    .fetch_one(&state.pool)
    .await?;

    let row = fetch_row(&state, id).await?;
    refresh_total(&state, task_id, project_id).await?;
    Ok((StatusCode::CREATED, Json(row)))
}

/// Atualiza a quantidade de um monstro do encontro.
pub async fn update_encounter_monster(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateEncounterMonster>,
) -> AppResult<Json<EncounterMonster>> {
    let mut qb = sqlx::QueryBuilder::<Postgres>::new(
        "UPDATE encounter_monsters SET updated_at = now()",
    );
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

/// Tira o monstro do encontro (o card do monstro e o do encontro ficam).
pub async fn delete_encounter_monster(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    let task_id: Option<Uuid> =
        sqlx::query_scalar("DELETE FROM encounter_monsters WHERE id = $1 RETURNING task_id")
            .bind(id)
            .fetch_optional(&state.pool)
            .await?;
    let task_id = task_id.ok_or(AppError::NotFound)?;

    let project_id = super::project_of_task(&state.pool, task_id).await?;
    refresh_total(&state, task_id, project_id).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Busca o monstro do encontro já com os dados do bestiário.
async fn fetch_row(state: &AppState, id: Uuid) -> AppResult<EncounterMonster> {
    let query = format!(
        "SELECT {COLUMNS} FROM encounter_monsters em \
         JOIN monsters m ON m.id = em.monster_id WHERE em.id = $1"
    );
    sqlx::query_as::<_, EncounterMonster>(&query)
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)
}

/// Recalcula o total cacheado no card do encontro, o resumo dos monstros e
/// avisa os clientes.
async fn refresh_total(state: &AppState, task_id: Uuid, project_id: Uuid) -> AppResult<()> {
    sqlx::query(
        "UPDATE tasks SET monster_count = COALESCE( \
             (SELECT SUM(quantity) FROM encounter_monsters WHERE task_id = $1), 0), \
         encounter_summary = COALESCE( \
             (SELECT string_agg( \
                      CASE WHEN em.quantity > 1 THEN em.quantity || 'x ' ELSE '' END || m.name, \
                      ', ' ORDER BY em.position, lower(m.name)) \
              FROM encounter_monsters em \
              JOIN monsters m ON m.id = em.monster_id \
              WHERE em.task_id = $1), ''), \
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
