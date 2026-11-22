use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::Json;
use kangen_shared::{
    is_valid_spell_level, is_valid_spell_school, Action, ChangeEvent, CreateSpell, DuplicateSpell,
    Entity, Spell, SpellPatch, SpellSummary, SpellTranslation,
};
use serde::Deserialize;
use serde_json::Value;
use sqlx::{Postgres, QueryBuilder};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// Colunas do card compacto: tudo menos o texto da magia (`body`,
/// `higher_level`, componentes e tradução), que é o grosso da ficha.
/// Colunas do card. `body` e `attack` vêm junto porque o card mostra um
/// resumo de combate (dados e tipo de dano), mas não são serializados: o texto
/// inteiro continua vindo só no `GET /spells/{id}`.
///
/// O nome traduzido sai da tradução (jsonb) já na lista: sem ele a busca e a
/// linha do card ficavam só com o nome do livro, em inglês.
const SUMMARY_COLUMNS: &str = "id, project_id, name, source, source_page, level, school, \
     casting_time, range, duration, concentration, ritual, damage_types, saving_throw, classes, \
     subclasses, color, position, archived, translated_at, updated_at, body, attack, \
     NULLIF(translation->>'name', '') AS translated_name";

/// Filtro do catálogo de magias.
#[derive(Debug, Default, Deserialize)]
pub struct SpellFilter {
    /// Com a campanha, lista o catálogo global mais o homebrew dela; sem ela,
    /// só o global.
    #[serde(default)]
    pub project_id: Option<Uuid>,
    /// Sem campanha, lista tudo: o global mais o homebrew de todas as campanhas
    /// (é o que a Mesa mostra no filtro "Todas as campanhas").
    #[serde(default)]
    pub all: bool,
    /// `true` (ou `1`) restringe ao homebrew da campanha, sem o global.
    #[serde(default, deserialize_with = "flag_option")]
    pub homebrew: Option<bool>,
    /// Busca por nome (sem diferenciar maiúsculas).
    #[serde(default)]
    pub q: Option<String>,
    /// Nível exato: 0 = truques.
    #[serde(default)]
    pub level: Option<i32>,
    /// Teto de nível (`level_max=1` = truques e 1º).
    #[serde(default)]
    pub level_max: Option<i32>,
    /// Código da escola (`V` = evocação).
    #[serde(default)]
    pub school: Option<String>,
    /// Só as magias de uma classe (`classes=wizard`).
    #[serde(default)]
    pub class: Option<String>,
    /// `true` (ou `1`) só as de ritual.
    #[serde(default, deserialize_with = "flag_option")]
    pub ritual: Option<bool>,
    /// `true` (ou `1`) só as de concentração.
    #[serde(default, deserialize_with = "flag_option")]
    pub concentration: Option<bool>,
    /// `true` (ou `1`) só as que ainda estão em inglês.
    #[serde(default, deserialize_with = "flag_option")]
    pub untranslated: Option<bool>,
}

/// Lista o catálogo (global + homebrew da campanha, conforme o filtro).
pub async fn list_spells(
    State(state): State<AppState>,
    Query(filter): Query<SpellFilter>,
) -> AppResult<Json<Vec<SpellSummary>>> {
    let mut qb =
        QueryBuilder::<Postgres>::new(format!("SELECT {SUMMARY_COLUMNS} FROM spells WHERE TRUE"));

    match filter.project_id {
        Some(project_id) if filter.homebrew.unwrap_or(false) => {
            qb.push(" AND project_id = ").push_bind(project_id);
        }
        Some(project_id) => {
            qb.push(" AND (project_id IS NULL OR project_id = ")
                .push_bind(project_id)
                .push(")");
        }
        None if filter.all => {}
        None => {
            qb.push(" AND project_id IS NULL");
        }
    }

    if let Some(q) = filter
        .q
        .map(|q| q.trim().to_lowercase())
        .filter(|q| !q.is_empty())
    {
        qb.push(" AND lower(name) LIKE ").push_bind(format!("%{q}%"));
    }
    if let Some(level) = filter.level {
        if !is_valid_spell_level(level) {
            return Err(AppError::BadRequest("nível deve ir de 0 a 9".into()));
        }
        qb.push(" AND level = ").push_bind(level);
    }
    if let Some(level) = filter.level_max {
        if !is_valid_spell_level(level) {
            return Err(AppError::BadRequest("nível deve ir de 0 a 9".into()));
        }
        qb.push(" AND level <= ").push_bind(level);
    }
    if let Some(school) = filter.school.filter(|school| !school.is_empty()) {
        if !is_valid_spell_school(&school) {
            return Err(AppError::BadRequest(format!("escola desconhecida: {school}")));
        }
        qb.push(" AND school = ").push_bind(school);
    }
    if let Some(class) = filter.class.filter(|class| !class.is_empty()) {
        qb.push(" AND classes @> ARRAY[")
            .push_bind(class)
            .push("]::text[]");
    }
    if filter.ritual.unwrap_or(false) {
        qb.push(" AND ritual");
    }
    if filter.concentration.unwrap_or(false) {
        qb.push(" AND concentration");
    }
    if filter.untranslated.unwrap_or(false) {
        qb.push(" AND translated_at IS NULL");
    }

    // Arquivadas no fim; dentro do grupo, por nível e nome.
    qb.push(" ORDER BY archived, level, lower(name)");

    let spells = qb
        .build_query_as::<SpellSummary>()
        .fetch_all(&state.pool)
        .await?;

    Ok(Json(
        spells.into_iter().map(SpellSummary::with_combat).collect(),
    ))
}

/// Uma magia com o texto inteiro.
pub async fn get_spell(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<Spell>> {
    let spell = sqlx::query_as::<_, Spell>("SELECT * FROM spells WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    Ok(Json(spell.with_combat()))
}

/// Cria uma magia de casa (sem `project_id`, entra no catálogo global).
pub async fn create_spell(
    State(state): State<AppState>,
    Json(payload): Json<CreateSpell>,
) -> AppResult<(StatusCode, Json<Spell>)> {
    let name = payload.name.trim();
    if name.is_empty() {
        return Err(AppError::BadRequest("nome é obrigatório".into()));
    }

    let position = sqlx::query_scalar::<_, f64>(
        "SELECT COALESCE(MAX(position), 0) + 1 FROM spells \
         WHERE project_id IS NOT DISTINCT FROM $1 AND NOT archived",
    )
    .bind(payload.project_id)
    .fetch_one(&state.pool)
    .await?;

    let created = sqlx::query_as::<_, Spell>(
        "INSERT INTO spells (id, project_id, name, position) \
         VALUES ($1, $2, $3, $4) RETURNING *",
    )
    .bind(Uuid::new_v4())
    .bind(payload.project_id)
    .bind(name)
    .bind(position)
    .fetch_one(&state.pool)
    .await?;

    let spell = apply_patch(&state, created.id, payload.patch).await?;

    state.publish(ChangeEvent::new(
        Entity::Spell,
        Action::Created,
        spell.project_id,
        spell.id,
    ));

    Ok((StatusCode::CREATED, Json(spell)))
}

/// Atualiza parcialmente uma magia. Campos ausentes são mantidos.
pub async fn update_spell(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<SpellPatch>,
) -> AppResult<Json<Spell>> {
    let spell = apply_patch(&state, id, payload).await?;

    state.publish(ChangeEvent::new(
        Entity::Spell,
        Action::Updated,
        spell.project_id,
        spell.id,
    ));

    Ok(Json(spell))
}

pub async fn delete_spell(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    let project_id =
        sqlx::query_scalar::<_, Option<Uuid>>("DELETE FROM spells WHERE id = $1 RETURNING project_id")
            .bind(id)
            .fetch_optional(&state.pool)
            .await?
            .ok_or(AppError::NotFound)?;

    state.publish(ChangeEvent::new(
        Entity::Spell,
        Action::Deleted,
        project_id,
        id,
    ));

    Ok(StatusCode::NO_CONTENT)
}

/// Copia uma magia do catálogo global para a campanha, para poder editá-la
/// (ajustar o texto ao homebrew) sem alterar o original.
pub async fn duplicate_spell(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<DuplicateSpell>,
) -> AppResult<(StatusCode, Json<Spell>)> {
    crate::routes::ensure_project(&state.pool, payload.project_id).await?;

    let spell = sqlx::query_as::<_, Spell>(
        "INSERT INTO spells ( \
            id, project_id, name, source, source_page, level, school, casting_time, range, \
            components, material, duration, concentration, ritual, attack, saving_throw, \
            damage_types, conditions, classes, subclasses, body, higher_level, translation, translated_at, \
            notes, color, position \
         ) \
         SELECT gen_random_uuid(), $2, name, source, source_page, level, school, casting_time, \
            range, components, material, duration, concentration, ritual, attack, saving_throw, \
            damage_types, conditions, classes, subclasses, body, higher_level, translation, translated_at, \
            notes, color, \
            (SELECT COALESCE(MAX(position), 0) + 1 FROM spells \
             WHERE project_id = $2 AND NOT archived) \
         FROM spells WHERE id = $1 \
         RETURNING *",
    )
    .bind(id)
    .bind(payload.project_id)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(AppError::NotFound)?;

    state.publish(ChangeEvent::new(
        Entity::Spell,
        Action::Created,
        Some(payload.project_id),
        spell.id,
    ));

    Ok((StatusCode::CREATED, Json(spell.with_combat())))
}

/// Traduz a magia para pt-BR e devolve o rascunho, sem salvar: o modal mostra
/// o resultado na revisão e o DM decide o que gravar com `PATCH`.
pub async fn translate_spell(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<SpellTranslation>> {
    if !state.config.translate.enabled() {
        return Err(AppError::BadRequest(
            "tradução não configurada: defina TRANSLATE_API_KEY no .env do servidor".into(),
        ));
    }

    let spell = sqlx::query_as::<_, Spell>("SELECT * FROM spells WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    let translation = crate::translate::translate_spell(&state.config.translate, &spell).await?;

    Ok(Json(translation))
}

// ---------------------------------------------------------------------------
// Patch
// ---------------------------------------------------------------------------

/// Aceita `?ritual=1` e `?ritual=true` (o formulário/URL manda `1`).
fn flag_option<'de, D>(deserializer: D) -> Result<Option<bool>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    let raw = Option::<Value>::deserialize(deserializer)?;
    Ok(match raw {
        None | Some(Value::Null) => None,
        Some(Value::Bool(value)) => Some(value),
        Some(Value::Number(number)) => Some(number.as_i64().unwrap_or(0) != 0),
        Some(Value::String(text)) => {
            let text = text.trim().to_lowercase();
            Some(matches!(text.as_str(), "1" | "true" | "yes" | "sim"))
        }
        Some(_) => None,
    })
}

/// Aplica um patch e devolve a linha atualizada. Sem nenhum campo, só relê.
async fn apply_patch(state: &AppState, id: Uuid, patch: SpellPatch) -> AppResult<Spell> {
    let mut qb = QueryBuilder::<Postgres>::new("UPDATE spells SET updated_at = now()");

    if let Some(source) = patch.source {
        qb.push(", source = ").push_bind(source.trim().to_string());
    }
    if let Some(page) = patch.source_page {
        qb.push(", source_page = ").push_bind(page);
    }
    if let Some(level) = patch.level {
        if !is_valid_spell_level(level) {
            return Err(AppError::BadRequest("nível deve ir de 0 a 9".into()));
        }
        qb.push(", level = ").push_bind(level);
    }
    if let Some(school) = patch.school {
        let school = school.trim().to_uppercase();
        if !is_valid_spell_school(&school) {
            return Err(AppError::BadRequest(format!("escola inválida: {school}")));
        }
        qb.push(", school = ").push_bind(school);
    }
    for (column, value) in [
        ("casting_time", patch.casting_time),
        ("range", patch.range),
        ("components", patch.components),
        ("material", patch.material),
        ("duration", patch.duration),
    ] {
        if let Some(value) = value {
            qb.push(format!(", {column} = "))
                .push_bind(value.trim().to_string());
        }
    }
    if let Some(concentration) = patch.concentration {
        qb.push(", concentration = ").push_bind(concentration);
    }
    if let Some(ritual) = patch.ritual {
        qb.push(", ritual = ").push_bind(ritual);
    }
    for (column, value) in [
        ("attack", patch.attack),
        ("saving_throw", patch.saving_throw),
        ("damage_types", patch.damage_types),
        ("conditions", patch.conditions),
        ("classes", patch.classes),
        ("subclasses", patch.subclasses),
    ] {
        if let Some(value) = value {
            qb.push(format!(", {column} = "))
                .push_bind(clean_list(value));
        }
    }
    if let Some(body) = patch.body {
        qb.push(", body = ").push_bind(body);
    }
    if let Some(text) = patch.higher_level {
        qb.push(", higher_level = ").push_bind(text);
    }
    if let Some(translation) = patch.translation {
        validate_translation(&translation)?;
        // Tradução vazia desfaz o "traduzido": volta a exibir o inglês.
        if is_empty_object(&translation) {
            qb.push(", translation = ").push_bind(translation);
            qb.push(", translated_at = NULL");
        } else {
            qb.push(", translation = ").push_bind(translation);
            qb.push(", translated_at = now()");
        }
    }
    if let Some(notes) = patch.notes {
        qb.push(", notes = ").push_bind(notes);
    }
    if let Some(color) = patch.color {
        qb.push(", color = ").push_bind(color.trim().to_string());
    }
    if let Some(position) = patch.position {
        qb.push(", position = ").push_bind(position);
    }
    if let Some(archived) = patch.archived {
        qb.push(", archived = ").push_bind(archived);
    }

    qb.push(" WHERE id = ").push_bind(id);
    qb.push(" RETURNING *");

    qb.build_query_as::<Spell>()
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)
        .map(Spell::with_combat)
}

// ---------------------------------------------------------------------------
// Validação
// ---------------------------------------------------------------------------

/// Lista de texto sem espaços nas pontas, sem entradas vazias e em minúsculas
/// (os códigos de atributo, dano e classe são comparados assim).
fn clean_list(values: Vec<String>) -> Vec<String> {
    values
        .into_iter()
        .map(|value| value.trim().to_lowercase())
        .filter(|value| !value.is_empty())
        .collect()
}

fn is_empty_object(value: &Value) -> bool {
    value
        .as_object()
        .map(|object| object.is_empty())
        .unwrap_or(true)
}

/// `{name, body, higher_level}` com texto em cada campo traduzido.
fn validate_translation(value: &Value) -> AppResult<()> {
    let object = value
        .as_object()
        .ok_or_else(|| AppError::BadRequest("tradução deve ser um objeto".into()))?;
    for (key, field) in object {
        match key.as_str() {
            "name" | "body" | "higher_level" => {
                if !field.is_string() {
                    return Err(AppError::BadRequest(format!(
                        "{key} traduzido deve ser texto"
                    )));
                }
            }
            other => {
                return Err(AppError::BadRequest(format!(
                    "campo de tradução desconhecido: {other}"
                )))
            }
        }
    }
    Ok(())
}
