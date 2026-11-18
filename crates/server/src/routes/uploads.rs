use std::path::PathBuf;

use axum::extract::{Multipart, State};
use axum::http::StatusCode;
use axum::Json;
use serde::Serialize;
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// Maior arquivo aceito (o mesmo limite aplicado no roteador).
pub const MAX_UPLOAD_BYTES: usize = 20 * 1024 * 1024;

/// Resposta do upload: caminho público do arquivo salvo.
#[derive(Debug, Serialize)]
pub struct UploadedImage {
    pub url: String,
}

/// Recebe um arquivo de imagem (`multipart/form-data`, campo `file`) e salva
/// em `media_dir` com nome aleatório. Devolve o caminho servido em `/media`.
pub async fn upload_image(
    State(state): State<AppState>,
    mut multipart: Multipart,
) -> AppResult<(StatusCode, Json<UploadedImage>)> {
    while let Some(field) = multipart
        .next_field()
        .await
        .map_err(|err| AppError::BadRequest(format!("upload inválido: {err}")))?
    {
        if field.name() != Some("file") {
            continue;
        }

        let content_type = field.content_type().unwrap_or_default().to_string();
        let Some(extension) = image_extension(&content_type) else {
            return Err(AppError::BadRequest(format!(
                "tipo de imagem não suportado: {content_type}"
            )));
        };

        let data = field
            .bytes()
            .await
            .map_err(|err| AppError::BadRequest(format!("falha ao ler o arquivo: {err}")))?;
        if data.is_empty() {
            return Err(AppError::BadRequest("arquivo vazio".into()));
        }
        if data.len() > MAX_UPLOAD_BYTES {
            return Err(AppError::BadRequest("arquivo grande demais".into()));
        }

        let file_name = format!("{}.{extension}", Uuid::new_v4());
        let path: PathBuf = state.config.media_dir.join(&file_name);
        tokio::fs::write(&path, &data)
            .await
            .map_err(|err| AppError::Internal(err.into()))?;

        return Ok((
            StatusCode::CREATED,
            Json(UploadedImage {
                url: format!("/media/{file_name}"),
            }),
        ));
    }

    Err(AppError::BadRequest(
        "envie o arquivo no campo `file`".into(),
    ))
}

/// Extensão aceita para cada tipo de imagem. SVG fica de fora de propósito:
/// servido inline, ele executaria script na origem do app.
fn image_extension(content_type: &str) -> Option<&'static str> {
    match content_type.split(';').next()?.trim() {
        "image/png" => Some("png"),
        "image/jpeg" => Some("jpg"),
        "image/webp" => Some("webp"),
        "image/gif" => Some("gif"),
        "image/avif" => Some("avif"),
        _ => None,
    }
}
