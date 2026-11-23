<script lang="ts">
  import { floatMenu, portal } from '../floating.js';
  import type { FuzzyRow } from '../fuzzy.js';

  /**
   * Lista suspensa dos campos "fuzzy" do app.
   *
   * Mora num único lugar porque `FuzzySelect` e `FuzzyField` mostram a mesma
   * lista e erravam do mesmo jeito: filha do modal, era recortada pelo corpo
   * rolável da ficha e sumia abaixo da borda. Aqui ela é portada para o
   * `body` e posicionada em `fixed` pelo `floatMenu`, que também a vira para
   * cima quando falta espaço.
   *
   * O campo dono cuida do teclado e diz qual linha está destacada; a lista só
   * desenha e devolve o índice clicado.
   */
  let {
    anchor,
    open = false,
    rows,
    active = 0,
    listId,
    emptyText = 'Nada encontrado',
    onPick,
    onHover,
  }: {
    /** Campo que a lista acompanha. */
    anchor: HTMLElement | null;
    open?: boolean;
    rows: FuzzyRow[];
    /** Índice da linha destacada pelo teclado. */
    active?: number;
    /** Id do `role="listbox"`, referenciado pelo `aria-controls` do campo. */
    listId: string;
    emptyText?: string;
    onPick: (index: number) => void;
    onHover: (index: number) => void;
  } = $props();

  let menuEl = $state<HTMLDivElement | null>(null);

  /** Fatia o texto em trechos marcados/não marcados para realçar o casamento. */
  function segments(text: string, indices: number[]) {
    const hits = new Set(indices);
    const parts: { text: string; hit: boolean }[] = [];
    Array.from(text).forEach((char, i) => {
      const hit = hits.has(i);
      const last = parts[parts.length - 1];
      if (last && last.hit === hit) last.text += char;
      else parts.push({ text: char, hit });
    });
    return parts;
  }

  // Mantém a linha destacada visível ao navegar com as setas.
  $effect(() => {
    const index = active;
    if (!open || !menuEl) return;
    menuEl.querySelectorAll<HTMLElement>('.option')[index]?.scrollIntoView({ block: 'nearest' });
  });
</script>

{#if open && anchor}
  <div class="menu" role="listbox" id={listId} bind:this={menuEl} use:portal use:floatMenu={{ anchor }}>
    {#each rows as row, i (row.key)}
      <button
        type="button"
        class="option"
        class:active={i === active}
        class:action={row.action !== undefined}
        role="option"
        aria-selected={i === active}
        onmousedown={(event) => event.preventDefault()}
        onclick={() => onPick(i)}
        onmouseenter={() => onHover(i)}
      >
        {#if row.action !== undefined}
          {row.action}
        {:else}
          <span class="label">
            {#each segments(row.label, row.hits) as part}{#if part.hit}<mark>{part.text}</mark
                >{:else}{part.text}{/if}{/each}
          </span>
          {#if row.meta}<span class="meta">{row.meta}</span>{/if}
        {/if}
      </button>
    {/each}

    {#if rows.length === 0}
      <div class="empty">{emptyText}</div>
    {/if}
  </div>
{/if}

<style>
  /* Posição e camada vêm da action (`floating.ts`): o menu fica no `body`,
     não dentro do campo. */
  .menu {
    display: flex;
    flex-direction: column;
    gap: 2px;
    overflow-y: auto;
    padding: 4px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel);
    box-shadow: 0 12px 32px color-mix(in srgb, #000 40%, transparent);
  }

  .option {
    display: flex;
    align-items: baseline;
    gap: 8px;
    width: 100%;
    padding: 6px 8px;
    border-color: transparent;
    border-radius: 6px;
    background: transparent;
    text-align: left;
    word-break: break-word;
  }

  .option .label {
    flex: 1;
    min-width: 0;
  }

  .option .meta {
    flex: none;
    color: var(--muted);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
  }

  .option.active {
    background: var(--accent-soft);
    border-color: var(--accent);
  }

  .option.action {
    color: var(--muted);
  }

  mark {
    padding: 0;
    background: transparent;
    color: var(--accent);
    font-weight: 600;
  }

  .empty {
    padding: 8px;
    color: var(--muted);
    font-size: 13px;
    text-align: center;
  }
</style>
