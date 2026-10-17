/**
 * Avatares disponíveis para os dois perfis.
 *
 * Cada perfil tem seu próprio conjunto de opções; os ids são persistidos nas
 * preferências locais.
 */

export const ME_AVATARS = [{ id: 'appa', label: 'Appa (foto)' }] as const;

export const HER_AVATARS = [
  { id: 'bob-normal', label: 'Bob normal' },
  { id: 'bob-musculoso', label: 'Bob musculoso' },
  { id: 'bob-pensativo', label: 'Bob pensativo' },
  { id: 'bob-gary-lambendo', label: 'Bob com Gary lambendo' },
] as const;

export type MeAvatar = (typeof ME_AVATARS)[number]['id'];
export type HerAvatar = (typeof HER_AVATARS)[number]['id'];
export type AvatarId = MeAvatar | HerAvatar;

export function isMeAvatar(value: unknown): value is MeAvatar {
  return ME_AVATARS.some((option) => option.id === value);
}

export function isHerAvatar(value: unknown): value is HerAvatar {
  return HER_AVATARS.some((option) => option.id === value);
}
