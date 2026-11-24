/**
 * Textos curtos das prévias da ficha ("FOR, DES", "Leves, Médias").
 *
 * Ficam junto das fontes porque são o mesmo vocabulário: código do livro ou
 * chave da ficha virando a linha que o modal mostra na pendência e no resumo.
 */
import { abilityShort, skillLabel } from '../classes';
import { ARMOR_TRAINING_OPTIONS } from '../dnd';
import type { Ability, ArmorTraining, SkillKey } from '../types';

/** "FOR, DES" — texto curto das resistências para a prévia. */
export function savingThrowsText(abilities: Ability[]): string {
  return abilities.map(abilityShort).join(', ');
}

/** "Leves, Médias" — texto curto do treinamento de armadura. */
export function armorText(keys: ArmorTraining[]): string {
  return keys
    .map((key) => ARMOR_TRAINING_OPTIONS.find((option) => option.key === key)?.label ?? key)
    .join(', ');
}

/** "Intuição, Religião" — texto curto das perícias. */
export function skillsText(keys: SkillKey[]): string {
  return keys.map(skillLabel).join(', ');
}
