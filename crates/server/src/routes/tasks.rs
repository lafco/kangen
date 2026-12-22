use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::Json;
use chrono::Utc;
use kangen_shared::{
    is_valid_recurrence_freq, next_occurrence, Action, ChangeEvent, CreateTask, Entity, Task,
    UpdateTask,
};
use serde::Deserialize;
use sqlx::{Sqlite, QueryBuilder};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// Filtros da listagem de tarefas.
#[derive(Debug, Default, Deserialize)]
pub struct TaskFilter {
    /// Busca textual (full-text + substring no título), sem acento dos dois
    /// lados (`regiao` acha `Região`).
    #[serde(default)]
    pub q: Option<String>,
    #[serde(default)]
    pub completed: Option<bool>,
}

/// Lista as tarefas de um projeto. Seções vêm primeiro (por `position`),
/// tarefas sem seção (`inbox`) no topo; dentro de cada seção, por `position`.
/// Aceita filtros de busca e conclusão.
pub async fn list_tasks(
    State(state): State<AppState>,
    Path(project_id): Path<Uuid>,
    Query(filter): Query<TaskFilter>,
) -> AppResult<Json<Vec<Task>>> {
    super::ensure_project(&state.pool, project_id).await?;

    let mut qb = QueryBuilder::<Sqlite>::new(
        "SELECT t.* \
         FROM tasks t \
         LEFT JOIN sections s ON s.id = t.section_id \
         WHERE t.project_id = ",
    );
    qb.push_bind(project_id);

    if let Some(completed) = filter.completed {
        qb.push(" AND t.completed = ").push_bind(completed);
    }
    if let Some(query) = filter
        .q
        .as_ref()
        .map(|q| q.trim())
        .filter(|q| !q.is_empty())
    {
        // SQLite não tem full-text nem `unaccent`: a busca é `LIKE` sem
        // distinção de caixa sobre o título e a nota. Busca sem acento não
        // encontra texto acentuado (era o papel do `unaccent`).
        qb.push(" AND (lower(t.title) LIKE '%' || lower(")
            .push_bind(query.to_string())
            .push(") || '%' OR lower(COALESCE(t.notes, '')) LIKE '%' || lower(")
            .push_bind(query.to_string())
            .push(") || '%')");
    }

    qb.push(" ORDER BY s.position NULLS FIRST, t.position, t.created_at");

    let tasks = qb.build_query_as::<Task>().fetch_all(&state.pool).await?;

    Ok(Json(tasks))
}

/// Lista todas as tarefas de todos os projetos (para a Agenda).
pub async fn list_all_tasks(State(state): State<AppState>) -> AppResult<Json<Vec<Task>>> {
    let tasks = sqlx::query_as::<_, Task>(
        "SELECT * FROM tasks ORDER BY due_date NULLS LAST, due_position, created_at",
    )
    .fetch_all(&state.pool)
    .await?;

    Ok(Json(tasks))
}

/// Busca uma tarefa por id.
pub async fn get_task(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<Task>> {
    let task = fetch_task(&state, id).await?;
    Ok(Json(task))
}

/// Cria uma tarefa. Sem `position`, vai para o fim da seção alvo.
pub async fn create_task(
    State(state): State<AppState>,
    Path(project_id): Path<Uuid>,
    Json(payload): Json<CreateTask>,
) -> AppResult<(StatusCode, Json<Task>)> {
    super::ensure_project(&state.pool, project_id).await?;

    // Escrita offline (celular): o cliente manda o id que já usou na fila
    // local. Reenviar o mesmo create não pode duplicar — devolve a linha que
    // já existe. O mesmo id em outro projeto só acontece por bug do cliente,
    // então é conflito e não replay.
    let id = payload.id.unwrap_or_else(Uuid::new_v4);
    if let Some(existing) = sqlx::query_as::<_, Task>("SELECT * FROM tasks WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
    {
        if existing.project_id == project_id {
            return Ok((StatusCode::OK, Json(existing)));
        }
        return Err(AppError::Conflict("id já usado por outro card".into()));
    }

    let title = payload.title.trim();
    if title.is_empty() {
        return Err(AppError::BadRequest("título é obrigatório".into()));
    }

    if let Some(section_id) = payload.section_id {
        ensure_section_in_project(&state, section_id, project_id).await?;
    }

    if let Some(campaign_id) = payload.campaign_id {
        super::ensure_project(&state.pool, campaign_id).await?;
    }

    if let Some(plant_id) = payload.plant_id {
        ensure_plant_exists(&state, plant_id).await?;
    }

    if let Some(place_id) = payload.place_id {
        ensure_place_valid(&state, place_id, project_id, payload.campaign_id, None).await?;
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

    let position = match payload.position {
        Some(position) => position,
        None => {
            sqlx::query_scalar::<_, f64>(
                "SELECT CAST(COALESCE(MAX(position), 0) AS REAL) + 1 FROM tasks \
                 WHERE project_id = $1 AND section_id IS NOT DISTINCT FROM $2",
            )
            .bind(project_id)
            .bind(payload.section_id)
            .fetch_one(&state.pool)
            .await?
        }
    };

    let due_position = match payload.due_position {
        Some(due_position) => due_position,
        None => match payload.due_date {
            Some(due_date) => {
                sqlx::query_scalar::<_, f64>(
                    "SELECT CAST(COALESCE(MAX(due_position), 0) AS REAL) + 1 FROM tasks WHERE due_date = $1",
                )
                .bind(due_date)
                .fetch_one(&state.pool)
                .await?
            }
            None => 0.0,
        },
    };

    let task = sqlx::query_as::<_, Task>(
        "INSERT INTO tasks \
            (id, project_id, campaign_id, section_id, title, notes, due_date, position, \
             due_position, recurrence_freq, recurrence_interval, parent_id, plant_id, \
             monster_count, place_id, loot_gold) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16) \
         RETURNING *",
    )
    .bind(id)
    .bind(project_id)
    .bind(payload.campaign_id)
    .bind(payload.section_id)
    .bind(title)
    .bind(payload.notes.unwrap_or_default())
    .bind(payload.due_date)
    .bind(position)
    .bind(due_position)
    .bind(payload.recurrence_freq)
    .bind(recurrence_interval)
    .bind(payload.parent_id)
    .bind(payload.plant_id)
    .bind(payload.monster_count.unwrap_or(0))
    .bind(payload.place_id)
    .bind(payload.loot_gold.unwrap_or(0).max(0))
    .fetch_one(&state.pool)
    .await?;

    state.publish(ChangeEvent::new(
        Entity::Task,
        Action::Created,
        Some(project_id),
        task.id,
    ));

    Ok((StatusCode::CREATED, Json(task)))
}

/// Atualiza parcialmente uma tarefa. Mover de seção é feito aqui via
/// `section_id` + `position`; concluir/reabrir via `completed`.
pub async fn update_task(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateTask>,
) -> AppResult<Json<Task>> {
    // Carrega o estado atual (para validar e para 404).
    let current = fetch_task(&state, id).await?;

    // Primeira conclusão: sem posição explícita, entra no topo da coluna Done.
    let completing = payload.completed == Some(true) && !current.completed;

    // Concluir uma tarefa recorrente encerra a ocorrência atual e gera a
    // próxima como um novo card (veja o bloco após o UPDATE).
    let is_recurring_completion = completing;

    // Migrar para outro projeto (troca de `project_id`): vai para a Inbox do destino.
    let moving_project = payload.project_id.filter(|pid| *pid != current.project_id);

    // Mudança de dia no calendário: sem `due_position` explícito, entra no fim
    // do novo dia (o board e a Agenda têm ordens independentes).
    let due_date_changed = match payload.due_date {
        Some(Some(date)) => Some(date) != current.due_date,
        Some(None) => current.due_date.is_some(),
        None => false,
    };

    let mut qb = QueryBuilder::<Sqlite>::new("UPDATE tasks SET updated_at = CURRENT_TIMESTAMP");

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
    if let Some(completed) = payload.completed {
        qb.push(", completed = ").push_bind(completed);
    }
    if let Some(monster_count) = payload.monster_count {
        if monster_count < 0 {
            return Err(AppError::BadRequest("monstros não pode ser negativo".into()));
        }
        qb.push(", monster_count = ").push_bind(monster_count);
    }
    if let Some(campaign_id) = payload.campaign_id {
        if let Some(pid) = campaign_id {
            super::ensure_project(&state.pool, pid).await?;
        }
        qb.push(", campaign_id = ").push_bind(campaign_id);
    }
    if let Some(gold) = payload.loot_gold {
        if gold < 0 {
            return Err(AppError::BadRequest(
                "o ouro do loot não pode ser negativo".into(),
            ));
        }
        qb.push(", loot_gold = ").push_bind(gold);
    }
    if let Some(done_position) = payload.done_position {
        qb.push(", done_position = ").push_bind(done_position);
    } else if completing {
        let done_project = moving_project.unwrap_or(current.project_id);
        let done_position = sqlx::query_scalar::<_, f64>(
            "SELECT CAST(COALESCE(MIN(done_position), 1) AS REAL) - 1 FROM tasks \
             WHERE project_id = $1 AND completed AND id <> $2",
        )
        .bind(done_project)
        .bind(id)
        .fetch_one(&state.pool)
        .await?;
        qb.push(", done_position = ").push_bind(done_position);
    }
    if moving_project.is_none() {
        if let Some(position) = payload.position {
            qb.push(", position = ").push_bind(position);
        }
    }
    if let Some(due_date) = payload.due_date {
        qb.push(", due_date = ").push_bind(due_date);
    }
    if let Some(due_position) = payload.due_position {
        qb.push(", due_position = ").push_bind(due_position);
    } else if due_date_changed {
        if let Some(Some(date)) = payload.due_date {
            let due_position = sqlx::query_scalar::<_, f64>(
                "SELECT CAST(COALESCE(MAX(due_position), 0) AS REAL) + 1 FROM tasks \
                 WHERE due_date = $1 AND id <> $2",
            )
            .bind(date)
            .bind(id)
            .fetch_one(&state.pool)
            .await?;
            qb.push(", due_position = ").push_bind(due_position);
        }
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
    if let Some(parent_id) = payload.parent_id {
        qb.push(", parent_id = ").push_bind(parent_id);
    }
    if let Some(place_id) = payload.place_id {
        // Na migração de campanha quem decide o local é o bloco abaixo: o
        // payload traz o local da campanha de origem, que não vale no destino.
        if moving_project.is_none() {
            if let Some(pid) = place_id {
                let campaign_id = match payload.campaign_id {
                    Some(value) => value,
                    None => current.campaign_id,
                };
                ensure_place_valid(&state, pid, current.project_id, campaign_id, Some(id)).await?;
            }
            qb.push(", place_id = ").push_bind(place_id);
        }
    }
    if let Some(plant_id) = payload.plant_id {
        if let Some(pid) = plant_id {
            ensure_plant_exists(&state, pid).await?;
        }
        qb.push(", plant_id = ").push_bind(plant_id);
    }
    if moving_project.is_none() {
        if let Some(section_id) = payload.section_id {
            if let Some(sid) = section_id {
                ensure_section_in_project(&state, sid, current.project_id).await?;
            }
            qb.push(", section_id = ").push_bind(section_id);
        }
    }

    // Migração entre projetos: o card leva a coluna junto. Se o destino tem uma
    // coluna com o mesmo nome (Encontros -> Encontros, NPCs -> NPCs), o card
    // entra nela; sem equivalente, cai na Inbox. É o que mantém um encontro
    // migrado entre campanhas na aba Encontros da Mesa, em vez de virar um card
    // solto na Inbox. A planta pertence ao projeto de origem e sai; o local é
    // reaproveitado quando o destino tem um card de locais com o mesmo título.
    if let Some(project_id) = moving_project {
        super::ensure_project(&state.pool, project_id).await?;
        let section_id = match current.section_id {
            Some(section_id) => sqlx::query_scalar::<_, Uuid>(
                "SELECT destino.id FROM sections origem \
                 JOIN sections destino ON lower(destino.name) = lower(origem.name) \
                 WHERE origem.id = $1 AND destino.project_id = $2 \
                 ORDER BY destino.position \
                 LIMIT 1",
            )
            .bind(section_id)
            .bind(project_id)
            .fetch_optional(&state.pool)
            .await?,
            None => None,
        };
        let position = sqlx::query_scalar::<_, f64>(
            "SELECT CAST(COALESCE(MAX(position), 0) AS REAL) + 1 FROM tasks \
             WHERE project_id = $1 AND section_id IS NOT DISTINCT FROM $2",
        )
        .bind(project_id)
        .bind(section_id)
        .fetch_one(&state.pool)
        .await?;
        qb.push(", project_id = ").push_bind(project_id);
        qb.push(", section_id = ").push_bind(section_id);
        qb.push(", plant_id = ").push_bind(Option::<Uuid>::None);
        // Local: o card de origem não existe no destino. Vale o card de mesmo
        // título nas colunas de locais (migrar entre campanhas do mesmo acervo);
        // sem equivalente, o encontro fica sem local.
        let place_id = match current.place_id {
            Some(place) => sqlx::query_scalar::<_, Uuid>(
                "SELECT destino.id FROM tasks origem \
                 JOIN tasks destino \
                   ON lower(trim(destino.title)) = lower(trim(origem.title)) \
                 JOIN sections secao ON secao.id = destino.section_id \
                 WHERE origem.id = $1 AND destino.project_id = $2 \
                   AND lower(secao.name) LIKE 'locais%' \
                 ORDER BY destino.position \
                 LIMIT 1",
            )
            .bind(place)
            .bind(project_id)
            .fetch_optional(&state.pool)
            .await?,
            None => None,
        };
        qb.push(", place_id = ").push_bind(place_id);
        qb.push(", position = ").push_bind(position);
    }

    qb.push(" WHERE id = ").push_bind(id);
    qb.push(" RETURNING *");

    let task = qb
        .build_query_as::<Task>()
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    // Categorias pertencem ao projeto: ao migrar de projeto, o card perde as
    // categorias antigas (que não existem no destino).
    if moving_project.is_some() {
        sqlx::query("DELETE FROM task_categories WHERE task_id = $1")
            .bind(id)
            .execute(&state.pool)
            .await?;
    }

    state.publish(ChangeEvent::new(
        Entity::Task,
        Action::Updated,
        Some(task.project_id),
        task.id,
    ));

    // Concluir uma tarefa recorrente cria a próxima ocorrência como um novo
    // card, herdando os dados já atualizados (título, notas, seção, etc.) e
    // recebendo o próximo vencimento.
    if is_recurring_completion {
        if let Some(freq) = task.recurrence_freq.as_deref() {
            let anchor = task.due_date.unwrap_or_else(|| Utc::now().date_naive());
            if let Some(next_due) = next_occurrence(anchor, freq, task.recurrence_interval) {
                // O `id` vem de Rust: no SQLite não existe `DEFAULT
                // gen_random_uuid()`.
                let next = sqlx::query_as::<_, Task>(
                    "INSERT INTO tasks \
                        (id, project_id, section_id, title, notes, due_date, position, \
                         due_position, recurrence_freq, recurrence_interval, parent_id, plant_id) \
                     SELECT $3, project_id, section_id, title, notes, $2, position, \
                            CAST(COALESCE((SELECT MAX(due_position) FROM tasks WHERE due_date = $2), 0) AS REAL) + 1, \
                            recurrence_freq, recurrence_interval, parent_id, plant_id \
                     FROM tasks WHERE id = $1 \
                     RETURNING *",
                )
                .bind(id)
                .bind(next_due)
                .bind(Uuid::new_v4())
                .fetch_one(&state.pool)
                .await?;

                // As categorias do card acompanham a recorrência.
                sqlx::query(
                    "INSERT INTO task_categories (task_id, category_id) \
                     SELECT $1, category_id FROM task_categories WHERE task_id = $2 \
                     ON CONFLICT DO NOTHING",
                )
                .bind(next.id)
                .bind(id)
                .execute(&state.pool)
                .await?;

                state.publish(ChangeEvent::new(
                    Entity::Task,
                    Action::Created,
                    Some(next.project_id),
                    next.id,
                ));
            }
        }
    }

    // Ao migrar, avisa também o projeto de origem.
    if moving_project.is_some() {
        state.publish(ChangeEvent::new(
            Entity::Task,
            Action::Updated,
            Some(current.project_id),
            task.id,
        ));
    }

    Ok(Json(task))
}

/// Remove uma tarefa (cascata em comentários e checklist).
pub async fn delete_task(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    let project_id =
        sqlx::query_scalar::<_, Uuid>("DELETE FROM tasks WHERE id = $1 RETURNING project_id")
            .bind(id)
            .fetch_optional(&state.pool)
            .await?
            .ok_or(AppError::NotFound)?;

    state.publish(ChangeEvent::new(
        Entity::Task,
        Action::Deleted,
        Some(project_id),
        id,
    ));

    Ok(StatusCode::NO_CONTENT)
}

async fn fetch_task(state: &AppState, id: Uuid) -> AppResult<Task> {
    sqlx::query_as::<_, Task>("SELECT * FROM tasks WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)
}

async fn ensure_section_in_project(
    state: &AppState,
    section_id: Uuid,
    project_id: Uuid,
) -> AppResult<()> {
    let exists = sqlx::query_scalar::<_, bool>(
        "SELECT EXISTS(SELECT 1 FROM sections WHERE id = $1 AND project_id = $2)",
    )
    .bind(section_id)
    .bind(project_id)
    .fetch_one(&state.pool)
    .await?;

    if !exists {
        return Err(AppError::BadRequest("seção não pertence ao projeto".into()));
    }
    Ok(())
}

async fn ensure_plant_exists(state: &AppState, plant_id: Uuid) -> AppResult<()> {
    let exists =
        sqlx::query_scalar::<_, bool>("SELECT EXISTS(SELECT 1 FROM plantas WHERE id = $1)")
            .bind(plant_id)
            .fetch_one(&state.pool)
            .await?;

    if !exists {
        return Err(AppError::BadRequest("planta não existe".into()));
    }
    Ok(())
}

/// O local do encontro é um card do projeto do card ou da campanha dele (os
/// encontros da Mesa moram no projeto interno e apontam para os locais da
/// campanha etiquetada); o card não pode ser local de si mesmo. `task_id` é
/// `None` na criação (o card ainda não existe).
async fn ensure_place_valid(
    state: &AppState,
    place_id: Uuid,
    project_id: Uuid,
    campaign_id: Option<Uuid>,
    task_id: Option<Uuid>,
) -> AppResult<()> {
    if task_id == Some(place_id) {
        return Err(AppError::BadRequest(
            "o encontro não pode acontecer nele mesmo".into(),
        ));
    }

    let place_project = sqlx::query_scalar::<_, Uuid>("SELECT project_id FROM tasks WHERE id = $1")
        .bind(place_id)
        .fetch_optional(&state.pool)
        .await?;

    let Some(place_project) = place_project else {
        return Err(AppError::BadRequest("local não existe".into()));
    };

    if place_project != project_id && Some(place_project) != campaign_id {
        return Err(AppError::BadRequest(
            "local não pertence ao projeto nem à campanha".into(),
        ));
    }
    Ok(())
}
