<script lang="ts">
  import { store } from '../store.svelte.js';
  import Icon from './Icon.svelte';
  import DateField from './DateField.svelte';
  import TaskCard from './TaskCard.svelte';
  import SessionPicker from './SessionPicker.svelte';
  import type { JournalEntry } from '../types';

  let { session }: { session: JournalEntry } = $props();

  /** Remoção em duas etapas: a primeira pergunta, a segunda remove. */
  let confirmingDelete = $state(false);
  /** Busca de cards do acervo para trazer para esta sessão. */
  let pickerOpen = $state(false);

  const cards = $derived(store.sessionCards(session.id));
  /** Já jogada: a data passou. Sessão sem data ainda está por acontecer. */
  const played = $derived(!!session.entry_date && session.entry_date < todayKey());

  function todayKey(): string {
    const now = new Date();
    const pad = (n: number) => (n < 10 ? `0${n}` : String(n));
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }

  function saveTitle(event: Event) {
    const title = (event.currentTarget as HTMLInputElement).value.trim();
    if (title && title !== session.title) void store.updateSession(session.id, { title });
  }

  // --- Notas: salvamento com respiro (o campo é a fonte da verdade) ---------

  let timer: ReturnType<typeof setTimeout> | null = null;

  function scheduleContent(event: Event) {
    const content = (event.currentTarget as HTMLTextAreaElement).value;
    if (content === session.content) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void store.updateSession(session.id, { content });
    }, 600);
  }

  function flushContent(event: Event) {
    if (timer) clearTimeout(timer);
    timer = null;
    const content = (event.currentTarget as HTMLTextAreaElement).value;
    if (content !== session.content) void store.updateSession(session.id, { content });
  }

  async function remove() {
    if (!confirmingDelete) {
      confirmingDelete = true;
      return;
    }
    confirmingDelete = false;
    await store.deleteSession(session.id);
  }
</script>

<article class="session" class:played>
  <div class="session-head">
    <input
      class="session-title"
      value={session.title}
      placeholder="Título da sessão"
      aria-label="Título da sessão"
      onchange={saveTitle}
    />
    <span class="state" class:played>{played ? 'jogada' : 'a jogar'}</span>
    <div class="date">
      <DateField
        value={session.entry_date}
        ariaLabel="Data da sessão"
        compact
        onchange={(iso) => void store.updateSession(session.id, { entry_date: iso })}
      />
    </div>
    {#if confirmingDelete}
      <button class="ghost danger" onclick={remove}>Remover mesmo</button>
      <button class="ghost" onclick={() => (confirmingDelete = false)}>Cancelar</button>
    {:else}
      <button
        class="ghost remove"
        title="Remover sessão"
        aria-label="Remover sessão {session.title || 'sem título'}"
        onclick={remove}
      >
        <Icon name="trash" size="0.9em" />
      </button>
    {/if}
  </div>

  <textarea
    rows="6"
    value={session.content}
    placeholder="O que vou trazer para a próxima sessão e, depois de jogar, o que aconteceu."
    aria-label="Notas da sessão {session.title || 'sem título'}"
    oninput={scheduleContent}
    onblur={flushContent}
  ></textarea>

  <div class="cards">
    <h4>Cards desta sessão ({cards.length})</h4>
    <div class="card-list">
      {#each cards as card (card.id)}
        <div class="card-row">
          <TaskCard task={card} draggable={false} />
          <button
            class="ghost mini"
            title="Tirar da sessão"
            aria-label="Tirar {card.title} desta sessão"
            onclick={() => void store.updateTask(card.id, { session_id: null })}
          >
            ×
          </button>
        </div>
      {/each}
    </div>

    <button class="ghost add-card" onclick={() => (pickerOpen = true)}>
      <Icon name="plus" size="1em" />
      Adicionar cards
    </button>
  </div>
</article>

{#if pickerOpen}
  <SessionPicker {session} onclose={() => (pickerOpen = false)} />
{/if}

<style>
  .session {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--panel);
  }

  /* Já jogada: fica um pouco recuada, o histórico não compete com a próxima. */
  .session.played {
    background: var(--panel-2);
  }

  .session-head {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .session-title {
    flex: 1 1 180px;
    border-color: transparent;
    background: transparent;
    padding: 4px 6px;
    font-size: 14px;
    font-weight: 600;
  }

  .session-title:hover,
  .session-title:focus {
    background: var(--panel-2);
    border-color: var(--border);
  }

  .state {
    flex: none;
    padding: 1px 8px;
    border: 1px solid var(--border);
    border-radius: 999px;
    color: var(--muted);
    font-size: 11px;
  }

  .state.played {
    border-color: color-mix(in srgb, var(--accent) 40%, transparent);
    color: var(--accent);
  }

  .date {
    flex: none;
    width: 132px;
  }

  .session textarea {
    resize: vertical;
    min-height: 110px;
    font-size: 13px;
    line-height: 1.5;
  }

  .cards {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-top: 8px;
    border-top: 1px solid var(--border);
  }

  .cards h4 {
    margin: 0;
    color: var(--muted);
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .card-list {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    gap: 6px;
  }

  /* O card continua no acervo; o × só desfaz o vínculo com a sessão. */
  .card-row {
    position: relative;
  }

  .card-row .mini {
    position: absolute;
    top: 3px;
    right: 3px;
    padding: 1px 5px;
    line-height: 1.2;
    opacity: 0;
  }

  .card-row:hover .mini,
  .card-row:focus-within .mini {
    opacity: 1;
  }

  .add-card {
    align-self: flex-start;
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  .remove {
    padding: 4px;
  }
</style>
