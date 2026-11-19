import type { NpcAttitude, NpcSheet, NpcStatus } from './types';

/** Atitudes de um NPC, na ordem em que o seletor as mostra. */
export const NPC_ATTITUDES: { value: NpcAttitude; label: string }[] = [
  { value: 'ally', label: 'Aliado' },
  { value: 'friendly', label: 'Simpático' },
  { value: 'neutral', label: 'Neutro' },
  { value: 'hostile', label: 'Hostil' },
  { value: 'unknown', label: 'Desconhecido' },
];

/** Situação do NPC na ficção (não mexe no `completed` do card). */
export const NPC_STATUSES: { value: NpcStatus; label: string }[] = [
  { value: 'alive', label: 'Vivo' },
  { value: 'dead', label: 'Morto' },
  { value: 'missing', label: 'Desaparecido' },
];

export function attitudeLabel(attitude: NpcAttitude): string {
  return NPC_ATTITUDES.find((item) => item.value === attitude)?.label ?? 'Desconhecido';
}

export function statusLabel(status: NpcStatus): string {
  return NPC_STATUSES.find((item) => item.value === status)?.label ?? 'Vivo';
}

/**
 * Linha de identificação do NPC no card: ocupação, com a facção e o local como
 * reserva (os dois são vínculos a cards e aparecem como chip à parte).
 */
export function npcIdentityLine(sheet: NpcSheet): string {
  return (
    sheet.occupation.trim() ||
    sheet.faction_title?.trim() ||
    sheet.place_title?.trim() ||
    ''
  );
}
