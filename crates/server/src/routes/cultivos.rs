use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::Json;
use chrono::{Days, NaiveDate, Utc};
use kangen_shared::{
    is_valid_recurrence_freq, next_occurrence, Action, ChangeEvent, CreatePlantaCultivo,
    CreatePlantaFase, Entity, PlantaCultivo, PlantaFase, Task, UpdatePlantaCultivo,
    UpdatePlantaFase,
};
use sqlx::{PgPool, Postgres, QueryBuilder};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// Quantos dias à frente o cultivo materializa cards. O job diário renova
/// esse horizonte, então cards novos vão aparecendo conforme o tempo passa.
pub(crate) const CULTIVO_HORIZON_DAYS: i64 = 60;

/// Limite de segurança para andar na recorrência (evita loop infinito).
const MAX_STEPS: i32 = 10_000;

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
    let name = payload.name.trim();
    if name.is_empty() {
        return Err(AppError::BadRequest("nome é obrigatório".into()));
    }

    let position = match payload.position {
        Some(position) => position,
        None => {
            sqlx::query_scalar::<_, i32>(
                "SELECT COALESCE(MAX(position), 0) + 1 FROM planta_fases WHERE planta_id = $1",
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
    .bind(Uuid::new_v4())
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

    let mut qb = QueryBuilder::<Postgres>::new("UPDATE planta_fases SET updated_at = now()");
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
    if let Some(freq) = payload.recurrence_freq.as_deref() {
        if !is_valid_recurrence_freq(freq) {
            return Err(AppError::BadRequest(
                "frequência de recorrência inválida".into(),
            ));
        }
    }
    let recurrence_interval = payload.recurrence_interval.unwrap_or(1);
    if recurrence_interval < 1 {
        return Err(AppError::BadRequest(
            "intervalo de recorrência deve ser >= 1".into(),
        ));
    }

    let position =
        match payload.position {
            Some(position) => position,
            None => sqlx::query_scalar::<_, i32>(
                "SELECT COALESCE(MAX(position), 0) + 1 FROM planta_cultivos WHERE planta_id = $1",
            )
            .bind(planta_id)
            .fetch_one(&state.pool)
            .await?,
        };

    let item = sqlx::query_as::<_, PlantaCultivo>(
        "INSERT INTO planta_cultivos \
            (id, planta_id, fase_id, title, notes, offset_days, \
             recurrence_freq, recurrence_interval, position) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) \
         RETURNING *",
    )
    .bind(Uuid::new_v4())
    .bind(planta_id)
    .bind(payload.fase_id)
    .bind(title)
    .bind(payload.notes.unwrap_or_default())
    .bind(offset_days)
    .bind(payload.recurrence_freq)
    .bind(recurrence_interval)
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
    let schedule_changed = payload.offset_days.is_some()
        || payload.recurrence_freq.is_some()
        || payload.recurrence_interval.is_some();
    let title_changed = payload.title.is_some();
    let notes_changed = payload.notes.is_some();
    let fase_changed = payload.fase_id.is_some();

    let mut qb = QueryBuilder::<Postgres>::new("UPDATE planta_cultivos SET updated_at = now()");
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
    if let Some(freq) = payload.recurrence_freq {
        if let Some(value) = freq.as_deref() {
            if !is_valid_recurrence_freq(value) {
                return Err(AppError::BadRequest(
                    "frequência de recorrência inválida".into(),
                ));
            }
        }
        qb.push(", recurrence_freq = ").push_bind(freq);
    }
    if let Some(interval) = payload.recurrence_interval {
        if interval < 1 {
            return Err(AppError::BadRequest(
                "intervalo de recorrência deve ser >= 1".into(),
            ));
        }
        qb.push(", recurrence_interval = ").push_bind(interval);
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
        if fase_changed {
            sqlx::query(
                "UPDATE tasks SET plant_fase_id = $2 \
                 WHERE cultivo_item_id = $1 AND NOT completed AND due_date >= $3",
            )
            .bind(item.id)
            .bind(item.fase_id)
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

/// Gera os cards futuros de um item, do próximo vencimento pendente até o
/// horizonte. Nunca gera para trás (datas anteriores a hoje são puladas).
async fn regenerate_item(state: &AppState, item: &PlantaCultivo) -> AppResult<()> {
    let Some(project_id) = plantas_project_id(&state.pool).await? else {
        tracing::warn!("cultivo: projeto 'Plantas' não encontrado; cards não gerados");
        return Ok(());
    };
    let start_date =
        sqlx::query_scalar::<_, Option<NaiveDate>>("SELECT start_date FROM plantas WHERE id = $1")
            .bind(item.planta_id)
            .fetch_one(&state.pool)
            .await?;
    let Some(start_date) = start_date else {
        // Sem data de início o cultivo não gera cards.
        return Ok(());
    };

    let today = Utc::now().date_naive();
    let horizon = today
        .checked_add_days(Days::new(CULTIVO_HORIZON_DAYS as u64))
        .unwrap_or(today);

    let anchor = start_date
        .checked_add_days(Days::new(item.offset_days as u64))
        .unwrap_or(start_date);

    // Primeira data elegível (>= hoje). Ocorrência única no passado não gera.
    let mut first = anchor;
    if let Some(freq) = item.recurrence_freq.as_deref() {
        let mut steps = 0;
        while first < today {
            match next_occurrence(first, freq, item.recurrence_interval) {
                Some(next) => first = next,
                None => return Ok(()),
            }
            steps += 1;
            if steps > MAX_STEPS {
                tracing::warn!("cultivo: recorrência sem fim no item {}", item.id);
                return Ok(());
            }
        }
    } else if first < today {
        return Ok(());
    }

    // Não duplica: continua depois do último card já gerado para o item.
    let last = sqlx::query_scalar::<_, Option<NaiveDate>>(
        "SELECT MAX(due_date) FROM tasks WHERE cultivo_item_id = $1",
    )
    .bind(item.id)
    .fetch_one(&state.pool)
    .await?;
    if let Some(last) = last {
        if last >= first {
            match item.recurrence_freq.as_deref() {
                Some(freq) => match next_occurrence(last, freq, item.recurrence_interval) {
                    Some(next) => first = next,
                    None => return Ok(()),
                },
                // Ocorrência única que já existe: nada a fazer.
                None => return Ok(()),
            }
        }
    }

    let mut date = first;
    let mut steps = 0;
    loop {
        if date > horizon {
            break;
        }
        insert_cultivo_task(state, project_id, item, date).await?;

        match item.recurrence_freq.as_deref() {
            Some(freq) => match next_occurrence(date, freq, item.recurrence_interval) {
                Some(next) => date = next,
                None => break,
            },
            None => break,
        }
        steps += 1;
        if steps > MAX_STEPS {
            tracing::warn!("cultivo: geração sem fim no item {}", item.id);
            break;
        }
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
        "SELECT COALESCE(MAX(due_position), 0) + 1 FROM tasks WHERE due_date = $1",
    )
    .bind(due_date)
    .fetch_one(&state.pool)
    .await?;

    let task = sqlx::query_as::<_, Task>(
        "INSERT INTO tasks \
            (id, project_id, section_id, title, notes, priority, due_date, position, \
             due_position, recurrence_freq, recurrence_interval, parent_id, plant_id, \
             plant_fase_id, plant_origin, cultivo_item_id) \
         VALUES ($1, $2, NULL, $3, $4, 0, $5, 0, $6, NULL, 1, NULL, $7, $8, 'cultivo', $9) \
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
async fn plantas_project_id(pool: &PgPool) -> AppResult<Option<Uuid>> {
    let id = sqlx::query_scalar::<_, Uuid>(
        "SELECT id FROM projects WHERE lower(btrim(name)) = 'plantas' ORDER BY created_at LIMIT 1",
    )
    .fetch_optional(pool)
    .await?;
    Ok(id)
}

async fn ensure_planta(pool: &PgPool, planta_id: Uuid) -> AppResult<()> {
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

async fn ensure_fase_in_planta(pool: &PgPool, fase_id: Uuid, planta_id: Uuid) -> AppResult<()> {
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
