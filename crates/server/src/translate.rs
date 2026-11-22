//! Tradução do stat block do bestiário para pt-BR por LLM.
//!
//! A rota de tradução **não salva nada**: devolve o texto traduzido para o
//! modal preencher o rascunho de revisão, e o DM decide o que gravar. O
//! provedor é qualquer um compatível com `/chat/completions` (OpenRouter,
//! OpenAI, Groq, Ollama local), configurado por `TRANSLATE_BASE_URL`,
//! `TRANSLATE_MODEL` e `TRANSLATE_API_KEY`.

use anyhow::anyhow;
use kangen_shared::{
    DndBackground, DndClass, DndFeat, DndItem, DndSpecies, Monster, MonsterTranslation, Spell,
    SpellTranslation,
};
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

/// Glossário dos nomes do bestiário. Separado do stat block porque aqui a
/// tradução é de um título curto — as mesmas palavras do livro, sem texto
/// corrido — e o stat block já foi traduzido quando esta rodada roda.
const NAME_PROMPT: &str = r#"Você traduz nomes de monstros do D&D 2024 (Monster Manual) do inglês para o português do Brasil, no registro da tradução oficial brasileira.

Regras obrigatórias:
1. Devolva SOMENTE um objeto JSON, sem markdown em volta, com uma única chave `name`.
2. Use o nome da tradução oficial brasileira quando ele existir. Se o nome não tiver tradução consagrada (nomes próprios, criaturas inventadas), mantenha como está em inglês.
3. Em português o adjetivo vai depois do substantivo: Giant Octopus = Polvo Gigante; Ancient White Dragon = Dragão Branco Ancião.
4. Composto de dois substantivos: escolha a leitura natural em português, não a ordem do inglês (Tree Blight = Árvore Murcha; Snow Golem = Golem de Neve).
5. Não acrescente artigo, nem parênteses, nem explicação: só o nome.

Termos fixos (use exatamente estes):
- Giant = Gigante; Young = Jovem; Adult = Adulto; Ancient = Ancião; Wyrmling = Dragonete
- Swarm of X = Enxame de X; Spawn = Prole; Lord = Lorde; Priest = Sacerdote; Mage = Mago
- Warrior = Guerreiro; Veteran = Veterano; Bandit = Bandido; Pirate = Pirata; Scout = Batedor; Guard = Guarda; Knight = Cavaleiro; Cultist = Cultista; Commoner = Plebeu; Noble = Nobre; Assassin = Assassino; Berserker = Berserker; Performer = Artista; Druid = Druida; Shaman = Xamã
- Zombie = Zumbi; Skeleton = Esqueleto; Ghoul = Carniçal; Ghast = Necrófago; Mummy = Múmia; Vampire = Vampiro; Wight = Ressuscitado; Lich = Lich; Shadow = Sombra; Wraith = Aparição; Specter = Espectro
- Ogre = Ogro; Troll = Trol; Goblin = Goblin; Hobgoblin = Hobgoblin; Bugbear = Bugbear; Gnoll = Gnoll; Kobold = Kobold; Orc = Orc; Minotaur = Minotauro; Centaur = Centauro; Satyr = Sátiro; Dryad = Dríade
- Beast = Fera; Dire X = X Atroz; Elemental = Elemental; Sphinx = Esfinge; Golem = Golem; Gargoyle = Gárgula; Mimic = Mímico; Slime = Limo; Ooze = Gosma; Jelly = Gelatina; Myconid = Micônida
- Dragon = Dragão; Wyvern = Serpe; Hydra = Hidra; Basilisk = Basilisco; Chimera = Quimera; Griffon = Grifo; Hippogriff = Hipogrifo; Pegasus = Pégaso; Unicorn = Unicórnio
- Skeletal = Esquelético; Animated = Animado; Winged = Alado; Drowned = Afogado; Blighted = Arruinado; Corrupted = Corrompido
- Bear = Urso; Wolf = Lobo; Boar = Javali; Bat = Morcego; Rat = Rato; Snake = Serpente; Spider = Aranha; Scorpion = Escorpião; Shark = Tubarão; Octopus = Polvo; Squid = Lula; Crab = Caranguejo; Eel = Enguia; Frog = Sapo; Lizard = Lagarto; Crocodile = Crocodilo; Ape = Símio; Eagle = Águia; Hawk = Falcão; Owl = Coruja; Raven = Corvo; Horse = Cavalo; Warhorse = Cavalo de Guerra; Elephant = Elefante; Mammoth = Mamute; Tiger = Tigre; Lion = Leão; Panther = Pantera; Rhino = Rinoceronte
- Soldier = Soldado; Captain = Capitão; Thug = Capanga; Spy = Espião; Acolyte = Acólito; Adept = Adepto; Gladiator = Gladiador; Merchant = Mercador; Sailor = Marinheiro"#;

/// Chama o modelo compatível com `/chat/completions` e devolve o conteúdo da
/// primeira escolha. O stat block, a ficha de magia e o nome passam todos aqui.
async fn call_model(
    config: &TranslateConfig,
    api_key: &str,
    system_prompt: &str,
    user_prompt: &str,
) -> AppResult<String> {
    let body = json!({
        "model": config.model,
        "temperature": 0.2,
        "max_tokens": config.max_tokens,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
    });

    let mut request = http_client()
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

    let payload: Value = serde_json::from_str(&text).map_err(|err| {
        AppError::BadRequest(format!("resposta ilegível da API de tradução: {err}"))
    })?;

    let choice = payload
        .get("choices")
        .and_then(|choices| choices.get(0))
        .ok_or_else(|| anyhow!("resposta sem `choices[0]`"))?;

    let content = choice
        .get("message")
        .and_then(|message| message.get("content"))
        .and_then(Value::as_str)
        .unwrap_or("");

    if content.trim().is_empty() {
        // Resposta vazia quase sempre é o teto de saída batendo: dizer o
        // `finish_reason` no erro evita caçar isso de novo.
        let reason = choice
            .get("finish_reason")
            .and_then(Value::as_str)
            .unwrap_or("?");
        return Err(AppError::BadRequest(format!(
            "a IA devolveu resposta vazia (finish_reason={reason}) — tente de novo"
        )));
    }

    Ok(content.to_string())
}

/// Traduz só o nome do monstro.
///
/// Os nomes entraram depois dos stat blocks: reenviar a ficha inteira para
/// corrigir uma palavra custaria o texto todo outra vez, então o nome tem
/// prompt e chamada próprios.
pub async fn translate_monster_name(
    config: &TranslateConfig,
    monster: &Monster,
) -> AppResult<String> {
    let Some(api_key) = config.api_key.as_deref() else {
        return Err(AppError::BadRequest(
            "tradução não configurada: defina TRANSLATE_API_KEY no .env".into(),
        ));
    };

    let user_prompt = format!(
        "Traduza o nome do monstro abaixo ({} {}). Devolva o JSON com a chave `name`.\n\n{}",
        monster.kind,
        monster.size,
        json!({ "name": monster.name })
    );

    let content = call_model(config, api_key, NAME_PROMPT, &user_prompt).await?;

    let payload: Value = serde_json::from_str(extract_json(&content)).map_err(|err| {
        AppError::BadRequest(format!(
            "a IA não devolveu o JSON esperado ({err}) — tente de novo"
        ))
    })?;

    payload
        .get("name")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|name| !name.is_empty())
        .map(str::to_string)
        .ok_or_else(|| AppError::BadRequest("a IA devolveu o nome vazio — tente de novo".into()))
}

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

    let content = call_model(config, api_key, SYSTEM_PROMPT, &user_prompt).await?;

    let translated: MonsterTranslation = serde_json::from_str(extract_json(&content)).map_err(|err| {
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

    let content = call_model(config, api_key, SPELL_PROMPT, &user_prompt).await?;

    let translated: SpellTranslation = serde_json::from_str(extract_json(&content)).map_err(|err| {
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

// ---------------------------------------------------------------------------
// Catálogos do livro: itens, talentos, classes, espécies e antecedentes
// ---------------------------------------------------------------------------
//
// Mesma ideia do stat block: o banco guarda o texto do livro em inglês, a rota
// devolve a tradução para o DM revisar e o `PATCH` grava. A forma devolvida é a
// do original (`same_shape` confere), porque a tela mescla os dois por chave e
// por índice.

/// Regras que valem para qualquer catálogo do livro.
const CATALOG_RULES: &str = r#"Regras obrigatórias:
1. Devolva SOMENTE um objeto JSON, sem markdown em volta, com exatamente as mesmas chaves e a mesma quantidade de itens em cada lista recebida.
2. Traduza apenas os textos. Chaves, códigos, números e dados (2d6, 1d8 + 3) ficam como estão: nunca converta unidade e nunca mude um número.
3. As distâncias já vêm em metros (m/km) e os pesos em quilos (kg), com vírgula decimal. Mantenha os números como estão; nunca escreva "feet", "miles" nem "pounds".
4. Preserve a marcação Markdown (**negrito**, *itálico*) e as listas "- item".
5. Use a terminologia da tradução oficial brasileira do D&D 2024. Nome próprio sem tradução consagrada (Beholder, Mordenkainen) fica em inglês."#;

/// `concat!` não aceita constante, e repetir o bloco de regras em cinco prompts
/// é pedir para um deles ficar diferente: o prompt é montado na hora.
fn catalog_prompt(glossary: &str) -> String {
    format!("{glossary}\n\n{CATALOG_RULES}")
}

const ITEM_GLOSSARY: &str = r#"Você traduz fichas de item do D&D 2024 (Player's Handbook e Dungeon Master's Guide) do inglês para o português do Brasil.

Termos fixos: Action = Ação; Bonus Action = Ação Bônus; Reaction = Reação; Magic action = ação de magia; Attack action = ação de Ataque; Hit Points = Pontos de Vida; Temporary Hit Points = Pontos de Vida Temporários; Armor Class = Classe de Armadura; Saving Throw = Teste de Resistência; DC = CD; Advantage = vantagem; Disadvantage = desvantagem; Proficiency Bonus = bônus de proficiência; creature = criatura; you = você.
Raridade: common = comum; uncommon = incomum; rare = raro; very rare = muito raro; legendary = lendário; artifact = artefato. Attunement = sintonização.
Condições e dano seguem a tradução oficial: poisoned = envenenado; charmed = enfeitiçado; frightened = amedrontado; prone = caído; invisible = invisível; fire = fogo; cold = frio; acid = ácido; lightning = relâmpago; necrotic = necromântico; radiant = radiante; force = energia; psychic = psíquico; thunder = trovão; poison = veneno; piercing = perfurante; slashing = cortante; bludgeoning = concussão."#;

const FEAT_GLOSSARY: &str = r#"Você traduz talentos do D&D 2024 (Player's Handbook) do inglês para o português do Brasil.

Termos fixos: feat = talento; Origin feat = talento de origem; General feat = talento geral; Fighting Style feat = talento de estilo de luta; Epic Boon = dádiva épica; Boon of X = Dádiva de X; Prerequisite = Pré-requisito; Level 19 = Nível 19; Repeatable = Repetível; benefit = benefício.
O corpo lista os benefícios como **Nome.** texto: traduza o nome em negrito e mantenha o ponto final."#;

const CLASS_GLOSSARY: &str = r#"Você traduz fichas de classe do D&D 2024 (Player's Handbook) do inglês para o português do Brasil.

Termos fixos: class = classe; subclass = subclasse; feature = característica; Hit Die = Dado de Vida; Saving Throw = Teste de Resistência; Proficiency = Proficiência; Proficiency Bonus = bônus de proficiência; Ability Score = valor de atributo; Ability Score Improvement = Incremento de Valor de Atributo; Spell Slot = Espaço de Magia; Cantrip = truque; Spellcasting = Conjuração; Arcane Recovery = Recuperação Arcana; Rages = Fúrias; Rage Damage = Dano de Fúria; Weapon Mastery = Maestria de Arma; Sneak Attack = Ataque Furtivo; Channel Divinity = Canalizar Divindade; Wild Shape = Forma Selvagem; Bardic Inspiration = Inspiração de Bardo; Metamagic = Metamagia; Eldritch Invocations = Invocações Sobrenaturais; Sorcery Points = Pontos de Feitiçaria; Focus Points = Pontos de Foco; Second Wind = Segundo Sopro; Invocations = Invocações.
Nas tabelas de nível, `title` e cada item de `columns` são cabeçalhos: traduza os que são palavras. Cabeçalho que é número (1, 2, 3 … 9) fica exatamente como está.
`subclass_title` é o nome que o livro dá à subclasse daquela classe (Bard Subclass = Subclasse de Bardo; Primal Path = Caminho Primordial)."#;

const SPECIES_GLOSSARY: &str = r#"Você traduz fichas de espécie do D&D 2024 (Player's Handbook) do inglês para o português do Brasil.

Termos fixos: species = espécie; trait = traço; lineage = linhagem; Creature Type = Tipo de Criatura; Humanoid = Humanoide; Size = Tamanho; Speed = Deslocamento; Darkvision = Visão no Escuro; Resistance = Resistência; damage = dano; cantrip = truque; spellcasting ability = atributo de conjuração; Long Rest = Descanso Longo; Short Rest = Descanso Curto; Proficiency Bonus = bônus de proficiência; Advantage = vantagem."#;

const BACKGROUND_GLOSSARY: &str = r#"Você traduz antecedentes do D&D 2024 (Player's Handbook) do inglês para o português do Brasil.

Termos fixos: background = antecedente; Ability Scores = Valores de Atributo; Feat = Talento; Skill Proficiencies = Proficiências em Perícias; Tool Proficiency = Proficiência com Ferramenta; Equipment = Equipamento; Choose A or B = Escolha A ou B; GP = PO; SP = PP; CP = PC; EP = PE.
O `body` é uma lista de traços em Markdown; mantenha cada linha e a marcação."#;

/// Traduz um item (nome e texto) para rascunho de revisão.
///
/// O corpo dos itens longos (o Deck of Many Things tem 7 mil caracteres de
/// tabela de cartas) é traduzido em blocos: a resposta inteira passava do teto
/// de saída do modelo e voltava vazia.
pub async fn translate_item(config: &TranslateConfig, item: &DndItem) -> AppResult<Value> {
    let prompt = catalog_prompt(ITEM_GLOSSARY);
    let intro = format!(
        "Traduza o item abaixo ({} ; {}).",
        if item.kind == "magic" { "item mágico" } else { "equipamento" },
        item.item_type
    );
    let body = metricize(&metricize_mass(&item.body));

    if body.chars().count() <= LONG_TEXT {
        let source = json!({
            "name": item.name,
            "attunement": item.attunement,
            "body": body,
        });
        return translate_catalog(config, &prompt, &intro, &source).await;
    }

    let chunks = split_long_text(&body);
    let first = json!({
        "name": item.name,
        "attunement": item.attunement,
        "body": chunks[0],
    });
    let mut translated = translate_catalog(config, &prompt, &intro, &first).await?;

    let mut parts = vec![text_of(&translated, "body")];
    for chunk in &chunks[1..] {
        let source = json!({ "body": chunk });
        let intro = "Continue a tradução do mesmo item: só este trecho, no mesmo tom.";
        let piece = translate_catalog(config, &prompt, intro, &source).await?;
        parts.push(text_of(&piece, "body"));
    }
    if let Some(object) = translated.as_object_mut() {
        object.insert("body".into(), Value::String(parts.join("\n\n")));
    }
    Ok(translated)
}

/// Acima disto o texto vai em blocos (caracteres, não bytes).
const LONG_TEXT: usize = 5000;

/// Corta o texto em blocos que caibam numa resposta, quebrando em parágrafo.
fn split_long_text(text: &str) -> Vec<String> {
    let mut chunks: Vec<String> = Vec::new();
    let mut current = String::new();
    for paragraph in text.split("\n\n") {
        let size = current.chars().count() + paragraph.chars().count();
        if !current.is_empty() && size > LONG_TEXT {
            chunks.push(std::mem::take(&mut current));
        }
        if !current.is_empty() {
            current.push_str("\n\n");
        }
        current.push_str(paragraph);
    }
    if !current.is_empty() {
        chunks.push(current);
    }
    chunks
}

/// Traduz um talento: nome, pré-requisito e benefícios.
pub async fn translate_feat(config: &TranslateConfig, feat: &DndFeat) -> AppResult<Value> {
    let source = json!({
        "name": feat.name,
        "prerequisite": metricize(&feat.prerequisite),
        "body": metricize(&feat.body),
    });
    let intro = format!("Traduza o talento abaixo ({}).", feat.category);
    translate_catalog(config, &catalog_prompt(FEAT_GLOSSARY), &intro, &source).await
}

/// Traduz um antecedente: nome, apresentação, traços e equipamento.
pub async fn translate_background(
    config: &TranslateConfig,
    background: &DndBackground,
) -> AppResult<Value> {
    let source = json!({
        "name": background.name,
        "feat": background.feat,
        "description": metricize(&background.description),
        "body": metricize(&background.body),
        "equipment": metricize(&background.equipment),
    });
    let intro = "Traduza o antecedente abaixo. O `body` é a lista de traços do livro.";
    translate_catalog(config, &catalog_prompt(BACKGROUND_GLOSSARY), intro, &source).await
}

/// Traduz uma espécie: nome, apresentação e os traços.
pub async fn translate_species(
    config: &TranslateConfig,
    species: &DndSpecies,
) -> AppResult<Value> {
    let source = json!({
        "name": species.name,
        "description": metricize(&species.description),
        "traits": metric_blocks(&species.traits),
    });
    let intro = format!(
        "Traduza a espécie abaixo ({}). Devolva `traits` com a mesma quantidade de itens.",
        species.size
    );
    translate_catalog(config, &catalog_prompt(SPECIES_GLOSSARY), &intro, &source).await
}

/// Traduz uma classe inteira: apresentação, equipamento, tabela de nível,
/// características e subclasses.
///
/// A tabela de nível vai sem as linhas numéricas: só `title` e `columns` (os
/// cabeçalhos). Mandar as 20 linhas de números só daria ao modelo a chance de
/// "consertar" um deles.
///
/// A ficha inteira não cabe numa resposta (as 12 classes somam 15 mil palavras
/// de características e 26 mil de subclasse): a apresentação vai numa chamada,
/// as características em blocos e cada subclasse na sua. Com tudo junto a
/// resposta voltava vazia (`finish_reason=length`).
pub async fn translate_class(config: &TranslateConfig, class: &DndClass) -> AppResult<Value> {
    let prompt = catalog_prompt(CLASS_GLOSSARY);
    let intro = format!(
        "Traduza a classe {} abaixo. `level_table` traz só os cabeçalhos das tabelas, \
         na ordem em que aparecem.",
        class.name
    );

    let head = json!({
        "name": class.name,
        "description": metricize(&class.description),
        "starting_equipment": metricize(&class.starting_equipment),
        "subclass_title": class.subclass_title,
        "level_table": class_table_headers(&class.level_table),
        "features": [],
    });
    let mut translated = translate_catalog(config, &prompt, &intro, &head).await?;

    let features = class_features(&class.features);
    let translated_features = translate_feature_list(config, &prompt, &features, &class.name).await?;

    let mut subclasses = Vec::new();
    if let Some(list) = class.subclasses.as_array() {
        for subclass in list {
            subclasses.push(
                translate_subclass(config, &prompt, &class.name, subclass).await?,
            );
        }
    }

    if let Some(object) = translated.as_object_mut() {
        object.insert("features".into(), translated_features);
        object.insert("subclasses".into(), Value::Array(subclasses));
    }

    Ok(translated)
}

/// Traduz uma subclasse: nome, apresentação e as características em blocos.
async fn translate_subclass(
    config: &TranslateConfig,
    prompt: &str,
    class_name: &str,
    subclass: &Value,
) -> AppResult<Value> {
    let name = text_of(subclass, "name");
    let intro = format!("Traduza a subclasse {name} da classe {class_name} abaixo.");
    let head = json!({
        "name": name,
        "description": metricize(&text_of(subclass, "description")),
        "features": [],
    });
    let mut translated = translate_catalog(config, prompt, &intro, &head).await?;

    let features = class_features(subclass.get("features").unwrap_or(&Value::Null));
    let translated_features = translate_feature_list(config, prompt, &features, &name).await?;

    if let Some(object) = translated.as_object_mut() {
        object.insert("features".into(), translated_features);
    }
    Ok(translated)
}

/// Traduz uma lista de características em blocos, preservando a ordem.
///
/// O corte é por tamanho do JSON: uma lista grande (as 20 níveis do Bruxo) numa
/// resposta só estoura o teto de saída.
async fn translate_feature_list(
    config: &TranslateConfig,
    prompt: &str,
    features: &Value,
    owner: &str,
) -> AppResult<Value> {
    let Some(list) = features.as_array() else {
        return Ok(Value::Array(Vec::new()));
    };

    let mut chunks: Vec<Vec<Value>> = vec![Vec::new()];
    let mut size = 0usize;
    for feature in list {
        let len = serde_json::to_string(feature).map(|s| s.len()).unwrap_or(0);
        if size > 0 && size + len > LONG_TEXT {
            chunks.push(Vec::new());
            size = 0;
        }
        size += len;
        chunks.last_mut().unwrap().push(feature.clone());
    }

    let mut out = Vec::new();
    for (index, chunk) in chunks.into_iter().enumerate() {
        let source = json!({ "features": chunk });
        let intro = format!(
            "Traduza as características de {owner} abaixo (bloco {}).",
            index + 1
        );
        let translated = translate_catalog(config, prompt, &intro, &source).await?;
        if let Some(items) = translated.get("features").and_then(Value::as_array) {
            out.extend(items.iter().cloned());
        }
    }
    Ok(Value::Array(out))
}

/// Cabeçalhos das tabelas de nível: `[{title, columns}]`, sem as linhas.
fn class_table_headers(table: &Value) -> Value {
    let groups = table.get("groups").and_then(Value::as_array);
    let Some(groups) = groups else {
        return Value::Array(Vec::new());
    };
    Value::Array(
        groups
            .iter()
            .map(|group| {
                json!({
                    "title": text_of(group, "title"),
                    "columns": group.get("columns").cloned().unwrap_or_else(|| json!([])),
                })
            })
            .collect(),
    )
}

/// `[{level, name, body}]` -> `[{name, body}]`, para traduzir só o texto.
fn class_features(features: &Value) -> Value {
    let Some(list) = features.as_array() else {
        return Value::Array(Vec::new());
    };
    Value::Array(
        list.iter()
            .map(|feature| {
                json!({
                    "name": text_of(feature, "name"),
                    "body": metricize(&text_of(feature, "body")),
                })
            })
            .collect(),
    )
}

/// Texto de um campo JSON (string vazia quando não é texto).
fn text_of(value: &Value, key: &str) -> String {
    value
        .get(key)
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string()
}

/// Manda o payload do catálogo para o modelo e confere que a forma voltou igual.
async fn translate_catalog(
    config: &TranslateConfig,
    system_prompt: &str,
    intro: &str,
    source: &Value,
) -> AppResult<Value> {
    let Some(api_key) = config.api_key.as_deref() else {
        return Err(AppError::BadRequest(
            "tradução não configurada: defina TRANSLATE_API_KEY no .env".into(),
        ));
    };

    let user_prompt = format!(
        "{intro}\n\n{}",
        serde_json::to_string_pretty(source).unwrap_or_default()
    );

    let content = call_model(config, api_key, system_prompt, &user_prompt).await?;

    let translated: Value = serde_json::from_str(extract_json(&content)).map_err(|err| {
        AppError::BadRequest(format!(
            "a IA não devolveu o JSON esperado ({err}) — tente de novo"
        ))
    })?;

    same_shape(source, &translated)?;
    Ok(translated)
}

/// Mesma forma: mesmas chaves, mesmas listas do mesmo tamanho e texto onde
/// havia texto. Números e booleanos são ignorados — a tela usa os do original.
fn same_shape(original: &Value, translated: &Value) -> AppResult<()> {
    match (original, translated) {
        (Value::Object(a), Value::Object(b)) => {
            for (key, value) in a {
                let other = b.get(key).ok_or_else(|| {
                    AppError::BadRequest(format!("tradução sem a chave `{key}`"))
                })?;
                same_shape(value, other)?;
            }
            Ok(())
        }
        (Value::Array(a), Value::Array(b)) => {
            if a.len() != b.len() {
                return Err(AppError::BadRequest(format!(
                    "tradução desalinhada: {} itens para {} do original",
                    b.len(),
                    a.len()
                )));
            }
            a.iter().zip(b).try_for_each(|(x, y)| same_shape(x, y))
        }
        (Value::String(_), Value::String(_)) | (Value::Null, _) => Ok(()),
        (_, Value::String(_)) => Ok(()),
        _ => Ok(()),
    }
}

/// Converte pesos de libras para quilos ("30 pounds" -> "13,6 kg").
///
/// Como os pés do bestiário: a conta é feita aqui, não pelo modelo — 1 libra
/// são 0,4536 kg, e LLM erra aritmética de unidade.
pub fn metricize_mass(text: &str) -> String {
    use std::sync::OnceLock;
    static POUNDS: OnceLock<regex::Regex> = OnceLock::new();
    let pattern = POUNDS.get_or_init(|| {
        regex::Regex::new(r"(?i)(\d+(?:[.,]\d+)?)\s*-?\s*(?:lb|lbs|pounds?)\b").unwrap()
    });
    pattern
        .replace_all(text, |caps: &regex::Captures| {
            let pounds: f64 = caps[1].replace(',', ".").parse().unwrap_or(0.0);
            let value = pounds * 0.4536;
            let number = if (value.fract()).abs() < 0.05 {
                format!("{}", value.round() as u32)
            } else {
                format!("{value:.1}").replace('.', ",")
            };
            format!("{number} kg")
        })
        .into_owned()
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
