//! SPA embutida no binário (feature `embed`).
//!
//! Com a feature ligada, `frontend/dist` entra no executável e o servidor não
//! depende de arquivos no disco: é o que permite distribuir um arquivo só.
//! Sem a feature, o comportamento continua o de sempre (`ServeDir` sobre
//! `STATIC_DIR`), que é o modo de desenvolvimento.

use axum::http::{header, StatusCode};
use axum::response::{IntoResponse, Response};
use rust_embed::RustEmbed;

#[derive(RustEmbed)]
#[folder = "../../frontend/dist"]
struct Assets;

/// Caminho de URL -> arquivo embutido.
///
/// `/mobile` é a SPA do celular (arquivo separado) e `/` é o index; o resto
/// cai no index para as rotas do SPA funcionarem no refresh.
fn arquivo_para(caminho: &str) -> &str {
    match caminho.trim_start_matches('/') {
        "" => "index.html",
        "mobile" | "mobile/" => "mobile.html",
        outro => outro,
    }
}

/// Tipo do conteúdo pela extensão. Só o que o `dist` produz.
fn tipo(caminho: &str) -> &'static str {
    match caminho.rsplit_once('.').map(|(_nome, ext)| ext) {
        Some("html") => "text/html; charset=utf-8",
        Some("js") => "text/javascript; charset=utf-8",
        Some("css") => "text/css; charset=utf-8",
        Some("json") | Some("webmanifest") => "application/manifest+json",
        Some("svg") => "image/svg+xml",
        Some("png") => "image/png",
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("webp") => "image/webp",
        Some("ico") => "image/x-icon",
        Some("woff2") => "font/woff2",
        Some("woff") => "font/woff",
        Some("txt") => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

/// Atende qualquer caminho do SPA a partir dos arquivos embutidos.
pub async fn serve(uri: axum::http::Uri) -> Response {
    let caminho = arquivo_para(uri.path());
    if let Some(arquivo) = Assets::get(caminho) {
        return (
            [
                (header::CONTENT_TYPE, tipo(caminho)),
                // O index não pode ficar em cache: um deploy novo não pode
                // continuar servindo o bundle antigo.
                (
                    header::CACHE_CONTROL,
                    if caminho.ends_with("index.html") || caminho.ends_with(".html") {
                        "no-cache"
                    } else {
                        // Os assets têm hash no nome.
                        "public, max-age=31536000, immutable"
                    },
                ),
            ],
            arquivo.data,
        )
            .into_response();
    }

    // Rota do SPA (sem extensão e sem arquivo): entrega o index.
    if !caminho.contains('.') {
        if let Some(index) = Assets::get("index.html") {
            return (
                [
                    (header::CONTENT_TYPE, "text/html; charset=utf-8"),
                    (header::CACHE_CONTROL, "no-cache"),
                ],
                index.data,
            )
                .into_response();
        }
    }

    (StatusCode::NOT_FOUND, "não encontrado").into_response()
}
