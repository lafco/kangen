//! Bundle de sincronização do PWA da Agenda (`/mobile`).
//!
//! O celular guarda o resultado no IndexedDB e trabalha offline; ao voltar a
//! rede pede tudo de novo. É bundle completo e não `?since=`: o conjunto é
//! pequeno (446 cards no banco de referência dão ~400 KB crus e ~80 KB com
//! gzip) e um delta precisaria de log de remoções, porque as linhas apagadas
//! somem do banco pelo `ON DELETE CASCADE`.
//!
//! Só entram as entidades que o `/mobile` usa: board, checklist, categorias e
//! plantas. Notas e canvas ficam de fora — o celular não tem essas telas.
//! Plano completo em `docs/PLANO-MOBILE-OFFLINE.md`.

use axum::extract::State;
use axum::Json;
use chrono::{DateTime, Utc};
use kangen_shared::{
    Category, ChecklistItem, Planta, PlantaCultivo, PlantaFase, Project, Section, Task,
    TaskCategory,
};
use serde::Serialize;

use crate::error::AppResult;
use crate::state::AppState;

/// Versão do formato do bundle. Sobe quando um DTO muda de forma; o cliente
/// compara com a versão gravada e descarta o cache local quando difere, em vez
/// de renderizar card com campo faltando.
pub const SCHEMA_VERSION: u32 = 1;

/// Tudo que o celular precisa para desenhar a Agenda, numa resposta só.
///
/// A ordem de cada lista é a mesma das listagens da API (`position`,
/// `created_at`), para o cache local renderizar igual ao servidor.
#[derive(Debug, Serialize)]
pub struct SyncBundle {
    pub schema_version: u32,
    /// Relógio do servidor na hora da leitura. O cliente usa isto, e não o
    /// relógio do aparelho, para dizer "atualizado há X".
    pub server_time: DateTime<Utc>,
    pub projects: Vec<Project>,
    pub sections: Vec<Section>,
    pub tasks: Vec<Task>,
    pub checklist_items: Vec<ChecklistItem>,
    pub categories: Vec<Category>,
    pub task_categories: Vec<TaskCategory>,
    pub plantas: Vec<Planta>,
    pub planta_fases: Vec<PlantaFase>,
    pub planta_cultivos: Vec<PlantaCultivo>,
}

/// `GET /api/v1/sync/bundle` — leitura única do estado atual.
pub async fn get_bundle(State(state): State<AppState>) -> AppResult<Json<SyncBundle>> {
    let pool = &state.pool;

    let projects = sqlx::query_as::<_, Project>(
        "SELECT * FROM projects ORDER BY archived, position, created_at",
    )
    .fetch_all(pool)
    .await?;

    let sections = sqlx::query_as::<_, Section>(
        "SELECT * FROM sections ORDER BY project_id, position, created_at",
    )
    .fetch_all(pool)
    .await?;

    let tasks = sqlx::query_as::<_, Task>(
        "SELECT * FROM tasks ORDER BY project_id, position, created_at",
    )
    .fetch_all(pool)
    .await?;

    let checklist_items = sqlx::query_as::<_, ChecklistItem>(
        "SELECT id, task_id, content, done, position, created_at, updated_at \
         FROM checklist_items ORDER BY task_id, position, created_at",
    )
    .fetch_all(pool)
    .await?;

    let categories = sqlx::query_as::<_, Category>(
        "SELECT * FROM categories ORDER BY project_id, name",
    )
    .fetch_all(pool)
    .await?;

    let task_categories =
        sqlx::query_as::<_, TaskCategory>("SELECT task_id, category_id FROM task_categories")
            .fetch_all(pool)
            .await?;

    let plantas =
        sqlx::query_as::<_, Planta>("SELECT * FROM plantas ORDER BY archived, position, created_at")
            .fetch_all(pool)
            .await?;

    let planta_fases = sqlx::query_as::<_, PlantaFase>(
        "SELECT * FROM planta_fases ORDER BY planta_id, position, created_at",
    )
    .fetch_all(pool)
    .await?;

    let planta_cultivos = sqlx::query_as::<_, PlantaCultivo>(
        "SELECT * FROM planta_cultivos ORDER BY planta_id, position, created_at",
    )
    .fetch_all(pool)
    .await?;

    Ok(Json(SyncBundle {
        schema_version: SCHEMA_VERSION,
        server_time: Utc::now(),
        projects,
        sections,
        tasks,
        checklist_items,
        categories,
        task_categories,
        plantas,
        planta_fases,
        planta_cultivos,
    }))
}
