use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::Json;
use kangen_shared::{
    is_valid_armor_training, is_valid_skill, is_valid_skill_proficiency, Action, ChangeEvent,
    Character, CreateCharacter, Entity, UpdateCharacter, ABILITIES,
};
use serde_json::{Map, Value};
use sqlx::{Postgres, QueryBuilder};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// Lista as fichas de todas as campanhas: ativas por posição, arquivadas no fim.
pub async fn list_characters(State(state): State<AppState>) -> AppResult<Json<Vec<Character>>> {
    let characters = sqlx::query_as::<_, Character>(
        "SELECT * FROM characters ORDER BY archived, position, created_at",
    )
    .fetch_all(&state.pool)
    .await?;

    Ok(Json(characters))
}

/// Cria uma ficha na campanha (`project_id`). Sem `position`, vai para o fim.
pub async fn create_character(
    State(state): State<AppState>,
    Json(payload): Json<CreateCharacter>,
) -> AppResult<(StatusCode, Json<Character>)> {
    let name = payload.name.trim();
    if name.is_empty() {
        return Err(AppError::BadRequest("nome é obrigatório".into()));
    }
    let level = payload.level.unwrap_or(1);
    validate_level(level)?;

    let position = sqlx::query_scalar::<_, f64>(
        "SELECT COALESCE(MAX(position), 0) + 1 FROM characters \
         WHERE project_id = $1 AND NOT archived",
    )
    .bind(payload.project_id)
    .fetch_one(&state.pool)
    .await?;

    let character = sqlx::query_as::<_, Character>(
        "INSERT INTO characters (id, project_id, name, class, level, position) \
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *",
    )
    .bind(Uuid::new_v4())
    .bind(payload.project_id)
    .bind(name)
    .bind(payload.class.unwrap_or_default().trim())
    .bind(level)
    .bind(position)
    .fetch_one(&state.pool)
    .await?;

    state.publish(ChangeEvent::new(
        Entity::Character,
        Action::Created,
        Some(character.project_id),
        character.id,
    ));

    Ok((StatusCode::CREATED, Json(character)))
}

/// Atualiza parcialmente uma ficha. Campos ausentes são mantidos.
pub async fn update_character(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateCharacter>,
) -> AppResult<Json<Character>> {
    let mut qb = QueryBuilder::<Postgres>::new("UPDATE characters SET updated_at = now()");

    if let Some(name) = payload.name {
        let name = name.trim().to_string();
        if name.is_empty() {
            return Err(AppError::BadRequest("nome é obrigatório".into()));
        }
        qb.push(", name = ").push_bind(name);
    }
    if let Some(class) = payload.class {
        qb.push(", class = ").push_bind(class.trim().to_string());
    }
    if let Some(level) = payload.level {
        validate_level(level)?;
        qb.push(", level = ").push_bind(level);
    }
    if let Some(value) = payload.subclass {
        qb.push(", subclass = ").push_bind(value.trim().to_string());
    }
    if let Some(value) = payload.species {
        qb.push(", species = ").push_bind(value.trim().to_string());
    }
    if let Some(value) = payload.background {
        qb.push(", background = ")
            .push_bind(value.trim().to_string());
    }
    if let Some(xp) = payload.xp {
        qb.push(", xp = ").push_bind(xp.max(0));
    }
    if let Some(value) = payload.size {
        qb.push(", size = ").push_bind(value.trim().to_string());
    }
    if let Some(value) = payload.speed {
        qb.push(", speed = ").push_bind(value.trim().to_string());
    }
    if let Some(ac) = payload.ac {
        qb.push(", ac = ").push_bind(ac);
    }
    if let Some(value) = payload.shield_bonus {
        qb.push(", shield_bonus = ").push_bind(value);
    }
    if let Some(value) = payload.hp_current {
        qb.push(", hp_current = ").push_bind(value);
    }
    if let Some(value) = payload.hp_max {
        qb.push(", hp_max = ").push_bind(value);
    }
    if let Some(value) = payload.hp_temp {
        qb.push(", hp_temp = ").push_bind(value);
    }
    if let Some(value) = payload.hit_dice_spent {
        qb.push(", hit_dice_spent = ").push_bind(value);
    }
    if let Some(value) = payload.hit_dice_max {
        qb.push(", hit_dice_max = ").push_bind(value);
    }
    if let Some(value) = payload.death_saves_successes {
        validate_death_saves(value)?;
        qb.push(", death_saves_successes = ").push_bind(value);
    }
    if let Some(value) = payload.death_saves_failures {
        validate_death_saves(value)?;
        qb.push(", death_saves_failures = ").push_bind(value);
    }
    if let Some(value) = payload.heroic_inspiration {
        qb.push(", heroic_inspiration = ").push_bind(value);
    }
    if let Some(value) = payload.proficiency_bonus {
        qb.push(", proficiency_bonus = ").push_bind(value);
    }
    if let Some(value) = payload.initiative_bonus {
        qb.push(", initiative_bonus = ").push_bind(value);
    }
    for (value, column) in [
        (payload.strength, "strength"),
        (payload.dexterity, "dexterity"),
        (payload.constitution, "constitution"),
        (payload.intelligence, "intelligence"),
        (payload.wisdom, "wisdom"),
        (payload.charisma, "charisma"),
    ] {
        if let Some(score) = value {
            qb.push(format!(", {column} = ")).push_bind(score);
        }
    }
    if let Some(value) = payload.saving_throws {
        validate_saving_throws(&value)?;
        qb.push(", saving_throws = ").push_bind(value);
    }
    if let Some(value) = payload.skills {
        validate_skills(&value)?;
        qb.push(", skills = ").push_bind(value);
    }
    if let Some(value) = payload.armor_training {
        validate_armor_training(&value)?;
        qb.push(", armor_training = ").push_bind(value);
    }
    if let Some(value) = payload.weapon_profs {
        qb.push(", weapon_profs = ")
            .push_bind(value.trim().to_string());
    }
    if let Some(value) = payload.tool_profs {
        qb.push(", tool_profs = ")
            .push_bind(value.trim().to_string());
    }
    if let Some(value) = payload.languages {
        qb.push(", languages = ")
            .push_bind(value.trim().to_string());
    }
    if let Some(value) = payload.appearance {
        qb.push(", appearance = ").push_bind(value);
    }
    if let Some(value) = payload.backstory {
        qb.push(", backstory = ").push_bind(value);
    }
    if let Some(value) = payload.alignment {
        qb.push(", alignment = ")
            .push_bind(value.trim().to_string());
    }
    if let Some(value) = payload.equipment {
        qb.push(", equipment = ").push_bind(value);
    }
    if let Some(value) = payload.notes {
        qb.push(", notes = ").push_bind(value);
    }
    if let Some(value) = payload.portrait_url {
        qb.push(", portrait_url = ")
            .push_bind(value.trim().to_string());
    }
    if let Some(value) = payload.color {
        qb.push(", color = ").push_bind(value.trim().to_string());
    }
    if let Some(value) = payload.position {
        qb.push(", position = ").push_bind(value);
    }
    if let Some(value) = payload.archived {
        qb.push(", archived = ").push_bind(value);
    }

    qb.push(" WHERE id = ").push_bind(id);
    qb.push(" RETURNING *");

    let character = qb
        .build_query_as::<Character>()
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    state.publish(ChangeEvent::new(
        Entity::Character,
        Action::Updated,
        Some(character.project_id),
        character.id,
    ));

    Ok(Json(character))
}

/// Remove uma ficha (e seus blocos, em cascata).
pub async fn delete_character(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    let project_id =
        sqlx::query_scalar::<_, Uuid>("DELETE FROM characters WHERE id = $1 RETURNING project_id")
            .bind(id)
            .fetch_optional(&state.pool)
            .await?
            .ok_or(AppError::NotFound)?;

    state.publish(ChangeEvent::new(
        Entity::Character,
        Action::Deleted,
        Some(project_id),
        id,
    ));

    Ok(StatusCode::NO_CONTENT)
}

fn validate_level(level: i32) -> AppResult<()> {
    if (1..=20).contains(&level) {
        Ok(())
    } else {
        Err(AppError::BadRequest("nível deve estar entre 1 e 20".into()))
    }
}

fn validate_death_saves(value: i32) -> AppResult<()> {
    if (0..=3).contains(&value) {
        Ok(())
    } else {
        Err(AppError::BadRequest("testes de morte vão de 0 a 3".into()))
    }
}

fn object_of(value: &Value) -> AppResult<&Map<String, Value>> {
    value
        .as_object()
        .ok_or_else(|| AppError::BadRequest("mapa deve ser um objeto JSON".into()))
}

/// `{ability: bool}` com chaves de atributo conhecidas.
fn validate_saving_throws(value: &Value) -> AppResult<()> {
    for (key, saved) in object_of(value)? {
        if !ABILITIES.contains(&key.as_str()) {
            return Err(AppError::BadRequest(format!(
                "atributo desconhecido: {key}"
            )));
        }
        if !saved.is_boolean() {
            return Err(AppError::BadRequest(format!(
                "resistência de {key} deve ser booleana"
            )));
        }
    }
    Ok(())
}

/// `{skill: "none"|"prof"|"expert"}` com chaves de perícia conhecidas.
fn validate_skills(value: &Value) -> AppResult<()> {
    for (key, degree) in object_of(value)? {
        if !is_valid_skill(key) {
            return Err(AppError::BadRequest(format!("perícia desconhecida: {key}")));
        }
        match degree.as_str() {
            Some(degree) if is_valid_skill_proficiency(degree) => {}
            _ => {
                return Err(AppError::BadRequest(format!(
                    "proficiência inválida em {key}"
                )))
            }
        }
    }
    Ok(())
}

/// `{light|medium|heavy|shield: bool}`.
fn validate_armor_training(value: &Value) -> AppResult<()> {
    for (key, trained) in object_of(value)? {
        if !is_valid_armor_training(key) {
            return Err(AppError::BadRequest(format!(
                "treinamento desconhecido: {key}"
            )));
        }
        if !trained.is_boolean() {
            return Err(AppError::BadRequest(format!(
                "treinamento de {key} deve ser booleano"
            )));
        }
    }
    Ok(())
}
