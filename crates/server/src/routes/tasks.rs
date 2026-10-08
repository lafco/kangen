use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::Json;
use kanb_shared::{Action, ChangeEvent, CreateTask, Entity, Task, UpdateTask};
use sqlx::{Postgres, QueryBuilder};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// Lista as tarefas de um projeto. Seções vêm primeiro (por `position`),
/// tarefas sem seção (`inbox`) no topo; dentro de cada seção, por `position`.
pub async fn list_tasks(
    State(state): State<AppState>,
    Path(project_id): Path<Uuid>,
) -> AppResult<Json<Vec<Task>>> {
    super::ensure_project(&state.pool, project_id).await?;

    let tasks = sqlx::query_as::<_, Task>(
        "SELECT t.id, t.project_id, t.section_id, t.parent_id, t.title, t.notes, t.completed, \
                t.priority, t.due_date, t.position, t.created_at, t.updated_at \
         FROM tasks t \
         LEFT JOIN sections s ON s.id = t.section_id \
         WHERE t.project_id = $1 \
         ORDER BY s.position NULLS FIRST, t.position, t.created_at",
    )
    .bind(project_id)
    .fetch_all(&state.pool)
    .await?;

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
            (id, project_id, section_id, parent_id, title, notes, priority, due_date, position) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) \
         RETURNING id, project_id, section_id, parent_id, title, notes, completed, priority, \
                   due_date, position, created_at, updated_at",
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

    let mut qb = QueryBuilder::<Postgres>::new("UPDATE tasks SET updated_at = now()");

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
    if let Some(priority) = payload.priority {
        qb.push(", priority = ").push_bind(priority);
    }
    if let Some(position) = payload.position {
        qb.push(", position = ").push_bind(position);
    }
    if let Some(due_date) = payload.due_date {
        qb.push(", due_date = ").push_bind(due_date);
    }
    if let Some(section_id) = payload.section_id {
        if let Some(sid) = section_id {
            ensure_section_in_project(&state, sid, current.project_id).await?;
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
    qb.push(
        " RETURNING id, project_id, section_id, parent_id, title, notes, completed, priority, \
          due_date, position, created_at, updated_at",
    );

    let task = qb
        .build_query_as::<Task>()
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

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
    sqlx::query_as::<_, Task>(
        "SELECT id, project_id, section_id, parent_id, title, notes, completed, priority, \
                due_date, position, created_at, updated_at FROM tasks WHERE id = $1",
    )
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
