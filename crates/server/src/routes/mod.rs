mod canvas;
mod categories;
mod checklist;
mod comments;
pub(crate) mod cultivos;
mod health;
mod ics;
mod journal;
mod plantas;
mod projects;
mod sections;
mod tasks;
mod uploads;

use axum::http::header;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::{get, patch};
use axum::Router;
use tower_http::services::ServeDir;
use tower_http::trace::TraceLayer;

use crate::auth;
use crate::error::AppError;
use crate::state::AppState;
use crate::ws;

/// Modo em que o app roda hoje (`full` ou `hrpg`). A SPA esconde o que não é
/// do módulo e escolhe a tela inicial a partir disso.
async fn config_do_app(
    axum::extract::State(state): axum::extract::State<AppState>,
) -> axum::Json<serde_json::Value> {
    axum::Json(serde_json::json!({ "mode": state.config.mode.as_str() }))
}

/// Monta o roteador da aplicação.
pub fn router(state: AppState) -> Router {
    // Rotas de API protegidas pelo guard de token (quando APP_TOKEN está definido).
    let api = Router::new()
        // Modo do app: a SPA lê antes de decidir a primeira tela.
        .route("/config", get(config_do_app))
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
        .route("/tasks", get(tasks::list_all_tasks))
        .route("/categories", get(categories::list_categories))
        .route("/task-categories", get(categories::list_task_categories))
        .route(
            "/projects/{project_id}/categories",
            get(categories::list_project_categories).post(categories::create_category),
        )
        .route(
            "/categories/{category_id}",
            patch(categories::update_category).delete(categories::delete_category),
        )
        .route(
            "/tasks/{task_id}/categories/{category_id}",
            axum::routing::put(categories::attach_category).delete(categories::detach_category),
        )
        .route("/checklist-items", get(checklist::list_all_checklist))
        .route(
            "/projects/{project_id}/checklist-items",
            get(checklist::list_project_checklist),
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
        .route(
            "/tasks/{task_id}/comments",
            get(comments::list_comments).post(comments::create_comment),
        )
        .route(
            "/tasks/{task_id}/checklist",
            get(checklist::list_checklist).post(checklist::create_checklist_item),
        )
        .route(
            "/comments/{comment_id}",
            patch(comments::update_comment).delete(comments::delete_comment),
        )
        .route(
            "/journal",
            get(journal::list_entries).post(journal::create_entry),
        )
        .route(
            "/journal/{id}",
            patch(journal::update_entry).delete(journal::delete_entry),
        )
        .route("/journal-links", get(journal::list_links))
        .route(
            "/journal/{entry_id}/links",
            axum::routing::post(journal::create_link),
        )
        .route(
            "/journal-links/{link_id}",
            axum::routing::delete(journal::delete_link),
        )
        .route(
            "/checklist/{item_id}",
            patch(checklist::update_checklist_item).delete(checklist::delete_checklist_item),
        )
        .route(
            "/canvases",
            get(canvas::list_canvases).post(canvas::create_canvas),
        )
        .route(
            "/canvases/{canvas_id}",
            get(canvas::get_canvas)
                .patch(canvas::update_canvas)
                .delete(canvas::delete_canvas),
        )
        .route("/canvases/{canvas_id}/graph", get(canvas::get_graph))
        .route(
            "/canvases/{canvas_id}/nodes",
            axum::routing::post(canvas::create_node),
        )
        .route(
            "/canvases/{canvas_id}/edges",
            axum::routing::post(canvas::create_edge),
        )
        .route(
            "/canvas-nodes/{node_id}",
            patch(canvas::update_node).delete(canvas::delete_node),
        )
        .route(
            "/canvas-edges/{edge_id}",
            patch(canvas::update_edge).delete(canvas::delete_edge),
        )
        .route(
            "/canvases/{canvas_id}/strokes",
            axum::routing::post(canvas::create_stroke),
        )
        .route(
            "/canvas-strokes/{stroke_id}",
            axum::routing::delete(canvas::delete_stroke),
        )
        .route("/uploads", axum::routing::post(uploads::upload_image))
        .route(
            "/plantas",
            get(plantas::list_plantas).post(plantas::create_planta),
        )        .route(
            "/plantas/{planta_id}",
            patch(plantas::update_planta).delete(plantas::delete_planta),
        )
        .route(
            "/plantas/{planta_id}/shift",
            axum::routing::post(cultivos::shift_planta),
        )
        .route(
            "/plantas/{planta_id}/fases",
            get(cultivos::list_fases).post(cultivos::create_fase),
        )
        .route(
            "/plantas/{planta_id}/fases/{fase_id}",
            patch(cultivos::update_fase).delete(cultivos::delete_fase),
        )
        .route(
            "/plantas/{planta_id}/cultivos",
            get(cultivos::list_cultivos).post(cultivos::create_cultivo),
        )
        .route(
            "/plantas/{planta_id}/cultivos/{item_id}",
            patch(cultivos::update_cultivo).delete(cultivos::delete_cultivo),
        )
        // Vertical do RPG (perfil `dnd`): rotas montadas pelo repo hrpg.
        .merge(hrpg::router())
        .layer(axum::extract::DefaultBodyLimit::max(
            uploads::MAX_UPLOAD_BYTES,
        ))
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
        .nest("/api/v1", api)
        // Imagens enviadas (canvas). Sem auth: são arquivos estáticos, e o
        // SPA já os referencia direto por `<img src>`.
        .nest_service("/media", ServeDir::new(state.config.media_dir.clone()));

    // APK do app Android servido sem auth: é o destino do QR code de
    // instalação (o celular baixa direto pelo link, antes de ter o app).
    // O arquivo é lido a cada request, então publicar uma versão nova é só
    // trocar o arquivo (scripts/publish-apk.sh) — sem reiniciar o servidor.
    let apk_file = state.config.apk_file.clone();
    app = app.route(
        "/kangen-android.apk",
        get(move || serve_apk(apk_file.clone())),
    );

    // Binários do app, servidos em `/baixar` para quem tem o link e não tem
    // acesso ao repositório: a página lista o que está publicado e cada arquivo
    // sai com o nome e o checksum. Sem auth, como o APK.
    // Binários publicados: a página em `/baixar` e os arquivos em
    // `/baixar/<nome>`. Handler próprio (e não `ServeDir`) porque o status tem
    // de ser 200 na página, não o 404 de um diretório sem `index.html`.
    if let Some(dir) = state.config.downloads_dir.clone() {
        let lista = dir.clone();
        let arquivo = dir.clone();
        let pagina = lista.clone();
        app = app
            // Com e sem a barra no fim: só `/baixar` cairia no SPA e abriria o
            // app em vez da lista.
            .route("/baixar", get(move || serve_downloads_index(lista.clone())))
            .route("/baixar/", get(move || serve_downloads_index(pagina.clone())))
            .route(
                "/baixar/{nome}",
                get(move |path: axum::extract::Path<String>| {
                    serve_download(arquivo.clone(), path)
                }),
            );
    }

    // Feed ICS da Agenda para apps de calendário (iPhone/Google). Público,
    // igual ao APK: clientes de calendário não enviam o token Bearer ao
    // assinar uma URL.
    app = app.route("/agenda.ics", get(ics::agenda_ics));

    // SPA: serve os assets de `frontend/dist/assets` e cai para `index.html`
    // (status 200) em qualquer rota do cliente.
    // Com a SPA embutida (feature `embed`) os arquivos vêm do binário e o
    // `STATIC_DIR` não é consultado.
    #[cfg(feature = "embed")]
    {
        let _ = &state;
        app = app.fallback(get(crate::embedded::serve));
        return app
            .layer(TraceLayer::new_for_http())
            .with_state(state);
    }

    #[cfg(not(feature = "embed"))]
    match state.config.static_dir.clone() {
        Some(dir) => {
            let assets_dir = dir.join("assets");
            let index_file = dir.join("index.html");
            let mobile_file = dir.join("mobile.html");
            let mobile_sw_file = dir.join("mobile/sw.js");
            let mobile_manifest_file = dir.join("mobile/manifest.webmanifest");
            let mobile_icons_dir = dir.join("mobile/icons");
            app = app
                .nest_service("/assets", ServeDir::new(assets_dir))
                .route("/mobile", get(move || serve_mobile(mobile_file.clone())))
                // PWA da Agenda: rotas explícitas porque o fallback entregaria
                // o index.html do desktop (conteúdo errado para estes paths).
                .route(
                    "/mobile/manifest.webmanifest",
                    get(move || serve_manifest(mobile_manifest_file.clone())),
                )
                .route(
                    "/mobile/sw.js",
                    get(move || serve_sw(mobile_sw_file.clone())),
                )
                .nest_service("/mobile/icons", ServeDir::new(mobile_icons_dir))
                .fallback(get(move || serve_index(index_file.clone())));
        }
        None => {
            app = app.fallback(static_disabled);
        }
    }

    #[cfg(not(feature = "embed"))]
    {
        app.layer(TraceLayer::new_for_http()).with_state(state)
    }
}

async fn api_not_found() -> AppError {
    AppError::NotFound
}

#[cfg(not(feature = "embed"))]
async fn static_disabled() -> impl IntoResponse {
    (
        StatusCode::NOT_FOUND,
        "SPA não compilada. Rode `npm run build` em frontend/ (ou defina STATIC_DIR).",
    )
}

/// Serve o `index.html` do SPA com `Cache-Control: no-cache`: o navegador
/// sempre revalida, então um rebuild do frontend aparece na próxima recarga
/// (sem ficar preso num HTML antigo que aponta para assets já removidos).
#[cfg(not(feature = "embed"))]
async fn serve_index(file: std::path::PathBuf) -> Response {
    match tokio::fs::read(&file).await {
        Ok(bytes) => (
            [
                (header::CONTENT_TYPE, "text/html; charset=utf-8"),
                (header::CACHE_CONTROL, "no-cache"),
            ],
            bytes,
        )
            .into_response(),
        Err(_) => StatusCode::NOT_FOUND.into_response(),
    }
}

/// Serve a interface mobile (a Agenda) em `/mobile`.
///
/// O `no-cache` faz o navegador revalidar o HTML a cada abertura — a UI vem
/// do servidor, então versões novas devem aparecer sem hard refresh.
#[cfg(not(feature = "embed"))]
async fn serve_mobile(file: std::path::PathBuf) -> Response {
    match tokio::fs::read(&file).await {
        Ok(bytes) => (
            [
                (header::CONTENT_TYPE, "text/html; charset=utf-8"),
                (header::CACHE_CONTROL, "no-cache"),
            ],
            bytes,
        )
            .into_response(),
        Err(_) => StatusCode::NOT_FOUND.into_response(),
    }
}

/// Serve o service worker do PWA em `/mobile/sw.js`.
///
/// O cabeçalho `Service-Worker-Allowed` amplia o escopo padrão (que seria
/// `/mobile/`, o diretório do script) para `/mobile` — a página vive em
/// `/mobile`, sem barra final. O `no-cache` faz o navegador revalidar o SW a
/// cada abertura, então versões novas entram sem hard refresh.
#[cfg(not(feature = "embed"))]
async fn serve_sw(file: std::path::PathBuf) -> Response {
    match tokio::fs::read(&file).await {
        Ok(bytes) => (
            [
                (
                    header::CONTENT_TYPE,
                    "application/javascript; charset=utf-8",
                ),
                (header::CACHE_CONTROL, "no-cache"),
                (
                    header::HeaderName::from_static("service-worker-allowed"),
                    "/mobile",
                ),
            ],
            bytes,
        )
            .into_response(),
        Err(_) => StatusCode::NOT_FOUND.into_response(),
    }
}

/// Serve o manifest do PWA em `/mobile/manifest.webmanifest`.
#[cfg(not(feature = "embed"))]
async fn serve_manifest(file: std::path::PathBuf) -> Response {
    match tokio::fs::read(&file).await {
        Ok(bytes) => (
            [
                (header::CONTENT_TYPE, "application/manifest+json"),
                (header::CACHE_CONTROL, "no-cache"),
            ],
            bytes,
        )
            .into_response(),
        Err(_) => StatusCode::NOT_FOUND.into_response(),
    }
}

/// Página simples com o que está publicado em `DOWNLOADS_DIR`. Montada a cada
/// request: publicar uma versão nova não exige reiniciar o servidor.
async fn serve_downloads_index(dir: std::path::PathBuf) -> Response {
    let mut arquivos: Vec<(String, u64)> = Vec::new();
    let Ok(mut entradas) = tokio::fs::read_dir(&dir).await else {
        return (StatusCode::NOT_FOUND, "DOWNLOADS_DIR não encontrado").into_response();
    };
    while let Ok(Some(entrada)) = entradas.next_entry().await {
        let nome = entrada.file_name().to_string_lossy().to_string();
        // Só os binários e o arquivo de checksums.
        if !(nome.starts_with("kangen-") || nome == "SHA256SUMS.txt") {
            continue;
        }
        let tamanho = entrada.metadata().await.map(|m| m.len()).unwrap_or(0);
        arquivos.push((nome, tamanho));
    }
    arquivos.sort();

    // O CSS e as instruções vêm em `concat!` para o texto ficar legível aqui.
    let mut linhas = String::from(concat!(
        "<!doctype html><meta charset=\"utf-8\"><title>kangen — binários</title>",
        "<style>body{font:16px/1.55 system-ui,sans-serif;max-width:44rem;",
        "margin:3rem auto;padding:0 1.25rem;color:#e6e6e6;background:#141414}",
        "a{color:#7aa2ff}li{margin:.4rem 0}code{background:#222;padding:.1rem .3rem;",
        "border-radius:4px}small{color:#999}</style>",
        "<h1>kangen</h1>",
        "<p>Servidor de mesa (TTRPG) num arquivo só: baixe, rode e abra o ",
        "navegador. O banco nasce no primeiro run.</p><ul>"
    ));
    for (nome, tamanho) in &arquivos {
        let mb = format!("{:.1} MB", *tamanho as f64 / 1_048_576.0);
        if nome == "SHA256SUMS.txt" {
            linhas.push_str(&format!(
                "<li><a href=\"/baixar/{nome}\">{nome}</a> <small>(confira o download)</small></li>"
            ));
        } else {
            linhas.push_str(&format!(
                "<li><a href=\"/baixar/{nome}\">{nome}</a> <small>{mb}</small></li>"
            ));
        }
    }
    linhas.push_str(concat!(
        "</ul><p><small>Linux/macOS: <code>chmod +x kangen-…</code> e rode. ",
        "Windows: renomeie para <code>.exe</code> e dê duplo clique.</small></p>"
    ));

    (
        [(header::CONTENT_TYPE, "text/html; charset=utf-8")],
        linhas,
    )
        .into_response()
}

/// Um binário publicado: só o nome do arquivo, sem caminho (`..` e `/` caem em
/// 404), servido como anexo.
async fn serve_download(dir: std::path::PathBuf, axum::extract::Path(nome): axum::extract::Path<String>) -> Response {
    let seguro = !nome.is_empty()
        && nome.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
        && !nome.starts_with('.');
    if !seguro {
        return StatusCode::NOT_FOUND.into_response();
    }
    match tokio::fs::read(dir.join(&nome)).await {
        Ok(bytes) => {
            let mut resposta = bytes.into_response();
            let cabecalhos = resposta.headers_mut();
            cabecalhos.insert(header::CONTENT_TYPE, "application/octet-stream".parse().unwrap());
            if let Ok(disposicao) = format!("attachment; filename=\"{nome}\"")
                .parse::<axum::http::HeaderValue>()
            {
                cabecalhos.insert(header::CONTENT_DISPOSITION, disposicao);
            }
            cabecalhos.insert(header::CACHE_CONTROL, "no-store".parse().unwrap());
            resposta
        }
        Err(_) => StatusCode::NOT_FOUND.into_response(),
    }
}

/// Serve o APK Android em `/kangen-android.apk` (destino do QR code do README).
async fn serve_apk(file: Option<std::path::PathBuf>) -> Response {
    let Some(file) = file else {
        return (
            StatusCode::NOT_FOUND,
            "APK_FILE não configurado no servidor (veja deploy/README.md).",
        )
            .into_response();
    };
    match tokio::fs::read(&file).await {
        Ok(bytes) => (
            [
                (
                    header::CONTENT_TYPE,
                    "application/vnd.android.package-archive",
                ),
                (
                    header::CONTENT_DISPOSITION,
                    "attachment; filename=\"kangen-android.apk\"",
                ),
                (header::CACHE_CONTROL, "no-store"),
            ],
            bytes,
        )
            .into_response(),
        Err(_) => (
            StatusCode::NOT_FOUND,
            "APK não encontrado. Rode scripts/publish-apk.sh na máquina daily.",
        )
            .into_response(),
    }
}

// Helpers de banco compartilhados com o vertical do RPG.
pub use kangen_core::{
    ensure_project, project_of_checklist_item, project_of_comment, project_of_task,
};
