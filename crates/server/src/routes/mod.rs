mod health;
mod projects;

use axum::routing::get;
use axum::Router;
use tower_http::trace::TraceLayer;

use crate::auth;
use crate::state::AppState;

/// Monta o roteador da aplicação.
pub fn router(state: AppState) -> Router {
    // Rotas protegidas pelo guard de token (quando APP_TOKEN está definido).
    let api = Router::new()
        .route(
            "/projects",
            get(projects::list_projects).post(projects::create_project),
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
