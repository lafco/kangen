/**
 * Vocabulário e unidades da ficha de magia em português.
 *
 * O catálogo guarda o texto do livro em inglês e as distâncias em pés (unidade
 * do original), como o bestiário; aqui ficam as tabelas de-para do vocabulário
 * fixo (escola, frequência de conjuração) e a conversão para metros.
 */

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
  const text = range.trim();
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

/** Tempo de conjuração: "1 ação", "1 reação, que você usa quando…". */
export function castingTimeText(casingTime: string): string {
  const text = casingTime.trim();
  if (!text) return '';
  return text
    .replace(/^(\d+) bonus action/i, '$1 ação bônus')
    .replace(/^(\d+) action/i, '$1 ação')
    .replace(/^(\d+) reaction/i, '$1 reação')
    .replace(/^(\d+) minute/i, '$1 minuto')
    .replace(/^(\d+) hour/i, '$1 hora')
    .replace(/, which you take when/i, ', que você usa quando')
    .replace(/, which you take/i, ', que você usa');
}

/** Duração: "Instantânea", "Concentração, até 1 minuto". */
export function durationText(duration: string): string {
  const text = duration.trim();
  if (!text) return '';

  const fixed: Record<string, string> = {
    Instantaneous: 'Instantânea',
    Permanent: 'Permanente',
    Special: 'Especial',
    'Until dispelled': 'Até ser dissipada',
    'Until dispelled or triggered': 'Até ser dissipada ou acionada',
  };
  if (fixed[text]) return fixed[text];

  const singular = (amount: string, unit: string): string => {
    const names: Record<string, [string, string]> = {
      minute: ['minuto', 'minutos'],
      hour: ['hora', 'horas'],
      day: ['dia', 'dias'],
      round: ['rodada', 'rodadas'],
      year: ['ano', 'anos'],
    };
    const [one, many] = names[unit] ?? [unit, `${unit}s`];
    return `${amount} ${amount === '1' ? one : many}`;
  };

  // "Concentration, up to 10 minutes"
  const concentration = /^Concentration, up to (.+)$/.exec(text);
  if (concentration) return `Concentração, até ${timeAmount(concentration[1], singular)}`;

  return timeAmount(text, singular);
}

/** "10 minutes" -> "10 minutos"; deixa o resto como está. */
function timeAmount(text: string, singular: (amount: string, unit: string) => string): string {
  return text
    .replace(/\b(\d+) minute(s)?\b/gi, (_, amount) => singular(amount, 'minute'))
    .replace(/\b(\d+) hour(s)?\b/gi, (_, amount) => singular(amount, 'hour'))
    .replace(/\b(\d+) day(s)?\b/gi, (_, amount) => singular(amount, 'day'))
    .replace(/\b(\d+) round(s)?\b/gi, (_, amount) => singular(amount, 'round'))
    .replace(/\b(\d+) year(s)?\b/gi, (_, amount) => singular(amount, 'year'));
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
export function spellName(spell: { name: string; translation?: { name?: string } }): string {
  return spell.translation?.name?.trim() || spell.name;
}
