use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::Json;
use kangen_shared::{
    is_valid_condition, Action, ApplyDamage, ChangeEvent, Character, Combat, Combatant,
    CreateCombat, CreateCombatant, Entity, GiveLootToCharacter, InitiativeRoll, LootTransfer,
    RollInitiative, UpdateCombat, UpdateCombatant,
};
use serde::Deserialize;
use sqlx::{Postgres, QueryBuilder, Transaction};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// Filtros da listagem de combates.
#[derive(Debug, Deserialize)]
pub struct CombatFilters {
    #[serde(default)]
    project_id: Option<Uuid>,
    /// `active` (em andamento), `finished` (histórico) ou ausente (todos).
    #[serde(default)]
    status: Option<String>,
    /// Combates de uma sessão (histórico da noite).
    #[serde(default)]
    session_id: Option<Uuid>,
}

/// Lista os combates da campanha (mais recentes primeiro).
pub async fn list_combats(
    State(state): State<AppState>,
    Query(filters): Query<CombatFilters>,
) -> AppResult<Json<Vec<Combat>>> {
    let mut qb = QueryBuilder::<Postgres>::new("SELECT * FROM combats WHERE true");
    if let Some(project_id) = filters.project_id {
        qb.push(" AND project_id = ").push_bind(project_id);
    }
    if let Some(status) = filters.status {
        qb.push(" AND status = ").push_bind(status);
    }
    if let Some(session_id) = filters.session_id {
        qb.push(" AND session_id = ").push_bind(session_id);
    }
    qb.push(" ORDER BY started_at DESC");

    let rows = qb.build_query_as::<Combat>().fetch_all(&state.pool).await?;
    Ok(Json(rows))
}

/// Abre um combate: expansão dos monstros do encontro + os PCs da sessão.
///
/// Cada monstro vira uma instância por criatura ("Goblin 1", "Goblin 2"…),
/// com PV individual. Os PCs vêm dos vínculos da sessão quando ela existe;
/// sem vínculos, entram as fichas ativas da campanha. Uma é removida da tela
/// se o jogador faltou — errar para mais é menos custoso que esquecer alguém.
pub async fn create_combat(
    State(state): State<AppState>,
    Json(payload): Json<CreateCombat>,
) -> AppResult<(StatusCode, Json<Combat>)> {
    let exists: Option<Uuid> = sqlx::query_scalar("SELECT id FROM projects WHERE id = $1")
        .bind(payload.project_id)
        .fetch_optional(&state.pool)
        .await?;
    if exists.is_none() {
        return Err(AppError::NotFound);
    }

    let active: Option<Uuid> =
        sqlx::query_scalar("SELECT id FROM combats WHERE project_id = $1 AND status = 'active'")
            .bind(payload.project_id)
            .fetch_optional(&state.pool)
            .await?;
    if active.is_some() {
        return Err(AppError::Conflict(
            "já existe um combate ativo nesta campanha".into(),
        ));
    }

    let encounter = match payload.encounter_id {
        Some(id) => Some(
            sqlx::query_as::<_, (String, Uuid)>(
                "SELECT title, project_id FROM tasks WHERE id = $1",
            )
            .bind(id)
            .fetch_optional(&state.pool)
            .await?
            .ok_or(AppError::NotFound)?,
        ),
        None => None,
    };
    if let Some((_, project_id)) = &encounter {
        if *project_id != payload.project_id {
            return Err(AppError::BadRequest(
                "o encontro é de outra campanha".into(),
            ));
        }
    }

    let name = payload
        .name
        .as_deref()
        .map(str::trim)
        .filter(|name| !name.is_empty())
        .map(str::to_string)
        .or_else(|| encounter.as_ref().map(|(title, _)| title.clone()))
        .unwrap_or_else(|| "Combate".to_string());

    let combat_id = Uuid::new_v4();
    let mut tx = state.pool.begin().await?;

    sqlx::query(
        "INSERT INTO combats (id, project_id, session_id, encounter_id, name) \
         VALUES ($1, $2, $3, $4, $5)",
    )
    .bind(combat_id)
    .bind(payload.project_id)
    .bind(payload.session_id)
    .bind(payload.encounter_id)
    .bind(&name)
    .execute(&mut *tx)
    .await?;

    let mut position = 0.0;
    let monsters =
        match payload.encounter_id {
            Some(task_id) => sqlx::query_as::<_, (Uuid, String, i32, i32, i32, i32, i32)>(
                "SELECT m.id, m.name, m.hp_average, m.ac, m.initiative_bonus, m.xp, em.quantity \
                 FROM encounter_monsters em JOIN monsters m ON m.id = em.monster_id \
                 WHERE em.task_id = $1 ORDER BY em.position, lower(m.name)",
            )
            .bind(task_id)
            .fetch_all(&mut *tx)
            .await?,
            None => Vec::new(),
        };
    for (monster_id, monster_name, hp, ac, initiative_bonus, xp, quantity) in monsters {
        for index in 1..=quantity {
            position += 1.0;
            let name = if quantity > 1 {
                format!("{monster_name} {index}")
            } else {
                monster_name.clone()
            };
            insert_combatant(
                &mut tx,
                combat_id,
                position,
                &NewCombatant {
                    kind: "monster",
                    character_id: None,
                    monster_id: Some(monster_id),
                    name,
                    initiative: 0,
                    initiative_bonus,
                    hp_current: hp,
                    hp_max: hp,
                    hp_temp: 0,
                    ac,
                    xp,
                    notes: String::new(),
                },
            )
            .await?;
        }
    }

    for (character_id, pc_name, hp_current, hp_max, hp_temp, ac, shield_bonus) in
        session_characters(&state, payload.project_id, payload.session_id).await?
    {
        position += 1.0;
        insert_combatant(
            &mut tx,
            combat_id,
            position,
            &NewCombatant {
                kind: "pc",
                character_id: Some(character_id),
                monster_id: None,
                name: pc_name,
                initiative: 0,
                initiative_bonus: 0,
                hp_current,
                hp_max,
                hp_temp,
                ac: ac + shield_bonus,
                xp: 0,
                notes: String::new(),
            },
        )
        .await?;
    }

    tx.commit().await?;

    let combat = fetch_combat(&state, combat_id).await?;
    state.publish(ChangeEvent::new(
        Entity::Combat,
        Action::Created,
        Some(combat.project_id),
        combat.id,
    ));
    Ok((StatusCode::CREATED, Json(combat)))
}

/// Um combate pelo id.
pub async fn get_combat(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<Combat>> {
    Ok(Json(fetch_combat(&state, id).await?))
}

/// Atualiza nome, rodada, turno e situação do combate.
pub async fn update_combat(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateCombat>,
) -> AppResult<Json<Combat>> {
    let current = fetch_combat(&state, id).await?;
    let mut qb = QueryBuilder::<Postgres>::new("UPDATE combats SET updated_at = now()");

    if let Some(name) = payload.name {
        qb.push(", name = ").push_bind(name.trim().to_string());
    }
    if let Some(round) = payload.round {
        if round < 1 {
            return Err(AppError::BadRequest("a rodada começa em 1".into()));
        }
        qb.push(", round = ").push_bind(round);
    }
    if let Some(turn) = payload.turn_combatant_id {
        qb.push(", turn_combatant_id = ").push_bind(turn);
    }
    if let Some(session_id) = payload.session_id {
        qb.push(", session_id = ").push_bind(session_id);
    }
    if let Some(status) = payload.status.as_deref() {
        if status != "active" && status != "finished" {
            return Err(AppError::BadRequest("situação inválida".into()));
        }
        if status == "active" && current.status != "active" {
            let other: Option<Uuid> = sqlx::query_scalar(
                "SELECT id FROM combats WHERE project_id = $1 AND status = 'active' AND id <> $2",
            )
            .bind(current.project_id)
            .bind(id)
            .fetch_optional(&state.pool)
            .await?;
            if other.is_some() {
                return Err(AppError::Conflict(
                    "já existe um combate ativo nesta campanha".into(),
                ));
            }
        }
        // Fechar carimba a hora do fim; reabrir limpa o carimbo.
        qb.push(", status = ")
            .push_bind(status.to_string())
            .push(if status == "finished" {
                ", finished_at = now()"
            } else {
                ", finished_at = NULL"
            });
    }
    qb.push(" WHERE id = ").push_bind(id);

    qb.build().execute(&state.pool).await?;

    let combat = fetch_combat(&state, id).await?;
    publish_combat(&state, &combat);
    Ok(Json(combat))
}

/// Apaga o combate e os combatentes dele (o card do encontro fica).
pub async fn delete_combat(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    let project_id: Option<Uuid> =
        sqlx::query_scalar("DELETE FROM combats WHERE id = $1 RETURNING project_id")
            .bind(id)
            .fetch_optional(&state.pool)
            .await?;
    let project_id = project_id.ok_or(AppError::NotFound)?;
    state.publish(ChangeEvent::new(
        Entity::Combat,
        Action::Deleted,
        Some(project_id),
        id,
    ));
    Ok(StatusCode::NO_CONTENT)
}

/// Combatentes do combate, na ordem de criação (a tela ordena por iniciativa).
pub async fn list_combatants(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<Vec<Combatant>>> {
    fetch_combat(&state, id).await?;
    let rows = sqlx::query_as::<_, Combatant>(
        "SELECT * FROM combatants WHERE combat_id = $1 ORDER BY position, lower(name)",
    )
    .bind(id)
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(rows))
}

/// Adiciona criaturas ao combate (monstro do bestiário, ficha ou NPC avulso).
pub async fn create_combatant(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<CreateCombatant>,
) -> AppResult<(StatusCode, Json<Vec<Combatant>>)> {
    let combat = fetch_combat(&state, id).await?;
    if combat.status != "active" {
        return Err(AppError::BadRequest("o combate já foi encerrado".into()));
    }

    let mut position: f64 = sqlx::query_scalar(
        "SELECT COALESCE(MAX(position), 0) FROM combatants WHERE combat_id = $1",
    )
    .bind(id)
    .fetch_one(&state.pool)
    .await?;

    let new: Vec<NewCombatant> = if let Some(monster_id) = payload.monster_id {
        let (name, hp, ac, initiative_bonus, xp) =
            sqlx::query_as::<_, (String, i32, i32, i32, i32)>(
                "SELECT name, hp_average, ac, initiative_bonus, xp FROM monsters WHERE id = $1",
            )
            .bind(monster_id)
            .fetch_optional(&state.pool)
            .await?
            .ok_or(AppError::NotFound)?;
        let quantity = payload.quantity.unwrap_or(1).max(1);
        // Uma cópia pode entrar com outro nome (o NPC que usa esse stat block).
        let label = payload.label().filter(|_| quantity == 1);
        (1..=quantity)
            .map(|index| NewCombatant {
                kind: "monster",
                character_id: None,
                monster_id: Some(monster_id),
                name: if let Some(label) = &label {
                    label.clone()
                } else if quantity > 1 {
                    format!("{name} {index}")
                } else {
                    name.clone()
                },
                initiative: payload.initiative.unwrap_or(0),
                initiative_bonus: payload.initiative_bonus.unwrap_or(initiative_bonus),
                hp_current: payload.hp_max.unwrap_or(hp),
                hp_max: payload.hp_max.unwrap_or(hp),
                hp_temp: payload.hp_temp.unwrap_or(0),
                ac: payload.ac.unwrap_or(ac),
                xp: payload.xp.unwrap_or(xp),
                notes: String::new(),
            })
            .collect()
    } else if let Some(character_id) = payload.character_id {
        let (name, hp_current, hp_max, hp_temp, ac, shield_bonus) =
            sqlx::query_as::<_, (String, i32, i32, i32, i32, i32)>(
                "SELECT name, hp_current, hp_max, hp_temp, ac, shield_bonus \
             FROM characters WHERE id = $1 AND project_id = $2",
            )
            .bind(character_id)
            .bind(combat.project_id)
            .fetch_optional(&state.pool)
            .await?
            .ok_or(AppError::NotFound)?;
        vec![NewCombatant {
            kind: "pc",
            character_id: Some(character_id),
            monster_id: None,
            name,
            initiative: payload.initiative.unwrap_or(0),
            initiative_bonus: payload.initiative_bonus.unwrap_or(0),
            hp_current,
            hp_max,
            hp_temp,
            ac: ac + shield_bonus,
            xp: 0,
            notes: payload.notes.clone().unwrap_or_default(),
        }]
    } else {
        let name = payload
            .name
            .as_deref()
            .map(str::trim)
            .filter(|name| !name.is_empty())
            .ok_or_else(|| AppError::BadRequest("nome é obrigatório".into()))?;
        vec![NewCombatant {
            kind: "npc",
            character_id: None,
            monster_id: None,
            name: name.to_string(),
            initiative: payload.initiative.unwrap_or(0),
            initiative_bonus: payload.initiative_bonus.unwrap_or(0),
            hp_current: payload.hp_max.unwrap_or(1).max(1),
            hp_max: payload.hp_max.unwrap_or(1).max(1),
            hp_temp: payload.hp_temp.unwrap_or(0),
            ac: payload.ac.unwrap_or(10),
            xp: payload.xp.unwrap_or(0),
            notes: payload.notes.clone().unwrap_or_default(),
        }]
    };

    let mut tx = state.pool.begin().await?;
    let mut created = Vec::with_capacity(new.len());
    for new in &new {
        position += 1.0;
        created.push(insert_combatant(&mut tx, id, position, new).await?);
    }
    tx.commit().await?;

    publish_combat(&state, &combat);
    Ok((StatusCode::CREATED, Json(created)))
}

/// Grava a iniciativa já rolada no cliente (uma transação para o lote todo).
pub async fn roll_initiative(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<RollInitiative>,
) -> AppResult<Json<Vec<Combatant>>> {
    let combat = fetch_combat(&state, id).await?;

    let mut tx = state.pool.begin().await?;
    for InitiativeRoll {
        combatant_id,
        initiative,
    } in payload.rolls
    {
        sqlx::query(
            "UPDATE combatants SET initiative = $3, updated_at = now() \
             WHERE id = $1 AND combat_id = $2",
        )
        .bind(combatant_id)
        .bind(id)
        .bind(initiative)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;

    publish_combat(&state, &combat);
    list_combatants(State(state), Path(id)).await
}

/// Atualiza um combatente. Em PC, PV e PV temporário descem para a ficha.
pub async fn update_combatant(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateCombatant>,
) -> AppResult<Json<Combatant>> {
    let current = fetch_combatant(&state, id).await?;

    let mut qb = QueryBuilder::<Postgres>::new("UPDATE combatants SET updated_at = now()");
    if let Some(name) = payload.name {
        let name = name.trim().to_string();
        if name.is_empty() {
            return Err(AppError::BadRequest("nome é obrigatório".into()));
        }
        qb.push(", name = ").push_bind(name);
    }
    for (value, column) in [
        (payload.initiative, "initiative"),
        (payload.initiative_bonus, "initiative_bonus"),
        (payload.hp_max, "hp_max"),
        (payload.ac, "ac"),
    ] {
        if let Some(value) = value {
            qb.push(format!(", {column} = ")).push_bind(value);
        }
    }
    if let Some(value) = payload.hp_temp {
        qb.push(", hp_temp = ").push_bind(value.max(0));
    }
    if let Some(value) = payload.hp_current {
        qb.push(", hp_current = ").push_bind(value);
    }
    if let Some(conditions) = payload.conditions {
        for condition in &conditions {
            if !is_valid_condition(&condition.key) {
                return Err(AppError::BadRequest(format!(
                    "condição desconhecida: {}",
                    condition.key
                )));
            }
        }
        qb.push(", conditions = ")
            .push_bind(serde_json::to_value(&conditions).unwrap_or_default());
    }
    if let Some(value) = payload.concentrating {
        qb.push(", concentrating = ")
            .push_bind(value.trim().to_string());
    }
    if let Some(value) = payload.notes {
        qb.push(", notes = ").push_bind(value);
    }
    if let Some(value) = payload.position {
        qb.push(", position = ").push_bind(value);
    }
    if let Some(value) = payload.defeated {
        qb.push(", defeated = ").push_bind(value);
    }
    if let Some(value) = payload.summon_level {
        qb.push(", summon_level = ").push_bind(value.clamp(0, 9));
    }
    qb.push(" WHERE id = ").push_bind(id);

    qb.build().execute(&state.pool).await?;

    let updated = fetch_combatant(&state, id).await?;
    if let Some(character_id) = current.character_id {
        if updated.hp_current != current.hp_current || updated.hp_temp != current.hp_temp {
            sync_character(&state, character_id, updated.hp_current, updated.hp_temp).await?;
        }
    }
    let combat = fetch_combat(&state, current.combat_id).await?;
    publish_combat(&state, &combat);
    Ok(Json(updated))
}

/// Dano ou cura: o PV temporário absorve o dano antes do PV normal.
pub async fn damage_combatant(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<ApplyDamage>,
) -> AppResult<Json<Combatant>> {
    let current = fetch_combatant(&state, id).await?;
    let amount = payload.amount;
    if amount < 0 {
        return Err(AppError::BadRequest("o valor precisa ser positivo".into()));
    }
    if amount == 0 {
        return Ok(Json(current));
    }

    let (hp_current, hp_temp) = if payload.heal {
        (
            current
                .hp_current
                .saturating_add(amount)
                .min(current.hp_max),
            current.hp_temp,
        )
    } else {
        let absorbed = current.hp_temp.min(amount);
        let rest = amount - absorbed;
        // PV pode ficar negativo até o total do personagem (morte instantânea
        // fica com o mestre); abaixo disso não há leitura útil na mesa.
        let floor = -current.hp_max.max(1);
        (
            current.hp_current.saturating_sub(rest).max(floor),
            current.hp_temp - absorbed,
        )
    };
    // PV zerado tira a criatura do turno; ser curada a traz de volta.
    let defeated = hp_current <= 0;

    sqlx::query(
        "UPDATE combatants SET hp_current = $2, hp_temp = $3, defeated = $4, updated_at = now() \
         WHERE id = $1",
    )
    .bind(id)
    .bind(hp_current)
    .bind(hp_temp)
    .bind(defeated)
    .execute(&state.pool)
    .await?;

    if let Some(character_id) = current.character_id {
        sync_character(&state, character_id, hp_current, hp_temp).await?;
    }

    let updated = fetch_combatant(&state, id).await?;
    let combat = fetch_combat(&state, current.combat_id).await?;
    publish_combat(&state, &combat);
    Ok(Json(updated))
}

/// Entrega o loot do encontro a um PC: itens viram equipamento da ficha e o
/// ouro cai nas moedas dela.
///
/// O combate aponta para o card do encontro (`encounter_id`), que guarda os
/// itens (`loot_items`) e o ouro (`loot_gold`). Não existe estado de "pego": o
/// item é uma entidade só, e quem controla o que já foi entregue é o mestre.
pub async fn give_loot_to_character(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<GiveLootToCharacter>,
) -> AppResult<Json<LootTransfer>> {
    let combat = fetch_combat(&state, id).await?;
    let encounter_id = combat.encounter_id.ok_or_else(|| {
        AppError::BadRequest("este combate não veio de um encontro".into())
    })?;

    let character: Option<(String, Uuid)> =
        sqlx::query_as("SELECT name, project_id FROM characters WHERE id = $1")
            .bind(payload.character_id)
            .fetch_optional(&state.pool)
            .await?;
    let (character_name, character_project) = character.ok_or(AppError::NotFound)?;
    if character_project != combat.project_id {
        return Err(AppError::BadRequest(
            "o personagem é de outra campanha".into(),
        ));
    }

    let items = sqlx::query_as::<_, (String, i32)>(
        "SELECT t.title, li.quantity FROM loot_items li \
         JOIN tasks t ON t.id = li.item_id WHERE li.task_id = $1 ORDER BY li.position",
    )
    .bind(encounter_id)
    .fetch_all(&state.pool)
    .await?;
    let gold: i32 = sqlx::query_scalar("SELECT loot_gold FROM tasks WHERE id = $1")
        .bind(encounter_id)
        .fetch_optional(&state.pool)
        .await?
        .unwrap_or(0);

    if items.is_empty() && gold == 0 {
        return Err(AppError::BadRequest("o encontro não tem loot".into()));
    }

    let mut tx = state.pool.begin().await?;
    let mut position: i32 = sqlx::query_scalar(
        "SELECT COALESCE(MAX(position), 0) FROM character_entries WHERE character_id = $1",
    )
    .bind(payload.character_id)
    .fetch_one(&mut *tx)
    .await?;

    let mut total_items = 0i64;
    for (title, quantity) in &items {
        position += 1;
        sqlx::query(
            "INSERT INTO character_entries (character_id, kind, name, quantity, position) \
             VALUES ($1, 'equipment', $2, $3, $4)",
        )
        .bind(payload.character_id)
        .bind(title)
        .bind(quantity.max(&1))
        .bind(position)
        .execute(&mut *tx)
        .await?;
        total_items += i64::from(*quantity);
    }

    if gold > 0 {
        // O ouro do encontro entra em PO, somado ao que a ficha já tem.
        sqlx::query(
            "UPDATE characters SET coins = jsonb_set( \
                 coins, '{gp}', \
                 to_jsonb(COALESCE((coins->>'gp')::int, 0) + $2)), \
             updated_at = now() \
             WHERE id = $1",
        )
        .bind(payload.character_id)
        .bind(gold)
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;

    let updated = sqlx::query_as::<_, Character>("SELECT * FROM characters WHERE id = $1")
        .bind(payload.character_id)
        .fetch_one(&state.pool)
        .await?;

    state.publish(ChangeEvent::new(
        Entity::Character,
        Action::Updated,
        Some(combat.project_id),
        updated.id,
    ));
    state.publish(ChangeEvent::new(
        Entity::CharacterEntry,
        Action::Created,
        Some(combat.project_id),
        updated.id,
    ));

    tracing::info!(
        "loot de {} entregue a {}: {} itens, {} PO",
        combat.name,
        character_name,
        total_items,
        gold
    );

    Ok(Json(LootTransfer {
        items: items.len() as i64,
        total_items,
        gold,
    }))
}

/// Tira a criatura do combate (a ficha e o monstro do bestiário ficam).
pub async fn delete_combatant(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    let current = fetch_combatant(&state, id).await?;

    sqlx::query("DELETE FROM combatants WHERE id = $1")
        .bind(id)
        .execute(&state.pool)
        .await?;
    // O turno não pode apontar para quem saiu.
    sqlx::query(
        "UPDATE combats SET turn_combatant_id = NULL, updated_at = now() \
         WHERE id = $1 AND turn_combatant_id = $2",
    )
    .bind(current.combat_id)
    .bind(id)
    .execute(&state.pool)
    .await?;

    if let Ok(combat) = fetch_combat(&state, current.combat_id).await {
        publish_combat(&state, &combat);
    }
    Ok(StatusCode::NO_CONTENT)
}

// --- Internos ---------------------------------------------------------------

/// Dados de uma criatura a inserir no combate.
struct NewCombatant {
    kind: &'static str,
    character_id: Option<Uuid>,
    monster_id: Option<Uuid>,
    name: String,
    initiative: i32,
    initiative_bonus: i32,
    hp_current: i32,
    hp_max: i32,
    hp_temp: i32,
    ac: i32,
    xp: i32,
    notes: String,
}

async fn insert_combatant(
    tx: &mut Transaction<'_, Postgres>,
    combat_id: Uuid,
    position: f64,
    new: &NewCombatant,
) -> AppResult<Combatant> {
    let row = sqlx::query_as::<_, Combatant>(
        "INSERT INTO combatants (combat_id, character_id, monster_id, kind, name, initiative, \
             initiative_bonus, hp_current, hp_max, hp_temp, ac, xp, notes, position) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING *",
    )
    .bind(combat_id)
    .bind(new.character_id)
    .bind(new.monster_id)
    .bind(new.kind)
    .bind(&new.name)
    .bind(new.initiative)
    .bind(new.initiative_bonus)
    .bind(new.hp_current)
    .bind(new.hp_max)
    .bind(new.hp_temp)
    .bind(new.ac)
    .bind(new.xp)
    .bind(&new.notes)
    .bind(position)
    .fetch_one(&mut **tx)
    .await?;
    Ok(row)
}

/// Fichas que entram no combate: as da sessão (se houver vínculos) ou as
/// ativas da campanha.
type CharacterRow = (Uuid, String, i32, i32, i32, i32, i32);

async fn session_characters(
    state: &AppState,
    project_id: Uuid,
    session_id: Option<Uuid>,
) -> AppResult<Vec<CharacterRow>> {
    if let Some(session_id) = session_id {
        let linked = sqlx::query_as::<_, CharacterRow>(
            "SELECT c.id, c.name, c.hp_current, c.hp_max, c.hp_temp, c.ac, c.shield_bonus \
             FROM journal_links l JOIN characters c ON c.id = l.character_id \
             WHERE l.entry_id = $1 ORDER BY l.created_at",
        )
        .bind(session_id)
        .fetch_all(&state.pool)
        .await?;
        if !linked.is_empty() {
            return Ok(linked);
        }
    }

    let rows = sqlx::query_as::<_, CharacterRow>(
        "SELECT id, name, hp_current, hp_max, hp_temp, ac, shield_bonus FROM characters \
         WHERE project_id = $1 AND NOT archived ORDER BY position, name",
    )
    .bind(project_id)
    .fetch_all(&state.pool)
    .await?;
    Ok(rows)
}

/// Leva o PV do combate de volta para a ficha (o PC tem uma vida só).
async fn sync_character(
    state: &AppState,
    character_id: Uuid,
    hp_current: i32,
    hp_temp: i32,
) -> AppResult<()> {
    let project_id: Option<Uuid> = sqlx::query_scalar(
        "UPDATE characters SET hp_current = $2, hp_temp = $3, updated_at = now() \
         WHERE id = $1 RETURNING project_id",
    )
    .bind(character_id)
    .bind(hp_current)
    .bind(hp_temp)
    .fetch_optional(&state.pool)
    .await?;

    if let Some(project_id) = project_id {
        state.publish(ChangeEvent::new(
            Entity::Character,
            Action::Updated,
            Some(project_id),
            character_id,
        ));
    }
    Ok(())
}

async fn fetch_combat(state: &AppState, id: Uuid) -> AppResult<Combat> {
    sqlx::query_as::<_, Combat>("SELECT * FROM combats WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)
}

async fn fetch_combatant(state: &AppState, id: Uuid) -> AppResult<Combatant> {
    sqlx::query_as::<_, Combatant>("SELECT * FROM combatants WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)
}

fn publish_combat(state: &AppState, combat: &Combat) {
    state.publish(ChangeEvent::new(
        Entity::Combat,
        Action::Updated,
        Some(combat.project_id),
        combat.id,
    ));
}
