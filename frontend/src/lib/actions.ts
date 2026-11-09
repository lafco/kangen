import type { Action } from 'svelte/action';

/**
 * Foca o elemento ao montar. Substitui o atributo `autofocus`, evitando o aviso
 * de acessibilidade do Svelte. Com o parâmetro `false` (ex.: editor aberto pelo
 * toque no mobile), não foca — o teclado virtual não sobe sozinho.
 */
export const autofocus: Action<HTMLElement, boolean | undefined> = (node, enabled = true) => {
  if (enabled) node.focus();
};

/**
 * Atalhos de teclado para compositores de criação rápida (novo card, seção ou
 * projeto):
 *
 * - Enter (sem Shift) envia o formulário, como clicar no botão de confirmar.
 *   Em `<textarea>`, Shift+Enter continua inserindo quebra de linha.
 * - Escape cancela, chamando `onCancel`.
 */
export const composerKeys: Action<HTMLElement, () => void> = (node, onCancel) => {
  let cancel = onCancel;

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      cancel();
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      const form = node.closest('form');
      if (!(form instanceof HTMLFormElement)) return;
      event.preventDefault();
      form.requestSubmit();
    }
  }

  node.addEventListener('keydown', onKeydown);
  return {
    update(next: () => void) {
      cancel = next;
    },
    destroy() {
      node.removeEventListener('keydown', onKeydown);
    },
  };
};
