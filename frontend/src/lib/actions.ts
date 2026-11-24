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

/**
 * Campo de ficha: liga/desliga `readonly` (ou `disabled`, em checkbox), tira do
 * alcance do Tab quando só leitura, e avisa o pai no duplo clique e na saída do
 * campo. O visual de leitura vem do atributo, no CSS da ficha.
 *
 * O nó vai junto no `onStart` porque um grupo (moedas, espaços de magia) tem
 * vários campos com a mesma chave: quem recebe o aviso precisa saber qual deles
 * foi clicado para focar o certo.
 */
export const sheetField: Action<
  HTMLElement,
  {
    key: string;
    editable: boolean;
    onStart?: (node: HTMLElement) => void;
    onEnd?: () => void;
  }
> = (node, params) => {
  let current = params;

  function apply() {
    const { key, editable } = current;
    node.dataset.field = key;
    node.tabIndex = editable ? 0 : -1;
    if (node instanceof HTMLInputElement) {
      if (node.type === 'checkbox') node.disabled = !editable;
      else node.readOnly = !editable;
    } else if (node instanceof HTMLTextAreaElement) {
      node.readOnly = !editable;
    }
  }

  function onDblClick() {
    current.onStart?.(node);
  }

  function onBlur() {
    current.onEnd?.();
  }

  apply();
  node.addEventListener('dblclick', onDblClick);
  node.addEventListener('blur', onBlur);

  return {
    update(next: typeof params) {
      current = next;
      apply();
    },
    destroy() {
      node.removeEventListener('dblclick', onDblClick);
      node.removeEventListener('blur', onBlur);
    },
  };
};

/**
 * Cresce um `<textarea>` conforme o conteúdo, só na vertical. O teto de altura e
 * a rolagem vêm do CSS (`max-height` em `app.css`, ajustável por componente com
 * `--textarea-max`); o resize manual fica desligado (`resize: none`), então a
 * largura nunca muda. O parâmetro é o valor exibido: quando ele muda por fora do
 * campo (`bind:value` com carregamento assíncrono), a altura é recalculada.
 */
export const autoGrow: Action<HTMLTextAreaElement, unknown> = (node) => {
  const style = getComputedStyle(node);
  /** Altura de borda: `scrollHeight` não a inclui e o CSS usa `border-box`. */
  const border = parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
  /** Altura natural (`rows`/`min-height`): o campo nunca fica menor que isso. */
  const floor = node.offsetHeight;
  let width = node.clientWidth;

  function grow() {
    node.style.height = 'auto';
    const full = node.scrollHeight + (Number.isFinite(border) ? border : 0);
    node.style.height = `${Math.max(full, floor)}px`;
  }

  grow();
  node.addEventListener('input', grow);
  const resizeObserver = new ResizeObserver(() => {
    // Só a mudança de largura interessa: a altura é consequência do `grow`.
    if (node.clientWidth === width) return;
    width = node.clientWidth;
    grow();
  });
  resizeObserver.observe(node);

  return {
    update() {
      grow();
    },
    destroy() {
      node.removeEventListener('input', grow);
      resizeObserver.disconnect();
    },
  };
};
