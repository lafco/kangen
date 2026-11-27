use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::Json;
use chrono::NaiveDate;
use kangen_shared::{
    is_valid_journal_kind, Action, ChangeEvent, CreateJournalEntry, CreateJournalLink, Entity,
    JournalEntry, JournalLink, UpdateJournalEntry,
};
use serde::Deserialize;
use sqlx::{Sqlite, QueryBuilder};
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
    /// Ignora a campanha: lista as sessões/notas de todas as campanhas (a Mesa
    /// usa para carregar as sessões de uma vez e filtrar no cliente).
    #[serde(default)]
    pub all: bool,
}

/// Lista anotações. Com `project_id`, lista as sessões/notas da campanha; sem
/// ele e sem `all`, lista as anotações diárias e as notas soltas (sessões nunca
/// aparecem no diário). `undated` restringe às notas soltas.
pub async fn list_entries(
    State(state): State<AppState>,
    Query(filter): Query<JournalFilter>,
) -> AppResult<Json<Vec<JournalEntry>>> {
    let mut qb = QueryBuilder::<Sqlite>::new(
        "SELECT id, entry_date, project_id, title, kind, archived, position, content, bookmarks, \
                created_at, updated_at \
         FROM journal_entries WHERE 1 = 1",
    );
    match (filter.project_id, filter.all) {
        (Some(project_id), _) => {
            qb.push(" AND project_id = ").push_bind(project_id);
        }
        (None, true) => {}
        (None, false) => {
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

    // Sem campanha e sem data só passa a nota solta ou a sessão, que existem
    // fora de campanha.
    if payload.project_id.is_none()
        && payload.entry_date.is_none()
        && !matches!(explicit_kind, Some("note") | Some("session"))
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
                    "SELECT CAST(COALESCE(MAX(position), 0) AS REAL) + 1 FROM journal_entries \
                     WHERE project_id = $1",
                )
                .bind(project_id)
                .fetch_one(&state.pool)
                .await?
            }
            (None, Some(entry_date)) => {
                sqlx::query_scalar::<_, f64>(
                    "SELECT CAST(COALESCE(MAX(position), 0) AS REAL) + 1 FROM journal_entries \
                     WHERE entry_date = $1 AND project_id IS NULL",
                )
                .bind(entry_date)
                .fetch_one(&state.pool)
                .await?
            }
            // Notas soltas: a ordem é a da lista sem data, sem campanha.
            (None, None) => {
                sqlx::query_scalar::<_, f64>(
                    "SELECT CAST(COALESCE(MAX(position), 0) AS REAL) + 1 FROM journal_entries \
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
         RETURNING id, entry_date, project_id, title, kind, archived, position, content, bookmarks, \
                   created_at, updated_at",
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
    let mut qb = QueryBuilder::<Sqlite>::new("UPDATE journal_entries SET updated_at = CURRENT_TIMESTAMP");

    if let Some(title) = payload.title {
        qb.push(", title = ").push_bind(title.trim().to_string());
    }
    if let Some(content) = payload.content {
        qb.push(", content = ").push_bind(content);
    }
    if let Some(position) = payload.position {
        qb.push(", position = ").push_bind(position);
    }
    if let Some(archived) = payload.archived {
        qb.push(", archived = ").push_bind(archived);
    }
    if let Some(project_id) = payload.project_id {
        qb.push(", project_id = ").push_bind(project_id);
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
    if let Some(bookmarks) = payload.bookmarks {
        qb.push(", bookmarks = ").push_bind(bookmarks);
    }

    qb.push(" WHERE id = ").push_bind(id);
    qb.push(
        " RETURNING id, entry_date, project_id, title, kind, archived, position, content, bookmarks, \
           created_at, updated_at",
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

/// Lista os vínculos de uma campanha (todas as sessões dela de uma vez), com o
/// título do card e o nome do alvo. Sem `project_id`, lista todos — o que
/// inclui os vínculos das notas soltas, que não têm campanha.
pub async fn list_links(
    State(state): State<AppState>,
    Query(filter): Query<LinkFilter>,
) -> AppResult<Json<Vec<JournalLink>>> {
    let mut qb = QueryBuilder::<Sqlite>::new(
        "SELECT l.id, l.entry_id, l.task_id, t.title AS task_title, \
                t.project_id AS task_project_id, \
                l.character_id, c.name AS character_name, \
                l.monster_id, m.name AS monster_name, \
                l.spell_id, s.name AS spell_name, \
                l.item_id, i.name AS item_name, \
                l.class_id, cl.name AS class_name, \
                l.species_id, sp.name AS species_name, \
                l.background_id, b.name AS background_name, \
                l.feat_id, f.name AS feat_name, l.created_at \
         FROM journal_links l \
         JOIN journal_entries e ON e.id = l.entry_id \
         LEFT JOIN tasks t ON t.id = l.task_id \
         LEFT JOIN characters c ON c.id = l.character_id \
         LEFT JOIN monsters m ON m.id = l.monster_id \
         LEFT JOIN spells s ON s.id = l.spell_id \
         LEFT JOIN dnd_items i ON i.id = l.item_id \
         LEFT JOIN dnd_classes cl ON cl.id = l.class_id \
         LEFT JOIN dnd_species sp ON sp.id = l.species_id \
         LEFT JOIN dnd_backgrounds b ON b.id = l.background_id \
         LEFT JOIN dnd_feats f ON f.id = l.feat_id \
         WHERE true",
    );
    if let Some(project_id) = filter.project_id {
        qb.push(" AND e.project_id = ").push_bind(project_id);
    }
    qb.push(" ORDER BY l.created_at");

    let links = qb
        .build_query_as::<JournalLink>()
        .fetch_all(&state.pool)
        .await?;

    Ok(Json(links))
}

/// Vincula uma nota a um card, uma ficha ou um alvo do catálogo (monstro,
/// magia, item, classe, espécie, antecedente ou talento). A sessão e o alvo não
/// precisam ser da mesma campanha: a Mesa é um acervo só, com a campanha como
/// etiqueta.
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
    .ok_or(AppError::NotFound)?;

    // Um alvo por vínculo: a primeira coluna preenchida escolhe a tabela, e uma
    // segunda preenchida é erro do cliente (o banco também recusa).
    let mut chosen: Option<(&str, Uuid)> = None;
    for (id, table) in [
        (payload.task_id, "tasks"),
        (payload.character_id, "characters"),
        (payload.monster_id, "monsters"),
        (payload.spell_id, "spells"),
        (payload.item_id, "dnd_items"),
        (payload.class_id, "dnd_classes"),
        (payload.species_id, "dnd_species"),
        (payload.background_id, "dnd_backgrounds"),
        (payload.feat_id, "dnd_feats"),
    ] {
        let Some(id) = id else { continue };
        if chosen.is_some() {
            return Err(AppError::BadRequest("informe apenas um alvo".into()));
        }
        chosen = Some((table, id));
    }
    let Some((table, target_id)) = chosen else {
        return Err(AppError::BadRequest(
            "informe um alvo: `task_id`, `character_id`, `monster_id`, `spell_id`, \
             `item_id`, `class_id`, `species_id`, `background_id` ou `feat_id`"
                .into(),
        ));
    };
    ensure_target_exists(&state, table, target_id).await?;

    let link = sqlx::query_as::<_, JournalLink>(
        "WITH novo AS ( \
            INSERT INTO journal_links \
                (id, entry_id, task_id, character_id, monster_id, spell_id, item_id, \
                 class_id, species_id, background_id, feat_id) \
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING * \
         ) \
         SELECT n.id, n.entry_id, n.task_id, t.title AS task_title, \
                t.project_id AS task_project_id, \
                n.character_id, c.name AS character_name, \
                n.monster_id, m.name AS monster_name, \
                n.spell_id, s.name AS spell_name, \
                n.item_id, i.name AS item_name, \
                n.class_id, cl.name AS class_name, \
                n.species_id, sp.name AS species_name, \
                n.background_id, b.name AS background_name, \
                n.feat_id, f.name AS feat_name, n.created_at \
         FROM novo n \
         LEFT JOIN tasks t ON t.id = n.task_id \
         LEFT JOIN characters c ON c.id = n.character_id \
         LEFT JOIN monsters m ON m.id = n.monster_id \
         LEFT JOIN spells s ON s.id = n.spell_id \
         LEFT JOIN dnd_items i ON i.id = n.item_id \
         LEFT JOIN dnd_classes cl ON cl.id = n.class_id \
         LEFT JOIN dnd_species sp ON sp.id = n.species_id \
         LEFT JOIN dnd_backgrounds b ON b.id = n.background_id \
         LEFT JOIN dnd_feats f ON f.id = n.feat_id",
    )
    .bind(Uuid::new_v4())
    .bind(entry_id)
    .bind(payload.task_id)
    .bind(payload.character_id)
    .bind(payload.monster_id)
    .bind(payload.spell_id)
    .bind(payload.item_id)
    .bind(payload.class_id)
    .bind(payload.species_id)
    .bind(payload.background_id)
    .bind(payload.feat_id)
    .fetch_one(&state.pool)
    .await?;

    state.publish(ChangeEvent::new(
        Entity::Journal,
        Action::Updated,
        project_id,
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

/// Garante que o alvo do vínculo existe (a campanha é só etiqueta).
async fn ensure_target_exists(state: &AppState, table: &str, id: Uuid) -> AppResult<()> {
    let exists = sqlx::query_scalar::<_, bool>(&format!(
        "SELECT EXISTS(SELECT 1 FROM {table} WHERE id = $1)"
    ))
    .bind(id)
    .fetch_one(&state.pool)
    .await?;
    if !exists {
        return Err(AppError::NotFound);
    }
    Ok(())
}
