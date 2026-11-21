use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::Json;
use kangen_shared::{
    is_valid_npc_attitude, is_valid_npc_status, Action, AddNpcSpell, ChangeEvent, Entity,
    NpcSheet, NpcSpell, UpdateNpcSheet, UpdateNpcSpell,
};
use serde::Deserialize;
use sqlx::{Postgres, QueryBuilder};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// Filtro da listagem de fichas de NPC.
#[derive(Debug, Default, Deserialize)]
pub struct NpcFilter {
    /// Campanha cujas fichas serão listadas (etiqueta do card). Sem ele, lista
    /// as fichas de todas as campanhas.
    #[serde(default)]
    pub project_id: Option<Uuid>,
}

/// Lista as fichas de NPC da Mesa (opcionalmente de uma campanha), na ordem
/// dos cards.
pub async fn list_sheets(
    State(state): State<AppState>,
    Query(filter): Query<NpcFilter>,
) -> AppResult<Json<Vec<NpcSheet>>> {
    let mut qb = QueryBuilder::<Postgres>::new(
        "SELECT n.*, m.name AS monster_name, m.cr AS monster_cr, \
                local.title AS place_title, faccao.title AS faction_title \
         FROM npc_sheets n \
         JOIN tasks t ON t.id = n.task_id \
         LEFT JOIN monsters m ON m.id = n.monster_id \
         LEFT JOIN tasks local ON local.id = n.place_id \
         LEFT JOIN tasks faccao ON faccao.id = n.faction_id \
         WHERE true",
    );
    if let Some(project_id) = filter.project_id {
        qb.push(" AND t.campaign_id = ").push_bind(project_id);
    }
    qb.push(" ORDER BY t.completed, t.position, t.created_at");

    let rows = qb
        .build_query_as::<NpcSheet>()
        .fetch_all(&state.pool)
        .await?;

    Ok(Json(rows))
}

/// Busca a ficha de um card. `404` enquanto o card não tem ficha.
pub async fn get_sheet(
    State(state): State<AppState>,
    Path(task_id): Path<Uuid>,
) -> AppResult<Json<NpcSheet>> {
    super::project_of_task(&state.pool, task_id).await?;
    Ok(Json(fetch_sheet(&state, task_id).await?))
}

/// Cria ou atualiza a ficha do card (uma por card).
///
/// A linha nasce no primeiro salvamento: abrir a ficha e sair sem digitar nada
/// não cria registro. Campos ausentes são mantidos.
pub async fn upsert_sheet(
    State(state): State<AppState>,
    Path(task_id): Path<Uuid>,
    Json(payload): Json<UpdateNpcSheet>,
) -> AppResult<Json<NpcSheet>> {
    let project_id = super::project_of_task(&state.pool, task_id).await?;

    let created = sqlx::query(
        "INSERT INTO npc_sheets (id, task_id) VALUES ($1, $2) \
         ON CONFLICT (task_id) DO NOTHING",
    )
    .bind(Uuid::new_v4())
    .bind(task_id)
    .execute(&state.pool)
    .await?
    .rows_affected()
        > 0;

    let mut qb = QueryBuilder::<Postgres>::new("UPDATE npc_sheets SET updated_at = now()");

    if let Some(value) = payload.alias {
        qb.push(", alias = ").push_bind(value.trim().to_string());
    }
    if let Some(value) = payload.portrait_url {
        qb.push(", portrait_url = ")
            .push_bind(value.trim().to_string());
    }
    if let Some(value) = payload.color {
        qb.push(", color = ").push_bind(value.trim().to_string());
    }
    if let Some(value) = payload.occupation {
        qb.push(", occupation = ")
            .push_bind(value.trim().to_string());
    }
    if let Some(value) = payload.faction_id {
        if let Some(card_id) = value {
            ensure_card_in_project(&state, project_id, card_id).await?;
        }
        qb.push(", faction_id = ").push_bind(value);
    }
    if let Some(value) = payload.place_id {
        if let Some(card_id) = value {
            ensure_card_in_project(&state, project_id, card_id).await?;
        }
        qb.push(", place_id = ").push_bind(value);
    }
    if let Some(value) = payload.attitude {
        let value = value.trim().to_lowercase();
        if !is_valid_npc_attitude(&value) {
            return Err(AppError::BadRequest("atitude de NPC inválida".into()));
        }
        qb.push(", attitude = ").push_bind(value);
    }
    if let Some(value) = payload.status {
        let value = value.trim().to_lowercase();
        if !is_valid_npc_status(&value) {
            return Err(AppError::BadRequest("situação de NPC inválida".into()));
        }
        qb.push(", status = ").push_bind(value);
    }
    if let Some(value) = payload.summary {
        qb.push(", summary = ").push_bind(value.trim().to_string());
    }
    if let Some(value) = payload.appearance {
        qb.push(", appearance = ")
            .push_bind(value.trim().to_string());
    }
    if let Some(value) = payload.personality {
        qb.push(", personality = ")
            .push_bind(value.trim().to_string());
    }
    if let Some(value) = payload.motivation {
        qb.push(", motivation = ")
            .push_bind(value.trim().to_string());
    }
    if let Some(value) = payload.history {
        qb.push(", history = ").push_bind(value.trim().to_string());
    }
    if let Some(value) = payload.hooks {
        qb.push(", hooks = ").push_bind(value.trim().to_string());
    }
    if let Some(monster_id) = payload.monster_id {
        if let Some(monster_id) = monster_id {
            ensure_exists(&state, "monsters", monster_id).await?;
        }
        qb.push(", monster_id = ").push_bind(monster_id);
    }
    if let Some(species_id) = payload.species_id {
        if let Some(species_id) = species_id {
            ensure_exists(&state, "dnd_species", species_id).await?;
        }
        qb.push(", species_id = ").push_bind(species_id);
    }
    if let Some(class_id) = payload.class_id {
        if let Some(class_id) = class_id {
            ensure_exists(&state, "dnd_classes", class_id).await?;
        }
        qb.push(", class_id = ").push_bind(class_id);
        // Sem classe não há nível: limpar uma limpa o outro junto.
        if class_id.is_none() {
            qb.push(", class_level = NULL");
        }
    }
    if let Some(class_level) = payload.class_level {
        if let Some(class_level) = class_level {
            if !(1..=20).contains(&class_level) {
                return Err(AppError::BadRequest(
                    "o nível na classe vai de 1 a 20".into(),
                ));
            }
        }
        qb.push(", class_level = ").push_bind(class_level);
    }

    qb.push(" WHERE task_id = ").push_bind(task_id);
    qb.build().execute(&state.pool).await?;

    let sheet = fetch_sheet(&state, task_id).await?;

    state.publish(ChangeEvent::new(
        Entity::NpcSheet,
        if created {
            Action::Created
        } else {
            Action::Updated
        },
        Some(project_id),
        task_id,
    ));

    Ok(Json(sheet))
}

/// `404` se o id não existe na tabela do catálogo.
async fn ensure_exists(state: &AppState, table: &str, id: Uuid) -> AppResult<()> {
    // A tabela é escolhida por quem chama, nunca pelo cliente.
    let query = format!("SELECT id FROM {table} WHERE id = $1");
    let exists: Option<Uuid> = sqlx::query_scalar(&query)
        .bind(id)
        .fetch_optional(&state.pool)
        .await?;
    if exists.is_none() {
        return Err(AppError::NotFound);
    }
    Ok(())
}

/// `404` se o card do vínculo não existe; `400` se é de outra campanha.
async fn ensure_card_in_project(
    state: &AppState,
    project_id: Uuid,
    task_id: Uuid,
) -> AppResult<()> {
    let found: Option<Uuid> = sqlx::query_scalar("SELECT project_id FROM tasks WHERE id = $1")
        .bind(task_id)
        .fetch_optional(&state.pool)
        .await?;
    match found {
        None => Err(AppError::NotFound),
        Some(owner) if owner != project_id => Err(AppError::BadRequest(
            "o card do vínculo é de outra campanha".into(),
        )),
        Some(_) => Ok(()),
    }
}

async fn fetch_sheet(state: &AppState, task_id: Uuid) -> AppResult<NpcSheet> {
    sqlx::query_as::<_, NpcSheet>(
        "SELECT n.*, m.name AS monster_name, m.cr AS monster_cr, \
                local.title AS place_title, faccao.title AS faction_title \
         FROM npc_sheets n \
         LEFT JOIN monsters m ON m.id = n.monster_id \
         LEFT JOIN tasks local ON local.id = n.place_id \
         LEFT JOIN tasks faccao ON faccao.id = n.faction_id \
         WHERE n.task_id = $1",
    )
        .bind(task_id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)
}

// ---------------------------------------------------------------------------
// Magias da ficha
// ---------------------------------------------------------------------------

/// Vínculo já resolvido com o que o chip precisa do catálogo.
const SPELL_COLUMNS: &str = "ns.id, ns.npc_sheet_id, ns.spell_id, ns.usage, ns.position, \
     s.name, s.level, s.school, s.concentration, s.ritual, \
     nullif(s.translation->>'name', '') AS translated_name";

const SPELL_FROM: &str = "FROM npc_sheet_spells ns JOIN spells s ON s.id = ns.spell_id";

/// Magias que o NPC conhece, na ordem da ficha.
pub async fn list_npc_spells(
    State(state): State<AppState>,
    Path(task_id): Path<Uuid>,
) -> AppResult<Json<Vec<NpcSpell>>> {
    let sheet = fetch_sheet(&state, task_id).await?;

    let query = format!(
        "SELECT {SPELL_COLUMNS} {SPELL_FROM} WHERE ns.npc_sheet_id = $1 \
         ORDER BY ns.position, s.level, lower(s.name)"
    );
    let rows = sqlx::query_as::<_, NpcSpell>(&query)
        .bind(sheet.id)
        .fetch_all(&state.pool)
        .await?;

    Ok(Json(rows))
}

/// Vincula uma magia do catálogo à ficha. A ficha nasce aqui se ainda não
/// existir — acrescentar uma magia já é o primeiro salvamento do NPC.
pub async fn add_npc_spell(
    State(state): State<AppState>,
    Path(task_id): Path<Uuid>,
    Json(payload): Json<AddNpcSpell>,
) -> AppResult<(StatusCode, Json<NpcSpell>)> {
    let project_id = super::project_of_task(&state.pool, task_id).await?;

    ensure_exists(&state, "spells", payload.spell_id).await?;

    let sheet_id: Uuid = sqlx::query_scalar(
        "INSERT INTO npc_sheets (id, task_id) VALUES ($1, $2) \
         ON CONFLICT (task_id) DO UPDATE SET updated_at = now() \
         RETURNING id",
    )
    .bind(Uuid::new_v4())
    .bind(task_id)
    .fetch_one(&state.pool)
    .await?;

    let usage = payload.usage.unwrap_or_else(|| "Prepared".to_string());
    let id: Uuid = sqlx::query_scalar(
        "INSERT INTO npc_sheet_spells (id, npc_sheet_id, spell_id, usage, position) \
         VALUES ($1, $2, $3, $4, \
             (SELECT COALESCE(MAX(position), 0) + 1 FROM npc_sheet_spells \
              WHERE npc_sheet_id = $2)) \
         ON CONFLICT (npc_sheet_id, spell_id, usage) DO UPDATE SET updated_at = now() \
         RETURNING id",
    )
    .bind(Uuid::new_v4())
    .bind(sheet_id)
    .bind(payload.spell_id)
    .bind(usage.trim().to_string())
    .fetch_one(&state.pool)
    .await?;

    let row = fetch_spell(&state, id).await?;
    state.publish(ChangeEvent::new(
        Entity::NpcSheet,
        Action::Updated,
        Some(project_id),
        task_id,
    ));
    Ok((StatusCode::CREATED, Json(row)))
}

/// Muda a frequência (ou a ordem) de uma magia da ficha.
pub async fn update_npc_spell(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateNpcSpell>,
) -> AppResult<Json<NpcSpell>> {
    let task_id = task_of_npc_spell(&state, id).await?;

    let mut qb =
        sqlx::QueryBuilder::<Postgres>::new("UPDATE npc_sheet_spells SET updated_at = now()");
    if let Some(usage) = payload.usage {
        let usage = usage.trim().to_string();
        if usage.is_empty() {
            return Err(AppError::BadRequest("frequência não pode ser vazia".into()));
        }
        qb.push(", usage = ").push_bind(usage);
    }
    if let Some(position) = payload.position {
        qb.push(", position = ").push_bind(position);
    }
    qb.push(" WHERE id = ").push_bind(id);
    qb.build().execute(&state.pool).await?;

    let project_id = super::project_of_task(&state.pool, task_id).await?;
    let row = fetch_spell(&state, id).await?;
    state.publish(ChangeEvent::new(
        Entity::NpcSheet,
        Action::Updated,
        Some(project_id),
        task_id,
    ));
    Ok(Json(row))
}

pub async fn delete_npc_spell(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    let task_id = task_of_npc_spell(&state, id).await?;
    sqlx::query("DELETE FROM npc_sheet_spells WHERE id = $1")
        .bind(id)
        .execute(&state.pool)
        .await?;

    let project_id = super::project_of_task(&state.pool, task_id).await?;
    state.publish(ChangeEvent::new(
        Entity::NpcSheet,
        Action::Updated,
        Some(project_id),
        task_id,
    ));
    Ok(StatusCode::NO_CONTENT)
}

/// Card dono do vínculo, para publicar o evento certo.
async fn task_of_npc_spell(state: &AppState, id: Uuid) -> AppResult<Uuid> {
    sqlx::query_scalar::<_, Uuid>(
        "SELECT n.task_id FROM npc_sheet_spells ns \
         JOIN npc_sheets n ON n.id = ns.npc_sheet_id \
         WHERE ns.id = $1",
    )
    .bind(id)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(AppError::NotFound)
}

async fn fetch_spell(state: &AppState, id: Uuid) -> AppResult<NpcSpell> {
    let query = format!("SELECT {SPELL_COLUMNS} {SPELL_FROM} WHERE ns.id = $1");
    sqlx::query_as::<_, NpcSpell>(&query)
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)
}
