/**
 * Fontes disponíveis para testar a tipografia da interface.
 * Carregadas do Google Fonts no `index.html`.
 * Remover as não escolhidas ao fixar a definitiva.
 */
export interface FontChoice {
  id: string;
  label: string;
  stack: string;
}

export const FONTS: FontChoice[] = [
  { id: 'noto-sans', label: 'Noto Sans (padrão)', stack: "'Noto Sans', system-ui, sans-serif" },
  { id: 'figtree', label: 'Figtree', stack: "'Figtree', system-ui, sans-serif" },
  {
    id: 'plus-jakarta-sans',
    label: 'Plus Jakarta Sans',
    stack: "'Plus Jakarta Sans', system-ui, sans-serif",
  },
  { id: 'manrope', label: 'Manrope', stack: "'Manrope', system-ui, sans-serif" },
  { id: 'outfit', label: 'Outfit', stack: "'Outfit', system-ui, sans-serif" },
  { id: 'sora', label: 'Sora', stack: "'Sora', system-ui, sans-serif" },
  { id: 'dm-sans', label: 'DM Sans', stack: "'DM Sans', system-ui, sans-serif" },
  { id: 'public-sans', label: 'Public Sans', stack: "'Public Sans', system-ui, sans-serif" },
  { id: 'barlow', label: 'Barlow', stack: "'Barlow', system-ui, sans-serif" },
  { id: 'rubik', label: 'Rubik', stack: "'Rubik', system-ui, sans-serif" },
  { id: 'karla', label: 'Karla', stack: "'Karla', system-ui, sans-serif" },
  { id: 'mulish', label: 'Mulish', stack: "'Mulish', system-ui, sans-serif" },
  { id: 'archivo', label: 'Archivo', stack: "'Archivo', system-ui, sans-serif" },
  { id: 'urbanist', label: 'Urbanist', stack: "'Urbanist', system-ui, sans-serif" },
  { id: 'be-vietnam-pro', label: 'Be Vietnam Pro', stack: "'Be Vietnam Pro', system-ui, sans-serif" },
  {
    id: 'red-hat-display',
    label: 'Red Hat Display',
    stack: "'Red Hat Display', system-ui, sans-serif",
  },
  {
    id: 'instrument-sans',
    label: 'Instrument Sans',
    stack: "'Instrument Sans', system-ui, sans-serif",
  },
  {
    id: 'hanken-grotesk',
    label: 'Hanken Grotesk',
    stack: "'Hanken Grotesk', system-ui, sans-serif",
  },
  { id: 'albert-sans', label: 'Albert Sans', stack: "'Albert Sans', system-ui, sans-serif" },
  {
    id: 'schibsted-grotesk',
    label: 'Schibsted Grotesk',
    stack: "'Schibsted Grotesk', system-ui, sans-serif",
  },
  { id: 'onest', label: 'Onest', stack: "'Onest', system-ui, sans-serif" },
];

/** Resolve o `font-family` a partir do id escolhido. */
export function fontStack(id: string): string {
  return FONTS.find((f) => f.id === id)?.stack ?? FONTS[0].stack;
}
