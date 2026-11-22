<script lang="ts">
  import { store } from '../store.svelte.js';
  import {
    creatureTypeText,
    darkvisionLabel,
    resistanceText,
    speciesSize,
    speedLabel,
    speciesName,
  } from '../species.js';
  import type { DndSpecies } from '../types';

  let { item }: { item: DndSpecies } = $props();

  const nome = $derived(speciesName(item));
  const type = $derived(creatureTypeText(item.creature_types));
  const size = $derived(speciesSize(item.size));
  const speed = $derived(speedLabel(item.speed));
  const darkvision = $derived(darkvisionLabel(item.darkvision));
  const resist = $derived(resistanceText(item));
</script>

<!-- Card do catálogo de espécies na coluna Species do board: o que a mesa
     consulta sem abrir o modal. O clique abre a espécie inteira. -->
<button
  class="species-card"
  title="Abrir {nome}"
  onclick={() => void store.openSpecies(item.id)}
>
  <span class="top">
    <span class="name">{nome}</span>
    {#if item.size}<span class="size" title="Tamanho">{size}</span>{/if}
  </span>

  <span class="meta">
    {[type, speed].filter(Boolean).join(' · ')}
  </span>

  <span class="chips">
    {#if darkvision}
      <span class="chip" title="Visão no escuro">DV {darkvision}</span>
    {/if}
    {#if resist}
      <span class="chip" title="Resistência a dano">resist. {resist}</span>
    {/if}
  </span>

  <span class="hint-line">
    {item.traits.length} {item.traits.length === 1 ? 'traço' : 'traços'}
  </span>
</button>

<style>
  .species-card {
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
    min-width: 0;
    overflow: hidden;
    overflow-wrap: anywhere;
    color: var(--text);
    font-size: 13px;
    font-weight: 600;
    text-overflow: ellipsis;
  }

  .size {
    flex: 0 1 auto;
    max-width: 100%;
    padding: 0 5px;
    border: 1px solid var(--border);
    border-radius: 4px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--muted);
    font-size: 10px;
  }

  .meta {
    color: var(--muted);
    font-size: 11px;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .chip {
    padding: 0 5px;
    border-radius: 4px;
    background: color-mix(in srgb, var(--accent) 12%, transparent);
    color: var(--accent);
    font-size: 10px;
  }

  .hint-line {
    color: var(--muted);
    font-size: 10px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
