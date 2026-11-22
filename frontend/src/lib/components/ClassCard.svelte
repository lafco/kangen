<script lang="ts">
  import { store } from '../store.svelte.js';
  import { abilityShort, className, classSubclassTitle, spellcastingText } from '../classes.js';
  import type { DndClass } from '../types';

  let { item }: { item: DndClass } = $props();

  const nome = $derived(className(item));
  const spell = $derived(spellcastingText(item.spellcasting));
  const detail = $derived(spell ? `Conjuração: ${spell}` : classSubclassTitle(item));
</script>

<!-- Card do catálogo de classes na coluna Classes do board: os campos que a
     mesa consulta, sem abrir o modal. O clique abre a classe inteira. -->
<button
  class="class-card"
  title="Abrir {nome}"
  onclick={() => void store.openClass(item.id)}
>
  <span class="top">
    <span class="name">{nome}</span>
    <span class="die" title="Dado de vida">d{item.hit_die}</span>
  </span>

  <span class="chips">
    {#each item.primary_abilities as code (code)}
      <span class="ability" title="Atributo principal">{abilityShort(code)}</span>
    {/each}
    <span class="saves" title="Testes de resistência">
      resist. {item.saving_throws.map(abilityShort).join(' / ')}
    </span>
  </span>

  {#if detail}
    <span class="detail">{detail}</span>
  {/if}
</button>

<style>
  .class-card {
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

  .die {
    flex: none;
    padding: 0 5px;
    border: 1px solid var(--border);
    border-radius: 4px;
    color: var(--muted);
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.02em;
  }

  .chips {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-wrap: wrap;
  }

  .ability {
    padding: 0 4px;
    border-radius: 3px;
    background: color-mix(in srgb, var(--accent) 14%, transparent);
    color: var(--accent);
    font-size: 9px;
    font-weight: 600;
    letter-spacing: 0.04em;
  }

  .saves {
    color: var(--muted);
    font-size: 11px;
  }

  .detail {
    color: var(--text);
    font-size: 11px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
