use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde_json::json;

/// Erros da aplicação, convertidos em respostas JSON `{ "error": "..." }`.
#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("não autorizado")]
    Unauthorized,

    #[error("não encontrado")]
    NotFound,

    #[error("requisição inválida: {0}")]
    BadRequest(String),

    #[error("conflito: {0}")]
    Conflict(String),

    #[error(transparent)]
    Database(sqlx::Error),

    #[error(transparent)]
    Internal(#[from] anyhow::Error),
}

impl From<sqlx::Error> for AppError {
    fn from(err: sqlx::Error) -> Self {
        if let sqlx::Error::Database(db_err) = &err {
            match db_err.code().as_deref() {
                // foreign_key_violation
                Some("23503") => return AppError::BadRequest("referência inexistente".into()),
                // unique_violation
                Some("23505") => return AppError::Conflict("registro já existe".into()),
                _ => {}
            }
        }
        AppError::Database(err)
    }
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        let (status, message) = match &self {
            AppError::Unauthorized => (StatusCode::UNAUTHORIZED, "não autorizado".to_string()),
            AppError::NotFound => (StatusCode::NOT_FOUND, "não encontrado".to_string()),
            AppError::BadRequest(msg) => (StatusCode::BAD_REQUEST, msg.clone()),
            AppError::Conflict(msg) => (StatusCode::CONFLICT, msg.clone()),
            AppError::Database(err) => {
                tracing::error!("erro de banco de dados: {err}");
                (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "erro interno do servidor".to_string(),
                )
            }
            AppError::Internal(err) => {
                tracing::error!("erro interno: {err}");
                (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "erro interno do servidor".to_string(),
                )
            }
        };

        (status, Json(json!({ "error": message }))).into_response()
    }
}

pub type AppResult<T> = Result<T, AppError>;
