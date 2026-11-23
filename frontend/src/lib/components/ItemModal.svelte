<script lang="ts">
  import { autoGrow } from '../actions';
  import { ESCAPE, escapeLayer } from '../escape';
  import { store } from '../store.svelte.js';
  import { richText } from '../bestiary.js';
  import {
    armorClassText,
    damageText,
    itemAttunement,
    itemBody,
    itemName,
    kindLabel,
    masteryLabel,
    priceText,
    propertyLabel,
    rarityColor,
    rarityLabel,
    typeLabel,
    weightText,
  } from '../items.js';

  const item = $derived(store.itemInView);

  const nome = $derived(itemName(item ?? { name: '' }));
  const rarity = $derived(rarityLabel(item?.rarity ?? ''));
  const color = $derived(item ? rarityColor(item.rarity) : 'var(--accent)');

  /** Esc fecha o card (só ele: a pilha de camadas cuida do que está por baixo). */
  $effect(() => {
    if (!item) return;
    return escapeLayer(ESCAPE.card, () => store.closeItem());
  });

  /** Notas do mestre sobre o item. */
  let notes = $state('');
  let savingNotes = $state(false);
  let savedNotes = $state(false);
  let notesSyncedId: string | null = null;

  $effect(() => {
    const current = item;
    if (!current || current.id === notesSyncedId) return;
    notesSyncedId = current.id;
    notes = current.notes;
    savedNotes = false;
  });

  async function saveNotes() {
    const current = item;
    if (!current) return;
    savingNotes = true;
    await store.saveItemNotes(current.id, notes);
    savingNotes = false;
    savedNotes = true;
  }
</script>

{#if item}
  <div class="overlay">
    <button class="backdrop" aria-label="Fechar" onclick={() => store.closeItem()}></button>

    <div
      class="modal"
      role="dialog"
      aria-modal="true"
      aria-label="Item {nome}"
      style="--i-color: {item.color || color}"
    >
      <header>
        <div class="titles">
          <h2>{nome}</h2>
          {#if nome !== item.name}
            <p class="native">{item.name}</p>
          {/if}
          <p class="sub">
            {kindLabel(item.kind)}
            {#if item.item_type}· {typeLabel(item.item_type)}{/if}
            {#if rarity}· {rarity}{/if}
            {#if item.source_page}· p. {item.source_page}{/if}
          </p>
        </div>
        <button class="ghost" title="Fechar" onclick={() => store.closeItem()}>×</button>
      </header>

      <div class="rule"></div>

      {#if item.attunement}
        <p class="attunement">{itemAttunement(item)}</p>
      {/if}

      <dl class="stats">
        {#if item.damage}
          <div>
            <dt>Dano</dt>
            <dd>{damageText(item.damage)}</dd>
          </div>
        {/if}
        {#if item.range}
          <div>
            <dt>Alcance</dt>
            <dd>{item.range.replace(/ feet$/, ' pés')}</dd>
          </div>
        {/if}
        {#if item.armor_class}
          <div>
            <dt>CA</dt>
            <dd>{armorClassText(item.armor_class)}</dd>
          </div>
        {/if}
        {#if item.strength_req !== null}
          <div>
            <dt>Força</dt>
            <dd>{item.strength_req}</dd>
          </div>
        {/if}
        {#if item.stealth_disadvantage}
          <div>
            <dt>Furtividade</dt>
            <dd>desvantagem</dd>
          </div>
        {/if}
        {#if item.properties.length > 0}
          <div>
            <dt>Propriedades</dt>
            <dd>{item.properties.map(propertyLabel).join(', ')}</dd>
          </div>
        {/if}
        {#if item.mastery.length > 0}
          <div>
            <dt>Maestria</dt>
            <dd>{item.mastery.map(masteryLabel).join(', ')}</dd>
          </div>
        {/if}
        {#if item.weight !== null}
          <div>
            <dt>Peso</dt>
            <dd>{weightText(item.weight)}</dd>
          </div>
        {/if}
        {#if item.value_cp !== null}
          <div>
            <dt>Preço</dt>
            <dd>{priceText(item.value_cp)}</dd>
          </div>
        {/if}
      </dl>

      {#if item.body}
        <section class="body">{@html richText(itemBody(item))}</section>
      {:else}
        <p class="hint">
          O livro não imprime texto próprio para este item: as regras são as do tipo
          ({typeLabel(item.item_type) || 'equipamento'}).
        </p>
      {/if}

      <section class="notes">
        <h3>Notas do mestre</h3>
        <textarea
          rows="3"
          bind:value={notes}
          use:autoGrow={notes}
          placeholder="Quem carrega, onde foi achado, ajustes de casa…"
        ></textarea>
        <div class="notes-actions">
          {#if savedNotes}<span class="saved">Salvo</span>{/if}
          <button
            class="primary"
            disabled={savingNotes || notes === item.notes}
            onclick={() => void saveNotes()}
          >
            {savingNotes ? 'Salvando…' : 'Salvar notas'}
          </button>
        </div>
      </section>
    </div>
  </div>
{/if}

<style>
  .overlay {
    position: fixed;
    inset: 0;
    /* Ficha do item consultada de dentro de outra tela: equipamento da ficha
       de PC e loot do encontro abrem este card por cima do modal de origem. */
    z-index: var(--z-card);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
  }

  .backdrop {
    position: absolute;
    inset: 0;
    background: color-mix(in srgb, #000 55%, transparent);
    border: 0;
  }

  .modal {
    position: relative;
    width: min(720px, 100%);
    max-height: calc(100vh - 48px);
    overflow: auto;
    padding: 18px 22px 22px;
    border: 1px solid var(--border);
    border-top: 3px solid var(--i-color);
    border-radius: 12px;
    background: var(--panel);
    box-shadow: 0 24px 60px color-mix(in srgb, #000 40%, transparent);
  }

  header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }

  .titles {
    min-width: 0;
  }

  h2 {
    margin: 0;
    font-size: 20px;
  }

  .native {
    margin: 2px 0 0;
    color: var(--muted);
    font-size: 12px;
  }

  .sub {
    margin: 2px 0 0;
    color: var(--muted);
    font-size: 12px;
  }

  .rule {
    height: 2px;
    margin: 10px 0 14px;
    background: var(--i-color);
    opacity: 0.5;
  }

  h3 {
    margin: 18px 0 8px;
    font-size: 13px;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  .attunement {
    margin: 0 0 10px;
    padding: 6px 10px;
    border: 1px solid color-mix(in srgb, var(--i-color) 45%, transparent);
    border-radius: 8px;
    background: color-mix(in srgb, var(--i-color) 10%, transparent);
    font-size: 12px;
  }

  .stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
    gap: 6px 18px;
    margin: 0 0 12px;
    padding: 10px 12px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel-2);
  }

  .stats div {
    display: flex;
    gap: 6px;
    font-size: 12px;
  }

  .stats dt {
    flex: none;
    color: var(--muted);
  }

  .stats dd {
    margin: 0;
  }

  .body {
    font-size: 13px;
    line-height: 1.5;
  }

  .body :global(p) {
    margin: 0 0 8px;
  }

  .body :global(ul) {
    margin: 0 0 8px;
    padding-left: 20px;
  }

  .body :global(em) {
    color: var(--text);
  }

  .hint {
    color: var(--muted);
    font-size: 12px;
  }

  .notes textarea {
    width: 100%;
    resize: vertical;
    font-size: 13px;
  }

  .notes-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 10px;
    margin-top: 6px;
  }

  .saved {
    color: var(--muted);
    font-size: 11px;
  }
</style>
