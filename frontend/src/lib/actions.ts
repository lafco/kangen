import type { Action } from 'svelte/action';

/**
 * Foca o elemento ao montar. Substitui o atributo `autofocus`, evitando o aviso
 * de acessibilidade do Svelte.
 */
export const autofocus: Action<HTMLElement> = (node) => {
  node.focus();
};
