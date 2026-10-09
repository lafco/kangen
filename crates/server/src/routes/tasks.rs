use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::Json;
use chrono::{NaiveDate, Utc};
use kanb_shared::{
    is_valid_recurrence_freq, next_occurrence, Action, ChangeEvent, CreateTask, Entity, Task,
    UpdateTask,
};
use serde::Deserialize;
use sqlx::{Postgres, QueryBuilder};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// Filtros da listagem de tarefas.
#[derive(Debug, Default, Deserialize)]
pub struct TaskFilter {
    /// Busca textual (full-text + substring no título).
    #[serde(default)]
    pub q: Option<String>,
    #[serde(default)]
    pub priority: Option<i16>,
    #[serde(default)]
    pub label_id: Option<Uuid>,
    #[serde(default)]
    pub completed: Option<bool>,
}

/// Lista as tarefas de um projeto. Seções vêm primeiro (por `position`),
/// tarefas sem seção (`inbox`) no topo; dentro de cada seção, por `position`.
/// Aceita filtros de busca, prioridade, etiqueta e conclusão.
pub async fn list_tasks(
    State(state): State<AppState>,
    Path(project_id): Path<Uuid>,
    Query(filter): Query<TaskFilter>,
) -> AppResult<Json<Vec<Task>>> {
    super::ensure_project(&state.pool, project_id).await?;

    let mut qb = QueryBuilder::<Postgres>::new(
        "SELECT t.* \
         FROM tasks t \
         LEFT JOIN sections s ON s.id = t.section_id \
         WHERE t.project_id = ",
    );
    qb.push_bind(project_id);

    if let Some(priority) = filter.priority {
        qb.push(" AND t.priority = ").push_bind(priority);
    }
    if let Some(completed) = filter.completed {
        qb.push(" AND t.completed = ").push_bind(completed);
    }
    if let Some(label_id) = filter.label_id {
        qb.push(
            " AND EXISTS (SELECT 1 FROM task_labels tl WHERE tl.task_id = t.id AND tl.label_id = ",
        )
        .push_bind(label_id)
        .push(")");
    }
    if let Some(query) = filter.q.as_ref().map(|q| q.trim()).filter(|q| !q.is_empty()) {
        qb.push(" AND (t.search @@ websearch_to_tsquery('portuguese', ")
            .push_bind(query.to_string())
            .push(") OR t.title ILIKE '%' || ")
            .push_bind(query.to_string())
            .push(" || '%')");
    }

    qb.push(" ORDER BY s.position NULLS FIRST, t.position, t.created_at");

    let tasks = qb.build_query_as::<Task>().fetch_all(&state.pool).await?;

    Ok(Json(tasks))
}

/// Busca uma tarefa por id.
pub async fn get_task(State(state): State<AppState>, Path(id): Path<Uuid>) -> AppResult<Json<Task>> {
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

    let title = payload.title.trim();
    if title.is_empty() {
        return Err(AppError::BadRequest("título é obrigatório".into()));
    }

    if let Some(section_id) = payload.section_id {
        ensure_section_in_project(&state, section_id, project_id).await?;
    }
    if let Some(parent_id) = payload.parent_id {
        ensure_parent_in_project(&state, parent_id, project_id).await?;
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
                "SELECT COALESCE(MAX(position), 0) + 1 FROM tasks \
                 WHERE project_id = $1 AND section_id IS NOT DISTINCT FROM $2",
            )
            .bind(project_id)
            .bind(payload.section_id)
            .fetch_one(&state.pool)
            .await?
        }
    };

    let task = sqlx::query_as::<_, Task>(
        "INSERT INTO tasks \
            (id, project_id, section_id, parent_id, title, notes, priority, due_date, position, \
             recurrence_freq, recurrence_interval) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) \
         RETURNING *",
    )
    .bind(Uuid::new_v4())
    .bind(project_id)
    .bind(payload.section_id)
    .bind(payload.parent_id)
    .bind(title)
    .bind(payload.notes.unwrap_or_default())
    .bind(payload.priority.unwrap_or(0))
    .bind(payload.due_date)
    .bind(position)
    .bind(payload.recurrence_freq)
    .bind(recurrence_interval)
    .fetch_one(&state.pool)
    .await?;

    state.publish(ChangeEvent::new(
        Entity::Task,
        Action::Created,
        Some(project_id),
        task.id,
    ));

    super::log_activity(&state.pool, task.id, project_id, "created", title).await?;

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

    // Concluir uma tarefa recorrente não a fecha: apenas avança o vencimento.
    let mut advance_due: Option<NaiveDate> = None;
    if payload.completed == Some(true) {
        if let Some(freq) = current.recurrence_freq.as_deref() {
            let anchor = current.due_date.unwrap_or_else(|| Utc::now().date_naive());
            advance_due = next_occurrence(anchor, freq, current.recurrence_interval);
        }
    }

    // Descrição das mudanças para o histórico.
    let mut changes: Vec<String> = Vec::new();

    let mut qb = QueryBuilder::<Postgres>::new("UPDATE tasks SET updated_at = now()");

    if let Some(title) = payload.title {
        let title = title.trim().to_string();
        if title.is_empty() {
            return Err(AppError::BadRequest("título é obrigatório".into()));
        }
        changes.push("título".into());
        qb.push(", title = ").push_bind(title);
    }
    if let Some(notes) = payload.notes {
        changes.push("notas".into());
        qb.push(", notes = ").push_bind(notes);
    }
    if let Some(completed) = payload.completed {
        if let Some(next) = advance_due {
            changes.push(format!("recorrente: próxima em {next}"));
            qb.push(", due_date = ").push_bind(next);
        } else {
            changes.push(if completed { "concluída" } else { "reaberta" }.into());
            qb.push(", completed = ").push_bind(completed);
        }
    }
    if let Some(priority) = payload.priority {
        changes.push("prioridade".into());
        qb.push(", priority = ").push_bind(priority);
    }
    if let Some(position) = payload.position {
        qb.push(", position = ").push_bind(position);
    }
    // A due_date só é aplicada se a recorrência não tiver gerado uma nova data.
    if advance_due.is_none() {
        if let Some(due_date) = payload.due_date {
            changes.push(
                if due_date.is_some() {
                    "vencimento"
                } else {
                    "vencimento removido"
                }
                .into(),
            );
            qb.push(", due_date = ").push_bind(due_date);
        }
    }
    if let Some(freq) = payload.recurrence_freq {
        if let Some(value) = freq.as_deref() {
            if !is_valid_recurrence_freq(value) {
                return Err(AppError::BadRequest(
                    "frequência de recorrência inválida".into(),
                ));
            }
            changes.push("repetição".into());
        } else {
            changes.push("repetição removida".into());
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
    if let Some(section_id) = payload.section_id {
        if let Some(sid) = section_id {
            ensure_section_in_project(&state, sid, current.project_id).await?;
            changes.push("movida de seção".into());
        } else {
            changes.push("movida para o Inbox".into());
        }
        qb.push(", section_id = ").push_bind(section_id);
    }
    if let Some(parent_id) = payload.parent_id {
        if let Some(pid) = parent_id {
            if pid == id {
                return Err(AppError::BadRequest(
                    "uma tarefa não pode ser subtarefa de si mesma".into(),
                ));
            }
            ensure_parent_in_project(&state, pid, current.project_id).await?;
        }
        qb.push(", parent_id = ").push_bind(parent_id);
    }

    qb.push(" WHERE id = ").push_bind(id);
    qb.push(" RETURNING *");

    let task = qb
        .build_query_as::<Task>()
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    if !changes.is_empty() {
        super::log_activity(
            &state.pool,
            task.id,
            task.project_id,
            "updated",
            &changes.join("; "),
        )
        .await?;
    }

    state.publish(ChangeEvent::new(
        Entity::Task,
        Action::Updated,
        Some(task.project_id),
        task.id,
    ));

    Ok(Json(task))
}

/// Remove uma tarefa e, por cascata, suas subtarefas.
pub async fn delete_task(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    let project_id = sqlx::query_scalar::<_, Uuid>(
        "DELETE FROM tasks WHERE id = $1 RETURNING project_id",
    )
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

async fn ensure_parent_in_project(
    state: &AppState,
    parent_id: Uuid,
    project_id: Uuid,
) -> AppResult<()> {
    let exists = sqlx::query_scalar::<_, bool>(
        "SELECT EXISTS(SELECT 1 FROM tasks WHERE id = $1 AND project_id = $2)",
    )
    .bind(parent_id)
    .bind(project_id)
    .fetch_one(&state.pool)
    .await?;

    if !exists {
        return Err(AppError::BadRequest(
            "tarefa-mãe não pertence ao projeto".into(),
        ));
    }
    Ok(())
}
