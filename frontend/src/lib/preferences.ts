/**
 * Preferências de exibição aplicadas como variáveis CSS/classes no <html>.
 * O painel de Configurações altera o estado no `store` e um `$effect` (App)
 * chama `applyPreferences` para refletir tudo na interface.
 */

export interface SizePreset {
  pad: string;
  gap: string;
  font: string;
}

/** Tamanho do card na visão de Board. */
export const BOARD_SIZES: Record<string, SizePreset> = {
  compact: { pad: '7px', gap: '6px', font: '13px' },
  normal: { pad: '10px', gap: '8px', font: '14px' },
  comfortable: { pad: '14px', gap: '10px', font: '15px' },
};

/** Tamanho do card na Agenda (calendário). */
export const AGENDA_SIZES: Record<string, SizePreset> = {
  compact: { pad: '3px 6px', gap: '2px', font: '12px' },
  normal: { pad: '6px 8px', gap: '4px', font: '13px' },
  comfortable: { pad: '9px 10px', gap: '6px', font: '14px' },
};

/** Raio da borda dos balões. */
export const BADGE_RADII: Record<string, string> = {
  pill: '999px',
  rounded: '6px',
  square: '2px',
};

/** Tipo de exibição das seções (colunas do Board). */
export interface SectionDisplay {
  width: string;
  pad: string;
  gap: string;
  surface: string;
  outline: string;
}

export const SECTION_DISPLAYS: Record<string, SectionDisplay> = {
  columns: {
    width: '280px',
    pad: '10px',
    gap: '8px',
    surface: 'var(--panel)',
    outline: 'var(--border)',
  },
  compact: {
    width: '224px',
    pad: '8px',
    gap: '6px',
    surface: 'var(--panel)',
    outline: 'var(--border)',
  },
  wide: {
    width: '340px',
    pad: '12px',
    gap: '10px',
    surface: 'var(--panel)',
    outline: 'var(--border)',
  },
  plain: {
    width: '280px',
    pad: '8px 6px',
    gap: '8px',
    surface: 'transparent',
    outline: 'transparent',
  },
};

/** Tipo de exibição da barra lateral. */
export interface SidebarDisplay {
  width: string;
  pad: string;
  surface: string;
  border: string;
}

export const SIDEBAR_DISPLAYS: Record<string, SidebarDisplay> = {
  default: {
    width: '240px',
    pad: '16px 12px',
    surface: 'var(--panel)',
    border: 'var(--border)',
  },
  compact: {
    width: '184px',
    pad: '12px 8px',
    surface: 'var(--panel)',
    border: 'var(--border)',
  },
  wide: {
    width: '300px',
    pad: '18px 16px',
    surface: 'var(--panel)',
    border: 'var(--border)',
  },
  minimal: {
    width: '240px',
    pad: '16px 12px',
    surface: 'transparent',
    border: 'transparent',
  },
};

/** Densidade das células do calendário (mês). */
export const CALENDAR_DENSITIES: Record<string, { minHeight: string }> = {
  compact: { minHeight: '80px' },
  normal: { minHeight: '110px' },
  comfortable: { minHeight: '150px' },
};

/** Temas (paletas) disponíveis. As cores vivem em `app.css` como classes. */
export const THEMES = [
  { id: 'midnight', label: 'Meia-noite (padrão)' },
  { id: 'graphite', label: 'Grafite' },
  { id: 'nord', label: 'Nord' },
  { id: 'light', label: 'Claro' },
] as const;

/** Cores de destaque prontas (aplicadas em `--accent`). */
export const ACCENT_PRESETS = [
  { id: 'blue', label: 'Azul', color: '#4f8cff' },
  { id: 'indigo', label: 'Índigo', color: '#7c6cff' },
  { id: 'violet', label: 'Violeta', color: '#a855f7' },
  { id: 'pink', label: 'Rosa', color: '#ec4899' },
  { id: 'red', label: 'Vermelho', color: '#ef4444' },
  { id: 'orange', label: 'Laranja', color: '#f97316' },
  { id: 'amber', label: 'Âmbar', color: '#f59e0b' },
  { id: 'green', label: 'Verde', color: '#22c55e' },
  { id: 'teal', label: 'Verde-água', color: '#14b8a6' },
  { id: 'cyan', label: 'Ciano', color: '#06b6d4' },
];

export interface Preferences {
  boardCardSize: string;
  agendaCardSize: string;
  badgeStyle: string;
  badgeRadius: string;
  fontSize: number;
  fontWeight: number;
  sectionDisplay: string;
  sidebarDisplay: string;
  calendarDensity: string;
  calendarShowWeekends: boolean;
  theme: string;
  accentColor: string;
}

/** Aplica as preferências no elemento raiz (variáveis + classes de estilo). */
export function applyPreferences(root: HTMLElement, prefs: Preferences): void {
  root.style.setProperty('--font-size-app', `${prefs.fontSize}px`);
  root.style.setProperty('--font-weight-app', String(prefs.fontWeight));

  const board = BOARD_SIZES[prefs.boardCardSize] ?? BOARD_SIZES.normal;
  root.style.setProperty('--board-card-pad', board.pad);
  root.style.setProperty('--board-card-gap', board.gap);
  root.style.setProperty('--board-card-font', board.font);

  const agenda = AGENDA_SIZES[prefs.agendaCardSize] ?? AGENDA_SIZES.normal;
  root.style.setProperty('--agenda-card-pad', agenda.pad);
  root.style.setProperty('--agenda-card-gap', agenda.gap);
  root.style.setProperty('--agenda-card-font', agenda.font);

  root.style.setProperty('--badge-radius', BADGE_RADII[prefs.badgeRadius] ?? '999px');
  for (const style of ['outline', 'soft', 'solid', 'ghost']) {
    root.classList.toggle(`badge-style-${style}`, prefs.badgeStyle === style);
  }

  // Seções (colunas do Board).
  const section = SECTION_DISPLAYS[prefs.sectionDisplay] ?? SECTION_DISPLAYS.columns;
  root.style.setProperty('--section-width', section.width);
  root.style.setProperty('--section-pad', section.pad);
  root.style.setProperty('--section-gap', section.gap);
  root.style.setProperty('--section-surface', section.surface);
  root.style.setProperty('--section-outline', section.outline);

  // Barra lateral.
  const sidebar = SIDEBAR_DISPLAYS[prefs.sidebarDisplay] ?? SIDEBAR_DISPLAYS.default;
  root.style.setProperty('--sidebar-width', sidebar.width);
  root.style.setProperty('--sidebar-pad', sidebar.pad);
  root.style.setProperty('--sidebar-surface', sidebar.surface);
  root.style.setProperty('--sidebar-border', sidebar.border);

  // Calendário.
  const density = CALENDAR_DENSITIES[prefs.calendarDensity] ?? CALENDAR_DENSITIES.normal;
  root.style.setProperty('--calendar-min-height', density.minHeight);
  root.classList.toggle('calendar-no-weekends', !prefs.calendarShowWeekends);

  // Tema (paleta) e esquema de cores nativo.
  for (const theme of THEMES) {
    root.classList.toggle(`theme-${theme.id}`, prefs.theme === theme.id);
  }
  root.style.colorScheme = prefs.theme === 'light' ? 'light' : 'dark';

  // Cor de destaque (o `--accent-soft` deriva dela no CSS).
  root.style.setProperty('--accent', prefs.accentColor);
}
