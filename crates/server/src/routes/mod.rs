mod health;
mod projects;
mod sections;
mod tasks;

use axum::http::StatusCode;
use axum::response::IntoResponse;
use axum::routing::{get, patch};
use axum::Router;
use sqlx::PgPool;
use tower_http::services::{ServeDir, ServeFile};
use tower_http::trace::TraceLayer;
use uuid::Uuid;

use crate::auth;
use crate::error::{AppError, AppResult};
use crate::state::AppState;
use crate::ws;

/// Monta o roteador da aplicação.
pub fn router(state: AppState) -> Router {
    // Rotas de API protegidas pelo guard de token (quando APP_TOKEN está definido).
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
        // Caminhos de API desconhecidos respondem JSON, não o SPA.
        .fallback(api_not_found)
        // O guard se aplica às rotas acima; `/ws` é adicionado depois para não
        // exigir cabeçalho (o navegador não envia headers em WebSocket).
        .route_layer(axum::middleware::from_fn_with_state(
            state.clone(),
            auth::require_token,
        ))
        .route("/ws", get(ws::ws_handler));

    let mut app = Router::new()
        .route("/health", get(health::health))
        .nest("/api/v1", api);

    // SPA: serve os assets de `frontend/dist/assets` e cai para `index.html`
    // (status 200) em qualquer rota do cliente.
    match state.config.static_dir.clone() {
        Some(dir) => {
            app = app
                .nest_service("/assets", ServeDir::new(dir.join("assets")))
                .fallback_service(ServeFile::new(dir.join("index.html")));
        }
        None => {
            app = app.fallback(static_disabled);
        }
    }

    app.layer(TraceLayer::new_for_http()).with_state(state)
}

async fn api_not_found() -> AppError {
    AppError::NotFound
}

async fn static_disabled() -> impl IntoResponse {
    (
        StatusCode::NOT_FOUND,
        "SPA não compilada. Rode `npm run build` em frontend/ (ou defina STATIC_DIR).",
    )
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
