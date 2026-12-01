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

/** Raio da borda dos balões (e dos chips de categoria). */
export const BADGE_RADII: Record<string, string> = {
  pill: '999px',
  rounded: '6px',
  square: '2px',
};

/** Largura/espacamento das seções (colunas do Board). */
export interface SectionWidth {
  width: string;
  pad: string;
  gap: string;
}

export const SECTION_WIDTHS: Record<string, SectionWidth> = {
  compact: { width: '224px', pad: '8px', gap: '6px' },
  normal: { width: '280px', pad: '10px', gap: '8px' },
  wide: { width: '340px', pad: '12px', gap: '10px' },
};

/** Espaçamento entre as colunas (seções) do Board, em px. */
export interface ColumnGap {
  gap: string;
}

export const SECTION_COLUMN_GAPS: Record<string, ColumnGap> = {
  none: { gap: '0px' },
  tight: { gap: '4px' },
  compact: { gap: '8px' },
  normal: { gap: '14px' },
  wide: { gap: '22px' },
};

/** Fundo das seções: com painel ou sem fundo (minimal). */
export interface SectionSurface {
  surface: string;
  outline: string;
}

export const SECTION_SURFACES: Record<string, SectionSurface> = {
  panel: { surface: 'var(--panel)', outline: 'var(--border)' },
  transparent: { surface: 'transparent', outline: 'transparent' },
};

/** Largura/espacamento da barra lateral. */
export interface SidebarWidth {
  width: string;
  pad: string;
}

export const SIDEBAR_WIDTHS: Record<string, SidebarWidth> = {
  compact: { width: '184px', pad: '12px 8px' },
  normal: { width: '240px', pad: '16px 12px' },
  wide: { width: '300px', pad: '18px 16px' },
};

/** Fundo da barra lateral: com painel ou sem fundo (minimal). */
export interface SidebarSurface {
  surface: string;
  border: string;
}

export const SIDEBAR_SURFACES: Record<string, SidebarSurface> = {
  panel: { surface: 'var(--panel)', border: 'var(--border)' },
  transparent: { surface: 'transparent', border: 'transparent' },
};

/** Densidade das células do calendário (mês): espaçamento interno e entre dias. */
export const CALENDAR_DENSITIES: Record<string, { pad: string; gap: string }> = {
  compact: { pad: '4px', gap: '4px' },
  normal: { pad: '6px', gap: '6px' },
  comfortable: { pad: '10px', gap: '8px' },
};

/**
 * Altura de cada semana na visão "mês com rolagem", em fração da altura do
 * calendário. A grade padrão mostra a semana em ~17% (6 semanas na tela), então
 * cada valor é o múltiplo dessa linha: 1,5x = 25%, 2x = 33%, 3x = 50%.
 * `focus` deixa a semana quase sozinha, com as vizinhas como faixas finas.
 */
export const CALENDAR_WEEK_HEIGHTS: Record<string, string> = {
  '1.5x': 'max(120px, 25%)',
  '1.75x': 'max(130px, 29%)',
  '2x': 'max(140px, 33%)',
  '2.5x': 'max(155px, 42%)',
  '3x': 'max(170px, 50%)',
  focus: 'max(200px, 72%)',
};

/** Estilos do seletor Board/Calendário. */
export const VIEW_SWITCH_STYLES = [
  { id: 'segmented', label: 'Segmentado (pílula)' },
  { id: 'ghost', label: 'Discreto (sublinhado)' },
  { id: 'icons', label: 'Ícones' },
] as const;

/** Temas (paletas) disponíveis. As cores vivem em `app.css` como classes. */
export const THEMES = [
  { id: 'midnight', label: 'Meia-noite' },
  { id: 'graphite', label: 'Grafite (padrão)' },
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
  categoryStyle: string;
  categoryRadius: string;
  fontSize: number;
  fontWeight: number;
  sectionWidth: string;
  sectionColumnGap: string;
  sectionSurface: string;
  sidebarWidth: string;
  sidebarSurface: string;
  calendarDensity: string;
  calendarShowWeekends: boolean;
  calendarWeekHeight: string;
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
  root.style.setProperty(
    '--category-radius',
    BADGE_RADII[prefs.categoryRadius] ?? '999px',
  );
  for (const style of ['outline', 'soft', 'solid', 'ghost']) {
    root.classList.toggle(`badge-style-${style}`, prefs.badgeStyle === style);
    root.classList.toggle(`category-style-${style}`, prefs.categoryStyle === style);
  }

  // Seções (colunas do Board).
  const sectionWidth = SECTION_WIDTHS[prefs.sectionWidth] ?? SECTION_WIDTHS.normal;
  root.style.setProperty('--section-width', sectionWidth.width);
  root.style.setProperty('--section-pad', sectionWidth.pad);
  root.style.setProperty('--section-gap', sectionWidth.gap);
  // Espaçamento entre as colunas do Board.
  const columnGap =
    SECTION_COLUMN_GAPS[prefs.sectionColumnGap] ?? SECTION_COLUMN_GAPS.compact;
  root.style.setProperty('--section-column-gap', columnGap.gap);
  const sectionSurface = SECTION_SURFACES[prefs.sectionSurface] ?? SECTION_SURFACES.panel;
  root.style.setProperty('--section-surface', sectionSurface.surface);
  root.style.setProperty('--section-outline', sectionSurface.outline);

  // Barra lateral.
  const sidebarWidth = SIDEBAR_WIDTHS[prefs.sidebarWidth] ?? SIDEBAR_WIDTHS.normal;
  root.style.setProperty('--sidebar-width', sidebarWidth.width);
  root.style.setProperty('--sidebar-pad', sidebarWidth.pad);
  const sidebarSurface = SIDEBAR_SURFACES[prefs.sidebarSurface] ?? SIDEBAR_SURFACES.panel;
  root.style.setProperty('--sidebar-surface', sidebarSurface.surface);
  root.style.setProperty('--sidebar-border', sidebarSurface.border);

  // Calendário.
  const density = CALENDAR_DENSITIES[prefs.calendarDensity] ?? CALENDAR_DENSITIES.normal;
  root.style.setProperty('--calendar-cell-pad', density.pad);
  root.style.setProperty('--calendar-gap', density.gap);
  root.style.setProperty(
    '--calendar-week-height',
    CALENDAR_WEEK_HEIGHTS[prefs.calendarWeekHeight] ?? CALENDAR_WEEK_HEIGHTS['2x'],
  );
  root.classList.toggle('calendar-no-weekends', !prefs.calendarShowWeekends);

  // Tema (paleta) e esquema de cores nativo.
  for (const theme of THEMES) {
    root.classList.toggle(`theme-${theme.id}`, prefs.theme === theme.id);
  }
  root.style.colorScheme = prefs.theme === 'light' ? 'light' : 'dark';

  // Cor de destaque (o `--accent-soft` deriva dela no CSS).
  root.style.setProperty('--accent', prefs.accentColor);
}
