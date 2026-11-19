use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::Json;
use kangen_shared::{
    Action, AddMonsterSpell, ChangeEvent, Entity, MonsterSpell, UpdateMonsterSpell,
};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// Vínculo já resolvido com o que o chip precisa do catálogo.
const COLUMNS: &str = "ms.id, ms.monster_id, ms.spell_id, ms.usage, ms.slots, ms.position, \
     s.name, s.level, s.school, s.concentration, s.ritual, \
     nullif(s.translation->>'name', '') AS translated_name";

const FROM: &str = "FROM monster_spells ms JOIN spells s ON s.id = ms.spell_id";

/// Magias que um monstro conjura, na ordem do livro.
pub async fn list_monster_spells(
    State(state): State<AppState>,
    Path(monster_id): Path<Uuid>,
) -> AppResult<Json<Vec<MonsterSpell>>> {
    monster_project(&state, monster_id).await?;

    let query = format!(
        "SELECT {COLUMNS} {FROM} WHERE ms.monster_id = $1 \
         ORDER BY ms.position, s.level, lower(s.name)"
    );
    let rows = sqlx::query_as::<_, MonsterSpell>(&query)
        .bind(monster_id)
        .fetch_all(&state.pool)
        .await?;

    Ok(Json(rows))
}

/// Vincula uma magia do catálogo à ficha. Repetir a magia com a mesma
/// frequência atualiza os espaços em vez de duplicar.
pub async fn add_monster_spell(
    State(state): State<AppState>,
    Path(monster_id): Path<Uuid>,
    Json(payload): Json<AddMonsterSpell>,
) -> AppResult<(StatusCode, Json<MonsterSpell>)> {
    let project_id = monster_project(&state, monster_id).await?;

    if let Some(slots) = payload.slots {
        if slots < 0 {
            return Err(AppError::BadRequest("espaços não podem ser negativos".into()));
        }
    }
    if sqlx::query_scalar::<_, Uuid>("SELECT id FROM spells WHERE id = $1")
        .bind(payload.spell_id)
        .fetch_optional(&state.pool)
        .await?
        .is_none()
    {
        return Err(AppError::BadRequest("magia não existe no catálogo".into()));
    }

    let usage = payload.usage.unwrap_or_else(|| "At Will".to_string());
    let id: Uuid = sqlx::query_scalar(
        "INSERT INTO monster_spells (id, monster_id, spell_id, usage, slots, position) \
         VALUES ($1, $2, $3, $4, $5, \
             (SELECT COALESCE(MAX(position), 0) + 1 FROM monster_spells WHERE monster_id = $2)) \
         ON CONFLICT (monster_id, spell_id, usage) \
         DO UPDATE SET slots = EXCLUDED.slots, updated_at = now() \
         RETURNING id",
    )
    .bind(Uuid::new_v4())
    .bind(monster_id)
    .bind(payload.spell_id)
    .bind(usage.trim().to_string())
    .bind(payload.slots)
    .fetch_one(&state.pool)
    .await?;

    let row = fetch_row(&state, id).await?;
    state.publish(ChangeEvent::new(
        Entity::Monster,
        Action::Updated,
        project_id,
        monster_id,
    ));
    Ok((StatusCode::CREATED, Json(row)))
}

/// Muda a frequência (ou os espaços) de um vínculo.
pub async fn update_monster_spell(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateMonsterSpell>,
) -> AppResult<Json<MonsterSpell>> {
    let monster_id = monster_of_link(&state, id).await?;

    let mut qb = sqlx::QueryBuilder::<sqlx::Postgres>::new(
        "UPDATE monster_spells SET updated_at = now()",
    );
    if let Some(usage) = payload.usage {
        let usage = usage.trim().to_string();
        if usage.is_empty() {
            return Err(AppError::BadRequest("frequência não pode ser vazia".into()));
        }
        qb.push(", usage = ").push_bind(usage);
    }
    if let Some(slots) = payload.slots {
        if let Some(value) = slots {
            if value < 0 {
                return Err(AppError::BadRequest("espaços não podem ser negativos".into()));
            }
        }
        qb.push(", slots = ").push_bind(slots);
    }
    if let Some(position) = payload.position {
        qb.push(", position = ").push_bind(position);
    }
    qb.push(" WHERE id = ").push_bind(id);

    qb.build().execute(&state.pool).await?;

    let project_id = monster_project(&state, monster_id).await?;
    let row = fetch_row(&state, id).await?;
    state.publish(ChangeEvent::new(
        Entity::Monster,
        Action::Updated,
        project_id,
        monster_id,
    ));
    Ok(Json(row))
}

pub async fn delete_monster_spell(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    let monster_id = monster_of_link(&state, id).await?;
    sqlx::query("DELETE FROM monster_spells WHERE id = $1")
        .bind(id)
        .execute(&state.pool)
        .await?;

    let project_id = monster_project(&state, monster_id).await?;
    state.publish(ChangeEvent::new(
        Entity::Monster,
        Action::Updated,
        project_id,
        monster_id,
    ));
    Ok(StatusCode::NO_CONTENT)
}

/// Campanha da ficha (`None` = bestiário global); 404 se ela não existe.
async fn monster_project(state: &AppState, monster_id: Uuid) -> AppResult<Option<Uuid>> {
    sqlx::query_scalar::<_, Option<Uuid>>("SELECT project_id FROM monsters WHERE id = $1")
        .bind(monster_id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)
}

/// Dono do vínculo, para publicar o evento certo.
async fn monster_of_link(state: &AppState, id: Uuid) -> AppResult<Uuid> {
    sqlx::query_scalar::<_, Uuid>("SELECT monster_id FROM monster_spells WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)
}

async fn fetch_row(state: &AppState, id: Uuid) -> AppResult<MonsterSpell> {
    let query = format!("SELECT {COLUMNS} {FROM} WHERE ms.id = $1");
    sqlx::query_as::<_, MonsterSpell>(&query)
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)
}
