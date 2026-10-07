mod health;
mod projects;
mod sections;
mod tasks;

use axum::routing::{get, patch};
use axum::Router;
use sqlx::PgPool;
use tower_http::trace::TraceLayer;
use uuid::Uuid;

use crate::auth;
use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// Monta o roteador da aplicação.
pub fn router(state: AppState) -> Router {
    // Rotas protegidas pelo guard de token (quando APP_TOKEN está definido).
    let api = Router::new()
        .route(
            "/projects",
            get(projects::list_projects).post(projects::create_project),
        )
        .route(
            "/projects/{project_id}",
            get(projects::get_project)
                .patch(projects::update_project)
                .delete(projects::delete_project),
        )
        .route(
            "/projects/{project_id}/sections",
            get(sections::list_sections).post(sections::create_section),
        )
        .route(
            "/projects/{project_id}/tasks",
            get(tasks::list_tasks).post(tasks::create_task),
        )
        .route(
            "/sections/{section_id}",
            patch(sections::update_section).delete(sections::delete_section),
        )
        .route(
            "/tasks/{task_id}",
            get(tasks::get_task)
                .patch(tasks::update_task)
                .delete(tasks::delete_task),
        )
        .route_layer(axum::middleware::from_fn_with_state(
            state.clone(),
            auth::require_token,
        ));

    Router::new()
        .route("/health", get(health::health))
        .nest("/api/v1", api)
        .layer(TraceLayer::new_for_http())
        .with_state(state)
}

/// Garante que um projeto existe, devolvendo `404` caso contrário.
pub(crate) async fn ensure_project(pool: &PgPool, project_id: Uuid) -> AppResult<()> {
    let exists = sqlx::query_scalar::<_, bool>("SELECT EXISTS(SELECT 1 FROM projects WHERE id = $1)")
        .bind(project_id)
        .fetch_one(pool)
        .await?;

    if !exists {
        return Err(AppError::NotFound);
    }
    Ok(())
}
