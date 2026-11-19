//! Tradução do stat block do bestiário para pt-BR por LLM.
//!
//! A rota de tradução **não salva nada**: devolve o texto traduzido para o
//! modal preencher o rascunho de revisão, e o DM decide o que gravar. O
//! provedor é qualquer um compatível com `/chat/completions` (OpenRouter,
//! OpenAI, Groq, Ollama local), configurado por `TRANSLATE_BASE_URL`,
//! `TRANSLATE_MODEL` e `TRANSLATE_API_KEY`.

use anyhow::anyhow;
use kangen_shared::{Monster, MonsterTranslation, Spell, SpellTranslation};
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
4. As distâncias já vêm convertidas para metros e quilômetros (m/km): mantenha os números exatamente como estão. Nunca converta de novo, nunca escreva "ft." e nunca mude um número.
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

/// Glossário da ficha de magia. Separado do prompt do bestiário porque a
/// terminologia é outra (escola, componentes, espaço de magia) e misturar os
/// dois fazia o modelo traduzir "spell slot" como "espaço de feitiço".
const SPELL_PROMPT: &str = r#"Você traduz fichas de magia do D&D 2024 (Player's Handbook) do inglês para o português do Brasil, no registro da tradução oficial brasileira.

Regras obrigatórias:
1. Devolva SOMENTE um objeto JSON, sem markdown em volta, com exatamente as chaves `name`, `body` e `higher_level`, todas com texto.
2. `name` é o nome da magia na tradução oficial brasileira, quando ela existe (Fireball = Bola de Fogo, Mage Hand = Mãos Mágicas, Shield = Escudo). Se não houver nome consagrado, mantenha o inglês.
3. Em `body` e `higher_level`, preserve números, dados (8d6, 2d8 + 3) e a marcação Markdown (**negrito**, *itálico*).
4. As distâncias já vêm em metros (m/km): mantenha os números exatamente como estão. Nunca converta de novo, nunca escreva "ft." e nunca mude um número.
5. `higher_level` é o parágrafo do nível superior ("Using a Higher-Level Spell Slot"). Se a magia não tiver esse parágrafo, devolva string vazia.

Termos fixos (use exatamente estes):
- cantrip = truque; nível da magia = 1º nível, 2º nível…
- schools: abjuration = abjuração; conjuration = conjuração; divination = adivinhação; enchantment = encantamento; illusion = ilusão; necromancy = necromancia; transmutation = transmutação; evocation = evocação
- Casting Time = Tempo de Conjuração; Range = Alcance; Components = Componentes; Duration = Duração; Concentration = Concentração; Ritual = Ritual
- Action = Ação; Bonus Action = Ação Bônus; Reaction = Reação; Touch = Toque; Self = Pessoal; Instantaneous = Instantânea; Special = Especial
- V = Verbal; S = Somático; M = Material
- "Using a Higher-Level Spell Slot" = "Usando um Espaço de Magia de Nível Superior"
- spell slot = espaço de magia; spell attack = ataque de magia; saving throw = teste de resistência; DC = CD
- advantage = vantagem; disadvantage = desvantagem; half as much damage = metade do dano
- creature = criatura; target = alvo; willing creature = criatura voluntária; you = você
- Sphere = Esfera; Cone = Cone; Cube = Cubo; Line = Linha; Cylinder = Cilindro; Emanation = Emanação
- danos: acid = ácido; bludgeoning = concussão; cold = frio; fire = fogo; force = energia; lightning = relâmpago; necrotic = necromântico; piercing = perfurante; poison = veneno; psychic = psíquico; radiant = radiante; slashing = cortante; thunder = trovão
- condições: blinded = cego; charmed = enfeitiçado; deafened = surdo; exhaustion = exaustão; frightened = amedrontado; grappled = agarrado; incapacitated = incapacitado; invisible = invisível; paralyzed = paralisado; petrified = petrificado; poisoned = envenenado; prone = caído; restrained = impedido; stunned = atordoado; unconscious = inconsciente"#;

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

    // A conversão de pés para metros acontece aqui, não no modelo: aritmética
    // de LLM erra (um "reach 10 ft." já virou 1,5 m numa tradução). O texto
    // vai em inglês, com as distâncias já métricas.
    let source = json!({
        "traits": metric_blocks(&monster.traits),
        "actions": metric_blocks(&monster.actions),
        "bonus_actions": metric_blocks(&monster.bonus_actions),
        "reactions": metric_blocks(&monster.reactions),
        "legendary_actions": metric_blocks(&monster.legendary_actions),
        "lair_actions": metricize(&monster.lair_actions),
        "regional_effects": metricize(&monster.regional_effects),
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
        "max_tokens": config.max_tokens,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": user_prompt},
        ],
    });

    let mut request = crate::translate::http_client()
        .post(format!("{}/chat/completions", config.base_url))
        .bearer_auth(api_key)
        .header("HTTP-Referer", "http://127.0.0.1:8787")
        .header("X-Title", "kangen");
    for (name, value) in &config.headers {
        request = request.header(name.as_str(), value.as_str());
    }

    let response = request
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

/// Traduz a ficha de uma magia: nome, texto e o parágrafo de nível superior.
///
/// As distâncias também vão métricas para o modelo, e o resultado é um
/// rascunho: o modal mostra o que veio e o DM decide o que gravar.
pub async fn translate_spell(
    config: &TranslateConfig,
    spell: &Spell,
) -> AppResult<SpellTranslation> {
    let Some(api_key) = config.api_key.as_deref() else {
        return Err(AppError::BadRequest(
            "tradução não configurada: defina TRANSLATE_API_KEY no .env".into(),
        ));
    };

    let source = json!({
        "name": spell.name,
        "body": metricize(&spell.body),
        "higher_level": metricize(&spell.higher_level),
    });

    let user_prompt = format!(
        "Traduza a magia abaixo ({} de nível {}). Devolva o JSON com as mesmas três \
         chaves, todas com texto.\n\n{}",
        spell.name,
        spell.level,
        serde_json::to_string_pretty(&source).unwrap_or_default()
    );

    let body = json!({
        "model": config.model,
        "temperature": 0.2,
        "max_tokens": config.max_tokens,
        "messages": [
            {"role": "system", "content": SPELL_PROMPT},
            {"role": "user", "content": user_prompt},
        ],
    });

    let mut request = crate::translate::http_client()
        .post(format!("{}/chat/completions", config.base_url))
        .bearer_auth(api_key)
        .header("HTTP-Referer", "http://127.0.0.1:8787")
        .header("X-Title", "kangen");
    for (name, value) in &config.headers {
        request = request.header(name.as_str(), value.as_str());
    }

    let response = request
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

    let translated: SpellTranslation = serde_json::from_str(extract_json(content)).map_err(|err| {
        AppError::BadRequest(format!(
            "a IA não devolveu o JSON esperado ({err}) — tente de novo"
        ))
    })?;

    // Texto vazio não é tradução: o corpo da magia é obrigatório.
    if translated.body.trim().is_empty() {
        return Err(AppError::BadRequest(
            "a IA devolveu a magia sem texto — tente de novo".into(),
        ));
    }
    Ok(translated)
}

/// Metros com vírgula decimal, sem zero à toa: 5 ft. = "1,5 m".
fn meters(feet: u32) -> String {
    let value = feet as f64 * 0.3;
    let text = if (value.fract()).abs() < f64::EPSILON {
        format!("{}", value as u32)
    } else {
        format!("{value:.1}").replace('.', ",")
    };
    format!("{text} m")
}

/// Quilômetros a partir de milhas (1 milha = 1,6 km, como na tradução).
fn kilometers(miles: f64) -> String {
    let value = miles * 1.6;
    let text = if (value.fract()).abs() < f64::EPSILON {
        format!("{}", value as u32)
    } else {
        format!("{value:.1}").replace('.', ",")
    };
    format!("{text} km")
}

/// Converte as distâncias em pés/milhas de um texto para metros/quilômetros,
/// mantendo o resto do texto como está.
pub fn metricize(text: &str) -> String {
    use std::sync::OnceLock;
    static RANGE: OnceLock<regex::Regex> = OnceLock::new();
    static FOOT: OnceLock<regex::Regex> = OnceLock::new();
    static MILES: OnceLock<regex::Regex> = OnceLock::new();

    // "80/320 ft." -> "24/96 m"
    let range = RANGE.get_or_init(|| {
        regex::Regex::new(r"(?i)(\d+)\s*/\s*(\d+)\s*(?:ft\.?|feets?|feet)").unwrap()
    });
    let text = range
        .replace_all(text, |caps: &regex::Captures| {
            let first: u32 = caps[1].parse().unwrap_or(0);
            let second: u32 = caps[2].parse().unwrap_or(0);
            format!("{}/{}", meters(first).trim_end_matches(" m"), meters(second))
        })
        .into_owned();

    // "60-foot cone", "10 ft.", "5 feet" -> "18 m cone", "3 m", "1,5 m"
    let foot = FOOT.get_or_init(|| {
        regex::Regex::new(r"(?i)(\d+)\s*(?:-|\s)?\s*(?:ft\.?|foot|feets?|feet)").unwrap()
    });
    let text = foot
        .replace_all(&text, |caps: &regex::Captures| {
            let value: u32 = caps[1].parse().unwrap_or(0);
            meters(value)
        })
        .into_owned();

    // "within 1 mile" -> "within 1,6 km"
    let miles = MILES.get_or_init(|| regex::Regex::new(r"(?i)(\d+)\s*mi(?:le|les)\b").unwrap());
    miles
        .replace_all(&text, |caps: &regex::Captures| {
            let value: f64 = caps[1].parse().unwrap_or(0.0);
            kilometers(value)
        })
        .into_owned()
}

/// Aplica `metricize` a cada bloco (`[{name, body}]`).
fn metric_blocks(blocks: &serde_json::Value) -> serde_json::Value {
    let Some(list) = blocks.as_array() else {
        return blocks.clone();
    };
    serde_json::Value::Array(
        list.iter()
            .map(|block| {
                let mut block = block.clone();
                if let Some(object) = block.as_object_mut() {
                    if let Some(Value::String(body)) = object.get("body") {
                        object.insert("body".into(), Value::String(metricize(body)));
                    }
                }
                block
            })
            .collect(),
    )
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

#[cfg(test)]
mod tests {
    use super::metricize;

    #[test]
    fn converte_pes_em_metros() {
        assert_eq!(metricize("reach 10 ft."), "reach 3 m");
        assert_eq!(metricize("reach 5 ft. or range 120 ft."), "reach 1,5 m or range 36 m");
        assert_eq!(metricize("range 80/320 ft."), "range 24/96 m");
        assert_eq!(metricize("a 60-foot Cone"), "a 18 m Cone");
        assert_eq!(metricize("within 1 mile of the lair"), "within 1,6 km of the lair");
        assert_eq!(metricize("no distance here"), "no distance here");
    }
}
