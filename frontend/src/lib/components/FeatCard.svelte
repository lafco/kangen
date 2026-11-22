<script lang="ts">
  import { store } from '../store.svelte.js';
  import { featCategoryColor, featCategoryLabel, featName, featPrerequisite } from '../feats.js';
  import type { DndFeat } from '../types';

  let { item }: { item: DndFeat } = $props();

  const nome = $derived(featName(item));
  const category = $derived(featCategoryLabel(item.category));
  const prerequisite = $derived(featPrerequisite(item));
</script>

<!-- Card do catálogo de talentos na coluna Feats do board: nome, categoria e
     pré-requisito, que é o que a mesa pergunta antes de escolher. -->
<button
  class="feat-card"
  title="Abrir {nome}"
  onclick={() => void store.openFeat(item.id)}
>
  <span class="top">
    <span class="name">{nome}</span>
    {#if category}
      <span
        class="category"
        title="Categoria"
        style="--c-color: {featCategoryColor(item.category)}">{category}</span
      >
    {/if}
  </span>

  {#if prerequisite}
    <span class="prerequisite">{prerequisite}</span>
  {/if}

  {#if item.repeatable}
    <span class="repeatable">repetível</span>
  {/if}
</button>

<style>
  .feat-card {
    --btn-bg: var(--panel-2);
    --btn-bg-hover: color-mix(in srgb, var(--text) 8%, var(--panel-2));
    --btn-border: var(--border);
    --btn-fg: var(--text);
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 4px;
    width: 100%;
    padding: 9px 11px;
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

  .category {
    flex: none;
    padding: 0 5px;
    border: 1px solid color-mix(in srgb, var(--c-color) 55%, transparent);
    border-radius: 4px;
    color: var(--c-color);
    font-size: 10px;
    white-space: nowrap;
  }

  .prerequisite {
    color: var(--muted);
    font-size: 11px;
  }

  .repeatable {
    align-self: flex-start;
    padding: 0 5px;
    border-radius: 4px;
    background: color-mix(in srgb, var(--accent) 12%, transparent);
    color: var(--accent);
    font-size: 10px;
  }
</style>
