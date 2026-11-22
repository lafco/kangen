<script lang="ts">
  import { store } from '../store.svelte.js';
  import {
    attunementShort,
    detailText,
    itemName,
    masteryLabel,
    rarityColor,
    rarityLabel,
    statsLine,
    typeLabel,
  } from '../items.js';
  import type { DndItemSummary } from '../types';

  let { item }: { item: DndItemSummary } = $props();

  const nome = $derived(itemName(item));
  const stats = $derived(statsLine(item));
  const detail = $derived(detailText(item));
  const rarity = $derived(rarityLabel(item.rarity));
  const attunement = $derived(attunementShort(item.attunement));
</script>

<!-- Card do catálogo de itens na aba Itens: o que a mesa consulta sem abrir a
     ficha. A borda esquerda usa a cor da raridade do livro. -->
<button
  class="item-card"
  title="Abrir {nome}"
  style="--i-color: {rarityColor(item.rarity)}"
  data-mesa-item={item.id}
  data-mesa-active={store.mesaActiveId === item.id ? '' : undefined}
  onclick={() => void store.openItem(item.id)}
>
  <span class="top">
    <span class="name">{nome}</span>
    {#if rarity}
      <span class="rarity" title="Raridade">{rarity}</span>
    {/if}
  </span>

  <span class="meta">
    <span class="type">{typeLabel(item.item_type)}</span>
    {#if attunement}
      <span class="attune" title={item.attunement}>{attunement}</span>
    {/if}
  </span>

  {#if stats.length > 0}
    <span class="stats">
      {#each stats as stat (stat)}
        <span>{stat}</span>
      {/each}
    </span>
  {/if}

  {#if item.mastery.length > 0}
    <span class="mastery" title="Maestria de arma">
      maestria {item.mastery.map(masteryLabel).join(', ')}
    </span>
  {/if}

  {#if detail}
    <span class="detail">{detail}</span>
  {/if}
</button>

<style>
  .item-card {
    --btn-bg: var(--panel-2);
    --btn-bg-hover: color-mix(in srgb, var(--text) 8%, var(--panel-2));
    --btn-border: var(--border);
    --btn-fg: var(--text);
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 3px;
    width: 100%;
    padding: 8px 10px;
    border-left: 3px solid var(--i-color);
    border-radius: 8px;
    font-size: 12px;
    font-weight: 400;
    text-align: left;
    white-space: normal;
  }

  .top {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }

  .name {
    color: var(--text);
    font-size: 13px;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .rarity {
    flex: none;
    padding: 0 5px;
    border: 1px solid color-mix(in srgb, var(--i-color) 55%, transparent);
    border-radius: 4px;
    color: var(--i-color);
    font-size: 10px;
    white-space: nowrap;
  }

  .meta {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--muted);
    font-size: 11px;
  }

  .type {
    padding: 0 4px;
    border: 1px solid var(--border);
    border-radius: 4px;
    white-space: nowrap;
  }

  .attune {
    padding: 0 4px;
    border-radius: 4px;
    background: color-mix(in srgb, var(--accent) 14%, transparent);
    color: var(--accent);
    white-space: nowrap;
  }

  .stats {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    color: var(--text);
    font-size: 11px;
  }

  .mastery,
  .detail {
    color: var(--muted);
    font-size: 10px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
