<script lang="ts">
  import type { FuzzyOption } from '../fuzzy.js';
  import FuzzySelect from './FuzzySelect.svelte';
  import Icon from './Icon.svelte';

  /**
   * Lista de itens do catálogo dentro de uma ficha ou de um encontro.
   *
   * O mesmo componente serve o equipamento da ficha de PC e o loot do
   * encontro: chips pequenos, um por item (não por unidade), com a quantidade
   * no próprio chip e a busca "fuzzy" do catálogo logo abaixo. Clicar no nome
   * abre o item como se estivesse na aba Itens — é como se consulta o que ele
   * faz —, e o vínculo com o catálogo aparece na borda do chip.
   */
  interface ChipItem {
    /** Linha da lista (entrada da ficha, item do loot). */
    id: string;
    /** Item do catálogo; `null` = texto do livro sem vínculo. */
    itemId: string | null;
    name: string;
    quantity: number;
  }

  let {
    items,
    options,
    editable = false,
    label = 'Itens',
    placeholder = 'Adicionar item do catálogo',
    emptyText = 'Nenhum item encontrado',
    emptyLabel = 'Nenhum item',
    onAdd,
    onOpen,
    onQuantity,
    onRemove,
    onRemoveOne,
  }: {
    items: ChipItem[];
    /** Catálogo no formato do `FuzzySelect`. */
    options: FuzzyOption[];
    /**
     * Edita os chips (quantidade e remoção) e mostra a busca do catálogo. A
     * ficha liga isso no modo de edição e também no "+" da leitura.
     */
    editable?: boolean;
    /** Nome acessível da lista de chips. */
    label?: string;
    placeholder?: string;
    emptyText?: string;
    /** Texto quando não há nenhum item, no modo de edição. */
    emptyLabel?: string;
    onAdd: (itemId: string) => void;
    /** Clique no nome de um item vinculado ao catálogo. */
    onOpen: (itemId: string) => void;
    /** Nova quantidade (mínimo 1, garantido aqui). */
    onQuantity: (id: string, quantity: number) => void;
    onRemove: (id: string) => void;
    /** Shift+Enter na busca: tira uma unidade do item do catálogo. */
    onRemoveOne?: (itemId: string) => void;
  } = $props();

  /** Quantidade da linha; o padrão do livro é 1. */
  function quantityOf(item: ChipItem): number {
    return item.quantity && item.quantity > 0 ? item.quantity : 1;
  }

  function changeQuantity(item: ChipItem, delta: number) {
    const next = quantityOf(item) + delta;
    if (next < 1) return;
    onQuantity(item.id, next);
  }
</script>

<div class="item-chips">
  {#if items.length > 0}
    <ul class="chips" role="list" aria-label={label}>
      {#each items as item (item.id)}
        <li class="chip" class:linked={item.itemId !== null}>
          {#if item.itemId}
            <button
              type="button"
              class="name"
              title="Abrir {item.name} no catálogo"
              onclick={() => onOpen(item.itemId as string)}
            >
              {item.name}
            </button>
          {:else}
            <span class="name" title="Sem vínculo com o catálogo">{item.name}</span>
          {/if}

          {#if editable}
            <span class="qty" role="group" aria-label="Quantidade de {item.name}">
              <button
                type="button"
                class="ghost step"
                title="Um a menos"
                aria-label="Um {item.name} a menos"
                disabled={quantityOf(item) <= 1}
                onclick={() => changeQuantity(item, -1)}
              >
                −
              </button>
              <span class="count">{quantityOf(item)}</span>
              <button
                type="button"
                class="ghost step"
                title="Um a mais"
                aria-label="Um {item.name} a mais"
                onclick={() => changeQuantity(item, 1)}
              >
                +
              </button>
            </span>
            <button
              type="button"
              class="ghost remove"
              title="Remover"
              aria-label="Remover {item.name}"
              onclick={() => onRemove(item.id)}
            >
              <Icon name="trash" size="0.8em" />
            </button>
          {:else if quantityOf(item) > 1}
            <span class="count" aria-label="Quantidade {quantityOf(item)}">×{quantityOf(item)}</span>
          {/if}
        </li>
      {/each}
    </ul>
  {:else if editable}
    <p class="empty">{emptyLabel}</p>
  {/if}

  {#if editable}
    <FuzzySelect
      {options}
      {placeholder}
      {emptyText}
      keepOpen
      onSelect={(id) => onAdd(id)}
      onRemove={onRemoveOne}
    />
  {/if}
</div>

<style>
  .item-chips {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  /* Chip: uma linha baixa por item, sem roubar a altura de uma lista. */
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    max-width: 100%;
    min-height: 24px;
    padding: 1px 2px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--panel-2);
    font-size: 12px;
    line-height: 1.3;
  }

  /* O vínculo com o catálogo é o que abre a ficha: a borda avisa. */
  .chip.linked {
    border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
  }

  /* O respiro do nome fica nele, não no chip: assim ele é o mesmo dos dois
     lados quando o chip não tem quantidade nem remover, e com os botões o
     espaço não some do lado direito. */
  .chip .name {
    max-width: 200px;
    overflow: hidden;
    border: none;
    padding: 0 7px;
    background: transparent;
    color: var(--text);
    font: inherit;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  button.name:hover {
    color: var(--accent);
  }

  .chip .qty {
    display: inline-flex;
    align-items: center;
  }

  .chip .count {
    min-width: 13px;
    color: var(--muted);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    text-align: center;
  }

  /* Quantidade do chip em leitura ("×3"): encosta no nome e deixa o respiro
     do lado da borda, que é o que o chip sem quantidade já tem. Direto no
     chip (e não dentro do `.qty`) porque na edição o número mora entre o − e
     o +, onde o espaçamento é outro. */
  .chip > .count {
    min-width: 0;
    margin-left: -3px;
    padding-right: 7px;
    text-align: right;
  }

  .chip .step {
    width: 17px;
    height: 17px;
    padding: 0;
    justify-content: center;
    border-color: transparent;
    background: transparent;
    color: var(--muted);
    font-size: 12px;
    line-height: 1;
  }

  .chip .step:hover:not(:disabled) {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .chip .step:disabled {
    opacity: 0.3;
  }

  .chip .remove {
    width: 19px;
    height: 19px;
    padding: 0;
    justify-content: center;
    border-color: transparent;
    background: transparent;
    color: var(--muted);
  }

  .chip .remove:hover {
    background: var(--danger-bg);
    color: var(--danger-text);
  }

  /* Com mouse, o × só aparece no chip em foco: o descanso fica mais limpo. */
  @media (hover: hover) and (pointer: fine) {
    .chip .remove {
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.12s ease;
    }

    .chip:hover .remove,
    .chip:focus-within .remove {
      opacity: 1;
      pointer-events: auto;
    }
  }

  .empty {
    margin: 0;
    color: var(--muted);
    font-size: 12px;
  }
</style>
