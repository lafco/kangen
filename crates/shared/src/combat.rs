//! Resumo de combate de monstro, magia e arma.
//!
//! O livro imprime o combate em prosa ("Melee Attack Roll: +5, reach 5 ft.
//! Hit: 7 (1d8 + 3) Slashing damage"); aqui o texto vira o que o mestre
//! consulta no meio da rodada — bônus, dados, tipo de dano, alcance e teste de
//! resistência — no mesmo formato para as três origens.
//!
//! A extração roda na leitura, nada é gravado: quando o resumo for persistido
//! (coluna `combat`), é esta mesma função que preenche, sem um segundo parser.
//!
//! O resumo nunca substitui o texto: ele é o atalho, e o stat block inteiro
//! continua a um clique.

use std::sync::OnceLock;

use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::{CharacterEntry, Monster, Spell};

/// Tipos de dano do livro: nome em inglês, nome em português e o código.
///
/// O código é o que circula entre servidor e tela (e o que a coluna de defesas
/// do monstro já usa); a tradução fica na exibição, como no resto do bestiário.
const DAMAGE_TYPES: [(&str, &str, &str); 13] = [
    ("acid", "ácido", "acid"),
    ("bludgeoning", "concussão", "bludgeoning"),
    ("cold", "frio", "cold"),
    ("fire", "fogo", "fire"),
    ("force", "energia", "force"),
    ("lightning", "relâmpago", "lightning"),
    ("necrotic", "necromântico", "necrotic"),
    ("piercing", "perfurante", "piercing"),
    ("poison", "veneno", "poison"),
    ("psychic", "psíquico", "psychic"),
    ("radiant", "radiante", "radiant"),
    ("slashing", "cortante", "slashing"),
    ("thunder", "trovão", "thunder"),
];

/// Atributos como o livro imprime, em inglês e em português, para o código.
const ABILITIES: [(&str, &str); 12] = [
    ("strength", "strength"),
    ("força", "strength"),
    ("dexterity", "dexterity"),
    ("destreza", "dexterity"),
    ("constitution", "constitution"),
    ("constituição", "constitution"),
    ("intelligence", "intelligence"),
    ("inteligência", "intelligence"),
    ("wisdom", "wisdom"),
    ("sabedoria", "wisdom"),
    ("charisma", "charisma"),
    ("carisma", "charisma"),
];

/// Um pé são 30 cm, como na tradução oficial (30 ft. = 9 m).
const FEET_IN_METERS: f64 = 0.3;

/// Alcance de um golpe.
///
/// O livro imprime em pés (ou a tradução já em metros); guardamos em pés, a
/// mesma unidade do deslocamento e dos sentidos, e a tela converte.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct CombatRange {
    /// Distância curta em pés ("reach 5 ft." → 5).
    pub feet: Option<i32>,
    /// Alcance longo das armas ("range 80/320 ft." → 320).
    pub long_feet: Option<i32>,
    /// `reach`, `range`, `self` ou `special`.
    pub kind: String,
    /// O texto do livro quando não reduz a número ("Self (60-foot Cone)").
    pub note: String,
}

/// Um golpe resumido.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct CombatStat {
    /// Nome do golpe sem a ressalva do livro ("Whirl (Recharge 5–6)").
    pub name: String,
    /// `action`, `bonus_action`, `spell` ou `weapon`.
    pub from: String,
    /// Bônus de ataque ("+5"); `None` quando o livro não imprime um número.
    pub attack: Option<String>,
    /// CD do teste de resistência, quando a ação pede um.
    pub dc: Option<i32>,
    /// Dados de dano ("1d8 + 3 + 2d10"), na ordem do livro.
    ///
    /// Convocados do PHB trazem variáveis ("1d10 + 3 + summonSpellLevel"): o
    /// identificador fica como está, porque o nível só existe no combate.
    pub damage: Option<String>,
    /// Códigos do livro: `fire`, `slashing`…
    pub damage_types: Vec<String>,
    /// Atributos do teste de resistência: `dexterity`…
    pub save: Vec<String>,
    pub range: CombatRange,
    /// Ressalva do livro: recarga, forma, condição de uso.
    pub note: String,
}

// ---------------------------------------------------------------------------
// Entrada comum: um bloco `{name, body}` do stat block
// ---------------------------------------------------------------------------

/// Texto de um campo do bloco, com a tradução no lugar quando existir.
///
/// A tradução é parcial e indexada igual ao original (`translation.actions[i]`
/// é a `actions[i]`), como já faz a tela; campo traduzido vazio cai no inglês.
fn blocks(source: &Value, translated: Option<&Value>, from: &str) -> Vec<(String, String, String)> {
    let Some(items) = source.as_array() else {
        return Vec::new();
    };
    let pt = translated.and_then(Value::as_array);

    items
        .iter()
        .enumerate()
        .map(|(index, item)| {
            let picked = pt.and_then(|list| list.get(index)).unwrap_or(item);
            let field = |value: &Value, key: &str| -> Option<String> {
                value
                    .get(key)
                    .and_then(Value::as_str)
                    .map(str::to_string)
                    .filter(|text| !text.trim().is_empty())
            };
            let text = |key: &str| {
                field(picked, key)
                    .or_else(|| field(item, key))
                    .unwrap_or_default()
            };
            (text("name"), text("body"), from.to_string())
        })
        .collect()
}

// ---------------------------------------------------------------------------
// Monstro
// ---------------------------------------------------------------------------

/// Ataques e ações de dano do stat block: ações e ações bônus.
///
/// Ações lendárias ficam de fora porque o livro não repete os dados nelas ("O
/// dragão faz um ataque de Garra"), e o golpe em si já está em Ações.
pub fn monster_combat(monster: &Monster) -> Vec<CombatStat> {
    combat_from_blocks(&monster.actions, &monster.bonus_actions, &monster.translation)
}

/// Mesmo resumo a partir dos blocos soltos — é o que a lista do bestiário tem
/// em mãos, sem a ficha inteira.
pub fn combat_from_blocks(
    actions: &Value,
    bonus_actions: &Value,
    translation: &Value,
) -> Vec<CombatStat> {
    let mut entries = blocks(actions, translation.get("actions"), "action");
    entries.extend(blocks(
        bonus_actions,
        translation.get("bonus_actions"),
        "bonus_action",
    ));
    entries
        .iter()
        .filter_map(|(name, body, from)| combat_entry(name, body, from))
        .collect()
}

/// O golpe que representa o monstro no card: o de maior dano médio.
///
/// O sopro de um dragão interessa mais que a garra na hora de escolher o que
/// mostrar numa linha; o empate fica com quem rola ataque.
pub fn principal_combat(stats: &[CombatStat]) -> Option<CombatStat> {
    stats
        .iter()
        .max_by(|a, b| {
            let key = |stat: &CombatStat| {
                let average = stat.damage.as_deref().map(dice_average).unwrap_or(0.0);
                (average, i32::from(stat.attack.is_some()))
            };
            key(a).partial_cmp(&key(b)).unwrap_or(std::cmp::Ordering::Equal)
        })
        .cloned()
}

/// Um bloco de ação vira golpe quando rola ataque ou pede resistência para
/// causar dano; traço de texto ("Magic Resistance") não vira.
fn combat_entry(name: &str, body: &str, from: &str) -> Option<CombatStat> {
    let split = find_any(body).unwrap_or(body.len());
    let head = &body[..split];
    let tail = &body[split..];

    let attack = attack_bonus(head);
    let (save, dc) = saving_throw(head);
    let (damage, damage_types) = damage_parts(tail);

    // Traço de texto ("Magic Resistance", "Amphibious") não é linha de combate:
    // só entra o que causa dano, rola ataque ou pede resistência.
    if damage.is_none() && attack.is_none() && save.is_empty() {
        return None;
    }

    let (clean_name, note) = split_note(name);
    Some(CombatStat {
        name: clean_name,
        from: from.to_string(),
        attack,
        dc,
        damage,
        damage_types,
        save,
        range: reach(head),
        note,
    })
}

// ---------------------------------------------------------------------------
// Magia
// ---------------------------------------------------------------------------

/// Resumo de combate de uma magia: o dados saem do texto, o resto é coluna.
pub fn spell_combat(spell: &Spell) -> Vec<CombatStat> {
    let body = spell
        .translation
        .get("body")
        .and_then(Value::as_str)
        .filter(|text| !text.trim().is_empty())
        .unwrap_or(&spell.body);
    let name = spell
        .translation
        .get("name")
        .and_then(Value::as_str)
        .filter(|text| !text.trim().is_empty())
        .unwrap_or(&spell.name);
    spell_combat_parts(
        name,
        body,
        &spell.damage_types,
        &spell.saving_throw,
        &spell.attack,
        &spell.range,
    )
}

/// Mesmo resumo, a partir de valores soltos (usado também nos testes).
pub fn spell_combat_parts(
    name: &str,
    body: &str,
    damage_types: &[String],
    saving_throw: &[String],
    attack: &[String],
    range: &str,
) -> Vec<CombatStat> {
    let (damage, from_body) = spell_damage(body);
    // O tipo sai da coluna quando o import o conhece; do texto quando o corpo
    // diz mais que a coluna (magia de casa digitada à mão).
    let mut types: Vec<String> = damage_types
        .iter()
        .map(|kind| damage_code(kind).unwrap_or(kind.clone()))
        .collect();
    for kind in from_body {
        if !types.contains(&kind) {
            types.push(kind);
        }
    }

    if damage.is_none() && types.is_empty() && saving_throw.is_empty() {
        return Vec::new();
    }

    // `m`/`r` do livro: a magia pede teste de ataque, corpo a corpo ou à
    // distância, com o bônus de quem conjura — que a tela não conhece.
    let note = match attack.first().map(String::as_str) {
        Some("m") => "ataque corpo a corpo".to_string(),
        Some("r") => "ataque à distância".to_string(),
        _ => String::new(),
    };

    vec![CombatStat {
        name: name.trim().to_string(),
        from: "spell".to_string(),
        attack: None,
        dc: None,
        damage,
        damage_types: types,
        save: saving_throw
            .iter()
            .filter_map(|ability| ability_code(ability))
            .collect(),
        range: distance(range),
        note,
    }]
}

// ---------------------------------------------------------------------------
// Arma da ficha
// ---------------------------------------------------------------------------

/// A arma da ficha: `atk_bonus` e `damage` são texto livre, e o resumo só
/// separa o que o jogador já escreveu (dados, tipo, alcance).
pub fn weapon_combat(entry: &CharacterEntry) -> Vec<CombatStat> {
    if entry.kind != "weapon" {
        return Vec::new();
    }
    let bonus = entry.atk_bonus.as_deref().unwrap_or("").trim();
    let printed = entry.damage.as_deref().unwrap_or("").trim();
    let (damage, mut types) = damage_parts(printed);
    if types.is_empty() {
        types = damage_types_loose(printed);
    }

    // Na ficha o alcance é escrito no mesmo campo do dano, quando existe
    // ("1d8 + 3 cortante, 1,5 m"): o que sobrar de distância vira alcance.
    let range = {
        let found = reach(printed);
        if found == CombatRange::default() {
            bare_range(printed)
        } else {
            found
        }
    };

    // O campo aceita bônus ("+5") ou CD ("CD 15"); cada um vira o que é.
    let mut attack = None;
    let mut dc = None;
    if !bonus.is_empty() {
        match dc_pattern().captures(bonus) {
            Some(parsed) => dc = parsed[1].parse::<i32>().ok(),
            None => attack = Some(bonus.to_string()),
        }
    }

    if damage.is_none() && attack.is_none() && dc.is_none() && types.is_empty() {
        return Vec::new();
    }

    vec![CombatStat {
        name: entry.name.trim().to_string(),
        from: "weapon".to_string(),
        attack,
        dc,
        damage,
        damage_types: types,
        save: Vec::new(),
        range,
        note: String::new(),
    }]
}

/// Distância escrita solta no texto ("1,5 m", "9 m"), como o jogador digita na
/// ficha: sem a palavra "alcance" na frente.
fn bare_range(text: &str) -> CombatRange {
    static BARE: OnceLock<Regex> = OnceLock::new();
    let pattern = BARE.get_or_init(|| {
        Regex::new(r"(?i)\b(\d+(?:[.,]\d+)?)\s*(ft|feet|foot|pés|m|metros)\b")
            .expect("regex de distância solta")
    });

    let Some(caps) = pattern.captures(text) else {
        return CombatRange::default();
    };
    let Some(feet) = to_feet(&caps[1], &caps[2]) else {
        return CombatRange::default();
    };
    CombatRange {
        feet: Some(feet),
        long_feet: None,
        kind: if feet > 10 { "range" } else { "reach" }.to_string(),
        note: String::new(),
    }
}

// ---------------------------------------------------------------------------
// Marcadores do livro
// ---------------------------------------------------------------------------

/// "Melee Attack Roll:", "Ranged Attack Roll:", "Rolagem de Ataque…".
static ATTACK_MARKER: OnceLock<Regex> = OnceLock::new();
/// "Hit:" / "Acerto:".
static HIT_MARKER: OnceLock<Regex> = OnceLock::new();
/// "Failure:" / "Falha:".
static FAILURE_MARKER: OnceLock<Regex> = OnceLock::new();
/// "mw +5 to hit" e "m +4 to hit" — o stat block de 2014 abrevia assim.
static CLOCK_MARKER: OnceLock<Regex> = OnceLock::new();
static DC_PATTERN: OnceLock<Regex> = OnceLock::new();

fn hit_marker() -> &'static Regex {
    HIT_MARKER.get_or_init(|| Regex::new(r"(?i)\b(?:Hit|Acerto)\s*:").expect("regex de acerto"))
}

fn failure_marker() -> &'static Regex {
    FAILURE_MARKER
        .get_or_init(|| Regex::new(r"(?i)\b(?:Failure|Falha|Falhou)\s*:").expect("regex de falha"))
}

fn attack_marker() -> &'static Regex {
    ATTACK_MARKER.get_or_init(|| {
        Regex::new(r"(?i)\b(?:Attack Roll|Rolagem de Ataque|Jogada de Ataque|Teste de Ataque)[^:.!]*:")
            .expect("regex de ataque")
    })
}

fn clock_marker() -> &'static Regex {
    CLOCK_MARKER.get_or_init(|| Regex::new(r"(?i)\b(?:mw|rw|m|r)\s*[+-]\d+\s+to hit").expect("regex de 2014"))
}

fn dc_pattern() -> &'static Regex {
    DC_PATTERN.get_or_init(|| Regex::new(r"(?i)\b(?:DC|CD)\s*(\d+)").expect("regex de CD"))
}

/// Posição do primeiro "Hit:"/"Failure:" — o texto antes dele é o cabeçalho
/// (bônus, alcance, resistência) e o depois é o efeito.
fn find_any(text: &str) -> Option<usize> {
    [hit_marker(), failure_marker()]
        .iter()
        .filter_map(|regex| regex.find(text).map(|found| found.start()))
        .min()
}

/// Bônus de ataque impresso no cabeçalho da ação.
fn attack_bonus(head: &str) -> Option<String> {
    static BONUS: OnceLock<Regex> = OnceLock::new();
    let after = attack_marker().find(head).map(|found| &head[found.end()..]);
    if let Some(tail) = after {
        let bonus = BONUS.get_or_init(|| Regex::new(r"[+-]\d+").expect("regex de bônus"));
        return bonus.find(tail).map(|found| found.as_str().to_string());
    }
    if clock_marker().is_match(head) {
        let bonus = BONUS.get_or_init(|| Regex::new(r"[+-]\d+").expect("regex de bônus"));
        return bonus.find(head).map(|found| found.as_str().to_string());
    }
    None
}

/// Teste de resistência do cabeçalho: os atributos e a CD.
fn saving_throw(head: &str) -> (Vec<String>, Option<i32>) {
    static SAVE: OnceLock<Regex> = OnceLock::new();
    let save = SAVE.get_or_init(|| {
        Regex::new(
            r"(?x)
            (?P<before>[A-Za-zÀ-ÿ]+)\s+(?:Saving\s+Throw)
            |
            (?:Teste\s+de\s+Resistência)\s+de\s+(?P<after>[A-Za-zÀ-ÿ]+)
            ",
        )
        .expect("regex de resistência")
    });

    let mut abilities: Vec<String> = Vec::new();
    for caps in save.captures_iter(head) {
        let word = caps
            .name("before")
            .or_else(|| caps.name("after"))
            .map(|found| found.as_str())
            .unwrap_or("");
        if let Some(code) = ability_code(word) {
            if !abilities.contains(&code) {
                abilities.push(code);
            }
        }
    }
    if abilities.is_empty() {
        return (abilities, None);
    }
    let dc = dc_pattern()
        .captures(head)
        .and_then(|caps| caps[1].parse::<i32>().ok());
    (abilities, dc)
}

fn ability_code(word: &str) -> Option<String> {
    let key = word.trim().to_lowercase();
    ABILITIES
        .iter()
        .find(|(name, _)| *name == key)
        .map(|(_, code)| (*code).to_string())
}

fn damage_code(word: &str) -> Option<String> {
    let key = word.trim().to_lowercase();
    DAMAGE_TYPES
        .iter()
        .find(|(name, pt, _)| *name == key || *pt == key)
        .map(|(_, _, code)| (*code).to_string())
}

// ---------------------------------------------------------------------------
// Dano
// ---------------------------------------------------------------------------

/// Dados e tipos de dano de um trecho do livro.
///
/// Dois jeitos de escrever convivem: com a média entre parênteses ("7 (1d8 + 3)
/// Slashing damage", o padrao do stat block) e só os dados soltos ("1d10 + 3 +
/// summonSpellLevel Slashing damage", dos convocados). Sem dados ("Hit: 1
/// Piercing damage") fica o número que o livro imprime.
fn damage_parts(text: &str) -> (Option<String>, Vec<String>) {
    static GROUPED: OnceLock<Regex> = OnceLock::new();
    static INLINE: OnceLock<Regex> = OnceLock::new();

    let grouped = GROUPED.get_or_init(|| Regex::new(r"\(([^)]*?\d*d\d+[^)]*)\)").expect("regex de dados"));
    let inline = INLINE.get_or_init(|| {
        Regex::new(r"\d+d\d+(?:\s*[+-]\s*[0-9A-Za-z.]+)*").expect("regex de dados soltos")
    });

    let mut dice: Vec<String> = grouped
        .captures_iter(text)
        .map(|caps| normalize_dice(&caps[1]))
        .filter(|value| !value.is_empty())
        .collect();
    if dice.is_empty() {
        dice = inline
            .find_iter(text)
            .map(|found| normalize_dice(found.as_str()))
            .collect();
    }
    dice.dedup();
    dice.truncate(3);

    if dice.is_empty() {
        // "Hit: 1 Piercing damage" — sem dados, mas com um número.
        static PLAIN: OnceLock<Regex> = OnceLock::new();
        let plain = PLAIN.get_or_init(|| {
            Regex::new(r"(?i)\b(?:Hit|Acerto|Failure|Falha)\s*:?\s*(\d+)\b").expect("regex de dano")
        });
        let value = plain
            .captures(text)
            .map(|caps| caps[1].to_string())
            .filter(|value| value != "0");
        return (value, damage_types_in(text));
    }

    let damage = fold_constants(&dice.join(" + "));
    (Some(damage), damage_types_in(text))
}

/// Dados de dano de uma magia: os dados vêm colados ao tipo ("8d6 Fire
/// damage", "1d4 + 1 Force damage"), e o texto de escalonamento ("aumenta em
/// 1d10 quando você chega ao 5º nível") fica de fora porque não tem "dano"
/// depois dos dados.
fn spell_damage(body: &str) -> (Option<String>, Vec<String>) {
    static SPELL: OnceLock<Regex> = OnceLock::new();
    let spell = SPELL.get_or_init(|| {
        Regex::new(r"(?i)(\d+d\d+(?:\s*[+-]\s*\d+)*)[^.!?;]{0,28}?\b(?:damage|dano)\b")
            .expect("regex de dano de magia")
    });

    let mut dice: Vec<String> = Vec::new();
    let mut start = 0;
    // No máximo dois trechos: magias de dois tipos ("1d10 perfurante e 2d6
    // frio") aparecem inteiras, e as de muitos raios ficam no primeiro.
    while dice.len() < 2 {
        let Some(caps) = spell.captures(&body[start..]) else {
            break;
        };
        let found = normalize_dice(&caps[1]);
        if !found.is_empty() && !dice.contains(&found) {
            dice.push(found);
        }
        let end = start + caps.get(0).map(|item| item.end()).unwrap_or(1);
        if end <= start {
            break;
        }
        start = end;
    }

    if dice.is_empty() {
        return (None, damage_types_in(body));
    }
    (Some(dice.join(" + ")), damage_types_in(body))
}

/// "1d8  +  3" vira "1d8 + 3"; o que não é dado nem constante sai.
fn normalize_dice(text: &str) -> String {
    text.split_whitespace()
        .map(|part| part.trim())
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
        .trim_matches(|c: char| c == '(' || c == ')' || c == ',')
        .to_string()
}

/// Soma as constantes vizinhas: com o nível do convocado resolvido, "1d10 + 3
/// + 6" vira "1d10 + 9". Termos que não são número puro ficam como estão.
fn fold_constants(damage: &str) -> String {
    let mut folded: Vec<String> = Vec::new();
    for term in damage.split(" + ") {
        let term = term.trim();
        let is_number = !term.is_empty() && term.chars().all(|c| c.is_ascii_digit());
        let previous = folded.last().cloned();
        match (is_number, previous) {
            (true, Some(last)) if last.chars().all(|c| c.is_ascii_digit()) => {
                let sum: i64 = last.parse::<i64>().unwrap_or(0) + term.parse::<i64>().unwrap_or(0);
                folded.pop();
                folded.push(sum.to_string());
            }
            _ => folded.push(term.to_string()),
        }
    }
    folded.join(" + ")
}

/// Dano médio de uma expressão ("1d8 + 3 + 2d10" → 18,5); `0` quando não dá
/// para somar (as variáveis dos convocados).
fn dice_average(damage: &str) -> f64 {
    let mut total = 0.0;
    for term in damage.split(" + ") {
        let term = term.trim();
        if let Some((count, sides)) = term.split_once('d') {
            let (count, sides) = (count.trim(), sides.trim());
            match (count.parse::<f64>(), sides.parse::<f64>()) {
                (Ok(count), Ok(sides)) if sides > 0.0 => total += count * (sides + 1.0) / 2.0,
                _ => return 0.0,
            }
            continue;
        }
        match term.parse::<f64>() {
            Ok(value) => total += value,
            Err(_) => return 0.0,
        }
    }
    total
}

/// Tipos de dano citados perto da palavra "dano/damage".
///
/// A janela evita o falso positivo da prosa ("has the Poisoned condition") sem
/// precisar de gramática.
fn damage_types_in(text: &str) -> Vec<String> {
    static MARKERS: OnceLock<Regex> = OnceLock::new();
    let markers = MARKERS.get_or_init(|| Regex::new(r"(?i)\b(?:damage|dano)\b").expect("regex de dano"));

    let windows: Vec<(usize, usize)> = markers
        .find_iter(text)
        .map(|found| (found.start().saturating_sub(32), found.end() + 20))
        .collect();

    let mut types: Vec<String> = Vec::new();
    for (start, code) in type_words(text) {
        let in_window = windows
            .iter()
            .any(|(window, end)| start >= *window && start <= *end);
        if in_window && !types.contains(&code) {
            types.push(code);
        }
    }
    types
}

/// Tipos de dano citados no texto, sem exigir a palavra "dano" por perto.
///
/// É o caso da arma da ficha, onde o jogador escreve só "1d8 + 3 cortante":
/// não há estatística do livro para ancorar a leitura.
fn damage_types_loose(text: &str) -> Vec<String> {
    let mut types: Vec<String> = Vec::new();
    for (_, code) in type_words(text) {
        if !types.contains(&code) {
            types.push(code);
        }
    }
    types
}

/// Posição e código de cada tipo de dano citado, na ordem do texto.
fn type_words(text: &str) -> Vec<(usize, String)> {
    static WORDS: OnceLock<Regex> = OnceLock::new();
    let words = WORDS.get_or_init(|| {
        Regex::new(r"(?i)\b(?:acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder|ácido|concussão|frio|fogo|energia|relâmpago|necromântico|perfurante|veneno|psíquico|radiante|cortante|trovão)\b")
            .expect("regex de tipos de dano")
    });

    words
        .find_iter(text)
        .filter_map(|found| damage_code(found.as_str()).map(|code| (found.start(), code)))
        .collect()
}

// ---------------------------------------------------------------------------
// Alcance
// ---------------------------------------------------------------------------

/// Alcance impresso no cabeçalho da ação ("reach 5 ft.", "alcance 1,5 m").
fn reach(head: &str) -> CombatRange {
    static REACH: OnceLock<Regex> = OnceLock::new();
    let pattern = REACH.get_or_init(|| {
        Regex::new(
            r"(?ix)
            (?:\breach\s+|\brange\s+|\balcance\s+)
            (\d+(?:[.,]\d+)?)
            (?:\s*/\s*(\d+(?:[.,]\d+)?))?
            \s*(ft|feet|foot|pés|m\b|metros)
            ",
        )
        .expect("regex de alcance")
    });

    // O livro às vezes imprime dois alcances no mesmo golpe ("alcance 1,5 m
    // ou alcance 6/18 m"): vale o mais longo, que é o que muda a decisão.
    let mut best: Option<(i32, Option<i32>, bool)> = None;
    for caps in pattern.captures_iter(head) {
        let Some(feet) = to_feet(&caps[1], &caps[3]) else {
            continue;
        };
        let long = caps.get(2).and_then(|item| to_feet(item.as_str(), &caps[3]));
        let word = caps[0].to_lowercase();
        let is_range =
            long.is_some() || word.starts_with("range") || (word.starts_with("alcance") && feet > 10);
        let reach_value = long.unwrap_or(feet);
        let better = match best {
            None => true,
            Some((previous, previous_long, previous_range)) => {
                (is_range, reach_value) > (previous_range, previous_long.unwrap_or(previous))
            }
        };
        if better {
            best = Some((feet, long, is_range));
        }
    }

    // Sem "reach"/"range"/"alcance" no cabeçalho não há distância de golpe: a
    // área do sopro ("60-foot Cone") é tamanho de efeito, não alcance.
    let Some((feet, long, is_range)) = best else {
        return CombatRange::default();
    };
    CombatRange {
        feet: Some(feet),
        long_feet: long,
        kind: if is_range { "range" } else { "reach" }.to_string(),
        note: String::new(),
    }
}

fn parse_number(value: &str) -> Option<f64> {
    value.replace(',', ".").parse::<f64>().ok()
}

/// Alcance a partir do texto de uma coluna (magia ou arma): "150 feet" vira
/// número; "Self (60-foot Cone)" fica como o livro imprime, porque a tela já
/// sabe escrever os dois.
fn distance(text: &str) -> CombatRange {
    static FEET: OnceLock<Regex> = OnceLock::new();
    let text = text.trim();
    if text.is_empty() {
        return CombatRange::default();
    }
    let feet = FEET.get_or_init(|| {
        Regex::new(r"(?i)^(\d+(?:[.,]\d+)?)\s*-?\s*(feet|foot|pés|m|metros|mile|miles|milha|milhas)$")
            .expect("regex de distância")
    });

    if let Some(caps) = feet.captures(text) {
        let unit = caps[2].to_lowercase();
        let converted = match unit.as_str() {
            "mile" | "miles" | "milha" | "milhas" => {
                parse_number(&caps[1]).map(|miles| (miles * 5280.0) as i32)
            }
            _ => to_feet(&caps[1], &unit),
        };
        return CombatRange {
            feet: converted,
            long_feet: None,
            kind: "range".to_string(),
            note: String::new(),
        };
    }

    let lower = text.to_lowercase();
    let kind = if lower.starts_with("self") || lower.starts_with("pessoal") {
        "self"
    } else {
        "special"
    };
    CombatRange {
        feet: None,
        long_feet: None,
        kind: kind.to_string(),
        note: text.to_string(),
    }
}

/// Metros para pés (9 m → 30 ft.), arredondando à unidade do livro.
fn to_feet(amount: &str, unit: &str) -> Option<i32> {
    let value = parse_number(amount)?;
    let unit = unit.to_lowercase();
    let feet = if unit == "m" || unit.starts_with("metro") {
        value / FEET_IN_METERS
    } else {
        value
    };
    Some(feet.round() as i32)
}

/// "Whirl (Recharge 5–6)" vira "Whirl" com a ressalva em `note`.
fn split_note(name: &str) -> (String, String) {
    static NOTE: OnceLock<Regex> = OnceLock::new();
    let note = NOTE.get_or_init(|| Regex::new(r"\s*\(([^()]*)\)\s*$").expect("regex de ressalva"));
    match note.captures(name) {
        Some(caps) => {
            let end = caps.get(0).map(|item| item.start()).unwrap_or(0);
            (name[..end].trim().to_string(), caps[1].trim().to_string())
        }
        None => (name.trim().to_string(), String::new()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(name: &str, body: &str) -> CombatStat {
        combat_entry(name, body, "action").expect("deveria virar linha de combate")
    }

    /// Ataque de 2024, o caso mais comum do bestiário.
    #[test]
    fn ataque_com_dados() {
        let stat = entry(
            "Scimitar",
            "Melee Attack Roll: +5, reach 5 ft. Hit: 6 (1d6 + 3) Slashing damage.",
        );
        assert_eq!(stat.name, "Scimitar");
        assert_eq!(stat.attack.as_deref(), Some("+5"));
        assert_eq!(stat.damage.as_deref(), Some("1d6 + 3"));
        assert_eq!(stat.damage_types, vec!["slashing".to_string()]);
        assert_eq!(stat.range.feet, Some(5));
        assert_eq!(stat.range.kind, "reach");
    }

    /// Dois tipos de dano no mesmo golpe, na ordem do livro.
    #[test]
    fn ataque_com_dois_tipos() {
        let stat = entry(
            "Rend",
            "Melee Attack Roll: +14, reach 15 ft. Hit: 17 (2d8 + 8) Slashing damage plus 7 (2d6) Cold damage.",
        );
        assert_eq!(stat.damage.as_deref(), Some("2d8 + 8 + 2d6"));
        assert_eq!(
            stat.damage_types,
            vec!["slashing".to_string(), "cold".to_string()]
        );
        assert_eq!(stat.range.feet, Some(15));
    }

    /// Alcance longo ("80/320 ft.") e a ressalva do nome.
    #[test]
    fn ataque_a_distancia() {
        let stat = entry(
            "Whirl (Recharge 5–6)",
            "Ranged Attack Roll: +5, range 80/320 ft. Hit: 6 (1d6 + 3) Piercing damage.",
        );
        assert_eq!(stat.name, "Whirl");
        assert_eq!(stat.note, "Recharge 5–6");
        assert_eq!(stat.range.feet, Some(80));
        assert_eq!(stat.range.long_feet, Some(320));
        assert_eq!(stat.range.kind, "range");
        assert_eq!(stat.damage_types, vec!["piercing".to_string()]);
    }

    /// Sem dados: fica o número que o livro imprime.
    #[test]
    fn ataque_sem_dados() {
        let stat = entry("Bite", "Melee Attack Roll: +2, reach 5 ft. Hit: 1 Piercing damage.");
        assert_eq!(stat.damage.as_deref(), Some("1"));
        assert_eq!(stat.damage_types, vec!["piercing".to_string()]);
    }

    /// Ação de resistência: o sopro do dragão vira linha com CD e tipo.
    #[test]
    fn acao_com_resistencia() {
        let stat = entry(
            "Cold Breath (Recharge 5–6)",
            "Constitution Saving Throw: DC 20, each creature in a 60-foot Cone. Failure: 54 (12d8) Cold damage. Success: Half damage.",
        );
        assert_eq!(stat.attack, None);
        assert_eq!(stat.dc, Some(20));
        assert_eq!(stat.save, vec!["constitution".to_string()]);
        assert_eq!(stat.damage.as_deref(), Some("12d8"));
        assert_eq!(stat.damage_types, vec!["cold".to_string()]);
        // A área do sopro não é alcance de golpe.
        assert_eq!(stat.range, CombatRange::default());
    }

    /// O stat block de 2014 abrevia o ataque ("mw +7 to hit").
    #[test]
    fn ataque_de_2014() {
        let stat = entry(
            "Greatsword",
            "mw +7 to hit, reach 5 ft., one target. Hit: 10 (2d6 + 3) slashing damage plus 14 (4d6) cold damage.",
        );
        assert_eq!(stat.attack.as_deref(), Some("+7"));
        assert_eq!(stat.damage.as_deref(), Some("2d6 + 3 + 4d6"));
        assert_eq!(
            stat.damage_types,
            vec!["slashing".to_string(), "cold".to_string()]
        );
    }

    /// Tradução em português, com alcance em metros.
    #[test]
    fn ataque_traduzido() {
        let stat = entry(
            "Tridente",
            "Teste de Ataque Corpo a Corpo ou à Distância: +3 para acertar, alcance 1,5 m ou alcance 6/18 m, um alvo. Acerto: 4 (1d6 + 1) de dano perfurante.",
        );
        assert_eq!(stat.attack.as_deref(), Some("+3"));
        assert_eq!(stat.damage.as_deref(), Some("1d6 + 1"));
        assert_eq!(stat.damage_types, vec!["piercing".to_string()]);
        // São dois alcances no livro (corpo a corpo 1,5 m e à distância 6/18 m):
        // vale o mais longo, que é o que muda a decisão na mesa.
        assert_eq!(stat.range.feet, Some(20));
        assert_eq!(stat.range.long_feet, Some(60));
        assert_eq!(stat.range.kind, "range");
    }

    /// Resistência traduzida, com o tipo de dano depois de "dano de".
    #[test]
    fn resistencia_traduzida() {
        let stat = entry(
            "Sopro de Fogo",
            "Teste de Resistência de Destreza: CD 19, cada criatura em um Cone de 18 m. Falha: 60 (11d10) de dano de relâmpago. Sucesso: Metade do dano.",
        );
        assert_eq!(stat.dc, Some(19));
        assert_eq!(stat.save, vec!["dexterity".to_string()]);
        assert_eq!(stat.damage.as_deref(), Some("11d10"));
        assert_eq!(stat.damage_types, vec!["lightning".to_string()]);
    }

    /// Traço sem dano nem ataque não polui a lista.
    #[test]
    fn traco_nao_e_golpe() {
        assert!(combat_entry("Magic Resistance", "The goblin has Advantage on saving throws against spells.", "action").is_none());
        assert!(combat_entry(
            "Amphibious",
            "The goblin can breathe air and water.",
            "action"
        )
        .is_none());
    }

    /// A condição citada na prosa não vira tipo de dano.
    #[test]
    fn condicao_nao_e_tipo_de_dano() {
        let stat = entry(
            "Bite",
            "Melee Attack Roll: +5, reach 5 ft. Hit: 8 (1d10 + 3) Piercing damage, and the target has the Poisoned condition.",
        );
        assert_eq!(stat.damage_types, vec!["piercing".to_string()]);
    }

    /// O card mostra o golpe de maior dano: o sopro vence a garra.
    #[test]
    fn golpe_principal_e_o_maior() {
        let stats = vec![
            entry("Claw", "Melee Attack Roll: +5, reach 5 ft. Hit: 7 (1d8 + 3) Slashing damage."),
            entry(
                "Fire Breath",
                "Dexterity Saving Throw: DC 15, each creature in a 30-foot Cone. Failure: 45 (10d8) Fire damage.",
            ),
        ];
        let principal = principal_combat(&stats).expect("um principal");
        assert_eq!(principal.name, "Fire Breath");
    }

    /// Magia: dados do corpo, tipo e resistência das colunas.
    #[test]
    fn magia_de_dano() {
        let stats = spell_combat_parts(
            "Fireball",
            "Each creature in a 20-foot-radius Sphere makes a Dexterity saving throw, taking 8d6 Fire damage on a failed save or half as much damage on a successful one.",
            &["fire".to_string()],
            &["dexterity".to_string()],
            &[],
            "150 feet",
        );
        let stat = &stats[0];
        assert_eq!(stat.damage.as_deref(), Some("8d6"));
        assert_eq!(stat.damage_types, vec!["fire".to_string()]);
        assert_eq!(stat.save, vec!["dexterity".to_string()]);
        assert_eq!(stat.range.feet, Some(150));
    }

    /// Truque com escalonamento: o dado do nível superior não entra.
    #[test]
    fn magia_com_escalonamento() {
        let stats = spell_combat_parts(
            "Fire Bolt",
            "On a hit, the target takes 1d10 Fire damage. Cantrip Upgrade. The damage increases by 1d10 when you reach levels 5 (2d10), 11 (3d10), and 17 (4d10).",
            &["fire".to_string()],
            &[],
            &["r".to_string()],
            "120 feet",
        );
        assert_eq!(stats[0].damage.as_deref(), Some("1d10"));
        assert_eq!(stats[0].note, "ataque à distância");
    }

    /// Magia sem dano nem resistência não gera linha.
    #[test]
    fn magia_utilitaria() {
        let stats = spell_combat_parts(
            "Light",
            "You touch one object and cause it to shed Bright Light in a 20-foot radius.",
            &[],
            &[],
            &[],
            "Touch",
        );
        assert!(stats.is_empty());
    }

    /// Alcance escrito como o livro imprime, na coluna.
    #[test]
    fn alcance_da_magia() {
        assert_eq!(distance("150 feet").feet, Some(150));
        assert_eq!(distance("1 mile").feet, Some(5280));
        let self_area = distance("Self (60-foot Cone)");
        assert_eq!(self_area.kind, "self");
        assert_eq!(self_area.note, "Self (60-foot Cone)");
    }

    fn weapon(name: &str, bonus: &str, damage: &str) -> CharacterEntry {
        CharacterEntry {
            id: uuid::Uuid::nil(),
            character_id: uuid::Uuid::nil(),
            kind: "weapon".to_string(),
            name: name.to_string(),
            // Arma escrita à mão nos testes: não vem de catálogo.
            spell_id: None,
            item_id: None,
            feat_id: None,
            species_id: None,
            // Linha escrita à mão nos testes: não vem de catálogo.
            origin: "manual".to_string(),
            origin_key: None,
            level: None,
            casting_time: None,
            range: None,
            concentration: false,
            ritual: false,
            material: false,
            atk_bonus: Some(bonus.to_string()),
            damage: Some(damage.to_string()),
            quantity: None,
            notes: String::new(),
            position: 0,
            created_at: chrono::Utc::now(),
            updated_at: chrono::Utc::now(),
            combat: Vec::new(),
        }
    }

    /// Arma da ficha: bônus, dados, tipo e distância escritos à mão.
    #[test]
    fn arma_da_ficha() {
        let stats = weapon_combat(&weapon("Espada Longa", "+5", "1d8 + 3 cortante, 1,5 m"));
        let stat = &stats[0];
        assert_eq!(stat.name, "Espada Longa");
        assert_eq!(stat.attack.as_deref(), Some("+5"));
        assert_eq!(stat.damage.as_deref(), Some("1d8 + 3"));
        assert_eq!(stat.damage_types, vec!["slashing".to_string()]);
        assert_eq!(stat.range.feet, Some(5));
    }

    /// Arma com CD em vez de bônus (arma que obriga resistência).
    #[test]
    fn arma_com_cd() {
        let stats = weapon_combat(&weapon("Rede", "CD 12", "1 perfurante"));
        assert_eq!(stats[0].dc, Some(12));
        assert_eq!(stats[0].attack, None);
    }

    /// Bloco que não é arma não gera resumo.
    #[test]
    fn equipamento_nao_e_arma() {
        let mut entry = weapon("Corda", "+0", "1d4");
        entry.kind = "equipment".to_string();
        assert!(weapon_combat(&entry).is_empty());
    }

    /// Média de dano, usada para escolher o golpe do card.
    #[test]
    fn media_de_dano() {
        assert_eq!(dice_average("1d8 + 3"), 7.5);
        assert_eq!(dice_average("12d8"), 54.0);
        assert_eq!(dice_average("1d10 + summonSpellLevel"), 0.0);
    }
}
