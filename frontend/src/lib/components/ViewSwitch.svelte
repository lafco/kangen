<script lang="ts">
  import { store } from '../store.svelte.js';
  import Icon from './Icon.svelte';

  const style = $derived(store.viewSwitchStyle);
</script>

<div
  class="view-switch"
  class:segmented={style === 'segmented'}
  class:ghost={style === 'ghost'}
  class:icons={style === 'icons'}
  role="group"
  aria-label="Visualização do projeto"
>
  <button
    type="button"
    class:active={store.view === 'board'}
    aria-pressed={store.view === 'board'}
    aria-label="Board"
    title="Board"
    onclick={() => store.setView('board')}
  >
    {#if style === 'icons'}
      <Icon name="card" size="1.05em" />
    {:else}
      Board
    {/if}
  </button>
  <button
    type="button"
    class:active={store.view === 'calendar'}
    aria-pressed={store.view === 'calendar'}
    aria-label="Calendário"
    title="Calendário"
    onclick={() => store.setView('calendar')}
  >
    {#if style === 'icons'}
      <Icon name="calendar" size="1.05em" />
    {:else}
      Calendário
    {/if}
  </button>
</div>

<style>
  .view-switch {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 2px;
  }

  .view-switch button {
    --btn-bg: transparent;
    --btn-bg-hover: color-mix(in srgb, var(--text) 8%, transparent);
    --btn-fg: var(--muted);
    --btn-border: transparent;
    --btn-border-hover: transparent;
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    padding: 5px 11px;
    border-radius: 7px;
    font-size: 12.5px;
    font-weight: 500;
    line-height: 1.3;
  }

  .view-switch button.active {
    --btn-fg: var(--text);
  }

  /* Segmentado: trilho discreto com o item ativo elevado. */
  .view-switch.segmented {
    padding: 2px;
    border: 1px solid var(--border);
    border-radius: 9px;
    background: var(--panel-2);
  }

  .view-switch.segmented button {
    padding: 4px 13px;
    border-radius: 6px;
  }

  .view-switch.segmented button.active {
    --btn-bg: var(--panel);
    --btn-bg-hover: var(--panel);
    --btn-border: color-mix(in srgb, var(--border) 80%, var(--text) 20%);
    --btn-border-hover: var(--btn-border);
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
  }

  /* Discreto: só texto, com um traço de destaque abaixo do item ativo. */
  .view-switch.ghost button {
    padding: 4px 8px;
  }

  .view-switch.ghost button.active::after {
    content: '';
    position: absolute;
    right: 8px;
    bottom: -1px;
    left: 8px;
    height: 2px;
    border-radius: 999px;
    background: var(--accent);
  }

  /* Ícones: compacto, sem texto. */
  .view-switch.icons {
    padding: 2px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel);
  }

  .view-switch.icons button {
    padding: 5px 8px;
    border-radius: 6px;
  }

  .view-switch.icons button.active {
    --btn-bg: var(--accent-soft);
    --btn-bg-hover: var(--accent-soft);
    --btn-fg: var(--accent);
    --btn-border: transparent;
    --btn-border-hover: transparent;
  }
</style>
