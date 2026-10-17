/**
 * Avatares disponíveis para os dois perfis.
 *
 * Cada perfil tem seu próprio conjunto de opções; os ids são persistidos nas
 * preferências locais.
 */

export const ME_AVATARS = [
  { id: 'appa', label: 'Appa (foto)' },
  { id: 'appa-svg', label: 'Appa (desenho)' },
  { id: 'momo', label: 'Momo' },
  { id: 'aang', label: 'Aang' },
  { id: 'air', label: 'Símbolo dos Nômades do Ar' },
] as const;

export const HER_AVATARS = [
  { id: 'panda', label: 'Panda roxo' },
  { id: 'bunny', label: 'Coelhinha' },
  { id: 'cat', label: 'Gatinha' },
  { id: 'flower', label: 'Flor rosa' },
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
