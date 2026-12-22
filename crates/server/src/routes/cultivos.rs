use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::Json;
use chrono::{Days, NaiveDate, Utc};
use kangen_shared::{
    Action, ChangeEvent, CreatePlantaCultivo, CreatePlantaFase, Entity, Planta, PlantaCultivo,
    PlantaFase, ShiftPlanta, Task, UpdatePlantaCultivo, UpdatePlantaFase,
};
use sqlx::{SqlitePool, Sqlite, QueryBuilder};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// Quantos dias à frente o cultivo materializa cards. O job diário renova
/// esse horizonte, então cards novos vão aparecendo conforme o tempo passa.
pub(crate) const CULTIVO_HORIZON_DAYS: i64 = 60;

/// Limite de segurança para a quantidade de cards por item (evita geração
/// absurda ao digitar um número muito grande).
const MAX_RECURRENCE_COUNT: i32 = 1000;

// ---------------------------------------------------------------------------
// Fases
// ---------------------------------------------------------------------------

/// Lista as fases de uma planta, na ordem do cultivo.
pub async fn list_fases(
    State(state): State<AppState>,
    Path(planta_id): Path<Uuid>,
) -> AppResult<Json<Vec<PlantaFase>>> {
    ensure_planta(&state.pool, planta_id).await?;
    let fases = sqlx::query_as::<_, PlantaFase>(
        "SELECT * FROM planta_fases WHERE planta_id = $1 ORDER BY position, created_at",
    )
    .bind(planta_id)
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(fases))
}

/// Cria uma fase. Sem `position`, vai para o fim da sequência.
pub async fn create_fase(
    State(state): State<AppState>,
    Path(planta_id): Path<Uuid>,
    Json(payload): Json<CreatePlantaFase>,
) -> AppResult<(StatusCode, Json<PlantaFase>)> {
    ensure_planta(&state.pool, planta_id).await?;

    // Escrita offline: reenvio do mesmo create devolve a fase que já existe.
    let id = payload.id.unwrap_or_else(Uuid::new_v4);
    if let Some(existing) = sqlx::query_as::<_, PlantaFase>("SELECT * FROM planta_fases WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
    {
        if existing.planta_id == planta_id {
            return Ok((StatusCode::OK, Json(existing)));
        }
        return Err(AppError::Conflict("id já usado por outra fase".into()));
    }

    let name = payload.name.trim();
    if name.is_empty() {
        return Err(AppError::BadRequest("nome é obrigatório".into()));
    }

    let position = match payload.position {
        Some(position) => position,
        None => {
            sqlx::query_scalar::<_, i32>(
                "SELECT CAST(COALESCE(MAX(position), 0) AS INTEGER) + 1 FROM planta_fases WHERE planta_id = $1",
            )
            .bind(planta_id)
            .fetch_one(&state.pool)
            .await?
        }
    };

    let fase = sqlx::query_as::<_, PlantaFase>(
        "INSERT INTO planta_fases (id, planta_id, name, position) \
         VALUES ($1, $2, $3, $4) \
         RETURNING *",
    )
    .bind(id)
    .bind(planta_id)
    .bind(name)
    .bind(position)
    .fetch_one(&state.pool)
    .await?;

    state.publish(ChangeEvent::new(
        Entity::PlantaFase,
        Action::Created,
        None,
        fase.id,
    ));

    Ok((StatusCode::CREATED, Json(fase)))
}

/// Renomeia/reordena uma fase. Cards gerados continuam apontando para ela,
/// então o novo nome aparece neles automaticamente.
pub async fn update_fase(
    State(state): State<AppState>,
    Path((planta_id, fase_id)): Path<(Uuid, Uuid)>,
    Json(payload): Json<UpdatePlantaFase>,
) -> AppResult<Json<PlantaFase>> {
    ensure_planta(&state.pool, planta_id).await?;

    let mut qb = QueryBuilder::<Sqlite>::new("UPDATE planta_fases SET updated_at = CURRENT_TIMESTAMP");
    if let Some(name) = payload.name {
        let name = name.trim().to_string();
        if name.is_empty() {
            return Err(AppError::BadRequest("nome é obrigatório".into()));
        }
        qb.push(", name = ").push_bind(name);
    }
    if let Some(position) = payload.position {
        qb.push(", position = ").push_bind(position);
    }
    qb.push(" WHERE id = ").push_bind(fase_id);
    qb.push(" AND planta_id = ").push_bind(planta_id);
    qb.push(" RETURNING *");

    let fase = qb
        .build_query_as::<PlantaFase>()
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    state.publish(ChangeEvent::new(
        Entity::PlantaFase,
        Action::Updated,
        None,
        fase.id,
    ));

    Ok(Json(fase))
}

/// Remove uma fase. Fases com itens de cultivo não podem ser removidas
/// (remove os itens antes); isso evita apagar cards gerados por engano.
pub async fn delete_fase(
    State(state): State<AppState>,
    Path((planta_id, fase_id)): Path<(Uuid, Uuid)>,
) -> AppResult<StatusCode> {
    ensure_planta(&state.pool, planta_id).await?;

    let has_items = sqlx::query_scalar::<_, bool>(
        "SELECT EXISTS(SELECT 1 FROM planta_cultivos WHERE fase_id = $1)",
    )
    .bind(fase_id)
    .fetch_one(&state.pool)
    .await?;
    if has_items {
        return Err(AppError::Conflict(
            "a fase tem itens de cultivo; remova-os antes de apagar a fase".into(),
        ));
    }

    let result = sqlx::query("DELETE FROM planta_fases WHERE id = $1 AND planta_id = $2")
        .bind(fase_id)
        .bind(planta_id)
        .execute(&state.pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }

    state.publish(ChangeEvent::new(
        Entity::PlantaFase,
        Action::Deleted,
        None,
        fase_id,
    ));

    Ok(StatusCode::NO_CONTENT)
}

// ---------------------------------------------------------------------------
// Template de cultivo (itens)
// ---------------------------------------------------------------------------

/// Lista os itens do template de cultivo de uma planta.
pub async fn list_cultivos(
    State(state): State<AppState>,
    Path(planta_id): Path<Uuid>,
) -> AppResult<Json<Vec<PlantaCultivo>>> {
    ensure_planta(&state.pool, planta_id).await?;
    let itens = sqlx::query_as::<_, PlantaCultivo>(
        "SELECT * FROM planta_cultivos WHERE planta_id = $1 ORDER BY position, created_at",
    )
    .bind(planta_id)
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(itens))
}

/// Cria um item do cultivo e gera imediatamente seus cards futuros.
pub async fn create_cultivo(
    State(state): State<AppState>,
    Path(planta_id): Path<Uuid>,
    Json(payload): Json<CreatePlantaCultivo>,
) -> AppResult<(StatusCode, Json<PlantaCultivo>)> {
    ensure_planta(&state.pool, planta_id).await?;

    // Escrita offline: reenvio do mesmo create devolve o item que já existe,
    // sem regenerar os cards dele (`regenerate_item` não é chamado aqui).
    let id = payload.id.unwrap_or_else(Uuid::new_v4);
    if let Some(existing) = sqlx::query_as::<_, PlantaCultivo>(
        "SELECT * FROM planta_cultivos WHERE id = $1",
    )
    .bind(id)
    .fetch_optional(&state.pool)
    .await?
    {
        if existing.planta_id == planta_id {
            return Ok((StatusCode::OK, Json(existing)));
        }
        return Err(AppError::Conflict("id já usado por outro item".into()));
    }

    ensure_fase_in_planta(&state.pool, payload.fase_id, planta_id).await?;

    let title = payload.title.trim();
    if title.is_empty() {
        return Err(AppError::BadRequest("título é obrigatório".into()));
    }
    let offset_days = payload.offset_days.unwrap_or(0);
    if offset_days < 0 {
        return Err(AppError::BadRequest(
            "dias após o início deve ser >= 0".into(),
        ));
    }
    let recurrence_interval = payload.recurrence_interval.unwrap_or(1);
    if recurrence_interval < 1 {
        return Err(AppError::BadRequest(
            "intervalo de repetição deve ser >= 1".into(),
        ));
    }
    let recurrence_count = payload.recurrence_count.unwrap_or(1);
    if !(1..=MAX_RECURRENCE_COUNT).contains(&recurrence_count) {
        return Err(AppError::BadRequest(format!(
            "quantidade de vezes deve estar entre 1 e {MAX_RECURRENCE_COUNT}"
        )));
    }

    let position =
        match payload.position {
            Some(position) => position,
            None => sqlx::query_scalar::<_, i32>(
                "SELECT CAST(COALESCE(MAX(position), 0) AS INTEGER) + 1 FROM planta_cultivos WHERE planta_id = $1",
            )
            .bind(planta_id)
            .fetch_one(&state.pool)
            .await?,
        };

    let item = sqlx::query_as::<_, PlantaCultivo>(
        "INSERT INTO planta_cultivos \
            (id, planta_id, fase_id, title, notes, offset_days, \
             recurrence_interval, recurrence_count, position) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) \
         RETURNING *",
    )
    .bind(id)
    .bind(planta_id)
    .bind(payload.fase_id)
    .bind(title)
    .bind(payload.notes.unwrap_or_default())
    .bind(offset_days)
    .bind(recurrence_interval)
    .bind(recurrence_count)
    .bind(position)
    .fetch_one(&state.pool)
    .await?;

    state.publish(ChangeEvent::new(
        Entity::PlantaCultivo,
        Action::Created,
        None,
        item.id,
    ));

    // Gera os cards futuros do item (de hoje até o horizonte).
    regenerate_item(&state, &item).await?;

    Ok((StatusCode::CREATED, Json(item)))
}

/// Atualiza um item do cultivo. Mudanças de agendamento (offset, recorrência)
/// descartam os cards futuros ainda não concluídos e regeneram; mudanças de
/// título/notas/fase são propagadas a esses mesmos cards.
pub async fn update_cultivo(
    State(state): State<AppState>,
    Path((planta_id, item_id)): Path<(Uuid, Uuid)>,
    Json(payload): Json<UpdatePlantaCultivo>,
) -> AppResult<Json<PlantaCultivo>> {
    ensure_planta(&state.pool, planta_id).await?;

    let current = sqlx::query_scalar::<_, bool>(
        "SELECT EXISTS(SELECT 1 FROM planta_cultivos WHERE id = $1 AND planta_id = $2)",
    )
    .bind(item_id)
    .bind(planta_id)
    .fetch_one(&state.pool)
    .await?;
    if !current {
        return Err(AppError::NotFound);
    }

    let today = Utc::now().date_naive();
    // Mudança de fase também regenera: se o item cair numa fase anterior à
    // fase atual, seus cards futuros precisam sumir.
    let schedule_changed = payload.offset_days.is_some()
        || payload.recurrence_interval.is_some()
        || payload.recurrence_count.is_some()
        || payload.fase_id.is_some();
    let title_changed = payload.title.is_some();
    let notes_changed = payload.notes.is_some();

    let mut qb = QueryBuilder::<Sqlite>::new("UPDATE planta_cultivos SET updated_at = CURRENT_TIMESTAMP");
    if let Some(fase_id) = payload.fase_id {
        ensure_fase_in_planta(&state.pool, fase_id, planta_id).await?;
        qb.push(", fase_id = ").push_bind(fase_id);
    }
    if let Some(title) = payload.title {
        let title = title.trim().to_string();
        if title.is_empty() {
            return Err(AppError::BadRequest("título é obrigatório".into()));
        }
        qb.push(", title = ").push_bind(title);
    }
    if let Some(notes) = payload.notes {
        qb.push(", notes = ").push_bind(notes);
    }
    if let Some(offset_days) = payload.offset_days {
        if offset_days < 0 {
            return Err(AppError::BadRequest(
                "dias após o início deve ser >= 0".into(),
            ));
        }
        qb.push(", offset_days = ").push_bind(offset_days);
    }
    if let Some(interval) = payload.recurrence_interval {
        if interval < 1 {
            return Err(AppError::BadRequest(
                "intervalo de repetição deve ser >= 1".into(),
            ));
        }
        qb.push(", recurrence_interval = ").push_bind(interval);
    }
    if let Some(count) = payload.recurrence_count {
        if !(1..=MAX_RECURRENCE_COUNT).contains(&count) {
            return Err(AppError::BadRequest(format!(
                "quantidade de vezes deve estar entre 1 e {MAX_RECURRENCE_COUNT}"
            )));
        }
        qb.push(", recurrence_count = ").push_bind(count);
    }
    if let Some(position) = payload.position {
        qb.push(", position = ").push_bind(position);
    }
    qb.push(" WHERE id = ").push_bind(item_id);
    qb.push(" RETURNING *");

    let item = qb
        .build_query_as::<PlantaCultivo>()
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    // Propagação aos cards futuros ainda não concluídos.
    if schedule_changed {
        remove_future_cards(&state, item.id).await?;
    } else {
        if title_changed {
            sqlx::query(
                "UPDATE tasks SET title = $2 \
                 WHERE cultivo_item_id = $1 AND NOT completed AND due_date >= $3",
            )
            .bind(item.id)
            .bind(item.title.clone())
            .bind(today)
            .execute(&state.pool)
            .await?;
        }
        if notes_changed {
            sqlx::query(
                "UPDATE tasks SET notes = $2 \
                 WHERE cultivo_item_id = $1 AND NOT completed AND due_date >= $3",
            )
            .bind(item.id)
            .bind(item.notes.clone())
            .bind(today)
            .execute(&state.pool)
            .await?;
        }
        // Os cards propagados precisam avisar os clientes; o evento de tarefa
        // é publicado ao final para o projeto das plantas.
        publish_plantas_tasks_updated(&state, item.id).await?;
    }

    state.publish(ChangeEvent::new(
        Entity::PlantaCultivo,
        Action::Updated,
        None,
        item.id,
    ));

    // (Re)gera os cards futuros quando o agendamento mudou.
    if schedule_changed {
        regenerate_item(&state, &item).await?;
    }

    Ok(Json(item))
}

/// Remove um item do cultivo. Cards futuros ainda não concluídos somem;
/// concluídos (e passados) ficam como histórico, desvinculados do item.
pub async fn delete_cultivo(
    State(state): State<AppState>,
    Path((planta_id, item_id)): Path<(Uuid, Uuid)>,
) -> AppResult<StatusCode> {
    ensure_planta(&state.pool, planta_id).await?;

    remove_future_cards(&state, item_id).await?;

    let result = sqlx::query("DELETE FROM planta_cultivos WHERE id = $1 AND planta_id = $2")
        .bind(item_id)
        .bind(planta_id)
        .execute(&state.pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }

    state.publish(ChangeEvent::new(
        Entity::PlantaCultivo,
        Action::Deleted,
        None,
        item_id,
    ));

    Ok(StatusCode::NO_CONTENT)
}

// ---------------------------------------------------------------------------
// Geração de cards
// ---------------------------------------------------------------------------

/// Recalcula todos os itens do cultivo de uma planta: apaga os cards futuros
/// ainda não concluídos e regenera do zero (usado quando o início muda).
pub(crate) async fn regenerate_planta(state: &AppState, planta_id: Uuid) -> AppResult<()> {
    let itens = sqlx::query_as::<_, PlantaCultivo>(
        "SELECT * FROM planta_cultivos WHERE planta_id = $1 ORDER BY position, created_at",
    )
    .bind(planta_id)
    .fetch_all(&state.pool)
    .await?;

    for item in &itens {
        remove_future_cards(state, item.id).await?;
    }
    for item in &itens {
        regenerate_item(state, item).await?;
    }
    Ok(())
}

/// Desloca o cultivo em `days` dias (positivo = adiar, negativo = adiantar).
///
/// - Com `fase_id`: desloca apenas os itens da fase e das fases seguintes —
///   os offsets do template são ajustados para a mudança persistir e os cards
///   não concluídos dos itens afetados andam junto.
/// - Sem `fase_id`: desloca tudo — a data de início e todos os cards não
///   concluídos da planta (cultivo e manuais).
pub async fn shift_planta(
    State(state): State<AppState>,
    Path(planta_id): Path<Uuid>,
    Json(payload): Json<ShiftPlanta>,
) -> AppResult<Json<Planta>> {
    let days = payload.days;
    if days == 0 {
        return Err(AppError::BadRequest(
            "dias deve ser diferente de zero".into(),
        ));
    }
    if !(-3660..=3660).contains(&days) {
        return Err(AppError::BadRequest(
            "dias deve estar entre -3660 e 3660".into(),
        ));
    }

    let mut planta = sqlx::query_as::<_, Planta>("SELECT * FROM plantas WHERE id = $1")
        .bind(planta_id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;
    // A resposta leva o destaque de "tem cultivo" (não vem do SELECT *).
    planta.has_cultivo = sqlx::query_scalar::<_, bool>(
        "SELECT EXISTS(SELECT 1 FROM planta_cultivos WHERE planta_id = $1)",
    )
    .bind(planta_id)
    .fetch_one(&state.pool)
    .await?;
    let Some(start) = planta.start_date else {
        return Err(AppError::BadRequest(
            "a planta não tem data de início".into(),
        ));
    };

    // --- Deslocamento por fase (da fase escolhida em diante) -------------------
    if let Some(fase_id) = payload.fase_id {
        ensure_fase_in_planta(&state.pool, fase_id, planta_id).await?;
        let target_pos =
            sqlx::query_scalar::<_, i32>("SELECT position FROM planta_fases WHERE id = $1")
                .bind(fase_id)
                .fetch_one(&state.pool)
                .await?;

        // Nenhum item afetado: nada a fazer.
        let min_offset = sqlx::query_scalar::<_, Option<i32>>(
            "SELECT MIN(c.offset_days) \
             FROM planta_cultivos c \
             JOIN planta_fases f ON f.id = c.fase_id \
             WHERE c.planta_id = $1 AND f.position >= $2",
        )
        .bind(planta_id)
        .bind(target_pos)
        .fetch_one(&state.pool)
        .await?;
        let Some(min_offset) = min_offset else {
            return Ok(Json(planta));
        };
        if min_offset + days < 0 {
            return Err(AppError::BadRequest(
                "adiantamento demais: os itens da fase ficariam antes do início da planta".into(),
            ));
        }

        // Desloca os cards não concluídos dos itens afetados (inclusive os
        // atrasados no passado, que a regeneração não toca).
        let shifted = sqlx::query_as::<_, (Uuid, Uuid)>(
            // Data em TEXT no SQLite: deslocar dias é `datetime`, não soma.
            "UPDATE tasks SET due_date = strftime('%Y-%m-%dT%H:%M:%f+00:00', \
                 datetime(due_date, printf('%+d days', $3))) \
             WHERE NOT completed AND due_date IS NOT NULL \
               AND cultivo_item_id IN ( \
                   SELECT c.id FROM planta_cultivos c \
                   JOIN planta_fases f ON f.id = c.fase_id \
                   WHERE c.planta_id = $1 AND f.position >= $2 \
               ) \
             RETURNING id, project_id",
        )
        .bind(planta_id)
        .bind(target_pos)
        .bind(days)
        .fetch_all(&state.pool)
        .await?;
        for (id, project_id) in &shifted {
            state.publish(ChangeEvent::new(
                Entity::Task,
                Action::Updated,
                Some(*project_id),
                *id,
            ));
        }

        // Ajusta os offsets do template para a mudança persistir (o job diário
        // regeneraria os cards na data antiga se não ajustássemos).
        sqlx::query(
            "UPDATE planta_cultivos AS c \
             SET offset_days = offset_days + $3, updated_at = CURRENT_TIMESTAMP \
             FROM planta_fases AS f \
             WHERE f.id = c.fase_id AND c.planta_id = $1 AND f.position >= $2",
        )
        .bind(planta_id)
        .bind(target_pos)
        .bind(days)
        .execute(&state.pool)
        .await?;

        // Recalcula os cards futuros a partir dos novos offsets.
        regenerate_planta(&state, planta_id).await?;

        state.publish(ChangeEvent::new(
            Entity::Planta,
            Action::Updated,
            None,
            planta_id,
        ));

        return Ok(Json(planta));
    }

    // --- Deslocamento total ----------------------------------------------------
    let days_abs = Days::new(u64::from(days.unsigned_abs()));
    let new_start = if days > 0 {
        start.checked_add_days(days_abs)
    } else {
        start.checked_sub_days(days_abs)
    }
    .ok_or_else(|| AppError::BadRequest("deslocamento fora do intervalo de datas".into()))?;

    let mut planta = sqlx::query_as::<_, Planta>(
        "UPDATE plantas SET start_date = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $1 RETURNING *",
    )
    .bind(planta_id)
    .bind(new_start)
    .fetch_one(&state.pool)
    .await?;

    // A resposta leva o destaque de "tem cultivo" (não vem do UPDATE).
    planta.has_cultivo = sqlx::query_scalar::<_, bool>(
        "SELECT EXISTS(SELECT 1 FROM planta_cultivos WHERE planta_id = $1)",
    )
    .bind(planta_id)
    .fetch_one(&state.pool)
    .await?;

    // Desloca todos os cards não concluídos da planta (cultivo e manuais).
    let shifted = sqlx::query_as::<_, (Uuid, Uuid)>(
        "UPDATE tasks SET due_date = strftime('%Y-%m-%dT%H:%M:%f+00:00', \
             datetime(due_date, printf('%+d days', $2))) \
         WHERE plant_id = $1 AND NOT completed AND due_date IS NOT NULL \
         RETURNING id, project_id",
    )
    .bind(planta_id)
    .bind(days)
    .fetch_all(&state.pool)
    .await?;
    for (id, project_id) in &shifted {
        state.publish(ChangeEvent::new(
            Entity::Task,
            Action::Updated,
            Some(*project_id),
            *id,
        ));
    }

    // Recalcula o cultivo a partir da nova data (respeita a fase atual e a
    // quantidade de vezes de cada item).
    regenerate_planta(&state, planta_id).await?;

    state.publish(ChangeEvent::new(
        Entity::Planta,
        Action::Updated,
        None,
        planta_id,
    ));

    Ok(Json(planta))
}

/// Materializa o cultivo de todas as plantas (job diário). Só avança: nunca
/// gera cards retroativo nem duplicados.
pub(crate) async fn materialize_all(state: &AppState) {
    let ids = match sqlx::query_scalar::<_, Uuid>(
        "SELECT id FROM plantas WHERE NOT archived AND start_date IS NOT NULL",
    )
    .fetch_all(&state.pool)
    .await
    {
        Ok(ids) => ids,
        Err(err) => {
            tracing::warn!("cultivo: falha ao listar plantas: {err}");
            return;
        }
    };

    for id in ids {
        if let Err(err) = regenerate_planta(state, id).await {
            tracing::warn!("cultivo: falha ao materializar planta {id}: {err}");
        }
    }
}

/// Remove os cards futuros ainda não concluídos de um item de cultivo.
async fn remove_future_cards(state: &AppState, item_id: Uuid) -> AppResult<()> {
    let today = Utc::now().date_naive();
    let removed = sqlx::query_as::<_, (Uuid, Uuid)>(
        "DELETE FROM tasks \
         WHERE cultivo_item_id = $1 AND NOT completed AND due_date >= $2 \
         RETURNING id, project_id",
    )
    .bind(item_id)
    .bind(today)
    .fetch_all(&state.pool)
    .await?;

    for (id, project_id) in removed {
        state.publish(ChangeEvent::new(
            Entity::Task,
            Action::Deleted,
            Some(project_id),
            id,
        ));
    }
    Ok(())
}

/// Publica um evento de atualização para os cards gerados por um item
/// (usado quando título/notas/fase são propagados em massa).
async fn publish_plantas_tasks_updated(state: &AppState, item_id: Uuid) -> AppResult<()> {
    let today = Utc::now().date_naive();
    let affected = sqlx::query_as::<_, (Uuid, Uuid)>(
        "SELECT id, project_id FROM tasks \
         WHERE cultivo_item_id = $1 AND NOT completed AND due_date >= $2",
    )
    .bind(item_id)
    .bind(today)
    .fetch_all(&state.pool)
    .await?;

    for (id, project_id) in affected {
        state.publish(ChangeEvent::new(
            Entity::Task,
            Action::Updated,
            Some(project_id),
            id,
        ));
    }
    Ok(())
}

/// Gera os cards futuros de um item: até `recurrence_count` ocorrências,
/// espaçadas por `recurrence_interval` dias, a partir de hoje até o horizonte.
/// Nunca gera para trás (datas anteriores a hoje são puladas). Itens de fases
/// anteriores à fase atual da planta não geram cards (o estágio já passou).
async fn regenerate_item(state: &AppState, item: &PlantaCultivo) -> AppResult<()> {
    let Some(project_id) = plantas_project_id(&state.pool).await? else {
        tracing::warn!("cultivo: projeto 'Plantas' não encontrado; cards não gerados");
        return Ok(());
    };
    let (start_date, current_fase_pos) = sqlx::query_as::<_, (Option<NaiveDate>, Option<i32>)>(
        "SELECT p.start_date, f.position FROM plantas p \
         LEFT JOIN planta_fases f ON f.id = p.current_fase_id \
         WHERE p.id = $1",
    )
    .bind(item.planta_id)
    .fetch_one(&state.pool)
    .await?;
    let Some(start_date) = start_date else {
        // Sem data de início o cultivo não gera cards.
        return Ok(());
    };

    // Fases anteriores à fase atual não geram mais cards (ex.: os cards de
    // regar da fase muda somem quando a planta avança para a fase seguinte).
    if let Some(current_pos) = current_fase_pos {
        let item_pos =
            sqlx::query_scalar::<_, i32>("SELECT position FROM planta_fases WHERE id = $1")
                .bind(item.fase_id)
                .fetch_one(&state.pool)
                .await?;
        if item_pos < current_pos {
            return Ok(());
        }
    }

    let today = Utc::now().date_naive();
    let horizon = today
        .checked_add_days(Days::new(CULTIVO_HORIZON_DAYS as u64))
        .unwrap_or(today);

    let count = i64::from(item.recurrence_count.max(1));
    let interval = u64::try_from(item.recurrence_interval.max(1)).unwrap_or(1);
    let anchor = start_date
        .checked_add_days(Days::new(item.offset_days as u64))
        .unwrap_or(start_date);

    // Avança as ocorrências anteriores a hoje (contando dentro de `count`).
    let mut date = anchor;
    let mut occurrences = 0i64; // quantas ocorrências já ficaram para trás
    while date < today && occurrences < count {
        match date.checked_add_days(Days::new(interval)) {
            Some(next) => date = next,
            None => return Ok(()),
        }
        occurrences += 1;
    }
    if occurrences >= count {
        // Todas as ocorrências ficaram no passado: nada a gerar.
        return Ok(());
    }

    // Não duplica: pula as ocorrências cuja data já tem card gerado.
    let last = sqlx::query_scalar::<_, Option<NaiveDate>>(
        "SELECT MAX(due_date) FROM tasks WHERE cultivo_item_id = $1",
    )
    .bind(item.id)
    .fetch_one(&state.pool)
    .await?;
    if let Some(last) = last {
        while date <= last && occurrences < count {
            match date.checked_add_days(Days::new(interval)) {
                Some(next) => date = next,
                None => return Ok(()),
            }
            occurrences += 1;
        }
        if occurrences >= count {
            return Ok(());
        }
    }

    // Gera as ocorrências restantes até o horizonte.
    while occurrences < count {
        if date > horizon {
            break;
        }
        insert_cultivo_task(state, project_id, item, date).await?;
        match date.checked_add_days(Days::new(interval)) {
            Some(next) => date = next,
            None => break,
        }
        occurrences += 1;
    }
    Ok(())
}

/// Insere um card de cultivo no projeto "Plantas".
async fn insert_cultivo_task(
    state: &AppState,
    project_id: Uuid,
    item: &PlantaCultivo,
    due_date: NaiveDate,
) -> AppResult<()> {
    let due_position = sqlx::query_scalar::<_, f64>(
        "SELECT CAST(COALESCE(MAX(due_position), 0) AS REAL) + 1 FROM tasks WHERE due_date = $1",
    )
    .bind(due_date)
    .fetch_one(&state.pool)
    .await?;

    let task = sqlx::query_as::<_, Task>(
        "INSERT INTO tasks \
            (id, project_id, section_id, title, notes, due_date, position, \
             due_position, recurrence_freq, recurrence_interval, parent_id, plant_id, \
             plant_fase_id, plant_origin, cultivo_item_id) \
         VALUES ($1, $2, NULL, $3, $4, $5, 0, $6, NULL, 1, NULL, $7, $8, 'cultivo', $9) \
         RETURNING *",
    )
    .bind(Uuid::new_v4())
    .bind(project_id)
    .bind(item.title.trim())
    .bind(item.notes.clone())
    .bind(due_date)
    .bind(due_position)
    .bind(item.planta_id)
    .bind(item.fase_id)
    .bind(item.id)
    .fetch_one(&state.pool)
    .await?;

    state.publish(ChangeEvent::new(
        Entity::Task,
        Action::Created,
        Some(project_id),
        task.id,
    ));

    Ok(())
}

/// Projeto fixo "Plantas", onde vivem os cards do módulo.
async fn plantas_project_id(pool: &SqlitePool) -> AppResult<Option<Uuid>> {
    let id = sqlx::query_scalar::<_, Uuid>(
        "SELECT id FROM projects WHERE lower(trim(name)) = 'plantas' ORDER BY created_at LIMIT 1",
    )
    .fetch_optional(pool)
    .await?;
    Ok(id)
}

async fn ensure_planta(pool: &SqlitePool, planta_id: Uuid) -> AppResult<()> {
    let exists =
        sqlx::query_scalar::<_, bool>("SELECT EXISTS(SELECT 1 FROM plantas WHERE id = $1)")
            .bind(planta_id)
            .fetch_one(pool)
            .await?;
    if !exists {
        return Err(AppError::NotFound);
    }
    Ok(())
}

pub(crate) async fn ensure_fase_in_planta(
    pool: &SqlitePool,
    fase_id: Uuid,
    planta_id: Uuid,
) -> AppResult<()> {
    let exists = sqlx::query_scalar::<_, bool>(
        "SELECT EXISTS(SELECT 1 FROM planta_fases WHERE id = $1 AND planta_id = $2)",
    )
    .bind(fase_id)
    .bind(planta_id)
    .fetch_one(pool)
    .await?;
    if !exists {
        return Err(AppError::BadRequest("fase não pertence à planta".into()));
    }
    Ok(())
}
