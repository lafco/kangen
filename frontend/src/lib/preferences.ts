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

export interface Preferences {
  boardCardSize: string;
  agendaCardSize: string;
  badgeStyle: string;
  badgeRadius: string;
  fontSize: number;
  fontWeight: number;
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
}
