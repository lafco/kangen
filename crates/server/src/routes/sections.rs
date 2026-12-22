use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::Json;
use kangen_shared::{Action, ChangeEvent, CreateSection, Entity, Section, UpdateSection};
use sqlx::{Sqlite, QueryBuilder};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// Lista as seções de um projeto, ordenadas por `position`.
pub async fn list_sections(
    State(state): State<AppState>,
    Path(project_id): Path<Uuid>,
) -> AppResult<Json<Vec<Section>>> {
    super::ensure_project(&state.pool, project_id).await?;

    let sections = sqlx::query_as::<_, Section>(
        "SELECT id, project_id, name, position, created_at, updated_at \
         FROM sections WHERE project_id = $1 ORDER BY position, created_at",
    )
    .bind(project_id)
    .fetch_all(&state.pool)
    .await?;

    Ok(Json(sections))
}

/// Cria uma seção. Sem `position`, vai para o fim do projeto.
pub async fn create_section(
    State(state): State<AppState>,
    Path(project_id): Path<Uuid>,
    Json(payload): Json<CreateSection>,
) -> AppResult<(StatusCode, Json<Section>)> {
    super::ensure_project(&state.pool, project_id).await?;

    // Escrita offline: reenvio do mesmo create devolve a seção que já existe.
    let id = payload.id.unwrap_or_else(Uuid::new_v4);
    if let Some(existing) = sqlx::query_as::<_, Section>(
        "SELECT id, project_id, name, position, created_at, updated_at FROM sections WHERE id = $1",
    )
    .bind(id)
    .fetch_optional(&state.pool)
    .await?
    {
        if existing.project_id == project_id {
            return Ok((StatusCode::OK, Json(existing)));
        }
        return Err(AppError::Conflict("id já usado por outra seção".into()));
    }

    let name = payload.name.trim();
    if name.is_empty() {
        return Err(AppError::BadRequest("nome é obrigatório".into()));
    }

    let position = match payload.position {
        Some(position) => position,
        None => {
            sqlx::query_scalar::<_, f64>(
                "SELECT CAST(COALESCE(MAX(position), 0) AS REAL) + 1 FROM sections WHERE project_id = $1",
            )
            .bind(project_id)
            .fetch_one(&state.pool)
            .await?
        }
    };

    let section = sqlx::query_as::<_, Section>(
        "INSERT INTO sections (id, project_id, name, position) VALUES ($1, $2, $3, $4) \
         RETURNING id, project_id, name, position, created_at, updated_at",
    )
    .bind(id)
    .bind(project_id)
    .bind(name)
    .bind(position)
    .fetch_one(&state.pool)
    .await?;

    state.publish(ChangeEvent::new(
        Entity::Section,
        Action::Created,
        Some(project_id),
        section.id,
    ));

    Ok((StatusCode::CREATED, Json(section)))
}

/// Atualiza parcialmente uma seção (nome e/ou `position` para reordenar).
pub async fn update_section(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateSection>,
) -> AppResult<Json<Section>> {
    let mut qb = QueryBuilder::<Sqlite>::new("UPDATE sections SET updated_at = CURRENT_TIMESTAMP");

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

    qb.push(" WHERE id = ").push_bind(id);
    qb.push(" RETURNING id, project_id, name, position, created_at, updated_at");

    let section = qb
        .build_query_as::<Section>()
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    state.publish(ChangeEvent::new(
        Entity::Section,
        Action::Updated,
        Some(section.project_id),
        section.id,
    ));

    Ok(Json(section))
}

/// Remove uma seção. As tarefas dela ficam sem seção (`section_id = NULL`).
pub async fn delete_section(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    let project_id = sqlx::query_scalar::<_, Uuid>(
        "DELETE FROM sections WHERE id = $1 RETURNING project_id",
    )
    .bind(id)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(AppError::NotFound)?;

    state.publish(ChangeEvent::new(
        Entity::Section,
        Action::Deleted,
        Some(project_id),
        id,
    ));

    Ok(StatusCode::NO_CONTENT)
}
