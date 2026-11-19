use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::Json;
use chrono::NaiveDate;
use kangen_shared::{
    is_valid_journal_kind, Action, ChangeEvent, CreateJournalEntry, CreateJournalLink, Entity,
    JournalEntry, JournalLink, UpdateJournalEntry,
};
use serde::Deserialize;
use sqlx::{Postgres, QueryBuilder};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// Filtro por intervalo de datas e/ou por campanha (sessões).
#[derive(Debug, Default, Deserialize)]
pub struct JournalFilter {
    #[serde(default)]
    pub from: Option<NaiveDate>,
    #[serde(default)]
    pub to: Option<NaiveDate>,
    #[serde(default)]
    pub project_id: Option<Uuid>,
    /// `session` ou `note`: separa as sessões das notas de mundo.
    #[serde(default)]
    pub kind: Option<String>,
    /// Só as notas soltas: sem dia e sem campanha.
    #[serde(default)]
    pub undated: bool,
}

/// Lista anotações. Com `project_id`, lista as sessões/notas da campanha; sem
/// ele, lista as anotações diárias e as notas soltas (sessões nunca aparecem no
/// diário). `undated` restringe às notas soltas.
pub async fn list_entries(
    State(state): State<AppState>,
    Query(filter): Query<JournalFilter>,
) -> AppResult<Json<Vec<JournalEntry>>> {
    let mut qb = QueryBuilder::<Postgres>::new(
        "SELECT id, entry_date, project_id, title, kind, position, content, created_at, updated_at \
         FROM journal_entries WHERE 1 = 1",
    );
    match filter.project_id {
        Some(project_id) => {
            qb.push(" AND project_id = ").push_bind(project_id);
        }
        None => {
            qb.push(" AND project_id IS NULL");
        }
    }
    if let Some(kind) = filter.kind.as_deref() {
        if !is_valid_journal_kind(kind) {
            return Err(AppError::BadRequest("tipo de anotação inválido".into()));
        }
        qb.push(" AND kind = ").push_bind(kind.to_string());
    }
    if let Some(from) = filter.from {
        qb.push(" AND entry_date >= ").push_bind(from);
    }
    if let Some(to) = filter.to {
        qb.push(" AND entry_date <= ").push_bind(to);
    }
    if filter.undated {
        qb.push(" AND entry_date IS NULL");
    }
    qb.push(" ORDER BY entry_date NULLS LAST, position, created_at");

    let entries = qb
        .build_query_as::<JournalEntry>()
        .fetch_all(&state.pool)
        .await?;
    Ok(Json(entries))
}

/// Cria uma anotação diária, uma sessão de campanha ou uma nota.
///
/// Sessão (`project_id` sem `kind`) pode ter data e vive no fim da lista da
/// campanha; a nota de mundo (`kind = 'note'` com `project_id`) não tem data; a
/// nota solta (`kind = 'note'` sem campanha e sem data) vive numa lista própria;
/// a anotação diária exige `entry_date` e vai para o fim do dia.
pub async fn create_entry(
    State(state): State<AppState>,
    Json(payload): Json<CreateJournalEntry>,
) -> AppResult<(StatusCode, Json<JournalEntry>)> {
    let explicit_kind = payload.kind.as_deref();
    if let Some(kind) = explicit_kind {
        if !is_valid_journal_kind(kind) {
            return Err(AppError::BadRequest("tipo de anotação inválido".into()));
        }
    }

    // Sem campanha e sem data só passa a nota solta, que precisa ser explícita.
    if payload.project_id.is_none() && payload.entry_date.is_none() && explicit_kind != Some("note")
    {
        return Err(AppError::BadRequest(
            "anotação diária precisa de data".into(),
        ));
    }

    let kind = match explicit_kind {
        Some(kind) => kind.to_string(),
        None if payload.project_id.is_some() => "session".to_string(),
        None => "note".to_string(),
    };

    let position = match payload.position {
        Some(position) => position,
        None => match (payload.project_id, payload.entry_date) {
            (Some(project_id), _) => {
                sqlx::query_scalar::<_, f64>(
                    "SELECT COALESCE(MAX(position), 0) + 1 FROM journal_entries \
                     WHERE project_id = $1",
                )
                .bind(project_id)
                .fetch_one(&state.pool)
                .await?
            }
            (None, Some(entry_date)) => {
                sqlx::query_scalar::<_, f64>(
                    "SELECT COALESCE(MAX(position), 0) + 1 FROM journal_entries \
                     WHERE entry_date = $1 AND project_id IS NULL",
                )
                .bind(entry_date)
                .fetch_one(&state.pool)
                .await?
            }
            // Notas soltas: a ordem é a da lista sem data, sem campanha.
            (None, None) => {
                sqlx::query_scalar::<_, f64>(
                    "SELECT COALESCE(MAX(position), 0) + 1 FROM journal_entries \
                     WHERE entry_date IS NULL AND project_id IS NULL",
                )
                .fetch_one(&state.pool)
                .await?
            }
        },
    };

    let entry = sqlx::query_as::<_, JournalEntry>(
        "INSERT INTO journal_entries (id, entry_date, project_id, title, kind, position, content) \
         VALUES ($1, $2, $3, $4, $5, $6, $7) \
         RETURNING id, entry_date, project_id, title, kind, position, content, created_at, updated_at",
    )
    .bind(Uuid::new_v4())
    .bind(payload.entry_date)
    .bind(payload.project_id)
    .bind(payload.title.unwrap_or_default().trim())
    .bind(kind)
    .bind(position)
    .bind(payload.content.unwrap_or_default())
    .fetch_one(&state.pool)
    .await?;

    state.publish(ChangeEvent::new(
        Entity::Journal,
        Action::Created,
        entry.project_id,
        entry.id,
    ));

    Ok((StatusCode::CREATED, Json(entry)))
}

/// Atualiza o conteúdo/posição de uma anotação.
pub async fn update_entry(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateJournalEntry>,
) -> AppResult<Json<JournalEntry>> {
    let mut qb = QueryBuilder::<Postgres>::new("UPDATE journal_entries SET updated_at = now()");

    if let Some(title) = payload.title {
        qb.push(", title = ").push_bind(title.trim().to_string());
    }
    if let Some(content) = payload.content {
        qb.push(", content = ").push_bind(content);
    }
    if let Some(position) = payload.position {
        qb.push(", position = ").push_bind(position);
    }
    if let Some(entry_date) = payload.entry_date {
        qb.push(", entry_date = ").push_bind(entry_date);
    }
    if let Some(kind) = payload.kind {
        if !is_valid_journal_kind(&kind) {
            return Err(AppError::BadRequest("tipo de anotação inválido".into()));
        }
        qb.push(", kind = ").push_bind(kind);
    }

    qb.push(" WHERE id = ").push_bind(id);
    qb.push(
        " RETURNING id, entry_date, project_id, title, kind, position, content, created_at, updated_at",
    );

    let entry = qb
        .build_query_as::<JournalEntry>()
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    state.publish(ChangeEvent::new(
        Entity::Journal,
        Action::Updated,
        entry.project_id,
        entry.id,
    ));

    Ok(Json(entry))
}

/// Remove uma anotação.
pub async fn delete_entry(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    let result = sqlx::query("DELETE FROM journal_entries WHERE id = $1")
        .bind(id)
        .execute(&state.pool)
        .await?;

    if result.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }

    state.publish(ChangeEvent::new(Entity::Journal, Action::Deleted, None, id));

    Ok(StatusCode::NO_CONTENT)
}

// ---------------------------------------------------------------------------
// Vínculos da nota (cards e fichas)
// ---------------------------------------------------------------------------

/// Filtro dos vínculos por campanha (todas as sessões dela de uma vez).
#[derive(Debug, Default, Deserialize)]
pub struct LinkFilter {
    #[serde(default)]
    pub project_id: Option<Uuid>,
}

/// Lista os vínculos de uma campanha, com o título do card e o nome da ficha.
pub async fn list_links(
    State(state): State<AppState>,
    Query(filter): Query<LinkFilter>,
) -> AppResult<Json<Vec<JournalLink>>> {
    let project_id = filter
        .project_id
        .ok_or_else(|| AppError::BadRequest("informe `project_id`".into()))?;

    let links = sqlx::query_as::<_, JournalLink>(
        "SELECT l.id, l.entry_id, l.task_id, t.title AS task_title, \
                l.character_id, c.name AS character_name, l.created_at \
         FROM journal_links l \
         JOIN journal_entries e ON e.id = l.entry_id \
         LEFT JOIN tasks t ON t.id = l.task_id \
         LEFT JOIN characters c ON c.id = l.character_id \
         WHERE e.project_id = $1 \
         ORDER BY l.created_at",
    )
    .bind(project_id)
    .fetch_all(&state.pool)
    .await?;

    Ok(Json(links))
}

/// Vincula uma nota a um card ou a uma ficha da mesma campanha.
pub async fn create_link(
    State(state): State<AppState>,
    Path(entry_id): Path<Uuid>,
    Json(payload): Json<CreateJournalLink>,
) -> AppResult<(StatusCode, Json<JournalLink>)> {
    let project_id = sqlx::query_scalar::<_, Option<Uuid>>(
        "SELECT project_id FROM journal_entries WHERE id = $1",
    )
    .bind(entry_id)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(AppError::NotFound)?
    .ok_or_else(|| AppError::BadRequest("só sessões de campanha aceitam vínculos".into()))?;

    match (payload.task_id, payload.character_id) {
        (Some(task_id), None) => {
            ensure_same_project(&state, "SELECT project_id FROM tasks", task_id, project_id)
                .await?;
        }
        (None, Some(character_id)) => {
            ensure_same_project(
                &state,
                "SELECT project_id FROM characters",
                character_id,
                project_id,
            )
            .await?;
        }
        _ => {
            return Err(AppError::BadRequest(
                "informe `task_id` ou `character_id`, não os dois".into(),
            ))
        }
    }

    let link = sqlx::query_as::<_, JournalLink>(
        "WITH novo AS ( \
            INSERT INTO journal_links (id, entry_id, task_id, character_id) \
            VALUES ($1, $2, $3, $4) RETURNING * \
         ) \
         SELECT n.id, n.entry_id, n.task_id, t.title AS task_title, \
                n.character_id, c.name AS character_name, n.created_at \
         FROM novo n \
         LEFT JOIN tasks t ON t.id = n.task_id \
         LEFT JOIN characters c ON c.id = n.character_id",
    )
    .bind(Uuid::new_v4())
    .bind(entry_id)
    .bind(payload.task_id)
    .bind(payload.character_id)
    .fetch_one(&state.pool)
    .await?;

    state.publish(ChangeEvent::new(
        Entity::Journal,
        Action::Updated,
        Some(project_id),
        entry_id,
    ));

    Ok((StatusCode::CREATED, Json(link)))
}

/// Remove um vínculo.
pub async fn delete_link(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    let entry_id =
        sqlx::query_scalar::<_, Uuid>("DELETE FROM journal_links WHERE id = $1 RETURNING entry_id")
            .bind(id)
            .fetch_optional(&state.pool)
            .await?
            .ok_or(AppError::NotFound)?;

    let project_id = sqlx::query_scalar::<_, Option<Uuid>>(
        "SELECT project_id FROM journal_entries WHERE id = $1",
    )
    .bind(entry_id)
    .fetch_optional(&state.pool)
    .await?
    .flatten();

    state.publish(ChangeEvent::new(
        Entity::Journal,
        Action::Updated,
        project_id,
        entry_id,
    ));

    Ok(StatusCode::NO_CONTENT)
}

/// Garante que o alvo do vínculo pertence à mesma campanha da nota.
async fn ensure_same_project(
    state: &AppState,
    source: &str,
    id: Uuid,
    project_id: Uuid,
) -> AppResult<()> {
    let own = sqlx::query_scalar::<_, Uuid>(&format!("{source} WHERE id = $1"))
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;
    if own != project_id {
        return Err(AppError::BadRequest(
            "o vínculo precisa ser da mesma campanha da sessão".into(),
        ));
    }
    Ok(())
}
