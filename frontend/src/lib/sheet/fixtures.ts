/**
 * Texto do livro num tipo utilizável pelos testes.
 *
 * As fixtures são linhas reais do catálogo, reduzidas ao que as fontes leem
 * (sem os textos longos de apresentação e de característica) para o teste
 * seguir legível. O import de JSON do TypeScript infere o literal, e não o DTO,
 * então a conversão passa por `unknown` de propósito.
 */
import type { DndBackground, DndClass, DndSpecies } from '../types';
import barbarian from './__fixtures__/barbarian.json';
import cleric from './__fixtures__/cleric.json';
import fighter from './__fixtures__/fighter.json';
import warlock from './__fixtures__/warlock.json';
import wizard from './__fixtures__/wizard.json';
import dwarf from './__fixtures__/dwarf.json';
import soldier from './__fixtures__/soldier.json';

/** Bárbaro do PHB 2024 (d12, FOR/CON, equipamento A/B). */
export const BARBARIAN = barbarian as unknown as DndClass;

/** Mago do PHB 2024 (d6, INT, conjurador pleno). */
export const WIZARD = wizard as unknown as DndClass;

/** Clérigo do PHB 2024: domínios com magias concedidas. */
export const CLERIC = cleric as unknown as DndClass;

/** Guerreiro do PHB 2024: Cavaleiro Arcano (conjura 1/3) e Psi Warrior (dados). */
export const FIGHTER = fighter as unknown as DndClass;

/** Bruxo do PHB 2024 (magia de pacto, sem coluna por nível de magia). */
export const WARLOCK = warlock as unknown as DndClass;

/** Anão: tamanho único, 9 m, sem perícia à escolha. */
export const DWARF = dwarf as unknown as DndSpecies;

/** Soldado: duas perícias fixas, dois blocos de atributo, talento e A/B. */
export const SOLDIER = soldier as unknown as DndBackground;

/** Cópia de uma classe com os campos de um caso (o fixture nunca é mutado). */
export function classWith(base: DndClass, patch: Partial<DndClass>): DndClass {
  return { ...base, ...patch };
}
