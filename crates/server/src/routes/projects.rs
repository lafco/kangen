use axum::extract::State;
use axum::Json;
use kanb_shared::{CreateProject, Project};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// Lista os projetos ativos, ordenados por `position`.
pub async fn list_projects(State(state): State<AppState>) -> AppResult<Json<Vec<Project>>> {
    let projects = sqlx::query_as::<_, Project>(
        r#"
        SELECT id, name, description, position, archived, created_at, updated_at
        FROM projects
        WHERE archived = false
        ORDER BY position, created_at
        "#,
    )
    .fetch_all(&state.pool)
    .await?;

    Ok(Json(projects))
}

/// Cria um projeto. A nova posição é o fim da lista atual.
pub async fn create_project(
    State(state): State<AppState>,
    Json(payload): Json<CreateProject>,
) -> AppResult<(axum::http::StatusCode, Json<Project>)> {
    let name = payload.name.trim();
    if name.is_empty() {
        return Err(AppError::BadRequest("nome é obrigatório".into()));
    }

    let description = payload.description.unwrap_or_default();
    let id = Uuid::new_v4();

    let project = sqlx::query_as::<_, Project>(
        r#"
        INSERT INTO projects (id, name, description, position)
        VALUES (
            $1,
            $2,
            $3,
            COALESCE((SELECT MAX(position) + 1 FROM projects), 1)
        )
        RETURNING id, name, description, position, archived, created_at, updated_at
        "#,
    )
    .bind(id)
    .bind(name)
    .bind(description)
    .fetch_one(&state.pool)
    .await?;

    Ok((axum::http::StatusCode::CREATED, Json(project)))
}
