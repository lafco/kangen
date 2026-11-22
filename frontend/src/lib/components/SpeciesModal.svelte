<script lang="ts">
  import { autoGrow } from '../actions';
  import { store } from '../store.svelte.js';
  import { richText } from '../bestiary.js';
  import {
    creatureTypeText,
    darkvisionLabel,
    resistanceText,
    skillChoiceText,
    speciesSize,
    speedLabel,
    speciesDescription,
    speciesName,
    speciesTraits,
  } from '../species.js';

  const item = $derived(store.speciesInView);
  const nome = $derived(item ? speciesName(item) : '');
  const descricao = $derived(item ? speciesDescription(item) : '');
  const tracos = $derived(item ? speciesTraits(item) : []);

  const type = $derived(creatureTypeText(item?.creature_types ?? []));
  const size = $derived(speciesSize(item?.size ?? ''));
  const speed = $derived(speedLabel(item?.speed ?? 0));
  const darkvision = $derived(darkvisionLabel(item?.darkvision ?? 0));
  const resist = $derived(item ? resistanceText(item) : '');
  const skills = $derived(item ? skillChoiceText(item) : '');

  /** Esc fecha o card. */
  $effect(() => {
    if (!item) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      store.closeSpecies();
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  });

  /** Notas do mestre sobre a espécie. */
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
    await store.saveSpeciesNotes(current.id, notes);
    savingNotes = false;
    savedNotes = true;
  }
</script>

{#if item}
  <div class="overlay">
    <button class="backdrop" aria-label="Fechar" onclick={() => store.closeSpecies()}></button>

    <div
      class="modal"
      role="dialog"
      aria-modal="true"
      aria-label="Espécie {nome}"
      style="--s-color: {item.color || 'var(--accent)'}"
    >
      <header>
        <div class="titles">
          <h2>{nome}</h2>
          {#if nome !== item.name}
            <p class="native">{item.name}</p>
          {/if}
          <p class="sub">
            {item.source} 2024{#if item.source_page} · p. {item.source_page}{/if}
            {#if type}· {type}{/if}
            {#if size}· {size}{/if}
            {#if speed}· {speed}{/if}
          </p>
        </div>
        <button class="ghost" title="Fechar" onclick={() => store.closeSpecies()}>×</button>
      </header>

      <div class="rule"></div>

      {#if descricao}
        <section class="body">{@html richText(descricao)}</section>
      {/if}

      <dl class="traits">
        <div>
          <dt>Tipo</dt>
          <dd>{type || '—'}</dd>
        </div>
        <div>
          <dt>Tamanho</dt>
          <dd>{size || '—'}</dd>
        </div>
        <div>
          <dt>Deslocamento</dt>
          <dd>{speed || '—'}</dd>
        </div>
        <div>
          <dt>Visão no escuro</dt>
          <dd>{darkvision || '—'}</dd>
        </div>
        <div>
          <dt>Resistências</dt>
          <dd>{resist || '—'}</dd>
        </div>
        <div>
          <dt>Perícias</dt>
          <dd>{skills || '—'}</dd>
        </div>
      </dl>

      {#if tracos.length > 0}
        <section class="features">
          <h3>Traços</h3>
          {#each tracos as trait, index (index)}
            <article class="feature">
              {#if trait.name}<h4>{trait.name}</h4>{/if}
              <div class="body">{@html richText(trait.body)}</div>
            </article>
          {/each}
        </section>
      {/if}

      <section class="notes">
        <h3>Notas do mestre</h3>
        <textarea
          rows="3"
          bind:value={notes}
          use:autoGrow={notes}
          placeholder="Como esta espécie aparece na campanha, variações, linhagens usadas…"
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
    z-index: 60;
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
    width: min(760px, 100%);
    max-height: calc(100vh - 48px);
    overflow: auto;
    padding: 18px 22px 22px;
    border: 1px solid var(--border);
    border-top: 3px solid var(--s-color);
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
    background: var(--s-color);
    opacity: 0.5;
  }

  h3 {
    margin: 18px 0 8px;
    font-size: 13px;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  h4 {
    margin: 12px 0 4px;
    font-size: 13px;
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

  .body :global(table) {
    width: 100%;
    margin: 6px 0 10px;
    border-collapse: collapse;
    font-size: 12px;
  }

  .body :global(th),
  .body :global(td) {
    padding: 3px 6px;
    border: 1px solid var(--border);
    text-align: left;
  }

  .body :global(th) {
    background: color-mix(in srgb, var(--text) 6%, transparent);
    font-weight: 600;
  }

  .traits {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
    gap: 6px 18px;
    margin: 0;
    padding: 10px 12px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel-2);
  }

  .traits div {
    display: flex;
    gap: 6px;
    font-size: 12px;
  }

  .traits dt {
    flex: none;
    color: var(--muted);
  }

  .traits dd {
    margin: 0;
  }

  .feature + .feature {
    margin-top: 4px;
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
