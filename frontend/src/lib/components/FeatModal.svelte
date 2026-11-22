<script lang="ts">
  import { autoGrow } from '../actions';
  import { store } from '../store.svelte.js';
  import { richText } from '../bestiary.js';
  import { featBody, featCategoryColor, featCategoryLabel, featName, featPrerequisite } from '../feats.js';

  const item = $derived(store.featInView);

  const nome = $derived(item ? featName(item) : '');
  const category = $derived(featCategoryLabel(item?.category ?? ''));
  const prerequisite = $derived(item ? featPrerequisite(item) : '');

  /** Esc fecha o card. */
  $effect(() => {
    if (!item) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      store.closeFeat();
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  });

  /** Notas do mestre sobre o talento. */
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
    await store.saveFeatNotes(current.id, notes);
    savingNotes = false;
    savedNotes = true;
  }
</script>

{#if item}
  <div class="overlay">
    <button class="backdrop" aria-label="Fechar" onclick={() => store.closeFeat()}></button>

    <div
      class="modal"
      role="dialog"
      aria-modal="true"
      aria-label="Talento {nome}"
      style="--f-color: {item.color || featCategoryColor(item.category)}"
    >
      <header>
        <div class="titles">
          <h2>{nome}</h2>
          {#if nome !== item.name}
            <p class="native">{item.name}</p>
          {/if}
          <p class="sub">
            {item.source} 2024{#if item.source_page} · p. {item.source_page}{/if}
            {#if category}· {category}{/if}
            {#if item.repeatable}· repetível{/if}
          </p>
        </div>
        <button class="ghost" title="Fechar" onclick={() => store.closeFeat()}>×</button>
      </header>

      <div class="rule"></div>

      {#if prerequisite}
        <p class="prerequisite"><b>Pré-requisito</b> {prerequisite}</p>
      {/if}

      <section class="body">{@html richText(featBody(item))}</section>

      <section class="notes">
        <h3>Notas do mestre</h3>
        <textarea
          rows="3"
          bind:value={notes}
          use:autoGrow={notes}
          placeholder="Quando o talento entrou na mesa, ajustes de casa, quem o tem…"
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
    width: min(680px, 100%);
    max-height: calc(100vh - 48px);
    overflow: auto;
    padding: 18px 22px 22px;
    border: 1px solid var(--border);
    border-top: 3px solid var(--f-color);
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
    background: var(--f-color);
    opacity: 0.5;
  }

  h3 {
    margin: 18px 0 8px;
    font-size: 13px;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  .prerequisite {
    margin: 0 0 12px;
    padding: 6px 10px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel-2);
    font-size: 12px;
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
