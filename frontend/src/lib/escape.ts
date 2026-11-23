/**
 * Camadas de `Escape`.
 *
 * A ficha do personagem, o card do catálogo aberto por cima dela e o recorte de
 * imagem respondem todos à mesma tecla. Com um listener `keydown` por
 * componente, uma tecla fechava a ficha e o card de uma vez, e a ordem dependia
 * de quem registrou primeiro. Aqui cada camada se registra com uma
 * profundidade, e a tecla vai só para a mais profunda.
 *
 * As profundidades acompanham a ordem visual (`--z-*` em `app.css`): quem
 * aparece por cima é quem responde ao `Esc`.
 */

/** Profundidade das camadas. Quanto maior, mais por cima. */
export const ESCAPE = {
  /** Base da página: busca, sessão da Mesa, nota aberta nas Notas. */
  page: 0,
  /** Ficha do personagem, ficha de NPC, modal da tarefa. */
  sheet: 10,
  /** Segundo andar sobre a ficha: a de NPC cobre a do personagem. */
  sheetRaised: 11,
  /** Ajuda dos atalhos (`?`): diálogo da página, abaixo dos cards do catálogo. */
  help: 15,
  /** Card do catálogo (magia, classe, espécie, antecedente, talento, item). */
  card: 20,
  /** Recorte de imagem e ajuda: por cima de qualquer card. */
  dialog: 30,
} as const;

/**
 * Trata a tecla. Devolve `false` para dizer que não fez nada — aí a próxima
 * camada abaixo tenta. Qualquer outro retorno conta como tratado, e o módulo
 * cancela o efeito padrão da tecla.
 */
export type EscapeHandler = (event: KeyboardEvent) => boolean | void;

interface Layer {
  depth: number;
  handle: EscapeHandler;
}

/** Ordenadas da mais rasa para a mais profunda; a última é a do topo. */
const layers: Layer[] = [];

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return;
  for (let index = layers.length - 1; index >= 0; index -= 1) {
    if (layers[index].handle(event) === false) continue;
    event.preventDefault();
    return;
  }
}

/**
 * Põe a camada na pilha e devolve a função que a tira. Usar dentro de
 * `$effect`: `$effect(() => { if (!open) return; return escapeLayer(...) })`.
 * Camadas de mesma profundidade são atendidas na ordem em que foram abertas.
 */
export function escapeLayer(depth: number, handle: EscapeHandler): () => void {
  const layer: Layer = { depth, handle };
  let index = layers.length;
  while (index > 0 && layers[index - 1].depth > depth) index -= 1;
  layers.splice(index, 0, layer);
  if (layers.length === 1) window.addEventListener('keydown', onKeydown);

  return () => {
    const at = layers.indexOf(layer);
    if (at === -1) return;
    layers.splice(at, 1);
    if (layers.length === 0) window.removeEventListener('keydown', onKeydown);
  };
}
