use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::Json;
use kangen_shared::{
    is_valid_project_profile, Action, ChangeEvent, CreateProject, Entity, Project, UpdateProject,
    DEFAULT_PROJECT_PROFILE,
};
use sqlx::{Sqlite, QueryBuilder};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// Paleta padrão para novos projetos (a cor escolhida é atribuída em rodízio).
const PROJECT_COLORS: [&str; 8] = [
    "#4f8cff", "#22c55e", "#f59e0b", "#ef4444", "#a855f7", "#14b8a6", "#ec4899", "#eab308",
];

/// Lista os projetos ativos, ordenados por `position`.
pub async fn list_projects(State(state): State<AppState>) -> AppResult<Json<Vec<Project>>> {
    let projects = sqlx::query_as::<_, Project>(
        "SELECT id, name, description, color, position, archived, is_journal, is_mesa, profile, show_catalogs, created_at, updated_at \
         FROM projects WHERE archived = false ORDER BY position, created_at",
    )
    .fetch_all(&state.pool)
    .await?;

    Ok(Json(projects))
}

/// Cria um projeto. Sem `position`, vai para o fim da lista.
pub async fn create_project(
    State(state): State<AppState>,
    Json(payload): Json<CreateProject>,
) -> AppResult<(StatusCode, Json<Project>)> {
    let name = payload.name.trim();
    if name.is_empty() {
        return Err(AppError::BadRequest("nome é obrigatório".into()));
    }

    let position = match payload.position {
        Some(position) => position,
        None => next_position(&state).await?,
    };

    let color = match payload.color {
        Some(color) => color,
        None => default_color(&state).await?,
    };

    let profile = match payload.profile {
        Some(profile) if is_valid_project_profile(&profile) => profile,
        Some(_) => return Err(AppError::BadRequest("perfil inválido".into())),
        None => DEFAULT_PROJECT_PROFILE.to_string(),
    };

    let is_dnd = profile == "dnd";

    let project = sqlx::query_as::<_, Project>(
        "INSERT INTO projects (id, name, description, color, position, profile) \
         VALUES ($1, $2, $3, $4, $5, $6) \
         RETURNING id, name, description, color, position, archived, is_journal, is_mesa, profile, show_catalogs, created_at, updated_at",
    )
    .bind(Uuid::new_v4())
    .bind(name)
    .bind(payload.description.unwrap_or_default())
    .bind(color)
    .bind(position)
    .bind(profile)
    .fetch_one(&state.pool)
    .await?;

    // Campanha nova já nasce com as colunas do acervo do livro (Background,
    // Classes, Locais…). NPCs, Encontros e equipamento não estão na lista: os
    // dois primeiros vivem no projeto da Mesa e o item é do catálogo.
    if is_dnd {
        for (position, name) in kangen_shared::DND_SECTION_NAMES.iter().enumerate() {
            sqlx::query(
                "INSERT INTO sections (id, project_id, name, position) VALUES ($1, $2, $3, $4)",
            )
            .bind(Uuid::new_v4())
            .bind(project.id)
            .bind(*name)
            .bind(position as f64)
            .execute(&state.pool)
            .await?;
        }
    }

    state.publish(ChangeEvent::new(
        Entity::Project,
        Action::Created,
        Some(project.id),
        project.id,
    ));

    Ok((StatusCode::CREATED, Json(project)))
}

/// Busca um projeto por id (inclui arquivados).
pub async fn get_project(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<Project>> {
    let project = sqlx::query_as::<_, Project>(
        "SELECT id, name, description, color, position, archived, is_journal, is_mesa, profile, show_catalogs, created_at, updated_at \
         FROM projects WHERE id = $1",
    )
    .bind(id)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(AppError::NotFound)?;

    Ok(Json(project))
}

/// Atualiza parcialmente um projeto (inclui arquivar/desarquivar).
pub async fn update_project(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateProject>,
) -> AppResult<Json<Project>> {
    let mut qb = QueryBuilder::<Sqlite>::new("UPDATE projects SET updated_at = CURRENT_TIMESTAMP");

    if let Some(name) = payload.name {
        let name = name.trim().to_string();
        if name.is_empty() {
            return Err(AppError::BadRequest("nome é obrigatório".into()));
        }
        qb.push(", name = ").push_bind(name);
    }
    if let Some(description) = payload.description {
        qb.push(", description = ").push_bind(description);
    }
    if let Some(color) = payload.color {
        qb.push(", color = ").push_bind(color);
    }
    if let Some(archived) = payload.archived {
        qb.push(", archived = ").push_bind(archived);
    }
    if let Some(position) = payload.position {
        qb.push(", position = ").push_bind(position);
    }
    if let Some(profile) = payload.profile {
        if !is_valid_project_profile(&profile) {
            return Err(AppError::BadRequest("perfil inválido".into()));
        }
        qb.push(", profile = ").push_bind(profile);
    }
    if let Some(show_catalogs) = payload.show_catalogs {
        qb.push(", show_catalogs = ").push_bind(show_catalogs);
    }

    qb.push(" WHERE id = ").push_bind(id);
    qb.push(" RETURNING id, name, description, color, position, archived, is_journal, is_mesa, profile, show_catalogs, created_at, updated_at");

    let project = qb
        .build_query_as::<Project>()
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    state.publish(ChangeEvent::new(
        Entity::Project,
        Action::Updated,
        Some(project.id),
        project.id,
    ));

    Ok(Json(project))
}

/// Remove um projeto e (por cascata) suas seções e tarefas. O projeto interno
/// da Mesa não sai: os NPCs e encontros vivem nele.
pub async fn delete_project(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    let is_mesa = sqlx::query_scalar::<_, bool>("SELECT is_mesa FROM projects WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;
    if is_mesa {
        return Err(AppError::BadRequest(
            "o projeto interno da Mesa não pode ser removido".into(),
        ));
    }

    let result = sqlx::query("DELETE FROM projects WHERE id = $1")
        .bind(id)
        .execute(&state.pool)
        .await?;

    if result.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }

    state.publish(ChangeEvent::new(
        Entity::Project,
        Action::Deleted,
        Some(id),
        id,
    ));

    Ok(StatusCode::NO_CONTENT)
}

async fn next_position(state: &AppState) -> AppResult<f64> {
    let next = sqlx::query_scalar::<_, f64>("SELECT CAST(COALESCE(MAX(position), 0) AS REAL) + 1 FROM projects")
        .fetch_one(&state.pool)
        .await?;
    Ok(next)
}

/// Cor padrão para um novo projeto, escolhida em rodízio pela paleta.
async fn default_color(state: &AppState) -> AppResult<String> {
    let count = sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM projects")
        .fetch_one(&state.pool)
        .await?;
    Ok(PROJECT_COLORS[(count as usize) % PROJECT_COLORS.len()].to_string())
}
