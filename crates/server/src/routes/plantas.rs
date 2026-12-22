use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::Json;
use chrono::NaiveDate;
use kangen_shared::{Action, ChangeEvent, CreatePlanta, Entity, Planta, UpdatePlanta};
use sqlx::{Sqlite, QueryBuilder};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::routes::cultivos;
use crate::state::AppState;

/// Lista as plantas: ativas primeiro (por `position`), arquivadas no fim.
/// Inclui `has_cultivo`, para destacar as plantas com template de cultivo.
pub async fn list_plantas(State(state): State<AppState>) -> AppResult<Json<Vec<Planta>>> {
    let plantas = sqlx::query_as::<_, Planta>(
        "SELECT p.*, \
                EXISTS(SELECT 1 FROM planta_cultivos c WHERE c.planta_id = p.id) AS has_cultivo \
         FROM plantas p \
         ORDER BY archived, position, created_at",
    )
    .fetch_all(&state.pool)
    .await?;

    Ok(Json(plantas))
}

/// Cria uma planta. Sem `position`, vai para o fim da lista.
pub async fn create_planta(
    State(state): State<AppState>,
    Json(payload): Json<CreatePlanta>,
) -> AppResult<(StatusCode, Json<Planta>)> {
    // Escrita offline: reenvio do mesmo create devolve a planta que já existe
    // (e não recria as fases padrão).
    let id = payload.id.unwrap_or_else(Uuid::new_v4);
    if let Some(existing) = sqlx::query_as::<_, Planta>("SELECT * FROM plantas WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
    {
        return Ok((StatusCode::OK, Json(existing)));
    }

    let name = payload.name.trim();
    if name.is_empty() {
        return Err(AppError::BadRequest("nome é obrigatório".into()));
    }

    let position = match payload.position {
        Some(position) => position,
        None => {
            sqlx::query_scalar::<_, f64>(
                "SELECT CAST(COALESCE(MAX(position), 0) AS REAL) + 1 FROM plantas WHERE NOT archived",
            )
            .fetch_one(&state.pool)
            .await?
        }
    };

    let planta = sqlx::query_as::<_, Planta>(
        "INSERT INTO plantas (id, name, start_date, position) \
         VALUES ($1, $2, $3, $4) \
         RETURNING *",
    )
    .bind(id)
    .bind(name)
    .bind(payload.start_date)
    .bind(position)
    .fetch_one(&state.pool)
    .await?;

    // Fases padrão do cultivo (plantar, germinar, florescer, colher).
    // SQLite não aceita `FROM (VALUES ...) AS f(colunas)`: as linhas viram
    // `SELECT ... UNION ALL`. O id vem de `randomblob` (16 bytes de uuid).
    sqlx::query(
        "INSERT INTO planta_fases (id, planta_id, name, position) \
         SELECT randomblob(16), $1, name, position FROM ( \
             SELECT 'plantar' AS name, 0 AS position \
             UNION ALL SELECT 'germinar', 1 \
             UNION ALL SELECT 'florescer', 2 \
             UNION ALL SELECT 'colher', 3 \
         )",
    )
    .bind(planta.id)
    .execute(&state.pool)
    .await?;

    state.publish(ChangeEvent::new(
        Entity::Planta,
        Action::Created,
        None,
        planta.id,
    ));

    Ok((StatusCode::CREATED, Json(planta)))
}

/// Atualiza parcialmente uma planta. `start_date: null` limpa a data de início.
/// Mudar o início recalcula o cultivo: cards futuros não concluídos são
/// apagados e regenerados a partir da nova data (nunca para trás). Mudar a
/// fase atual remove os cards futuros das fases anteriores.
pub async fn update_planta(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdatePlanta>,
) -> AppResult<Json<Planta>> {
    // Início e fase atuais, para saber se o cultivo precisa ser recalculado.
    let (current_start, current_fase) = sqlx::query_as::<_, (Option<NaiveDate>, Option<Uuid>)>(
        "SELECT start_date, current_fase_id FROM plantas WHERE id = $1",
    )
    .bind(id)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(AppError::NotFound)?;
    let start_changed = payload
        .start_date
        .map(|value| value != current_start)
        .unwrap_or(false);
    let fase_changed = payload
        .current_fase_id
        .map(|value| value != current_fase)
        .unwrap_or(false);

    let mut qb = QueryBuilder::<Sqlite>::new("UPDATE plantas SET updated_at = CURRENT_TIMESTAMP");

    if let Some(name) = payload.name {
        let name = name.trim().to_string();
        if name.is_empty() {
            return Err(AppError::BadRequest("nome é obrigatório".into()));
        }
        qb.push(", name = ").push_bind(name);
    }
    if let Some(start_date) = payload.start_date {
        qb.push(", start_date = ").push_bind(start_date);
    }
    if let Some(fase_id) = payload.current_fase_id {
        if let Some(fid) = fase_id {
            cultivos::ensure_fase_in_planta(&state.pool, fid, id).await?;
        }
        qb.push(", current_fase_id = ").push_bind(fase_id);
    }
    if let Some(archived) = payload.archived {
        qb.push(", archived = ").push_bind(archived);
    }
    if let Some(position) = payload.position {
        qb.push(", position = ").push_bind(position);
    }

    qb.push(" WHERE id = ").push_bind(id);
    qb.push(" RETURNING *");

    let mut planta = qb
        .build_query_as::<Planta>()
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    // A resposta leva o destaque de "tem cultivo" (não vem do UPDATE).
    planta.has_cultivo = sqlx::query_scalar::<_, bool>(
        "SELECT EXISTS(SELECT 1 FROM planta_cultivos WHERE planta_id = $1)",
    )
    .bind(id)
    .fetch_one(&state.pool)
    .await?;

    state.publish(ChangeEvent::new(
        Entity::Planta,
        Action::Updated,
        None,
        planta.id,
    ));

    // Recalcula os cards do cultivo quando o início ou a fase atual mudam.
    if start_changed || fase_changed {
        cultivos::regenerate_planta(&state, planta.id).await?;
    }

    Ok(Json(planta))
}

/// Remove uma planta (e seus cards, em cascata).
pub async fn delete_planta(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    let result = sqlx::query("DELETE FROM plantas WHERE id = $1")
        .bind(id)
        .execute(&state.pool)
        .await?;

    if result.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }

    state.publish(ChangeEvent::new(Entity::Planta, Action::Deleted, None, id));

    Ok(StatusCode::NO_CONTENT)
}
