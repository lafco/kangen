use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::Json;
use kangen_shared::{
    is_valid_ability, is_valid_armor_training, is_valid_character_entry_kind, is_valid_coin,
    is_valid_skill, is_valid_skill_proficiency, Action, ChangeEvent, Character, CharacterEntry,
    CreateCharacter, CreateCharacterEntry, Entity, Spell, UpdateCharacter, UpdateCharacterEntry,
    ABILITIES, SPELL_LEVELS,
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

/// Cria uma ficha na Mesa. `campaign_id` é a etiqueta opcional de campanha.
/// Sem `position`, vai para o fim.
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
         WHERE campaign_id IS NOT DISTINCT FROM $1 AND NOT archived",
    )
    .bind(payload.campaign_id)
    .fetch_one(&state.pool)
    .await?;

    let character = sqlx::query_as::<_, Character>(
        "INSERT INTO characters (id, campaign_id, name, class, level, position) \
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *",
    )
    .bind(Uuid::new_v4())
    .bind(payload.campaign_id)
    .bind(name)
    .bind(payload.class.unwrap_or_default().trim())
    .bind(level)
    .bind(position)
    .fetch_one(&state.pool)
    .await?;

    state.publish(ChangeEvent::new(
        Entity::Character,
        Action::Created,
        character.campaign_id,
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
    if let Some(value) = payload.ability_increase {
        validate_ability_increase(&value)?;
        qb.push(", ability_increase = ").push_bind(value);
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
    if let Some(value) = payload.coins {
        validate_coins(&value)?;
        qb.push(", coins = ").push_bind(value);
    }
    if let Some(value) = payload.spellcasting_ability {
        validate_spellcasting_ability(&value)?;
        qb.push(", spellcasting_ability = ")
            .push_bind(value.trim().to_lowercase());
    }
    if let Some(value) = payload.spell_slots {
        validate_spell_slots(&value)?;
        qb.push(", spell_slots = ").push_bind(value);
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
        character.campaign_id,
        character.id,
    ));

    Ok(Json(character))
}

/// Remove uma ficha (e seus blocos, em cascata).
pub async fn delete_character(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    let campaign_id = sqlx::query_scalar::<_, Option<Uuid>>(
        "DELETE FROM characters WHERE id = $1 RETURNING campaign_id",
    )
    .bind(id)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(AppError::NotFound)?;

    state.publish(ChangeEvent::new(
        Entity::Character,
        Action::Deleted,
        campaign_id,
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

// ---------------------------------------------------------------------------
// Blocos repetíveis da ficha (características, armas, magias, ...)
// ---------------------------------------------------------------------------

/// Lista os blocos de uma ficha na ordem da ficha (tipo, depois posição).
pub async fn list_entries(
    State(state): State<AppState>,
    Path(character_id): Path<Uuid>,
) -> AppResult<Json<Vec<CharacterEntry>>> {
    ensure_character(&state, character_id).await?;

    let entries = sqlx::query_as::<_, CharacterEntry>(
        "SELECT * FROM character_entries WHERE character_id = $1 \
         ORDER BY kind, position, created_at",
    )
    .bind(character_id)
    .fetch_all(&state.pool)
    .await?;

    Ok(Json(
        entries.into_iter().map(CharacterEntry::with_combat).collect(),
    ))
}

/// Adiciona um bloco ao fim do grupo do seu tipo.
pub async fn create_entry(
    State(state): State<AppState>,
    Path(character_id): Path<Uuid>,
    Json(payload): Json<CreateCharacterEntry>,
) -> AppResult<(StatusCode, Json<CharacterEntry>)> {
    ensure_character(&state, character_id).await?;

    let kind = payload.kind.trim();
    if !is_valid_character_entry_kind(kind) {
        return Err(AppError::BadRequest(format!("tipo desconhecido: {kind}")));
    }

    // Magia vinda do catálogo: a linha nasce já preenchida com a ficha do
    // livro, para a tabela da ficha não repetir o texto à mão.
    let linked = match payload.spell_id {
        Some(spell_id) => Some(spell_for_entry(&state, spell_id).await?),
        None => None,
    };
    // Equipamento vindo do catálogo: copia o nome; a quantidade padrão é 1.
    let linked_item = match payload.item_id {
        Some(item_id) => Some(item_for_entry(&state, item_id).await?),
        None => None,
    };

    let name = if let Some(spell) = &linked {
        spell.name.clone()
    } else if let Some(item_name) = &linked_item {
        item_name.clone()
    } else {
        payload.name.trim().to_string()
    };
    if name.is_empty() {
        return Err(AppError::BadRequest("nome é obrigatório".into()));
    }
    let level = linked.as_ref().map(|spell| spell.level).or(payload.level);
    if let Some(level) = level {
        validate_spell_level(level)?;
    }
    let casting_time = linked.as_ref().map(|spell| spell.casting_time.clone());
    let range = linked.as_ref().map(|spell| spell.range.clone());
    let concentration = linked.as_ref().map(|spell| spell.concentration);
    let ritual = linked.as_ref().map(|spell| spell.ritual);
    let material = linked
        .as_ref()
        .map(|spell| !spell.material.trim().is_empty());
    let quantity = if linked_item.is_some() {
        payload.quantity.or(Some(1))
    } else {
        payload.quantity
    };

    let position = match payload.position {
        Some(position) => position,
        None => {
            sqlx::query_scalar::<_, i32>(
                "SELECT COALESCE(MAX(position), 0) + 1 FROM character_entries \
                 WHERE character_id = $1 AND kind = $2",
            )
            .bind(character_id)
            .bind(kind)
            .fetch_one(&state.pool)
            .await?
        }
    };

    let entry = sqlx::query_as::<_, CharacterEntry>(
        "INSERT INTO character_entries \
            (id, character_id, kind, name, spell_id, item_id, level, casting_time, range, \
             concentration, ritual, material, atk_bonus, damage, quantity, notes, position) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, COALESCE($10, false), \
                 COALESCE($11, false), COALESCE($12, false), $13, $14, $15, COALESCE($16, ''), \
                 $17) \
         RETURNING *",
    )
    .bind(Uuid::new_v4())
    .bind(character_id)
    .bind(kind)
    .bind(name)
    .bind(payload.spell_id)
    .bind(payload.item_id)
    .bind(level)
    .bind(normalize_opt(casting_time.or(payload.casting_time)))
    .bind(normalize_opt(range.or(payload.range)))
    .bind(concentration.or(payload.concentration))
    .bind(ritual.or(payload.ritual))
    .bind(material.or(payload.material))
    .bind(normalize_opt(payload.atk_bonus))
    .bind(normalize_opt(payload.damage))
    .bind(quantity)
    .bind(payload.notes)
    .bind(position)
    .fetch_one(&state.pool)
    .await?;

    publish_entry(&state, &entry, Action::Created).await;

    Ok((StatusCode::CREATED, Json(entry.with_combat())))
}

/// Atualiza parcialmente um bloco. Campos ausentes são mantidos.
pub async fn update_entry(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateCharacterEntry>,
) -> AppResult<Json<CharacterEntry>> {
    let mut qb = QueryBuilder::<Postgres>::new("UPDATE character_entries SET updated_at = now()");

    if let Some(kind) = payload.kind {
        let kind = kind.trim().to_string();
        if !is_valid_character_entry_kind(&kind) {
            return Err(AppError::BadRequest(format!("tipo desconhecido: {kind}")));
        }
        qb.push(", kind = ").push_bind(kind);
    }
    if let Some(spell_id) = payload.spell_id {
        match spell_id {
            Some(spell_id) => {
                let spell = spell_for_entry(&state, spell_id).await?;
                qb.push(", spell_id = ").push_bind(Some(spell_id));
                qb.push(", name = ").push_bind(spell.name.clone());
                qb.push(", level = ").push_bind(Some(spell.level));
                qb.push(", casting_time = ").push_bind(Some(spell.casting_time.clone()));
                qb.push(", range = ").push_bind(Some(spell.range.clone()));
                qb.push(", concentration = ").push_bind(spell.concentration);
                qb.push(", ritual = ").push_bind(spell.ritual);
                qb.push(", material = ")
                    .push_bind(!spell.material.trim().is_empty());
            }
            // Desvincular mantém o texto: a magia vira de casa.
            None => {
                qb.push(", spell_id = ").push_bind(None::<Uuid>);
            }
        }
    }
    if let Some(item_id) = payload.item_id {
        match item_id {
            Some(item_id) => {
                let name = item_for_entry(&state, item_id).await?;
                qb.push(", item_id = ").push_bind(Some(item_id));
                qb.push(", name = ").push_bind(name);
            }
            // Desvincular mantém o nome: o item vira de casa.
            None => {
                qb.push(", item_id = ").push_bind(None::<Uuid>);
            }
        }
    }
    if let Some(name) = payload.name {
        let name = name.trim().to_string();
        if name.is_empty() {
            return Err(AppError::BadRequest("nome é obrigatório".into()));
        }
        qb.push(", name = ").push_bind(name);
    }
    if let Some(level) = payload.level {
        if let Some(level) = level {
            validate_spell_level(level)?;
        }
        qb.push(", level = ").push_bind(level);
    }
    if let Some(value) = payload.casting_time {
        qb.push(", casting_time = ").push_bind(normalize_opt(value));
    }
    if let Some(value) = payload.range {
        qb.push(", range = ").push_bind(normalize_opt(value));
    }
    if let Some(value) = payload.concentration {
        qb.push(", concentration = ").push_bind(value);
    }
    if let Some(value) = payload.ritual {
        qb.push(", ritual = ").push_bind(value);
    }
    if let Some(value) = payload.material {
        qb.push(", material = ").push_bind(value);
    }
    if let Some(value) = payload.atk_bonus {
        qb.push(", atk_bonus = ").push_bind(normalize_opt(value));
    }
    if let Some(value) = payload.damage {
        qb.push(", damage = ").push_bind(normalize_opt(value));
    }
    if let Some(value) = payload.quantity {
        qb.push(", quantity = ").push_bind(value);
    }
    if let Some(value) = payload.notes {
        qb.push(", notes = ").push_bind(value);
    }
    if let Some(value) = payload.position {
        qb.push(", position = ").push_bind(value);
    }

    qb.push(" WHERE id = ").push_bind(id);
    qb.push(" RETURNING *");

    let entry = qb
        .build_query_as::<CharacterEntry>()
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    publish_entry(&state, &entry, Action::Updated).await;

    Ok(Json(entry.with_combat()))
}

pub async fn delete_entry(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    let character_id = sqlx::query_scalar::<_, Uuid>(
        "DELETE FROM character_entries WHERE id = $1 RETURNING character_id",
    )
    .bind(id)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(AppError::NotFound)?;

    let campaign_id = character_campaign(&state, character_id).await?;
    state.publish(ChangeEvent::new(
        Entity::CharacterEntry,
        Action::Deleted,
        campaign_id,
        id,
    ));

    Ok(StatusCode::NO_CONTENT)
}

/// Publica a mudança do bloco com a campanha da ficha, para a Mesa recarregar.
async fn publish_entry(state: &AppState, entry: &CharacterEntry, action: Action) {
    if let Ok(campaign_id) = character_campaign(state, entry.character_id).await {
        state.publish(ChangeEvent::new(
            Entity::CharacterEntry,
            action,
            campaign_id,
            entry.id,
        ));
    }
}

async fn character_campaign(state: &AppState, character_id: Uuid) -> AppResult<Option<Uuid>> {
    sqlx::query_scalar::<_, Option<Uuid>>("SELECT campaign_id FROM characters WHERE id = $1")
        .bind(character_id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)
}

async fn ensure_character(state: &AppState, character_id: Uuid) -> AppResult<()> {
    character_campaign(state, character_id).await.map(|_| ())
}

/// Texto opcional sem espaços nas pontas; vazio vira `NULL`.
fn normalize_opt(value: Option<String>) -> Option<String> {
    value
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
}

fn validate_spell_level(level: i32) -> AppResult<()> {
    if (0..=SPELL_LEVELS).contains(&level) {
        Ok(())
    } else {
        Err(AppError::BadRequest(
            "nível de magia vai de 0 (truque) a 9".into(),
        ))
    }
}

/// `{cp, sp, ep, gp, pp}` com inteiros não negativos.
fn validate_coins(value: &Value) -> AppResult<()> {
    for (key, amount) in object_of(value)? {
        if !is_valid_coin(key) {
            return Err(AppError::BadRequest(format!("moeda desconhecida: {key}")));
        }
        if !amount.as_i64().is_some_and(|amount| amount >= 0) {
            return Err(AppError::BadRequest(format!(
                "quantidade de {key} deve ser um inteiro não negativo"
            )));
        }
    }
    Ok(())
}

/// `{ability: amount}` do aumento de atributo do antecedente.
///
/// A alocação é livre na forma (`{con: 2, wis: 1}`), mas só entra atributo
/// conhecido, com inteiro positivo: zero ou negativo não é aumento.
fn validate_ability_increase(value: &Value) -> AppResult<()> {
    for (key, amount) in object_of(value)? {
        if !is_valid_ability(key) {
            return Err(AppError::BadRequest(format!(
                "atributo desconhecido no aumento: {key}"
            )));
        }
        if !amount.as_i64().is_some_and(|amount| amount > 0) {
            return Err(AppError::BadRequest(format!(
                "aumento de {key} deve ser um inteiro positivo"
            )));
        }
    }
    Ok(())
}

/// Vazio (não conjura) ou um dos seis atributos.
fn validate_spellcasting_ability(value: &str) -> AppResult<()> {
    let value = value.trim().to_lowercase();
    if value.is_empty() || is_valid_ability(&value) {
        Ok(())
    } else {
        Err(AppError::BadRequest(format!(
            "atributo de conjuração desconhecido: {value}"
        )))
    }
}

/// `{"1": {total, expended}, ...}` para os níveis 1 a 9.
fn validate_spell_slots(value: &Value) -> AppResult<()> {
    for (level, slot) in object_of(value)? {
        let Ok(level) = level.parse::<i32>() else {
            return Err(AppError::BadRequest(format!(
                "nível de espaço inválido: {level}"
            )));
        };
        validate_spell_level(level)?;
        if level == 0 {
            return Err(AppError::BadRequest(
                "truques não têm espaço de magia".into(),
            ));
        }
        let slot = slot
            .as_object()
            .ok_or_else(|| AppError::BadRequest(format!("espaço do nível {level} inválido")))?;
        if slot.is_empty() {
            continue;
        }
        for (field, value) in slot {
            if field != "total" && field != "expended" {
                return Err(AppError::BadRequest(format!(
                    "campo desconhecido no espaço do nível {level}: {field}"
                )));
            }
            if !value.as_i64().is_some_and(|value| value >= 0) {
                return Err(AppError::BadRequest(format!(
                    "{field} do nível {level} deve ser um inteiro não negativo"
                )));
            }
        }
    }
    Ok(())
}

/// Magia do catálogo usada para preencher a linha da ficha.
async fn spell_for_entry(state: &AppState, spell_id: Uuid) -> AppResult<Spell> {
    sqlx::query_as::<_, Spell>("SELECT * FROM spells WHERE id = $1")
        .bind(spell_id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or_else(|| AppError::BadRequest("magia não existe no catálogo".into()))
}

/// Nome do item do catálogo usado para preencher a linha da ficha.
///
/// O catálogo guarda o texto do livro em inglês e a tradução à parte; a ficha
/// usa o nome traduzido quando existir, como a aba Itens.
async fn item_for_entry(state: &AppState, item_id: Uuid) -> AppResult<String> {
    sqlx::query_scalar::<_, String>(
        "SELECT COALESCE(NULLIF(translation->>'name', ''), name) \
           FROM dnd_items WHERE id = $1",
    )
    .bind(item_id)
    .fetch_optional(&state.pool)
    .await?
    .ok_or_else(|| AppError::BadRequest("item não existe no catálogo".into()))
}
