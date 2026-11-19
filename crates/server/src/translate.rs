//! Tradução do stat block do bestiário para pt-BR por LLM.
//!
//! A rota de tradução **não salva nada**: devolve o texto traduzido para o
//! modal preencher o rascunho de revisão, e o DM decide o que gravar. O
//! provedor é qualquer um compatível com `/chat/completions` (OpenRouter,
//! OpenAI, Groq, Ollama local), configurado por `TRANSLATE_BASE_URL`,
//! `TRANSLATE_MODEL` e `TRANSLATE_API_KEY`.

use anyhow::anyhow;
use kangen_shared::{Monster, MonsterTranslation};
use serde_json::{json, Value};

use crate::config::TranslateConfig;
use crate::error::{AppError, AppResult};

/// Glossário e regras do livro que o modelo precisa seguir. É aqui que a
/// terminologia fica estável entre um monstro e outro (as mesmas palavras da
/// tradução oficial, e as mesmas do resto da UI).
const SYSTEM_PROMPT: &str = r#"Você traduz blocos de regras do D&D 2024 (Monster Manual) do inglês para o português do Brasil, no registro da tradução oficial brasileira.

Regras obrigatórias:
1. Devolva SOMENTE um objeto JSON, sem markdown em volta, com as mesmas chaves e a mesma quantidade de itens recebidos em cada lista.
2. Cada item é {"name": "...", "body": "..."}. Traduza os dois. Não repita o nome no começo do corpo (o nome é exibido em negrito antes dele).
3. Preserve números, dados (2d6, 1d8 + 3), nomes de magias e de criaturas que não têm tradução consagrada.
4. Converta distâncias de pés para metros, sem deixar "ft." no texto: 5 ft. = 1,5 m; 10 = 3 m; 15 = 4,5 m; 20 = 6 m; 30 = 9 m; 40 = 12 m; 60 = 18 m; 90 = 27 m; 120 = 36 m; 150 = 45 m; 300 = 90 m. "60-foot cone" vira "cone de 18 metros".
5. Mantenha a marcação do texto: **negrito** e *itálico* continuam, e listas continuam como "- item".

Termos fixos (use exatamente estes):
- "Melee Attack Roll:" = "Teste de Ataque Corpo a Corpo:"
- "Ranged Attack Roll:" = "Teste de Ataque à Distância:"
- "Melee or Ranged Attack Roll:" = "Teste de Ataque Corpo a Corpo ou à Distância:"
- "Hit:" = "Acerto:"
- "Failure:" = "Falha:" / "Success:" = "Sucesso:" / "Success or Failure:" = "Sucesso ou Falha:"
- "Trigger:" = "Gatilho:" / "Response:" = "Resposta:"
- "Strength/Dexterity/Constitution/Intelligence/Wisdom/Charisma Saving Throw:" = "Teste de Resistência de Força/Destreza/Constituição/Inteligência/Sabedoria/Carisma:"
- "DC" = "CD"; "advantage" = "vantagem"; "disadvantage" = "desvantagem"
- "reach" = "alcance"; "range" = "alcance"; "damage" = "dano"
- hit points = pontos de vida; temporary hit points = pontos de vida temporários; Armor Class = Classe de Armadura; speed = deslocamento; spell save DC = CD de resistência de magia; spell attack = ataque de magia
- At Will = À Vontade; 1/Day Each = 1/Dia Cada; recharge = recarga
- Traços/condições: blinded = cego; charmed = enfeitiçado; deafened = surdo; exhaustion = exaustão; frightened = amedrontado; grappled = agarrado; incapacitated = incapacitado; invisible = invisível; paralyzed = paralisado; petrified = petrificado; poisoned = envenenado; prone = caído; restrained = impedido; stunned = atordoado; unconscious = inconsciente
- Danos: acid = ácido; bludgeoning = concussão; cold = frio; fire = fogo; force = energia; lightning = relâmpago; necrotic = necromântico; piercing = perfurante; poison = veneno; psychic = psíquico; radiant = radiante; slashing = cortante; thunder = trovão
- Nomes de bloco (cabeçalho da ação/traço): Multiattack = Ataque Múltiplo; Spellcasting = Conjuração; Magic Resistance = Resistência à Magia; Legendary Resistance = Resistência Lendária; Rend = Dilacerar; Bite = Mordida; Claw = Garra; Slam = Pancada; Shape-Shift = Mudança de Forma; Pack Tactics = Táticas de Matilha; Pounce = Salto; Spider Climb = Escalada de Aranha; Sunlight Sensitivity = Sensibilidade à Luz Solar; Flyby = Voo Rasante; Gore = Chifrada; Swarm = Enxame; Parry = Aparar; Regeneration = Regeneração; Water Breathing = Respiração Aquática; Amphibious = Anfíbio; Leap = Salto; Hooves = Cascos; Talons = Garras; Beak = Bico; Tail = Cauda; Tentacle = Tentáculo; Constrict = Constrição; Longbow = Arco Longo; Javelin = Azagaia; Scimitar = Cimitarra; Ram = Aríete; Fire Breath = Sopro de Fogo; Ice Breath = Sopro de Gelo; Cold Breath = Sopro Gélido; Lightning Breath = Sopro de Relâmpago; Acid Breath = Sopro Ácido; Poison Breath = Sopro Venenoso; Incorporeal Movement = Movimento Incorpóreo; Siege Monster = Monstro de Cerco; Illumination = Iluminação; Death Burst = Explosão Final
- Perícias: Perception = Percepção; Stealth = Furtividade; Insight = Intuição; Arcana = Arcanismo; Athletics = Atletismo; Acrobatics = Acrobacia; Deception = Enganação; Intimidation = Intimidação; Persuasion = Persuasão; Investigation = Investigação; Nature = Natureza; Religion = Religião; History = História; Medicine = Medicina; Survival = Sobrevivência; Animal Handling = Adestrar Animais; Sleight of Hand = Prestidigitação; Performance = Atuação"#;

/// Traduz o stat block de um monstro. Devolve o que veio do modelo, já
/// conferido contra o original (mesmas listas, mesma ordem).
pub async fn translate_monster(
    config: &TranslateConfig,
    monster: &Monster,
) -> AppResult<MonsterTranslation> {
    let Some(api_key) = config.api_key.as_deref() else {
        return Err(AppError::BadRequest(
            "tradução não configurada: defina TRANSLATE_API_KEY no .env".into(),
        ));
    };

    let source = json!({
        "traits": monster.traits,
        "actions": monster.actions,
        "bonus_actions": monster.bonus_actions,
        "reactions": monster.reactions,
        "legendary_actions": monster.legendary_actions,
        "lair_actions": monster.lair_actions,
        "regional_effects": monster.regional_effects,
    });

    let user_prompt = format!(
        "Traduza os blocos abaixo, do monstro \"{}\" ({} {}). Devolva o JSON com as mesmas \
         chaves e a mesma quantidade de itens em cada lista.\n\n{}",
        monster.name,
        monster.kind,
        monster.size,
        serde_json::to_string_pretty(&source).unwrap_or_default()
    );

    let body = json!({
        "model": config.model,
        "temperature": 0.2,
        "max_tokens": 4096,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": user_prompt},
        ],
    });

    let response = crate::translate::http_client()
        .post(format!("{}/chat/completions", config.base_url))
        .bearer_auth(api_key)
        .header("HTTP-Referer", "http://127.0.0.1:8787")
        .header("X-Title", "kangen")
        .json(&body)
        .send()
        .await
        .map_err(|err| AppError::BadRequest(format!("falha ao chamar a API de tradução: {err}")))?;

    let status = response.status();
    let text = response
        .text()
        .await
        .map_err(|err| AppError::BadRequest(format!("resposta ilegível da API: {err}")))?;

    if !status.is_success() {
        return Err(AppError::BadRequest(format!(
            "API de tradução respondeu {status}: {}",
            first_line(&text)
        )));
    }

    let payload: Value = serde_json::from_str(&text)
        .map_err(|err| AppError::BadRequest(format!("resposta ilegível da API de tradução: {err}")))?;
    let content = payload
        .get("choices")
        .and_then(|choices| choices.get(0))
        .and_then(|choice| choice.get("message"))
        .and_then(|message| message.get("content"))
        .and_then(Value::as_str)
        .ok_or_else(|| anyhow!("resposta sem `choices[0].message.content`"))?;

    let translated: MonsterTranslation = serde_json::from_str(extract_json(content)).map_err(|err| {
        AppError::BadRequest(format!(
            "a IA não devolveu o JSON esperado ({err}) — tente de novo"
        ))
    })?;

    check_shape(monster, &translated)?;
    Ok(translated)
}

/// O modelo às vezes embrulha o JSON em ```json; recorta o objeto.
fn extract_json(content: &str) -> &str {
    let start = content.find('{');
    let end = content.rfind('}');
    match (start, end) {
        (Some(start), Some(end)) if end > start => &content[start..=end],
        _ => content,
    }
}

/// Lista traduzida precisa ter o mesmo tamanho e a mesma ordem: o modal mostra
/// inglês e português lado a lado por índice.
fn check_shape(original: &Monster, translated: &MonsterTranslation) -> AppResult<()> {
    for (label, expected, got) in [
        ("traits", &original.traits, &translated.traits),
        ("actions", &original.actions, &translated.actions),
        ("bonus_actions", &original.bonus_actions, &translated.bonus_actions),
        ("reactions", &original.reactions, &translated.reactions),
        ("legendary_actions", &original.legendary_actions, &translated.legendary_actions),
    ] {
        let expected_len = expected.as_array().map(Vec::len).unwrap_or(0);
        let got_len = got.len();
        if got_len != expected_len {
            return Err(AppError::BadRequest(format!(
                "tradução desalinhada em `{label}`: {got_len} itens para {expected_len} do original"
            )));
        }
    }
    Ok(())
}

/// Primeira linha de um corpo de erro (o resto costuma ser HTML).
fn first_line(text: &str) -> String {
    let line = text.lines().next().unwrap_or("").trim();
    let line = if line.is_empty() { text.trim() } else { line };
    line.chars().take(300).collect()
}

/// Cliente HTTP único para as traduções (TLS via rustls, sem OpenSSL).
pub fn http_client() -> &'static reqwest::Client {
    use std::sync::OnceLock;
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(180))
            .build()
            .unwrap_or_default()
    })
}
