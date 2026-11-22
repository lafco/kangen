/**
 * Vocabulário e unidades do stat block de DnD 2024 em português.
 *
 * O import guarda o texto do livro em inglês e as distâncias em pés (unidade
 * do original); aqui ficam as tabelas de-para do vocabulário fixo (tamanho,
 * tipo, dano, condição, sentido, perícia, ambiente) e a conversão para metros
 * que a ficha exibe. Nada de motor de regras: só o que o livro imprime.
 */
import { pick } from './content.svelte.js';

/** Um pé são 30 cm, como na tradução oficial (30 ft. = 9 m). */
const FEET_IN_METERS = 0.3;

export const SIZES: Record<string, string> = {
  T: 'Miúdo',
  S: 'Pequeno',
  M: 'Médio',
  L: 'Grande',
  H: 'Enorme',
  G: 'Gigante',
};

/** Ordem de tamanho, do menor para o maior (filtros e ordenação). */
export const SIZE_ORDER = ['T', 'S', 'M', 'L', 'H', 'G'];

export const KINDS: Record<string, string> = {
  aberration: 'Aberração',
  beast: 'Besta',
  celestial: 'Celestial',
  construct: 'Construto',
  dragon: 'Dragão',
  elemental: 'Elemental',
  fey: 'Feérico',
  fiend: 'Corruptor',
  giant: 'Gigante',
  humanoid: 'Humanoide',
  monstrosity: 'Monstruosidade',
  ooze: 'Gosma',
  plant: 'Planta',
  undead: 'Morto-vivo',
};

export const TYPE_TAGS: Record<string, string> = {
  angel: 'Anjo',
  beholder: 'Beholder',
  chromatic: 'Cromático',
  cleric: 'Clérigo',
  demon: 'Demônio',
  devil: 'Diabo',
  dinosaur: 'Dinossauro',
  genie: 'Gênio',
  gith: 'Gith',
  goblinoid: 'Goblinoide',
  lycanthrope: 'Licantropo',
  metallic: 'Metálico',
  titan: 'Titã',
  wizard: 'Mago',
  yugoloth: 'Yugoloth',
};

export const ALIGNMENTS: Record<string, string> = {
  L: 'Leal',
  N: 'Neutro',
  C: 'Caótico',
  G: 'Bom',
  E: 'Mau',
  U: 'Sem alinhamento',
  A: 'Qualquer',
};

export const DAMAGE_TYPES: Record<string, string> = {
  acid: 'ácido',
  bludgeoning: 'concussão',
  cold: 'frio',
  fire: 'fogo',
  force: 'energia',
  lightning: 'relâmpago',
  necrotic: 'necromântico',
  piercing: 'perfurante',
  poison: 'veneno',
  psychic: 'psíquico',
  radiant: 'radiante',
  slashing: 'cortante',
  thunder: 'trovão',
};

export const CONDITIONS: Record<string, string> = {
  blinded: 'cego',
  charmed: 'enfeitiçado',
  deafened: 'surdo',
  exhaustion: 'exaustão',
  frightened: 'amedrontado',
  grappled: 'agarrado',
  incapacitated: 'incapacitado',
  invisible: 'invisível',
  paralyzed: 'paralisado',
  petrified: 'petrificado',
  poisoned: 'envenenado',
  prone: 'caído',
  restrained: 'impedido',
  stunned: 'atordoado',
  unconscious: 'inconsciente',
};

export const SENSES: Record<string, string> = {
  blindsight: 'visão cega',
  darkvision: 'visão no escuro',
  tremorsense: 'percepção sísmica',
  truesight: 'visão verdadeira',
};

export const SKILLS: Record<string, string> = {
  athletics: 'Atletismo',
  acrobatics: 'Acrobacia',
  sleight_of_hand: 'Prestidigitação',
  stealth: 'Furtividade',
  arcana: 'Arcanismo',
  history: 'História',
  investigation: 'Investigação',
  nature: 'Natureza',
  religion: 'Religião',
  animal_handling: 'Adestrar Animais',
  insight: 'Intuição',
  medicine: 'Medicina',
  perception: 'Percepção',
  survival: 'Sobrevivência',
  deception: 'Enganação',
  intimidation: 'Intimidação',
  performance: 'Atuação',
  persuasion: 'Persuasão',
};

export const ABILITIES: Record<string, { label: string; short: string }> = {
  strength: { label: 'Força', short: 'FOR' },
  dexterity: { label: 'Destreza', short: 'DES' },
  constitution: { label: 'Constituição', short: 'CON' },
  intelligence: { label: 'Inteligência', short: 'INT' },
  wisdom: { label: 'Sabedoria', short: 'SAB' },
  charisma: { label: 'Carisma', short: 'CAR' },
};

export const ENVIRONMENTS: Record<string, string> = {
  any: 'Qualquer',
  arctic: 'Ártico',
  coastal: 'Costa',
  desert: 'Deserto',
  forest: 'Floresta',
  grassland: 'Campina',
  hill: 'Colina',
  mountain: 'Montanha',
  swamp: 'Pântano',
  underdark: 'Subterrâneo',
  underwater: 'Submerso',
  urban: 'Urbano',
  'planar, abyss': 'Plano: Abismo',
  'planar, acheron': 'Plano: Aqueron',
  'planar, air': 'Plano: Ar',
  'planar, astral': 'Plano: Astral',
  'planar, beastlands': 'Plano: Terras Bestiais',
  'planar, earth': 'Plano: Terra',
  'planar, elemental': 'Plano Elemental',
  'planar, elemental chaos': 'Plano: Caos Elemental',
  'planar, ethereal': 'Plano: Etéreo',
  'planar, feywild': 'Plano: Feywild',
  'planar, fire': 'Plano: Fogo',
  'planar, gehenna': 'Plano: Geena',
  'planar, limbo': 'Plano: Limbo',
  'planar, lower': 'Planos Inferiores',
  'planar, mechanus': 'Plano: Mecânus',
  'planar, nine hells': 'Plano: Nove Infernos',
  'planar, shadowfell': 'Plano: Shadowfell',
  'planar, upper': 'Planos Superiores',
  'planar, water': 'Plano: Água',
};

export const TREASURE: Record<string, string> = {
  any: 'Qualquer',
  arcana: 'Arcano',
  armaments: 'Armamentos',
  implements: 'Implementos',
  individual: 'Individual',
  relics: 'Relíquias',
};

/** Modos de deslocamento na ordem em que o livro imprime. */
const SPEED_MODES: [string, string][] = [
  ['walk', 'deslocamento'],
  ['fly', 'voo'],
  ['swim', 'natação'],
  ['climb', 'escalada'],
  ['burrow', 'escavação'],
];

/** Ambiente em português ("underdark" -> "Subterrâneo"). */
export function environmentText(key: string): string {
  const value = (key ?? '').trim().toLowerCase();
  return ENVIRONMENTS[value] ?? key;
}

/** Tesouro em português ("relics" -> "Relíquias"). */
export function treasureText(key: string): string {
  const value = (key ?? '').trim().toLowerCase();
  return TREASURE[value] ?? key;
}

/**
 * Nome em português quando o monstro já foi traduzido.
 *
 * O bestiário guarda o nome do livro em `name` e a tradução em
 * `translated_name` (preenchido a partir da tradução, junto do stat block);
 * a ordem acima só cai no inglês quando não há tradução.
 */
export function monsterName(monster: {
  name: string;
  /** Na lista: nome traduzido já resolvido pelo servidor. */
  translated_name?: string | null;
  translation?: { name?: string };
}): string {
  return pick(monster.translation?.name ?? monster.translated_name, monster.name);
}

/** "9 m", "1,5 m": metros com vírgula decimal e sem zero à toa. */
export function meters(feet: number): string {
  const value = Math.round(feet * FEET_IN_METERS * 10) / 10;
  const text = Number.isInteger(value) ? String(value) : value.toFixed(1).replace('.', ',');
  return `${text} m`;
}

/** "18.000" — milhar com ponto, como no português. */
export function thousands(value: number): string {
  return value.toLocaleString('pt-BR');
}

/**
 * PV resumido para card e linha de lista: "33 PV".
 *
 * Ficha de convocação não tem valor médio (depende do tamanho escolhido): no
 * Animated Object o livro imprime "10 (Medium or smaller), 20 (Large), 40
 * (Huge)" e o import gravou média 0 — dizer "PV 0" ali é mentira.
 */
export function hpShort(monster: { hp_average: number }): string {
  return monster.hp_average > 0 ? `${monster.hp_average} PV` : 'PV —';
}

/**
 * "M" vira "Médio"; "S/M" vira "Pequeno ou Médio"; "T/S/M/L/H" vira "Miúdo a
 * Enorme". Cinco palavras lado a lado estouram o card do bestiário, e uma
 * sequência contígua na ordem de tamanho se lê melhor como faixa.
 */
export function sizeText(size: string): string {
  const parts = (size ?? '')
    .split('/')
    .map((part) => part.trim())
    .filter(Boolean);
  const labels = parts.map((part) => SIZES[part] ?? part);
  if (labels.length <= 2) return labels.join(' ou ');

  const order = parts.map((part) => SIZE_ORDER.indexOf(part));
  const contiguous = order.every(
    (value, i) => value >= 0 && (i === 0 || value === order[i - 1] + 1),
  );
  if (!contiguous) return labels.join(' ou ');

  return `${labels[0]} a ${labels[labels.length - 1]}`;
}

/** Tipo de criatura em português ("undead" -> "Morto-vivo"). */
export function kindText(kind: string): string {
  const key = (kind ?? '').trim().toLowerCase();
  if (!key) return '';
  return KINDS[key] ?? key.replace(/^\w/, (char) => char.toUpperCase());
}

/** "C,E" vira "Caótico e Mau"; "U" vira "Sem alinhamento". */
export function alignmentText(codes: string[]): string {
  const labels = (codes ?? []).map((code) => ALIGNMENTS[code.trim()] ?? code.trim());
  return labels.join(' e ');
}

/** Subtipos em português ("goblinoid" -> "Goblinoide"). */
export function typeTagsText(tags: string[]): string {
  return (tags ?? []).map((tag) => TYPE_TAGS[tag] ?? tag).join(', ');
}

/** Linha de deslocamento em metros: "9 m, voo 18 m, escalada 12 m (flutua)". */
export function speedText(
  speed: Record<string, number | string | boolean> | undefined,
): string {
  if (!speed) return '';
  const parts: string[] = [];
  for (const [key, label] of SPEED_MODES) {
    const value = speed[key];
    if (typeof value !== 'number' || value <= 0) continue;
    parts.push(key === 'walk' ? meters(value) : `${label} ${meters(value)}`);
  }
  if (speed.hover === true || speed.hover === 'true') parts.push('flutua');
  if (typeof speed.note === 'string' && speed.note.trim() !== '') parts.push(speed.note.trim());
  return parts.join(', ');
}

/** "visão no escuro 36 m", com a ressalva do livro entre parênteses. */
export function senseText(sense: { type: string; range: number; note?: string }): string {
  const name = SENSES[sense.type.trim().toLowerCase()] ?? sense.type;
  const note = sense.note && sense.note.trim() !== '' ? ` (${sense.note.trim()})` : '';
  return `${name} ${meters(sense.range)}${note}`;
}

/** Tipo de dano ou condição em português, com a exceção do livro. */
export function defenseText(item: { kind: string; note?: string }): string {
  const key = (item.kind ?? '').trim().toLowerCase();
  const label = DAMAGE_TYPES[key] ?? CONDITIONS[key] ?? item.kind;
  const note = item.note && item.note.trim() !== '' ? ` (${item.note.trim()})` : '';
  return `${label}${note}`;
}

/** "Resistências: frio, fogo (de armas não mágicas)". */
export function defenseList(items: { kind: string; note?: string }[] | undefined): string {
  return (items ?? []).map(defenseText).join(', ');
}

/** "Percepção +13, Furtividade +6". */
export function skillList(skills: Record<string, number> | undefined): string {
  return Object.entries(skills ?? {})
    .map(([key, value]) => `${SKILLS[key] ?? key} ${signed(value)}`)
    .join(', ');
}

/** "ND 17 · 18.000 XP · PB +6"; no covil o XP sobe e aparece separado. */
export function challengeText(monster: {
  cr: string;
  xp: number;
  xp_lair?: number | null;
  proficiency_bonus?: number;
}): string {
  if (!monster.cr) return 'ND —';
  const parts = [`ND ${monster.cr}`, `${thousands(monster.xp)} XP`];
  if (monster.xp_lair && monster.xp_lair !== monster.xp) {
    parts.push(`${thousands(monster.xp_lair)} XP no covil`);
  }
  if (monster.proficiency_bonus) parts.push(`PB +${monster.proficiency_bonus}`);
  return parts.join(' · ');
}

/** Rótulo do ND de um monstro só pelo CR ("1/2" fica "ND 1/2"). */
export function crText(cr: string): string {
  return cr ? `ND ${cr}` : 'ND —';
}

/** Nível de desafio em número, para ordenar e filtrar. */
export function crValue(monster: { cr_value: number }): number {
  return Number.isFinite(monster.cr_value) ? monster.cr_value : 0;
}

/** "+3", "-1", "0". */
export function signed(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

/** Modificador de um valor de atributo. */
export function modifier(score: number): number {
  return Math.floor((score - 10) / 2);
}

/**
 * Markdown mínimo do livro: `**negrito**`, `*itálico*` e listas `- item`.
 * O texto é escapado antes, então nada de HTML do conteúdo passa.
 */
export function richText(text: string): string {
  const inline = (chunk: string) =>
    chunk
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>');

  // Listas do livro (efeitos regionais, opções de ação) viram <ul> de verdade:
  // sem isso o texto sai com "- " no meio da linha. Tabelas do livro (magias
  // de domínio, dados de Inspiração) viram <table>, senão as barras aparecem
  // cruas no meio do parágrafo.
  const blocks = text.split(/\n{2,}/).map((block) => {
    const lines = block.split('\n');
    const filled = lines.filter((line) => line.trim() !== '');

    if (
      filled.length >= 2 &&
      filled.every((line) => line.trim().startsWith('|')) &&
      /^\|?[\s:|-]+\|$/.test(filled[1].trim())
    ) {
      const cells = (line: string) =>
        line
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((cell) => inline(cell.trim()));
      const head = cells(filled[0]);
      const rows = filled.slice(2).map(cells);
      const body = rows
        .map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join('')}</tr>`)
        .join('');
      return `<table><thead><tr>${head
        .map((cell) => `<th>${cell}</th>`)
        .join('')}</tr></thead><tbody>${body}</tbody></table>`;
    }

    const bullets = lines.filter((line) => /^\s*-\s+/.test(line));
    if (bullets.length === 0 || bullets.length !== filled.length) {
      return `<p>${inline(block).replace(/\n/g, '<br>')}</p>`;
    }
    const items = filled
      .map((line) => `<li>${inline(line.replace(/^\s*-\s+/, ''))}</li>`)
      .join('');
    return `<ul>${items}</ul>`;
  });
  return blocks.join('');
}
