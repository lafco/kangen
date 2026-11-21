import type { MesaView } from './types';

/**
 * Abas da Mesa, em ordem de exibição e agrupadas pela tecla que as foca.
 *
 * É a fonte única: a Mesa monta a barra de abas daqui e o keymap global usa a
 * mesma ordem para andar de aba em aba (`[` / `]`) e para os atalhos de grupo
 * (`p`, `e`, `s`, `m`). Notas fica sem tecla e é alcançada andando.
 */
export type MesaTab = { id: MesaView; label: string };
export type MesaTabGroup = { key: string | null; tabs: MesaTab[] };

export const MESA_TAB_GROUPS: MesaTabGroup[] = [
  { key: 's', tabs: [{ id: 'sessoes', label: 'Sessões' }] },
  {
    key: 'p',
    tabs: [
      { id: 'pcs', label: 'PCs' },
      { id: 'npcs', label: 'NPCs' },
    ],
  },
  { key: 'e', tabs: [{ id: 'encontros', label: 'Encontros' }] },
  {
    key: 'm',
    tabs: [
      { id: 'itens', label: 'Itens' },
      { id: 'magias', label: 'Magias' },
      { id: 'bestiario', label: 'Bestiário' },
    ],
  },
  { key: null, tabs: [{ id: 'notas', label: 'Notas' }] },
];

/** Abas na ordem visual, sem os grupos: é a ordem do `[` / `]`. */
export const MESA_TAB_ORDER: MesaView[] = MESA_TAB_GROUPS.flatMap((group) =>
  group.tabs.map((tab) => tab.id),
);

/**
 * Id do campo de busca de cada aba. As abas de catálogo têm o próprio campo;
 * as demais usam a busca da Mesa (`mesa-search`).
 */
export const MESA_SEARCH_IDS: Partial<Record<MesaView, string>> = {
  itens: 'item-search',
  magias: 'spell-search',
  bestiario: 'bestiary-search',
};

/** Aba vizinha na ordem visual, com ciclo nas pontas. */
export function nextMesaTab(view: MesaView, direction: number): MesaView {
  const index = MESA_TAB_ORDER.indexOf(view);
  const size = MESA_TAB_ORDER.length;
  const next = index === -1 ? 0 : (((index + direction) % size) + size) % size;
  return MESA_TAB_ORDER[next];
}
