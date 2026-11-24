mod backgrounds;
mod canvas;
mod categories;
mod characters;
mod checklist;
mod classes;
mod combat;
mod comments;
pub(crate) mod cultivos;
mod encounter_monsters;
mod feats;
mod health;
mod ics;
mod items;
mod journal;
mod loot;
mod monsters;
mod monster_spells;
mod npcs;
mod plantas;
mod projects;
mod sections;
mod species;
mod spells;
mod tasks;
mod uploads;

use axum::http::header;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::{get, patch, post};
use axum::Router;
use sqlx::PgPool;
use tower_http::services::ServeDir;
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
            "/tasks/{task_id}/monsters",
            get(encounter_monsters::list_encounter_monsters)
                .post(encounter_monsters::add_encounter_monster),
        )
        .route(
            "/tasks/{task_id}/loot",
            get(loot::list_loot_items).post(loot::add_loot_item),
        )
        .route(
            "/loot-items/{id}",
            patch(loot::update_loot_item).delete(loot::delete_loot_item),
        )
        .route(
            "/encounter-monsters/{id}",
            patch(encounter_monsters::update_encounter_monster)
                .delete(encounter_monsters::delete_encounter_monster),
        )
        .route(
            "/combats",
            get(combat::list_combats).post(combat::create_combat),
        )
        .route(
            "/combats/{id}",
            get(combat::get_combat)
                .patch(combat::update_combat)
                .delete(combat::delete_combat),
        )
        .route(
            "/combats/{id}/combatants",
            get(combat::list_combatants).post(combat::create_combatant),
        )
        .route(
            "/combats/{id}/initiative",
            axum::routing::post(combat::roll_initiative),
        )
        .route(
            "/combatants/{id}",
            patch(combat::update_combatant).delete(combat::delete_combatant),
        )
        .route(
            "/combats/{id}/loot",
            axum::routing::post(combat::give_loot_to_character),
        )
        .route(
            "/combatants/{id}/damage",
            axum::routing::post(combat::damage_combatant),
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
        .layer(axum::extract::DefaultBodyLimit::max(
            uploads::MAX_UPLOAD_BYTES,
        ))
        .route(
            "/characters",
            get(characters::list_characters).post(characters::create_character),
        )
        .route(
            "/characters/{character_id}",
            patch(characters::update_character).delete(characters::delete_character),
        )
        .route(
            "/monsters",
            get(monsters::list_monsters).post(monsters::create_monster),
        )
        .route(
            "/monsters/{monster_id}",
            get(monsters::get_monster)
                .patch(monsters::update_monster)
                .delete(monsters::delete_monster),
        )
        .route(
            "/monsters/{monster_id}/duplicate",
            axum::routing::post(monsters::duplicate_monster),
        )
        .route(
            "/monsters/{monster_id}/translate",
            axum::routing::post(monsters::translate_monster),
        )
        .route(
            "/monsters/{monster_id}/translate-name",
            axum::routing::post(monsters::translate_monster_name),
        )
        .route("/classes", get(classes::list_classes))
        .route(
            "/classes/{class_id}",
            get(classes::get_class).patch(classes::update_class),
        )
        .route(
            "/classes/{class_id}/translate",
            axum::routing::post(classes::translate_class),
        )
        .route("/species", get(species::list_species))
        .route(
            "/species/{species_id}",
            get(species::get_species).patch(species::update_species),
        )
        .route(
            "/species/{species_id}/translate",
            axum::routing::post(species::translate_species),
        )
        .route("/backgrounds", get(backgrounds::list_backgrounds))
        .route(
            "/backgrounds/{background_id}",
            get(backgrounds::get_background).patch(backgrounds::update_background),
        )
        .route(
            "/backgrounds/{background_id}/translate",
            axum::routing::post(backgrounds::translate_background),
        )
        .route("/feats", get(feats::list_feats))
        .route(
            "/feats/{feat_id}",
            get(feats::get_feat).patch(feats::update_feat),
        )
        .route(
            "/feats/{feat_id}/translate",
            axum::routing::post(feats::translate_feat),
        )
        .route("/items", get(items::list_items))
        .route(
            "/items/{item_id}",
            get(items::get_item).patch(items::update_item),
        )
        .route(
            "/items/{item_id}/translate",
            axum::routing::post(items::translate_item),
        )
        .route(
            "/npcs",
            get(npcs::list_sheets),
        )
        .route(
            "/npcs/{task_id}",
            get(npcs::get_sheet).put(npcs::upsert_sheet),
        )
        .route(
            "/npcs/{task_id}/spells",
            get(npcs::list_npc_spells).post(npcs::add_npc_spell),
        )
        .route(
            "/npc-spells/{link_id}",
            patch(npcs::update_npc_spell).delete(npcs::delete_npc_spell),
        )
        .route(
            "/spells",
            get(spells::list_spells).post(spells::create_spell),
        )
        .route(
            "/spells/{spell_id}",
            get(spells::get_spell)
                .patch(spells::update_spell)
                .delete(spells::delete_spell),
        )
        .route(
            "/spells/{spell_id}/duplicate",
            axum::routing::post(spells::duplicate_spell),
        )
        .route(
            "/spells/{spell_id}/translate",
            axum::routing::post(spells::translate_spell),
        )
        .route(
            "/monsters/{monster_id}/spells",
            get(monster_spells::list_monster_spells).post(monster_spells::add_monster_spell),
        )
        .route(
            "/monster-spells/{link_id}",
            patch(monster_spells::update_monster_spell)
                .delete(monster_spells::delete_monster_spell),
        )
        .route(
            "/characters/{character_id}/entries",
            get(characters::list_entries).post(characters::create_entry),
        )
        .route(
            "/characters/{character_id}/entries/reconcile",
            post(characters::reconcile_entries),
        )
        .route(
            "/character-entries/{entry_id}",
            patch(characters::update_entry).delete(characters::delete_entry),
        )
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

    // Feed ICS da Agenda para apps de calendário (iPhone/Google). Público,
    // igual ao APK: clientes de calendário não enviam o token Bearer ao
    // assinar uma URL.
    app = app.route("/agenda.ics", get(ics::agenda_ics));

    // SPA: serve os assets de `frontend/dist/assets` e cai para `index.html`
    // (status 200) em qualquer rota do cliente.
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

/// Serve o `index.html` do SPA com `Cache-Control: no-cache`: o navegador
/// sempre revalida, então um rebuild do frontend aparece na próxima recarga
/// (sem ficar preso num HTML antigo que aponta para assets já removidos).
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

/// Objeto de tradução vazio (`{}`): a ficha voltou a ser só inglês.
pub(crate) fn is_empty_object(value: &serde_json::Value) -> bool {
    value
        .as_object()
        .map(|object| object.is_empty())
        .unwrap_or(true)
}

/// Confere que a tradução de um catálogo só tem as chaves conhecidas daquele
/// catálogo, e que cada uma é texto ou lista (a forma fina é conferida na
/// hora de traduzir, contra o original).
pub(crate) fn validate_catalog_translation(
    value: &serde_json::Value,
    allowed: &[&str],
) -> AppResult<()> {
    let object = value
        .as_object()
        .ok_or_else(|| AppError::BadRequest("tradução deve ser um objeto".into()))?;
    for (key, field) in object {
        if !allowed.contains(&key.as_str()) {
            return Err(AppError::BadRequest(format!(
                "campo de tradução desconhecido: {key}"
            )));
        }
        if !field.is_string() && !field.is_array() && !field.is_object() {
            return Err(AppError::BadRequest(format!(
                "{key} traduzido deve ser texto, lista ou objeto"
            )));
        }
    }
    Ok(())
}

/// Grava a tradução no `UPDATE` em construção e acerta o `translated_at`.
///
/// `AT` vazio significa que o DM apagou tudo: a ficha volta a ser só inglês e
/// a data tem que voltar a nulo, senão a lista mostra "traduzido" para uma
/// ficha em inglês.
pub(crate) fn push_translation(
    qb: &mut sqlx::QueryBuilder<'_, sqlx::Postgres>,
    translation: serde_json::Value,
) {
    let empty = is_empty_object(&translation);
    qb.push(", translation = ").push_bind(translation);
    if empty {
        qb.push(", translated_at = NULL");
    } else {
        qb.push(", translated_at = now()");
    }
}

/// Garante que um projeto existe, devolvendo `404` caso contrário.
pub(crate) async fn ensure_project(pool: &PgPool, project_id: Uuid) -> AppResult<()> {
    let exists =
        sqlx::query_scalar::<_, bool>("SELECT EXISTS(SELECT 1 FROM projects WHERE id = $1)")
            .bind(project_id)
            .fetch_one(pool)
            .await?;

    if !exists {
        return Err(AppError::NotFound);
    }
    Ok(())
}

/// Projeto de uma tarefa (para publicar eventos e validar).
pub(crate) async fn project_of_task(pool: &PgPool, task_id: Uuid) -> AppResult<Uuid> {
    sqlx::query_scalar::<_, Uuid>("SELECT project_id FROM tasks WHERE id = $1")
        .bind(task_id)
        .fetch_optional(pool)
        .await?
        .ok_or(AppError::NotFound)
}

/// Projeto de um comentário.
pub(crate) async fn project_of_comment(pool: &PgPool, comment_id: Uuid) -> AppResult<Uuid> {
    sqlx::query_scalar::<_, Uuid>(
        "SELECT t.project_id FROM comments c JOIN tasks t ON t.id = c.task_id WHERE c.id = $1",
    )
    .bind(comment_id)
    .fetch_optional(pool)
    .await?
    .ok_or(AppError::NotFound)
}

/// Projeto de um item de checklist.
pub(crate) async fn project_of_checklist_item(pool: &PgPool, item_id: Uuid) -> AppResult<Uuid> {
    sqlx::query_scalar::<_, Uuid>(
        "SELECT t.project_id FROM checklist_items ci \
         JOIN tasks t ON t.id = ci.task_id WHERE ci.id = $1",
    )
    .bind(item_id)
    .fetch_optional(pool)
    .await?
    .ok_or(AppError::NotFound)
}
