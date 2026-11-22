/**
 * Vocabulário e unidades da ficha de magia em português.
 *
 * O catálogo guarda o texto do livro em inglês e as distâncias em pés (unidade
 * do original), como o bestiário; aqui ficam as tabelas de-para do vocabulário
 * fixo (escola, frequência de conjuração, condição de conjuração) e a conversão
 * para metros. Dano, condição e atributo são os mesmos do bestiário.
 */

import { ABILITIES, CONDITIONS, DAMAGE_TYPES } from './bestiary.js';
import { pick } from './content.svelte.js';

/** Um pé são 30 cm, como na tradução oficial (30 ft. = 9 m). */
const FEET_IN_METERS = 0.3;

export const SCHOOLS: Record<string, string> = {
  A: 'Abjuração',
  C: 'Conjuração',
  D: 'Adivinhação',
  E: 'Encantamento',
  I: 'Ilusão',
  N: 'Necromancia',
  T: 'Transmutação',
  V: 'Evocação',
};

/** Ordem das escolas na tela (alfabética em português). */
export const SCHOOL_ORDER = ['A', 'C', 'D', 'E', 'I', 'N', 'T', 'V'];

export function schoolText(school: string): string {
  return SCHOOLS[school] ?? school;
}

/** Nível como o livro imprime: "Truque", "1º nível". */
export function levelText(level: number): string {
  return level === 0 ? 'Truque' : `${level}º nível`;
}

/** Aba do filtro: truques separados, depois o nível. */
export function levelShort(level: number): string {
  return level === 0 ? 'Truque' : `${level}`;
}

/**
 * Frequência com que o monstro conjura a magia, como o livro a nomeia.
 *
 * O banco guarda o rótulo em inglês (é o que o import lê), e a tradução é
 * fixa: "At Will" = "À Vontade", "2/Day Each" = "2/Dia Cada".
 */
export function usageText(usage: string): string {
  const fixed: Record<string, string> = {
    'At Will': 'À Vontade',
    Prepared: 'Preparada',
    'After a Long Rest': 'Após Descanso Longo',
    'After a Short or Long Rest': 'Após Descanso Curto ou Longo',
  };
  if (fixed[usage]) return fixed[usage];

  // "3/Day" e "2/Day Each" são gerados pelo import; "Recharge 5–6" vem do livro.
  const daily = /^(\d+)\/Day( Each)?$/.exec(usage);
  if (daily) return `${daily[1]}/Dia${daily[2] ? ' Cada' : ''}`;

  const recharge = /^Recharge (.+)$/.exec(usage);
  if (recharge) return `Recarga ${recharge[1]}`;

  return usage;
}

/**
 * Classes conjuradoras do livro, com o nome do catálogo em inglês.
 *
 * O banco guarda o nome como o livro imprime ("Wizard"), que é o mesmo de
 * `dnd_classes.name`; aqui ficam o rótulo em português e a ordem da tela.
 * Bárbaro, Guerreiro, Monge e Ladino não entram: não têm lista de classe —
 * conjuram por subclasse, que aparece em `subclassText`.
 */
export const SPELL_CLASSES: { name: string; label: string }[] = [
  { name: 'Bard', label: 'Bardo' },
  { name: 'Cleric', label: 'Clérigo' },
  { name: 'Druid', label: 'Druida' },
  { name: 'Paladin', label: 'Paladino' },
  { name: 'Ranger', label: 'Patrulheiro' },
  { name: 'Sorcerer', label: 'Feiticeiro' },
  { name: 'Warlock', label: 'Bruxo' },
  { name: 'Wizard', label: 'Mago' },
];

export function classText(name: string): string {
  return SPELL_CLASSES.find((entry) => entry.name === name)?.label ?? name;
}

/** "Mago, Feiticeiro" a partir dos nomes do livro. */
export function classesText(names: string[]): string {
  return names.map(classText).join(', ');
}

/**
 * "Fighter (Eldritch Knight)" -> "Guerreiro (Eldritch Knight)".
 *
 * A classe vira português; a subclasse fica em inglês porque é assim que o
 * catálogo de classes (`dnd_classes`) nomeia as subclasses.
 */
export function subclassText(label: string): string {
  const match = /^([^(]+?)\s*\((.*)\)$/.exec(label);
  if (!match) return classText(label);
  return `${classText(match[1].trim())} (${match[2].trim()})`;
}

/** "Guerreiro (Eldritch Knight), Mago (Evocador)" a partir das listas. */
export function subclassesText(labels: string[]): string {
  return labels.map(subclassText).join(', ');
}

/** "9 m", "1,5 m": metros com vírgula decimal e sem zero à toa. */
export function meters(feet: number): string {
  const value = feet * FEET_IN_METERS;
  const text = Number.isInteger(value) ? String(value) : value.toFixed(1).replace('.', ',');
  return `${text} m`;
}

function kilometers(miles: number): string {
  const value = miles * 1.6;
  const text = Number.isInteger(value) ? String(value) : value.toFixed(1).replace('.', ',');
  return `${text} km`;
}

/**
 * Marcação do livro (`{@variantrule Unarmed Strike|XPHB}`) que ainda esteja no
 * texto guardado.
 *
 * O import converte tudo (`scripts/dnd5e.py`), mas magia de casa digitada à mão
 * e ficha importada antes da correção chegam com a marcação: aqui ela vira o
 * texto que o livro imprime, como no `render()` do import.
 */
const MARKUP = /\{@(\w+)((?:[^{}]|\{[^{}]*\})*)\}/g;

export function plainText(text: string): string {
  return text.replace(MARKUP, (_whole, tag: string, raw: string) => {
    const parts = raw.trim().split('|');
    // `variantrule` imprime o terceiro segmento; as demais tags, o primeiro.
    const display = tag === 'variantrule' ? (parts[2] ?? parts[0]) : parts[0];
    return (display ?? '').trim();
  });
}

/** Nome do formato de área como a tradução oficial imprime. */
const AREA_NAMES: Record<string, string> = {
  Cone: 'cone',
  Cube: 'cubo',
  Line: 'linha',
  Sphere: 'esfera',
  Cylinder: 'cilindro',
  Emanation: 'emanação',
  Radius: 'raio',
};

/**
 * Alcance em metros: "45 m", "Toque", "Pessoal (cone de 18 m)".
 *
 * O catálogo guarda o que o livro imprime em pés ("150 feet", "Self (60-foot
 * Cone)"); a conversão é a mesma do deslocamento e dos sentidos do monstro.
 */
export function rangeText(range: string): string {
  const text = plainText(range).trim();
  if (!text) return '';

  const fixed: Record<string, string> = {
    Self: 'Pessoal',
    Touch: 'Toque',
    Special: 'Especial',
    Sight: 'Visão',
    Unlimited: 'Ilimitado',
  };
  if (fixed[text]) return fixed[text];

  // "Self (60-foot Cone)" -> "Pessoal (cone de 18 m)"
  const area = /^Self \((\d+)-(foot|mile) ([A-Za-z]+)( radius)?\)$/.exec(text);
  if (area) {
    const amount = Number(area[1]);
    const name = AREA_NAMES[area[3]] ?? area[3].toLowerCase();
    const distance = area[2] === 'mile' ? kilometers(amount) : meters(amount);
    return `Pessoal (${name} de ${distance})`;
  }

  // "150 feet" / "1 mile" / "300 miles"
  const flat = /^(\d+) (feet|foot|mile|miles)$/.exec(text);
  if (flat) {
    const amount = Number(flat[1]);
    return flat[2].startsWith('mile') ? kilometers(amount) : meters(amount);
  }

  return text;
}

/**
 * Condição de conjuração que o livro imprime junto do tempo: "1 reação, que
 * você usa quando…", "1 ação bônus, imediatamente após acertar…".
 */
export interface CastTrigger {
  /** Frase inteira, para a ficha: "ao acertar um alvo com arma corpo a corpo…". */
  text: string;
  /** Rótulo de duas palavras para o chip do card; vazio quando não há de-para. */
  tag: string;
}

/** Nome do modo alternativo de conjuração que o livro imprime entre parênteses. */
const TIME_NOTES: Record<string, string> = {
  Overgrowth: 'Crescimento',
  Enrichment: 'Fertilização',
};

/**
 * Condições que o livro imprime junto do tempo, uma por uma.
 *
 * São poucas e fixas — os "smite" de 2024 e as reações de dano e de queda — e
 * o inglês é frase editorial, não vocabulário: a tradução mora aqui, tabelada,
 * em vez de palavra por palavra, que sairia errada em "hit by an attack roll".
 * `(\.\d+)` é a distância em pés, que a ficha converter para metros.
 */
const TRIGGERS: {
  pattern: RegExp;
  tag: string;
  text: (match: RegExpExecArray) => string;
}[] = [
  {
    // Os smite de 2024: só depois do acerto, e o golpe desarmado conta.
    pattern:
      /^immediately after hitting a (target|creature) with a Melee weapon or an Unarmed Strike$/i,
    tag: 'ao acertar',
    text: (match) =>
      `ao acertar ${match[1].toLowerCase() === 'target' ? 'um alvo' : 'uma criatura'} ` +
      'com arma corpo a corpo ou golpe desarmado',
  },
  {
    pattern: /^immediately after hitting a creature with a (Ranged )?weapon$/i,
    tag: 'ao acertar',
    text: (match) => `ao acertar uma criatura com ${match[1] ? 'arma à distância' : 'uma arma'}`,
  },
  {
    pattern: /^immediately after hitting or missing a target with a ranged attack using a weapon$/i,
    tag: 'ao acertar ou errar',
    text: () => 'ao acertar ou errar um alvo com um ataque à distância',
  },
  {
    pattern: /^when you are hit by an attack roll or targeted by the Magic Missile spell$/i,
    tag: 'ao ser atingido',
    text: () =>
      'quando você é atingido por uma jogada de ataque ou é alvo da magia Mísseis Mágicos',
  },
  {
    pattern:
      /^when you see a creature within (\d+) feet of (?:yourself|you) casting a spell with Verbal, Somatic, or Material components$/i,
    tag: 'ao ver conjuração',
    text: (match) =>
      `quando você vê uma criatura a até ${meters(Number(match[1]))} ` +
      'conjurando uma magia com componentes V, S ou M',
  },
  {
    pattern:
      /^in response to taking damage from a creature that you can see within (\d+) feet of (?:yourself|you)$/i,
    tag: 'ao sofrer dano',
    text: (match) =>
      `ao sofrer dano de uma criatura que você vê a até ${meters(Number(match[1]))}`,
  },
  {
    pattern: /^when you or a creature you can see within (\d+) feet of (?:yourself|you) falls$/i,
    tag: 'ao cair',
    text: (match) =>
      `quando você ou uma criatura que você vê a até ${meters(Number(match[1]))} cai`,
  },
];

/** Unidades de tempo do livro, no singular e no plural (conjuração e duração). */
const TIME_UNITS: Record<string, [string, string]> = {
  'bonus action': ['ação bônus', 'ações bônus'],
  action: ['ação', 'ações'],
  reaction: ['reação', 'reações'],
  minute: ['minuto', 'minutos'],
  hour: ['hora', 'horas'],
  day: ['dia', 'dias'],
  round: ['rodada', 'rodadas'],
  year: ['ano', 'anos'],
};

/** "1 minuto", "10 minutos"; unidade fora da tabela vira "10 Xs". */
function timeUnit(amount: string, unit: string): string {
  const [one, many] = TIME_UNITS[unit] ?? [unit, `${unit}s`];
  return `${amount} ${amount === '1' ? one : many}`;
}

/** "1 bonus action" -> "1 ação bônus"; "(Overgrowth)" -> "(Crescimento)". */
function castingTimeMain(text: string): string {
  return text
    .replace(
      /(\d+)\s+(bonus action|action|reaction|minute|hour)s?\b/gi,
      (_, amount: string, unit: string) => timeUnit(amount, unit.toLowerCase()),
    )
    .replace(/\s+or\s+/g, ' ou ')
    .replace(/\((Overgrowth|Enrichment)\)/g, (_, note: string) => `(${TIME_NOTES[note]})`);
}

/** Condição em português; sem de-para, ela volta como está, e sem chip. */
function triggerText(clause: string): CastTrigger {
  const text = clause.trim().replace(/[.;]$/, '');
  for (const rule of TRIGGERS) {
    const match = rule.pattern.exec(text);
    if (match) return { text: rule.text(match), tag: rule.tag };
  }
  return { text, tag: '' };
}

/**
 * Separa o tempo da condição: o livro imprime as duas na mesma linha
 * ("1 reaction, which you take when…"), e o card e a ficha mostram separado.
 */
function splitCastingTime(casingTime: string): { main: string; trigger: CastTrigger | null } {
  const text = plainText(casingTime).trim();
  if (!text) return { main: '', trigger: null };

  const split = /^(.*?)\s*,\s*which you take\s+(.+)$/i.exec(text);
  return {
    main: castingTimeMain(split ? split[1] : text),
    trigger: split ? triggerText(split[2]) : null,
  };
}

/** Tempo de conjuração sem a condição: "1 ação bônus", "1 reação", "8 horas". */
export function castingTimeText(casingTime: string): string {
  return splitCastingTime(casingTime).main;
}

/** Condição de conjuração em português, quando o livro imprime uma. */
export function castingTimeTrigger(casingTime: string): CastTrigger | null {
  return splitCastingTime(casingTime).trigger;
}

/** Duração: "Instantânea", "Concentração, até 1 minuto". */
export function durationText(duration: string): string {
  const text = plainText(duration).trim();
  if (!text) return '';

  const fixed: Record<string, string> = {
    Instantaneous: 'Instantânea',
    Permanent: 'Permanente',
    Special: 'Especial',
    'Until dispelled': 'Até ser dissipada',
    'Until dispelled or triggered': 'Até ser dissipada ou acionada',
  };
  if (fixed[text]) return fixed[text];

  // "Concentration, up to 10 minutes"
  const concentration = /^Concentration, up to (.+)$/.exec(text);
  if (concentration) return `Concentração, até ${timeAmount(concentration[1])}`;

  return timeAmount(text);
}

/** "10 minutes" -> "10 minutos"; deixa o resto como está. */
function timeAmount(text: string): string {
  return text
    .replace(/\b(\d+) minute(s)?\b/gi, (_, amount) => timeUnit(amount, 'minute'))
    .replace(/\b(\d+) hour(s)?\b/gi, (_, amount) => timeUnit(amount, 'hour'))
    .replace(/\b(\d+) day(s)?\b/gi, (_, amount) => timeUnit(amount, 'day'))
    .replace(/\b(\d+) round(s)?\b/gi, (_, amount) => timeUnit(amount, 'round'))
    .replace(/\b(\d+) year(s)?\b/gi, (_, amount) => timeUnit(amount, 'year'));
}

/** "1º nível · Evocação · ritual · concentração" para a linha de meta. */
export function spellMeta(spell: {
  level: number;
  school: string;
  ritual: boolean;
  concentration: boolean;
}): string {
  const parts = [levelText(spell.level)];
  if (spell.school) parts.push(schoolText(spell.school));
  if (spell.ritual) parts.push('ritual');
  if (spell.concentration) parts.push('concentração');
  return parts.join(' · ');
}

/** Nome em português quando a magia já foi traduzida. */
export function spellName(spell: {
  name: string;
  /** Na lista: nome traduzido sem o `body`, que só vem na ficha. */
  translated_name?: string | null;
  translation?: { name?: string };
}): string {
  return pick(spell.translation?.name ?? spell.translated_name, spell.name);
}

// ---------------------------------------------------------------------------
// Vocabulário da ficha
// ---------------------------------------------------------------------------

/** `m`/`r` do livro quando a magia pede jogada de ataque. */
const ATTACK_MODES: Record<string, string> = {
  m: 'corpo a corpo',
  r: 'à distância',
};

/** Atributo do teste de resistência, em minúsculas para caber na linha. */
const SAVING_THROWS: Record<string, string> = Object.fromEntries(
  Object.entries(ABILITIES).map(([key, ability]) => [key, ability.label.toLowerCase()]),
);

/** Lista de códigos com o nome em português; desconhecido volta como veio. */
function nameList(values: string[], names: Record<string, string>): string {
  return values.map((value) => names[value] ?? value).join(', ');
}

/** "corpo a corpo, à distância". */
export function attackText(modes: string[]): string {
  return nameList(modes, ATTACK_MODES);
}

/** "destreza, sabedoria". */
export function savingThrowText(abilities: string[]): string {
  return nameList(abilities, SAVING_THROWS);
}

/** "radiante, necromântico". */
export function damageText(types: string[]): string {
  return nameList(types, DAMAGE_TYPES);
}

/** "caído, impedido". */
export function conditionsText(keys: string[]): string {
  return nameList(keys, CONDITIONS);
}
