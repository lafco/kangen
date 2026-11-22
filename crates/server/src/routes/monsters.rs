use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::Json;
use kangen_shared::{
    cr_to_value, is_valid_monster_kind, is_valid_monster_size, proficiency_bonus_for_cr, xp_for_cr,
    Action, ChangeEvent, CreateMonster, DuplicateMonster, Entity, Monster, MonsterPatch,
    MonsterSummary, MonsterTranslation,
};
use serde::Deserialize;
use serde_json::{json, Value};
use sqlx::{Postgres, QueryBuilder};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// Colunas do card compacto: tudo menos os blocos de texto do stat block.
///
/// `actions`/`bonus_actions`/`translation` vêm junto porque o card mostra um
/// golpe resumido, mas não são serializados — o stat block inteiro continua
/// vindo só no `GET /monsters/{id}`.
const SUMMARY_COLUMNS: &str = "id, project_id, name, size, kind, type_tags, alignment, family, \
     source, cr, cr_value, xp, xp_lair, proficiency_bonus, ac, ac_note, hp_average, hp_formula, \
     initiative_bonus, speed, passive_perception, immunities, resistances, vulnerabilities, \
     condition_immunities, environment, legendary_uses, archived, color, portrait_url, position, \
     translated_at, updated_at, actions, bonus_actions, translation";

/// Filtro do bestiário.
#[derive(Debug, Default, Deserialize)]
pub struct MonsterFilter {
    /// Com a campanha, lista o bestiário global mais o homebrew dela; sem ela,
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
    /// Busca por nome (sem diferenciar maiúsculas) ou família.
    #[serde(default)]
    pub q: Option<String>,
    #[serde(default)]
    pub kind: Option<String>,
    #[serde(default)]
    pub size: Option<String>,
    /// Um ambiente só: `forest`, `underdark`, `planar, fire`…
    #[serde(default)]
    pub environment: Option<String>,
    #[serde(default)]
    pub family: Option<String>,
    /// `true` (ou `1`) só os que ainda estão em inglês.
    #[serde(default, deserialize_with = "flag_option")]
    pub untranslated: Option<bool>,
    /// Faixa de CR (`cr_max=0.5` = "até meio").
    #[serde(default)]
    pub cr_min: Option<f64>,
    #[serde(default)]
    pub cr_max: Option<f64>,
}

/// Lista o bestiário (global + homebrew da campanha, conforme o filtro).
pub async fn list_monsters(
    State(state): State<AppState>,
    Query(filter): Query<MonsterFilter>,
) -> AppResult<Json<Vec<MonsterSummary>>> {
    let mut qb =
        QueryBuilder::<Postgres>::new(format!("SELECT {SUMMARY_COLUMNS} FROM monsters WHERE TRUE"));

    match filter.project_id {
        Some(project_id) if filter.homebrew.unwrap_or(false) => {
            qb.push(" AND project_id = ").push_bind(project_id);
        }
        Some(project_id) => {
            // Global mais o que a campanha criou ou copiou.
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
        let like = format!("%{q}%");
        qb.push(" AND (lower(name) LIKE ")
            .push_bind(like.clone())
            .push(" OR lower(family) LIKE ")
            .push_bind(like)
            .push(")");
    }
    if let Some(kind) = filter.kind.filter(|kind| !kind.is_empty()) {
        if !is_valid_monster_kind(&kind) {
            return Err(AppError::BadRequest(format!("tipo desconhecido: {kind}")));
        }
        qb.push(" AND kind = ").push_bind(kind);
    }
    if let Some(size) = filter.size.filter(|size| !size.is_empty()) {
        if !is_valid_monster_size(&size) {
            return Err(AppError::BadRequest(format!(
                "tamanho desconhecido: {size}"
            )));
        }
        qb.push(" AND size = ").push_bind(size);
    }
    if let Some(environment) = filter.environment.filter(|value| !value.is_empty()) {
        qb.push(" AND environment @> ARRAY[")
            .push_bind(environment)
            .push("]::text[]");
    }
    if let Some(family) = filter.family.filter(|value| !value.is_empty()) {
        qb.push(" AND family = ").push_bind(family);
    }
    if filter.untranslated.unwrap_or(false) {
        qb.push(" AND translated_at IS NULL");
    }
    if let Some(cr_min) = filter.cr_min {
        qb.push(" AND cr_value >= ").push_bind(cr_min);
    }
    if let Some(cr_max) = filter.cr_max {
        qb.push(" AND cr_value <= ").push_bind(cr_max);
    }

    // Arquivados no fim; dentro do grupo, por CR e nome.
    qb.push(" ORDER BY archived, cr_value, lower(name)");

    let monsters = qb
        .build_query_as::<MonsterSummary>()
        .fetch_all(&state.pool)
        .await?;

    Ok(Json(
        monsters.into_iter().map(MonsterSummary::with_combat).collect(),
    ))
}

/// Um monstro com o stat block inteiro (traços, ações, covil, tradução).
pub async fn get_monster(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<Monster>> {
    let monster = sqlx::query_as::<_, Monster>("SELECT * FROM monsters WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    Ok(Json(monster.with_combat()))
}

/// Cria um monstro de casa (sem `project_id`, entra no bestiário global).
pub async fn create_monster(
    State(state): State<AppState>,
    Json(payload): Json<CreateMonster>,
) -> AppResult<(StatusCode, Json<Monster>)> {
    let name = payload.name.trim();
    if name.is_empty() {
        return Err(AppError::BadRequest("nome é obrigatório".into()));
    }

    let position = sqlx::query_scalar::<_, f64>(
        "SELECT COALESCE(MAX(position), 0) + 1 FROM monsters \
         WHERE project_id IS NOT DISTINCT FROM $1 AND NOT archived",
    )
    .bind(payload.project_id)
    .fetch_one(&state.pool)
    .await?;

    let created = sqlx::query_as::<_, Monster>(
        "INSERT INTO monsters (id, project_id, name, position) \
         VALUES ($1, $2, $3, $4) RETURNING *",
    )
    .bind(Uuid::new_v4())
    .bind(payload.project_id)
    .bind(name)
    .bind(position)
    .fetch_one(&state.pool)
    .await?;

    let monster = apply_patch(&state, created.id, payload.patch).await?;

    state.publish(ChangeEvent::new(
        Entity::Monster,
        Action::Created,
        monster.project_id,
        monster.id,
    ));

    Ok((StatusCode::CREATED, Json(monster)))
}

/// Atualiza parcialmente um monstro. Campos ausentes são mantidos.
pub async fn update_monster(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<MonsterPatch>,
) -> AppResult<Json<Monster>> {
    let monster = apply_patch(&state, id, payload).await?;

    state.publish(ChangeEvent::new(
        Entity::Monster,
        Action::Updated,
        monster.project_id,
        monster.id,
    ));

    Ok(Json(monster))
}

pub async fn delete_monster(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    let project_id = sqlx::query_scalar::<_, Option<Uuid>>(
        "DELETE FROM monsters WHERE id = $1 RETURNING project_id",
    )
    .bind(id)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(AppError::NotFound)?;

    state.publish(ChangeEvent::new(
        Entity::Monster,
        Action::Deleted,
        project_id,
        id,
    ));

    Ok(StatusCode::NO_CONTENT)
}

/// Copia um monstro do bestiário global para a campanha, para poder editá-lo
/// (ajustar PV, dar um nome próprio, mudar um ataque) sem alterar o original.
pub async fn duplicate_monster(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<DuplicateMonster>,
) -> AppResult<(StatusCode, Json<Monster>)> {
    crate::routes::ensure_project(&state.pool, payload.project_id).await?;

    let monster = sqlx::query_as::<_, Monster>(
        "INSERT INTO monsters ( \
            id, project_id, name, size, kind, type_tags, alignment, family, source, \
            source_page, cr, cr_value, xp, xp_lair, proficiency_bonus, ac, ac_note, hp_average, \
            hp_formula, initiative_bonus, speed, strength, dexterity, constitution, \
            intelligence, wisdom, charisma, saves, skills, passive_perception, resistances, \
            immunities, vulnerabilities, condition_immunities, senses, languages, gear, \
            environment, treasure, traits, actions, bonus_actions, reactions, \
            legendary_actions, legendary_uses, legendary_uses_lair, lair_actions, \
            regional_effects, translation, translated_at, notes, portrait_url, color, position \
         ) \
         SELECT gen_random_uuid(), $2, name, size, kind, type_tags, alignment, family, source, \
            source_page, cr, cr_value, xp, xp_lair, proficiency_bonus, ac, ac_note, hp_average, \
            hp_formula, initiative_bonus, speed, strength, dexterity, constitution, \
            intelligence, wisdom, charisma, saves, skills, passive_perception, resistances, \
            immunities, vulnerabilities, condition_immunities, senses, languages, gear, \
            environment, treasure, traits, actions, bonus_actions, reactions, \
            legendary_actions, legendary_uses, legendary_uses_lair, lair_actions, \
            regional_effects, translation, translated_at, notes, portrait_url, color, \
            (SELECT COALESCE(MAX(position), 0) + 1 FROM monsters \
             WHERE project_id = $2 AND NOT archived) \
         FROM monsters WHERE id = $1 \
         RETURNING *",
    )
    .bind(id)
    .bind(payload.project_id)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(AppError::NotFound)?;

    // A cópia leva as magias junto: o homebrew edita a própria lista sem
    // mexer na ficha do bestiário global.
    sqlx::query(
        "INSERT INTO monster_spells (id, monster_id, spell_id, usage, slots, position) \
         SELECT gen_random_uuid(), $2, spell_id, usage, slots, position \
         FROM monster_spells WHERE monster_id = $1 \
         ON CONFLICT (monster_id, spell_id, usage) DO NOTHING",
    )
    .bind(id)
    .bind(monster.id)
    .execute(&state.pool)
    .await?;

    state.publish(ChangeEvent::new(
        Entity::Monster,
        Action::Created,
        Some(payload.project_id),
        monster.id,
    ));

    Ok((StatusCode::CREATED, Json(monster.with_combat())))
}

/// Traduz o stat block para pt-BR e devolve o rascunho, sem salvar: o modal
/// mostra o resultado na revisão e o DM decide o que gravar com `PATCH`.
pub async fn translate_monster(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<MonsterTranslation>> {
    if !state.config.translate.enabled() {
        return Err(AppError::BadRequest(
            "tradução não configurada: defina TRANSLATE_API_KEY no .env do servidor".into(),
        ));
    }

    let monster = sqlx::query_as::<_, Monster>("SELECT * FROM monsters WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    let translation = crate::translate::translate_monster(&state.config.translate, &monster).await?;

    Ok(Json(translation))
}

/// Traduz só o nome do monstro e **grava** dentro da tradução.
///
/// A rota do stat block devolve rascunho porque o texto é longo e o DM revisa;
/// o nome é uma palavra, e a fusão no `jsonb` evita o script ter que reler a
/// tradução inteira para não apagar os blocos no `PATCH`.
pub async fn translate_monster_name(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<Value>> {
    if !state.config.translate.enabled() {
        return Err(AppError::BadRequest(
            "tradução não configurada: defina TRANSLATE_API_KEY no .env do servidor".into(),
        ));
    }

    let monster = sqlx::query_as::<_, Monster>("SELECT * FROM monsters WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    let name = crate::translate::translate_monster_name(&state.config.translate, &monster).await?;

    let translation = sqlx::query_scalar::<_, Value>(
        "UPDATE monsters \
         SET translation = translation || jsonb_build_object('name', $2::text), updated_at = now() \
         WHERE id = $1 RETURNING translation",
    )
    .bind(id)
    .bind(&name)
    .fetch_one(&state.pool)
    .await?;

    state.publish(ChangeEvent::new(
        Entity::Monster,
        Action::Updated,
        monster.project_id,
        id,
    ));

    Ok(Json(json!({ "name": name, "translation": translation })))
}

// ---------------------------------------------------------------------------
// Patch
// ---------------------------------------------------------------------------

/// Aceita `?homebrew=1` e `?homebrew=true` (o formulário/URL manda `1`).
fn flag_option<'de, D>(deserializer: D) -> Result<Option<bool>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    let raw = Option::<serde_json::Value>::deserialize(deserializer)?;
    Ok(match raw {
        None | Some(serde_json::Value::Null) => None,
        Some(serde_json::Value::Bool(value)) => Some(value),
        Some(serde_json::Value::Number(number)) => Some(number.as_i64().unwrap_or(0) != 0),
        Some(serde_json::Value::String(text)) => {
            let text = text.trim().to_lowercase();
            Some(matches!(text.as_str(), "1" | "true" | "yes" | "sim"))
        }
        Some(_) => None,
    })
}

/// Completa os derivados do CR quando o cliente manda só o texto: quem digita
/// "5" no formulário espera 1.800 XP e PB +3, não zero.
fn derive_from_cr(patch: &mut MonsterPatch) -> AppResult<()> {
    let Some(cr) = patch.cr.as_deref() else {
        return Ok(());
    };
    let cr = cr.trim();
    if cr.is_empty() {
        return Ok(());
    }
    let value =
        cr_to_value(cr).ok_or_else(|| AppError::BadRequest(format!("CR inválido: {cr}")))?;
    if !(-1.0..=30.0).contains(&value) {
        return Err(AppError::BadRequest("CR deve estar entre 0 e 30".into()));
    }
    if patch.cr_value.is_none() {
        patch.cr_value = Some(value);
    }
    if patch.xp.is_none() {
        if let Some(xp) = xp_for_cr(value) {
            patch.xp = Some(xp);
        }
    }
    if patch.proficiency_bonus.is_none() {
        patch.proficiency_bonus = Some(proficiency_bonus_for_cr(value));
    }
    Ok(())
}

/// Aplica um patch e devolve a linha atualizada. Sem nenhum campo, só relê.
async fn apply_patch(state: &AppState, id: Uuid, mut patch: MonsterPatch) -> AppResult<Monster> {
    derive_from_cr(&mut patch)?;

    let mut qb = QueryBuilder::<Postgres>::new("UPDATE monsters SET updated_at = now()");

    if let Some(size) = patch.size {
        let size = size.trim().to_uppercase();
        if !is_valid_monster_size(&size) {
            return Err(AppError::BadRequest(format!("tamanho inválido: {size}")));
        }
        qb.push(", size = ").push_bind(size);
    }
    if let Some(kind) = patch.kind {
        let kind = kind.trim().to_lowercase();
        if !is_valid_monster_kind(&kind) {
            return Err(AppError::BadRequest(format!("tipo inválido: {kind}")));
        }
        qb.push(", kind = ").push_bind(kind);
    }
    if let Some(tags) = patch.type_tags {
        qb.push(", type_tags = ").push_bind(clean_list(tags, true));
    }
    if let Some(alignment) = patch.alignment {
        qb.push(", alignment = ")
            .push_bind(clean_list(alignment, true));
    }
    if let Some(family) = patch.family {
        qb.push(", family = ").push_bind(family.trim().to_string());
    }
    if let Some(source) = patch.source {
        qb.push(", source = ").push_bind(source.trim().to_string());
    }
    if let Some(page) = patch.source_page {
        qb.push(", source_page = ").push_bind(page);
    }
    if let Some(cr) = patch.cr {
        qb.push(", cr = ").push_bind(cr.trim().to_string());
    }
    if let Some(cr_value) = patch.cr_value {
        validate_cr_value(cr_value)?;
        qb.push(", cr_value = ").push_bind(cr_value);
    }
    if let Some(xp) = patch.xp {
        qb.push(", xp = ").push_bind(non_negative(xp, "XP")?);
    }
    if let Some(xp_lair) = patch.xp_lair {
        let xp_lair = match xp_lair {
            Some(value) => Some(non_negative(value, "XP no covil")?),
            None => None,
        };
        qb.push(", xp_lair = ").push_bind(xp_lair);
    }
    if let Some(pb) = patch.proficiency_bonus {
        qb.push(", proficiency_bonus = ")
            .push_bind(non_negative(pb, "bônus de proficiência")?);
    }
    if let Some(ac) = patch.ac {
        qb.push(", ac = ").push_bind(non_negative(ac, "CA")?);
    }
    if let Some(note) = patch.ac_note {
        qb.push(", ac_note = ").push_bind(note.trim().to_string());
    }
    if let Some(hp) = patch.hp_average {
        qb.push(", hp_average = ")
            .push_bind(non_negative(hp, "PV")?);
    }
    if let Some(formula) = patch.hp_formula {
        qb.push(", hp_formula = ")
            .push_bind(formula.trim().to_string());
    }
    if let Some(initiative) = patch.initiative_bonus {
        qb.push(", initiative_bonus = ").push_bind(initiative);
    }
    if let Some(speed) = patch.speed {
        validate_speed(&speed)?;
        qb.push(", speed = ").push_bind(speed);
    }
    for (column, score) in [
        ("strength", patch.strength),
        ("dexterity", patch.dexterity),
        ("constitution", patch.constitution),
        ("intelligence", patch.intelligence),
        ("wisdom", patch.wisdom),
        ("charisma", patch.charisma),
    ] {
        if let Some(score) = score {
            if !(1..=30).contains(&score) {
                return Err(AppError::BadRequest(format!(
                    "{column} deve estar entre 1 e 30"
                )));
            }
            qb.push(format!(", {column} = ")).push_bind(score);
        }
    }
    if let Some(saves) = patch.saves {
        validate_bonus_map(&saves)?;
        qb.push(", saves = ").push_bind(saves);
    }
    if let Some(skills) = patch.skills {
        validate_bonus_map(&skills)?;
        qb.push(", skills = ").push_bind(skills);
    }
    if let Some(passive) = patch.passive_perception {
        qb.push(", passive_perception = ")
            .push_bind(non_negative(passive, "percepção passiva")?);
    }
    for (column, value) in [
        ("resistances", patch.resistances),
        ("immunities", patch.immunities),
        ("vulnerabilities", patch.vulnerabilities),
        ("condition_immunities", patch.condition_immunities),
    ] {
        if let Some(value) = value {
            validate_defenses(&value)?;
            qb.push(format!(", {column} = ")).push_bind(value);
        }
    }
    if let Some(senses) = patch.senses {
        validate_senses(&senses)?;
        qb.push(", senses = ").push_bind(senses);
    }
    for (column, value) in [
        ("languages", patch.languages),
        ("gear", patch.gear),
        ("environment", patch.environment),
        ("treasure", patch.treasure),
    ] {
        if let Some(value) = value {
            qb.push(format!(", {column} = "))
                .push_bind(clean_list(value, false));
        }
    }
    for (column, value) in [
        ("traits", patch.traits),
        ("actions", patch.actions),
        ("bonus_actions", patch.bonus_actions),
        ("reactions", patch.reactions),
        ("legendary_actions", patch.legendary_actions),
    ] {
        if let Some(value) = value {
            validate_blocks(&value)?;
            qb.push(format!(", {column} = ")).push_bind(value);
        }
    }
    if let Some(uses) = patch.legendary_uses {
        qb.push(", legendary_uses = ")
            .push_bind(validate_uses(uses)?);
    }
    if let Some(uses) = patch.legendary_uses_lair {
        qb.push(", legendary_uses_lair = ")
            .push_bind(validate_uses(uses)?);
    }
    if let Some(text) = patch.lair_actions {
        qb.push(", lair_actions = ").push_bind(text);
    }
    if let Some(text) = patch.regional_effects {
        qb.push(", regional_effects = ").push_bind(text);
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
    if let Some(url) = patch.portrait_url {
        qb.push(", portrait_url = ")
            .push_bind(url.trim().to_string());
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

    qb.build_query_as::<Monster>()
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)
        .map(Monster::with_combat)
}

// ---------------------------------------------------------------------------
// Validação
// ---------------------------------------------------------------------------

/// Lista de texto sem espaços nas pontas e sem entradas vazias; com
/// `lowercase`, os itens viram minúsculos (códigos de alinhamento e subtipos).
fn clean_list(values: Vec<String>, lowercase: bool) -> Vec<String> {
    values
        .into_iter()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .map(|value| {
            if lowercase {
                value.to_lowercase()
            } else {
                value
            }
        })
        .collect()
}

fn non_negative(value: i32, label: &str) -> AppResult<i32> {
    if value < 0 {
        return Err(AppError::BadRequest(format!(
            "{label} não pode ser negativo"
        )));
    }
    Ok(value)
}

/// CR vai de 0 a 30; o piso `-1` cobre o que fica abaixo de 0 no homebrew.
fn validate_cr_value(value: f64) -> AppResult<()> {
    if !value.is_finite() || !(-1.0..=30.0).contains(&value) {
        return Err(AppError::BadRequest("CR deve estar entre 0 e 30".into()));
    }
    Ok(())
}

/// Usos de ação lendária numa rodada (o livro usa 3; o covil sobe para 4).
fn validate_uses(value: i32) -> AppResult<i32> {
    if !(0..=9).contains(&value) {
        return Err(AppError::BadRequest(
            "usos de ação lendária vão de 0 a 9".into(),
        ));
    }
    Ok(value)
}

fn is_empty_object(value: &Value) -> bool {
    value
        .as_object()
        .map(|object| object.is_empty())
        .unwrap_or(true)
}

/// `{walk, fly, swim, climb, burrow, hover, note}` com pés em número.
fn validate_speed(value: &Value) -> AppResult<()> {
    let object = value
        .as_object()
        .ok_or_else(|| AppError::BadRequest("deslocamento deve ser um objeto".into()))?;
    for (key, value) in object {
        match key.as_str() {
            "hover" => {
                if !value.is_boolean() {
                    return Err(AppError::BadRequest("hover deve ser booleano".into()));
                }
            }
            "note" | "special" => {
                if !value.is_string() {
                    return Err(AppError::BadRequest(format!("{key} deve ser texto")));
                }
            }
            "walk" | "fly" | "swim" | "climb" | "burrow" => {
                if !value.as_f64().is_some_and(|feet| feet >= 0.0) {
                    return Err(AppError::BadRequest(format!(
                        "deslocamento de {key} deve ser um número de pés"
                    )));
                }
            }
            other => {
                return Err(AppError::BadRequest(format!(
                    "modo de deslocamento desconhecido: {other}"
                )))
            }
        }
    }
    Ok(())
}

/// `{ability|skill: bônus}` com bônus inteiro.
fn validate_bonus_map(value: &Value) -> AppResult<()> {
    let object = value
        .as_object()
        .ok_or_else(|| AppError::BadRequest("esperado um objeto de bônus".into()))?;
    for (key, bonus) in object {
        if bonus.as_i64().is_none() {
            return Err(AppError::BadRequest(format!(
                "bônus de {key} deve ser inteiro"
            )));
        }
    }
    Ok(())
}

/// `[{kind, note}]` — tipo de dano ou condição, com exceção opcional.
fn validate_defenses(value: &Value) -> AppResult<()> {
    let list = value
        .as_array()
        .ok_or_else(|| AppError::BadRequest("defesas devem ser uma lista".into()))?;
    for item in list {
        let object = item
            .as_object()
            .ok_or_else(|| AppError::BadRequest("cada defesa deve ser um objeto".into()))?;
        let kind = object.get("kind").and_then(Value::as_str);
        if kind.map(str::trim).unwrap_or("").is_empty() {
            return Err(AppError::BadRequest(
                "defesa sem tipo de dano/condição".into(),
            ));
        }
        if let Some(note) = object.get("note") {
            if !note.is_string() {
                return Err(AppError::BadRequest("nota de defesa deve ser texto".into()));
            }
        }
    }
    Ok(())
}

/// `[{type, range, note}]` — alcance em pés.
fn validate_senses(value: &Value) -> AppResult<()> {
    let list = value
        .as_array()
        .ok_or_else(|| AppError::BadRequest("sentidos devem ser uma lista".into()))?;
    for item in list {
        let object = item
            .as_object()
            .ok_or_else(|| AppError::BadRequest("cada sentido deve ser um objeto".into()))?;
        let kind = object.get("type").and_then(Value::as_str);
        if kind.map(str::trim).unwrap_or("").is_empty() {
            return Err(AppError::BadRequest("sentido sem tipo".into()));
        }
        match object.get("range") {
            Some(range) if range.as_f64().is_some_and(|feet| feet >= 0.0) => {}
            _ => return Err(AppError::BadRequest("sentido sem alcance em pés".into())),
        }
    }
    Ok(())
}

/// `[{name, body}]` com `body` em Markdown.
fn validate_blocks(value: &Value) -> AppResult<()> {
    let list = value
        .as_array()
        .ok_or_else(|| AppError::BadRequest("bloco deve ser uma lista".into()))?;
    for item in list {
        let object = item
            .as_object()
            .ok_or_else(|| AppError::BadRequest("cada bloco deve ser um objeto".into()))?;
        if object.get("name").and_then(Value::as_str).is_none() {
            return Err(AppError::BadRequest("bloco sem nome".into()));
        }
        if object.get("body").and_then(Value::as_str).is_none() {
            return Err(AppError::BadRequest("bloco sem texto".into()));
        }
    }
    Ok(())
}

/// Tradução: só os campos de texto do stat block, na mesma forma.
fn validate_translation(value: &Value) -> AppResult<()> {
    let object = value
        .as_object()
        .ok_or_else(|| AppError::BadRequest("tradução deve ser um objeto".into()))?;
    for (key, field) in object {
        match key.as_str() {
            "traits" | "actions" | "bonus_actions" | "reactions" | "legendary_actions" => {
                validate_blocks(field)?;
            }
            "lair_actions" | "regional_effects" => {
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
