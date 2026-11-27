use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::Json;
use kangen_shared::{
    Action, Canvas, CanvasEdge, CanvasGraph, CanvasNode, CanvasStroke, ChangeEvent, CreateCanvas,
    CreateCanvasEdge, CreateCanvasNode, CreateCanvasStroke, Entity, UpdateCanvas, UpdateCanvasEdge,
    UpdateCanvasNode,
};
use sqlx::{Sqlite, QueryBuilder};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// Lista os canvas, ordenados por `position`.
pub async fn list_canvases(State(state): State<AppState>) -> AppResult<Json<Vec<Canvas>>> {
    let canvases = sqlx::query_as::<_, Canvas>(
        "SELECT id, name, profile, project_id, position, locked, created_at, updated_at \
         FROM canvases ORDER BY position, created_at",
    )
    .fetch_all(&state.pool)
    .await?;

    Ok(Json(canvases))
}

/// Cria um canvas no perfil informado (`me` quando omitido). Sem `position`,
/// vai para o fim da lista.
pub async fn create_canvas(
    State(state): State<AppState>,
    Json(payload): Json<CreateCanvas>,
) -> AppResult<(StatusCode, Json<Canvas>)> {
    let name = payload.name.trim();
    if name.is_empty() {
        return Err(AppError::BadRequest("nome é obrigatório".into()));
    }

    let profile = payload
        .profile
        .unwrap_or_else(|| "me".to_string())
        .trim()
        .to_lowercase();
    if !kangen_shared::is_valid_project_profile(&profile) {
        return Err(AppError::BadRequest(format!(
            "perfil desconhecido: {profile}"
        )));
    }

    let position = match payload.position {
        Some(position) => position,
        None => {
            sqlx::query_scalar::<_, f64>("SELECT CAST(COALESCE(MAX(position), 0) AS REAL) + 1 FROM canvases")
                .fetch_one(&state.pool)
                .await?
        }
    };

    let canvas = sqlx::query_as::<_, Canvas>(
        "INSERT INTO canvases (id, name, profile, project_id, position) \
         VALUES ($1, $2, $3, $4, $5) \
         RETURNING id, name, profile, project_id, position, locked, created_at, updated_at",
    )
    .bind(Uuid::new_v4())
    .bind(name)
    .bind(profile)
    .bind(payload.project_id)
    .bind(position)
    .fetch_one(&state.pool)
    .await?;

    state.publish(ChangeEvent::new(
        Entity::Canvas,
        Action::Created,
        None,
        canvas.id,
    ));

    Ok((StatusCode::CREATED, Json(canvas)))
}

/// Busca um canvas por id.
pub async fn get_canvas(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<Canvas>> {
    Ok(Json(fetch_canvas(&state, id).await?))
}

/// Renomeia/reordena um canvas.
pub async fn update_canvas(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateCanvas>,
) -> AppResult<Json<Canvas>> {
    let mut qb = QueryBuilder::<Sqlite>::new("UPDATE canvases SET updated_at = CURRENT_TIMESTAMP");

    if let Some(name) = payload.name {
        let name = name.trim().to_string();
        if name.is_empty() {
            return Err(AppError::BadRequest("nome é obrigatório".into()));
        }
        qb.push(", name = ").push_bind(name);
    }
    if let Some(position) = payload.position {
        qb.push(", position = ").push_bind(position);
    }
    if let Some(project_id) = payload.project_id {
        qb.push(", project_id = ").push_bind(project_id);
    }
    if let Some(locked) = payload.locked {
        qb.push(", locked = ").push_bind(locked);
    }

    qb.push(" WHERE id = ").push_bind(id);
    qb.push(" RETURNING id, name, profile, project_id, position, locked, created_at, updated_at");

    let canvas = qb
        .build_query_as::<Canvas>()
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    state.publish(ChangeEvent::new(
        Entity::Canvas,
        Action::Updated,
        None,
        canvas.id,
    ));

    Ok(Json(canvas))
}

/// Remove um canvas e (por cascata) seus nós e conexões.
pub async fn delete_canvas(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    let result = sqlx::query("DELETE FROM canvases WHERE id = $1")
        .bind(id)
        .execute(&state.pool)
        .await?;

    if result.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }

    state.publish(ChangeEvent::new(Entity::Canvas, Action::Deleted, None, id));

    Ok(StatusCode::NO_CONTENT)
}

/// Conteúdo completo de um canvas (nós + conexões).
pub async fn get_graph(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<CanvasGraph>> {
    fetch_canvas(&state, id).await?;

    let nodes = sqlx::query_as::<_, CanvasNode>(
        "SELECT id, canvas_id, kind, task_id, text, color, image_url, width, height, z, x, y, \
                created_at, updated_at \
         FROM canvas_nodes WHERE canvas_id = $1 ORDER BY z, created_at",
    )
    .bind(id)
    .fetch_all(&state.pool)
    .await?;

    let edges = sqlx::query_as::<_, CanvasEdge>(
        "SELECT id, canvas_id, from_node_id, to_node_id, label, created_at, updated_at \
         FROM canvas_edges WHERE canvas_id = $1 ORDER BY created_at",
    )
    .bind(id)
    .fetch_all(&state.pool)
    .await?;

    let strokes = sqlx::query_as::<_, CanvasStroke>(
        "SELECT id, canvas_id, points, color, width, created_at, updated_at \
         FROM canvas_strokes WHERE canvas_id = $1 ORDER BY created_at",
    )
    .bind(id)
    .fetch_all(&state.pool)
    .await?;

    Ok(Json(CanvasGraph {
        nodes,
        edges,
        strokes,
    }))
}

/// Adiciona um nó (card, nota ou imagem) ao canvas.
pub async fn create_node(
    State(state): State<AppState>,
    Path(canvas_id): Path<Uuid>,
    Json(payload): Json<CreateCanvasNode>,
) -> AppResult<(StatusCode, Json<CanvasNode>)> {
    ensure_canvas(&state, canvas_id).await?;
    ensure_canvas_unlocked(&state, canvas_id).await?;

    let kind = payload.kind.trim();
    match kind {
        "card" if payload.task_id.is_none() => {
            return Err(AppError::BadRequest("card exige `task_id`".into()));
        }
        "note" | "image" if payload.task_id.is_some() => {
            return Err(AppError::BadRequest(format!("{kind} não aceita `task_id`")));
        }
        "image" => {}
        "card" | "note" => {}
        _ => {
            return Err(AppError::BadRequest(
                "`kind` deve ser `card`, `note` ou `image`".into(),
            ))
        }
    }

    // Imagem exige arquivo enviado e tamanho próprio.
    let (image_url, width, height) = if kind == "image" {
        let url = payload
            .image_url
            .map(|url| url.trim().to_string())
            .filter(|url| url.starts_with("/media/"))
            .ok_or_else(|| {
                AppError::BadRequest("imagem exige `image_url` de um arquivo enviado".into())
            })?;
        let width = payload.width.unwrap_or_default();
        let height = payload.height.unwrap_or_default();
        if width <= 0.0 || height <= 0.0 {
            return Err(AppError::BadRequest(
                "imagem exige `width` e `height` positivos".into(),
            ));
        }
        (url, width, height)
    } else {
        (String::new(), 0.0, 0.0)
    };

    let node = sqlx::query_as::<_, CanvasNode>(
        "INSERT INTO canvas_nodes \
            (id, canvas_id, kind, task_id, text, color, image_url, width, height, z, x, y) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) \
         RETURNING id, canvas_id, kind, task_id, text, color, image_url, width, height, z, x, y, \
                   created_at, updated_at",
    )
    .bind(Uuid::new_v4())
    .bind(canvas_id)
    .bind(kind)
    .bind(payload.task_id)
    .bind(payload.text.unwrap_or_default())
    .bind(payload.color.unwrap_or_default())
    .bind(image_url)
    .bind(width)
    .bind(height)
    .bind(payload.z.unwrap_or_default())
    .bind(payload.x)
    .bind(payload.y)
    .fetch_one(&state.pool)
    .await?;

    state.publish(ChangeEvent::new(
        Entity::CanvasNode,
        Action::Created,
        None,
        node.id,
    ));

    Ok((StatusCode::CREATED, Json(node)))
}

/// Atualiza a posição, o texto ou a cor de um nó.
pub async fn update_node(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateCanvasNode>,
) -> AppResult<Json<CanvasNode>> {
    // Com o mapa travado, conteúdo (texto da nota, cor) continua aceito; o que
    // muda o layout (posição, tamanho, ordem) não.
    let touches_layout = payload.x.is_some()
        || payload.y.is_some()
        || payload.width.is_some()
        || payload.height.is_some()
        || payload.z.is_some();
    if touches_layout {
        ensure_node_unlocked(&state, id).await?;
    }

    let mut qb = QueryBuilder::<Sqlite>::new("UPDATE canvas_nodes SET updated_at = CURRENT_TIMESTAMP");

    if let Some(x) = payload.x {
        qb.push(", x = ").push_bind(x);
    }
    if let Some(y) = payload.y {
        qb.push(", y = ").push_bind(y);
    }
    if let Some(text) = payload.text {
        qb.push(", text = ").push_bind(text);
    }
    if let Some(color) = payload.color {
        qb.push(", color = ").push_bind(color);
    }
    if let Some(width) = payload.width {
        if width <= 0.0 {
            return Err(AppError::BadRequest("largura deve ser positiva".into()));
        }
        qb.push(", width = ").push_bind(width);
    }
    if let Some(height) = payload.height {
        if height <= 0.0 {
            return Err(AppError::BadRequest("altura deve ser positiva".into()));
        }
        qb.push(", height = ").push_bind(height);
    }
    if let Some(z) = payload.z {
        qb.push(", z = ").push_bind(z);
    }

    qb.push(" WHERE id = ").push_bind(id);
    qb.push(
        " RETURNING id, canvas_id, kind, task_id, text, color, image_url, width, height, z, x, y, \
         created_at, updated_at",
    );

    let node = qb
        .build_query_as::<CanvasNode>()
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    state.publish(ChangeEvent::new(
        Entity::CanvasNode,
        Action::Updated,
        None,
        node.id,
    ));

    Ok(Json(node))
}

/// Remove um nó (e, por cascata, as conexões ligadas a ele).
pub async fn delete_node(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    ensure_node_unlocked(&state, id).await?;

    let result = sqlx::query("DELETE FROM canvas_nodes WHERE id = $1")
        .bind(id)
        .execute(&state.pool)
        .await?;

    if result.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }

    state.publish(ChangeEvent::new(Entity::CanvasNode, Action::Deleted, None, id));

    Ok(StatusCode::NO_CONTENT)
}

/// Cria uma conexão entre dois nós do mesmo canvas (idempotente).
pub async fn create_edge(
    State(state): State<AppState>,
    Path(canvas_id): Path<Uuid>,
    Json(payload): Json<CreateCanvasEdge>,
) -> AppResult<(StatusCode, Json<CanvasEdge>)> {
    ensure_canvas(&state, canvas_id).await?;
    ensure_canvas_unlocked(&state, canvas_id).await?;

    if payload.from_node_id == payload.to_node_id {
        return Err(AppError::BadRequest("conexão exige dois nós distintos".into()));
    }
    ensure_node_in_canvas(&state, payload.from_node_id, canvas_id).await?;
    ensure_node_in_canvas(&state, payload.to_node_id, canvas_id).await?;

    let inserted = sqlx::query_as::<_, CanvasEdge>(
        "INSERT INTO canvas_edges (id, canvas_id, from_node_id, to_node_id, label) \
         VALUES ($1, $2, $3, $4, $5) \
         ON CONFLICT (canvas_id, from_node_id, to_node_id) DO NOTHING \
         RETURNING id, canvas_id, from_node_id, to_node_id, label, created_at, updated_at",
    )
    .bind(Uuid::new_v4())
    .bind(canvas_id)
    .bind(payload.from_node_id)
    .bind(payload.to_node_id)
    .bind(payload.label.unwrap_or_default())
    .fetch_optional(&state.pool)
    .await?;

    // Já existia: devolve a conexão atual (sem duplicar).
    let Some(edge) = inserted else {
        let edge = fetch_edge(&state, canvas_id, payload.from_node_id, payload.to_node_id).await?;
        return Ok((StatusCode::OK, Json(edge)));
    };

    state.publish(ChangeEvent::new(
        Entity::CanvasEdge,
        Action::Created,
        None,
        edge.id,
    ));

    Ok((StatusCode::CREATED, Json(edge)))
}

/// Atualiza o rótulo de uma conexão.
pub async fn update_edge(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateCanvasEdge>,
) -> AppResult<Json<CanvasEdge>> {
    let mut qb = QueryBuilder::<Sqlite>::new("UPDATE canvas_edges SET updated_at = CURRENT_TIMESTAMP");

    if let Some(label) = payload.label {
        qb.push(", label = ").push_bind(label);
    }

    qb.push(" WHERE id = ").push_bind(id);
    qb.push(" RETURNING id, canvas_id, from_node_id, to_node_id, label, created_at, updated_at");

    let edge = qb
        .build_query_as::<CanvasEdge>()
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    state.publish(ChangeEvent::new(
        Entity::CanvasEdge,
        Action::Updated,
        None,
        edge.id,
    ));

    Ok(Json(edge))
}

/// Remove uma conexão.
pub async fn delete_edge(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    ensure_edge_unlocked(&state, id).await?;

    let result = sqlx::query("DELETE FROM canvas_edges WHERE id = $1")
        .bind(id)
        .execute(&state.pool)
        .await?;

    if result.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }

    state.publish(ChangeEvent::new(Entity::CanvasEdge, Action::Deleted, None, id));

    Ok(StatusCode::NO_CONTENT)
}

/// Adiciona um traço livre (lápis) ao canvas.
pub async fn create_stroke(
    State(state): State<AppState>,
    Path(canvas_id): Path<Uuid>,
    Json(payload): Json<CreateCanvasStroke>,
) -> AppResult<(StatusCode, Json<CanvasStroke>)> {
    ensure_canvas(&state, canvas_id).await?;
    ensure_canvas_unlocked(&state, canvas_id).await?;

    if payload.points.len() < 4 || payload.points.len() % 2 != 0 {
        return Err(AppError::BadRequest(
            "`points` deve ter pelo menos dois pontos (x, y)".into(),
        ));
    }

    let width = payload.width.unwrap_or(2.0);
    if width <= 0.0 {
        return Err(AppError::BadRequest("`width` deve ser positivo".into()));
    }

    let stroke = sqlx::query_as::<_, CanvasStroke>(
        "INSERT INTO canvas_strokes (id, canvas_id, points, color, width) \
         VALUES ($1, $2, $3, $4, $5) \
         RETURNING id, canvas_id, points, color, width, created_at, updated_at",
    )
    .bind(Uuid::new_v4())
    .bind(canvas_id)
    .bind(sqlx::types::Json(payload.points))
    .bind(payload.color.unwrap_or_default())
    .bind(width)
    .fetch_one(&state.pool)
    .await?;

    state.publish(ChangeEvent::new(
        Entity::CanvasStroke,
        Action::Created,
        None,
        stroke.id,
    ));

    Ok((StatusCode::CREATED, Json(stroke)))
}

/// Remove um traço livre.
pub async fn delete_stroke(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    ensure_stroke_unlocked(&state, id).await?;

    let result = sqlx::query("DELETE FROM canvas_strokes WHERE id = $1")
        .bind(id)
        .execute(&state.pool)
        .await?;

    if result.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }

    state.publish(ChangeEvent::new(
        Entity::CanvasStroke,
        Action::Deleted,
        None,
        id,
    ));

    Ok(StatusCode::NO_CONTENT)
}

async fn fetch_canvas(state: &AppState, id: Uuid) -> AppResult<Canvas> {
    sqlx::query_as::<_, Canvas>(
        "SELECT id, name, profile, project_id, position, locked, created_at, updated_at FROM canvases WHERE id = $1",
    )
    .bind(id)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(AppError::NotFound)
}

async fn fetch_edge(
    state: &AppState,
    canvas_id: Uuid,
    from: Uuid,
    to: Uuid,
) -> AppResult<CanvasEdge> {
    sqlx::query_as::<_, CanvasEdge>(
        "SELECT id, canvas_id, from_node_id, to_node_id, label, created_at, updated_at \
         FROM canvas_edges \
         WHERE canvas_id = $1 AND from_node_id = $2 AND to_node_id = $3",
    )
    .bind(canvas_id)
    .bind(from)
    .bind(to)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(AppError::NotFound)
}

async fn ensure_canvas(state: &AppState, canvas_id: Uuid) -> AppResult<()> {
    let exists =
        sqlx::query_scalar::<_, bool>("SELECT EXISTS(SELECT 1 FROM canvases WHERE id = $1)")
            .bind(canvas_id)
            .fetch_one(&state.pool)
            .await?;

    if !exists {
        return Err(AppError::NotFound);
    }
    Ok(())
}

/// Recusa mudanças de layout num canvas travado (`canvases.locked`).
///
/// O cliente já desarma as ferramentas com o cadeado fechado; esta checagem
/// existe para que a trava valha de verdade — outra janela com a UI antiga, um
/// cliente da API ou uma corrida entre dois dispositivos não passam por cima.
async fn ensure_canvas_unlocked(state: &AppState, canvas_id: Uuid) -> AppResult<()> {
    let locked = sqlx::query_scalar::<_, bool>("SELECT locked FROM canvases WHERE id = $1")
        .bind(canvas_id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    if locked {
        return Err(AppError::Conflict("canvas travado".into()));
    }
    Ok(())
}

/// Canvas dono de uma linha que o cliente identifica só pelo id.
async fn canvas_of(state: &AppState, sql: &'static str, id: Uuid) -> AppResult<Uuid> {
    sqlx::query_scalar::<_, Uuid>(sql)
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)
}

async fn ensure_node_unlocked(state: &AppState, node_id: Uuid) -> AppResult<()> {
    let canvas_id = canvas_of(
        state,
        "SELECT canvas_id FROM canvas_nodes WHERE id = $1",
        node_id,
    )
    .await?;
    ensure_canvas_unlocked(state, canvas_id).await
}

async fn ensure_edge_unlocked(state: &AppState, edge_id: Uuid) -> AppResult<()> {
    let canvas_id = canvas_of(
        state,
        "SELECT canvas_id FROM canvas_edges WHERE id = $1",
        edge_id,
    )
    .await?;
    ensure_canvas_unlocked(state, canvas_id).await
}

async fn ensure_stroke_unlocked(state: &AppState, stroke_id: Uuid) -> AppResult<()> {
    let canvas_id = canvas_of(
        state,
        "SELECT canvas_id FROM canvas_strokes WHERE id = $1",
        stroke_id,
    )
    .await?;
    ensure_canvas_unlocked(state, canvas_id).await
}

async fn ensure_node_in_canvas(state: &AppState, node_id: Uuid, canvas_id: Uuid) -> AppResult<()> {
    let exists = sqlx::query_scalar::<_, bool>(
        "SELECT EXISTS(SELECT 1 FROM canvas_nodes WHERE id = $1 AND canvas_id = $2)",
    )
    .bind(node_id)
    .bind(canvas_id)
    .fetch_one(&state.pool)
    .await?;

    if !exists {
        return Err(AppError::BadRequest("nó não pertence ao canvas".into()));
    }
    Ok(())
}
