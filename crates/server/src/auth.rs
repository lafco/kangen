use axum::extract::{Request, State};
use axum::middleware::Next;
use axum::response::Response;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// Guard opcional: se `APP_TOKEN` estiver definido, exige
/// `Authorization: Bearer <token>` ou `X-App-Token: <token>`.
///
/// O controle de acesso real fica por conta das ACLs do Tailscale; este token
/// é apenas uma trava barata contra exposição acidental.
pub async fn require_token(
    State(state): State<AppState>,
    request: Request,
    next: Next,
) -> AppResult<Response> {
    let Some(expected) = state.config.app_token.as_deref() else {
        return Ok(next.run(request).await);
    };

    let provided = request
        .headers()
        .get("authorization")
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.strip_prefix("Bearer "))
        .or_else(|| {
            request
                .headers()
                .get("x-app-token")
                .and_then(|value| value.to_str().ok())
        });

    match provided {
        Some(token) if token == expected => Ok(next.run(request).await),
        _ => Err(AppError::Unauthorized),
    }
}
