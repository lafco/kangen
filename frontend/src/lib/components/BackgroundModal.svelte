<script lang="ts">
  import { autoGrow } from '../actions';
  import { store } from '../store.svelte.js';
  import { richText } from '../bestiary.js';
  import { abilitiesText, backgroundText } from '../backgrounds.js';
  import { skillLabel } from '../classes.js';

  const item = $derived(store.backgroundInView);

  /** Nome, talento e textos já resolvidos para pt-BR. */
  const texto = $derived(
    item
      ? backgroundText(item)
      : { name: '', feat: '', description: '', body: '', equipment: '' },
  );
  const abilities = $derived(abilitiesText(item?.abilities ?? []));
  const skills = $derived((item?.skills ?? []).map(skillLabel).join(', '));
  const tools = $derived((item?.tools ?? []).join(', '));

  /** Esc fecha o card. */
  $effect(() => {
    if (!item) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      store.closeBackground();
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  });

  /** Notas do mestre sobre o antecedente. */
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
    await store.saveBackgroundNotes(current.id, notes);
    savingNotes = false;
    savedNotes = true;
  }
</script>

{#if item}
  <div class="overlay">
    <button class="backdrop" aria-label="Fechar" onclick={() => store.closeBackground()}></button>

    <div
      class="modal"
      role="dialog"
      aria-modal="true"
      aria-label="Antecedente {texto.name}"
      style="--b-color: {item.color || 'var(--accent)'}"
    >
      <header>
        <div class="titles">
          <h2>{texto.name}</h2>
          {#if texto.name !== item.name}
            <p class="native">{item.name}</p>
          {/if}
          <p class="sub">
            {item.source} 2024{#if item.source_page} · p. {item.source_page}{/if}
            {#if texto.feat}· {texto.feat}{/if}
          </p>
        </div>
        <button class="ghost" title="Fechar" onclick={() => store.closeBackground()}>×</button>
      </header>

      <div class="rule"></div>

      {#if texto.description}
        <section class="body">{@html richText(texto.description)}</section>
      {/if}

      <dl class="traits">
        <div>
          <dt>Atributos</dt>
          <dd>{abilities || '—'}</dd>
        </div>
        <div>
          <dt>Talento</dt>
          <dd>{texto.feat || '—'}</dd>
        </div>
        <div>
          <dt>Perícias</dt>
          <dd>{skills || '—'}</dd>
        </div>
        <div>
          <dt>Ferramentas</dt>
          <dd>{tools || '—'}</dd>
        </div>
      </dl>

      {#if texto.body}
        <section class="content">
          <h3>Traços</h3>
          <div class="body">{@html richText(texto.body)}</div>
        </section>
      {/if}

      <section class="notes">
        <h3>Notas do mestre</h3>
        <textarea
          rows="3"
          bind:value={notes}
          use:autoGrow={notes}
          placeholder="Como este antecedente aparece na campanha, variações, ganchos…"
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
    border-top: 3px solid var(--b-color);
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
    background: var(--b-color);
    opacity: 0.5;
  }

  h3 {
    margin: 18px 0 8px;
    font-size: 13px;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.05em;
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
