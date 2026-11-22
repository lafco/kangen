<script lang="ts">
  import { store } from '../store.svelte.js';
  import { abilitiesText, backgroundFeat, backgroundName } from '../backgrounds.js';
  import { skillLabel } from '../classes.js';
  import type { DndBackground } from '../types';

  let { item }: { item: DndBackground } = $props();

  const nome = $derived(backgroundName(item));
  const talento = $derived(backgroundFeat(item));
  const abilities = $derived(abilitiesText(item.abilities));
  /** Perícias e ferramentas na mesma linha, como o livro imprime. */
  const training = $derived(
    [
      item.skills.map(skillLabel).join(', '),
      item.tools.join(', '),
    ]
      .filter(Boolean)
      .join(' · '),
  );
</script>

<!-- Card do catálogo de antecedentes na coluna Background do board: o que a
     mesa consulta sem abrir o modal. O clique abre o antecedente inteiro. -->
<button
  class="background-card"
  title="Abrir {nome}"
  onclick={() => void store.openBackground(item.id)}
>
  <span class="top">
    <span class="name">{nome}</span>
  </span>

  {#if abilities}
    <span class="abilities">{abilities}</span>
  {/if}

  <span class="chips">
    {#if talento}
      <span class="chip" title="Talento de origem">{talento}</span>
    {/if}
  </span>

  {#if training}
    <span class="training">{training}</span>
  {/if}
</button>

<style>
  .background-card {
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

  .abilities {
    color: var(--text);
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

  .training {
    color: var(--muted);
    font-size: 10px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
