<script lang="ts">
  import { store } from '../store.svelte.js';
  import { rankFuzzy } from '../fuzzy.js';
  import { ITEM_RARITIES, itemName, rarityLabel, typeLabel } from '../items.js';
  import type { ItemKind } from '../types';
  import ItemCard from './ItemCard.svelte';
  import Select from './Select.svelte';

  /**
   * Quantos itens por vez. As 682 fichas numa página só deixam a aba lenta
   * pra abrir; o botão "Mostrar mais" avança de página.
   */
  const PAGE = 120;
  let shown = $state(PAGE);

  let q = $state('');
  /** `''` = os dois catálogos; `gear`/`magic` separam equipamento e item mágico. */
  let kind = $state<'' | ItemKind>('');
  let type = $state('');
  let rarity = $state('');
  let attunement = $state(false);

  /** Filtro novo volta para a primeira página. */
  $effect(() => {
    void [q, kind, type, rarity, attunement];
    shown = PAGE;
  });

  /** A lista carrega na primeira abertura da aba. */
  $effect(() => {
    if (!store.itemsLoaded) void store.loadItems();
  });

  /** Tipos presentes no acervo visível, em ordem alfabética pelo rótulo. */
  const types = $derived.by(() => {
    const labels = new Set(
      store.items.filter((item) => kind === '' || item.kind === kind).map((item) => item.item_type),
    );
    return [...labels].sort((a, b) => typeLabel(a).localeCompare(typeLabel(b), 'pt-BR'));
  });

  const hasFilters = $derived(
    q.trim() !== '' || kind !== '' || type !== '' || rarity !== '' || attunement,
  );

  const typeOptions = $derived([
    { value: '', label: 'Todo tipo' },
    ...types.map((value) => ({ value, label: typeLabel(value) })),
  ]);

  const rarityOptions = [
    { value: '', label: 'Toda raridade' },
    ...ITEM_RARITIES.map((value) => ({ value, label: rarityLabel(value) })),
  ];

  /** Catálogo filtrado; a busca fuzzy só ordena o que sobrou. */
  const filtered = $derived.by(() =>
    store.items
      .filter((item) => (kind === '' ? true : item.kind === kind))
      .filter((item) => (type === '' ? true : item.item_type === type))
      .filter((item) => (rarity === '' ? true : item.rarity === rarity))
      .filter((item) => !attunement || item.attunement !== ''),
  );

  /** A busca olha o catálogo inteiro, não só a página. */
  /** A busca casa o nome em português e o do livro, como no bestiário. */
  const matches = $derived(
    rankFuzzy(q, filtered, (item) => itemName(item), 0, (item) => item.name),
  );

  const rows = $derived(matches.slice(0, shown));

  function clearFilters() {
    q = '';
    kind = '';
    type = '';
    rarity = '';
    attunement = false;
  }
</script>

<div class="items">
  <div class="toolbar">
    <input
      id="item-search"
      class="search"
      data-search="page"
      bind:value={q}
      placeholder="Buscar por nome…"
      aria-label="Buscar item por nome"
    />
    <div class="toggle" role="group" aria-label="Catálogo">
      <button
        type="button"
        class="segment"
        class:on={kind === ''}
        aria-pressed={kind === ''}
        onclick={() => (kind = '')}>Tudo</button
      >
      <button
        type="button"
        class="segment"
        class:on={kind === 'gear'}
        aria-pressed={kind === 'gear'}
        onclick={() => (kind = 'gear')}>Equipamento</button
      >
      <button
        type="button"
        class="segment"
        class:on={kind === 'magic'}
        aria-pressed={kind === 'magic'}
        onclick={() => (kind = 'magic')}>Item mágico</button
      >
    </div>
    <Select class="auto" bind:value={type} options={typeOptions} ariaLabel="Tipo de item" />
    <Select class="auto" bind:value={rarity} options={rarityOptions} ariaLabel="Raridade" />
    <button
      type="button"
      class="chip"
      class:on={attunement}
      aria-pressed={attunement}
      title="Mostrar só itens que pedem sintonização"
      onclick={() => (attunement = !attunement)}
    >
      Sintonização
    </button>
    <span class="count">
      {#if hasFilters}
        {matches.length} de {store.items.length}
      {:else}
        {store.items.length} no catálogo
      {/if}
      {#if rows.length < matches.length}· {rows.length} na tela{/if}
    </span>
    {#if hasFilters}
      <button class="ghost" onclick={clearFilters}>Limpar</button>
    {/if}
  </div>

  {#if store.items.length === 0}
    <div class="empty">
      <p>Catálogo de itens vazio.</p>
      <p class="hint">
        O catálogo global vem do import do PHB 2024 e do DMG 2024
        (<code>scripts/import-items.py</code>).
      </p>
    </div>
  {:else if rows.length === 0}
    <div class="empty"><p>Nenhum item com esses filtros.</p></div>
  {:else}
    <ul class="list">
      {#each rows as match (match.item.id)}
        <li>
          <ItemCard item={match.item} />
        </li>
      {/each}
    </ul>
    {#if rows.length < matches.length}
      <button class="ghost load-more" onclick={() => (shown += PAGE)}>
        Mostrar mais {Math.min(PAGE, matches.length - rows.length)} de {matches.length -
          rows.length}
      </button>
    {/if}
  {/if}
</div>

<style>
  .items {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-height: 0;
  }

  /* Mesma barra de filtros do board: busca, selects do app e "Limpar". */
  .toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .toolbar .search {
    flex: 1 1 180px;
    max-width: 260px;
  }

  /* Os dois catálogos num só controle: equipamento e item mágico. */
  .toggle {
    display: inline-flex;
    border: 1px solid var(--border);
    border-radius: 8px;
    overflow: hidden;
  }

  .segment {
    --btn-bg: transparent;
    --btn-bg-hover: color-mix(in srgb, var(--text) 8%, transparent);
    --btn-border: transparent;
    --btn-fg: var(--muted);
    padding: 7px 10px;
    border-radius: 0;
    font-weight: 400;
    font-size: 12px;
  }

  .segment + .segment {
    border-left: 1px solid var(--border);
  }

  .segment.on {
    --btn-bg: color-mix(in srgb, var(--accent) 16%, transparent);
    --btn-bg-hover: color-mix(in srgb, var(--accent) 24%, transparent);
    --btn-fg: var(--accent);
    font-weight: 600;
  }

  .chip {
    --btn-fg: var(--muted);
    padding: 7px 9px;
    font-weight: 400;
  }

  .chip.on {
    --btn-bg: color-mix(in srgb, var(--accent) 16%, transparent);
    --btn-bg-hover: color-mix(in srgb, var(--accent) 24%, transparent);
    --btn-border: color-mix(in srgb, var(--accent) 55%, transparent);
    --btn-border-hover: color-mix(in srgb, var(--accent) 75%, transparent);
    --btn-fg: var(--accent);
    font-weight: 600;
  }

  .count {
    color: var(--muted);
    font-size: 12px;
  }

  .list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 8px;
    align-items: start;
  }

  .load-more {
    align-self: center;
    padding: 6px 14px;
    font-size: 12px;
  }

  .empty {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 24px;
    border: 1px dashed var(--border);
    border-radius: 12px;
    color: var(--muted);
    text-align: center;
  }

  .empty p {
    margin: 0;
  }

  .hint {
    font-size: 12px;
    opacity: 0.75;
  }
</style>
