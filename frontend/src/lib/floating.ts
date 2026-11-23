import type { Action } from 'svelte/action';

/**
 * Camada dos menus flutuantes (listas do fuzzy, popovers ancorados num campo).
 *
 * A escala do app (`--z-*` em `app.css`) vai até 2200: ficha em 100/110, card
 * do catálogo em 2050, diálogo em 2200. O menu de um campo dentro de uma ficha
 * precisa ficar acima de tudo isso, senão a lista some atrás do modal.
 */
export const MENU_Z_INDEX = 3000;

/**
 * Move o nó para fora da árvore do componente (o `body`, por padrão).
 *
 * É o que permite o menu escapar do `overflow` do modal: a lista é recortada
 * pelo corpo rolável da ficha enquanto é filha dele. Como o menu continua com
 * as classes que o Svelte escopa, o estilo não muda ao mudar de pai.
 */
export const portal: Action<HTMLElement, HTMLElement | undefined> = (node, target) => {
  let host = target ?? document.body;
  host.appendChild(node);

  return {
    update(next) {
      const desired = next ?? document.body;
      if (desired === host) return;
      host = desired;
      host.appendChild(node);
    },
    destroy() {
      // `{#if}` também remove o nó; `remove()` é idempotente e não estoura.
      node.remove();
    },
  };
};

export interface FloatMenuParams {
  /** Campo que ancora a lista (o próprio input). */
  anchor: HTMLElement;
  /** Distância entre o campo e a lista, em pixels. */
  gap?: number;
  /** Altura máxima desejada; o espaço livre abaixo (ou acima) manda. */
  maxHeight?: number;
}

/** Altura mínima útil da lista: menos que isso não mostra nem três opções. */
const MIN_HEIGHT = 96;

/** Largura mínima: um campo estreito não deixa a lista ilegível. */
const MIN_WIDTH = 220;

/**
 * Precisa a lista ancorada no campo, em coordenadas de tela (`fixed`).
 *
 * Abaixo do campo por padrão; vira para cima quando não há espaço e acima há
 * mais. O `max-height` acompanha o espaço livre, então a lista nunca passa da
 * borda da janela: em vez de sumir atrás do rodapé do modal, ela rola.
 */
export const floatMenu: Action<HTMLElement, FloatMenuParams> = (node, params) => {
  let current = params;
  let frame = 0;

  function place() {
    frame = 0;
    const { anchor, gap = 6, maxHeight = 320 } = current;
    if (!anchor.isConnected) return;

    const rect = anchor.getBoundingClientRect();
    const viewportH = window.innerHeight;
    const viewportW = window.innerWidth;
    const margin = 8;

    // Espaço livre dos dois lados. `scrollHeight` mede o conteúdo inteiro,
    // independente do `max-height` que aplicamos aqui: comparar com
    // `offsetHeight` daria um laço com o próprio ajuste.
    const below = viewportH - rect.bottom - gap - margin;
    const above = rect.top - gap - margin;
    const flip = node.scrollHeight > below && above > below;
    const space = Math.max(MIN_HEIGHT, Math.min(maxHeight, flip ? above : below));

    const width = Math.min(Math.max(rect.width, MIN_WIDTH), viewportW - 2 * margin);
    const left = Math.min(Math.max(rect.left, margin), viewportW - margin - width);

    node.style.left = `${left}px`;
    node.style.width = `${width}px`;
    node.style.maxHeight = `${space}px`;
    if (flip) {
      node.style.top = 'auto';
      node.style.bottom = `${viewportH - rect.top + gap}px`;
    } else {
      node.style.bottom = 'auto';
      node.style.top = `${rect.bottom + gap}px`;
    }
  }

  function schedule() {
    if (frame) return;
    frame = requestAnimationFrame(place);
  }

  node.style.position = 'fixed';
  node.style.zIndex = String(MENU_Z_INDEX);

  // Mudança de conteúdo (o filtro encurta a lista) e mudança do campo
  // (o modal rola, a janela muda de tamanho) reposicionam o menu.
  const observer = new ResizeObserver(schedule);
  observer.observe(node);
  observer.observe(current.anchor);
  window.addEventListener('resize', schedule);
  // `capture`: qualquer contêiner rolável entre o campo e a janela.
  window.addEventListener('scroll', schedule, true);
  // Mede já (a action roda com as opções no DOM) e de novo no próximo quadro,
  // para o menu não nascer sem posição.
  place();
  schedule();

  return {
    update(next) {
      if (next.anchor !== current.anchor) {
        observer.unobserve(current.anchor);
        observer.observe(next.anchor);
      }
      current = next;
      schedule();
    },
    destroy() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
    },
  };
};
