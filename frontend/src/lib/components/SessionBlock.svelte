<script lang="ts">
  import { store } from '../store.svelte.js';
  import Icon from './Icon.svelte';
  import DateField from './DateField.svelte';
  import SessionPicker from './SessionPicker.svelte';
  import type { JournalEntry, JournalLink } from '../types';

  let { session }: { session: JournalEntry } = $props();

  /** Remoção em duas etapas: a primeira pergunta, a segunda remove. */
  let confirmingDelete = $state(false);
  /** Busca de cards do acervo para trazer para esta sessão. */
  let pickerOpen = $state(false);
  /** Menu de contexto do chip (botão direito): tirar o vínculo da sessão. */
  let chipMenu = $state<{ link: JournalLink; x: number; y: number } | null>(null);

  const links = $derived(store.linksOfSession(session.id));

  /** Abre o card ou a ficha vinculada (o vínculo guarda só o nome). */
  function openLink(link: JournalLink) {
    if (link.task_id) void store.openTask(link.task_id);
    else if (link.character_id) void store.openCharacter(link.character_id);
  }

  function labelOf(link: JournalLink): string {
    return link.task_title ?? link.character_name ?? '';
  }

  /**
   * Menu do chip. Só o botão direito (ou a tecla de menu) remove o vínculo, para
   * um clique no chip nunca desfazer nada por engano.
   */
  function openChipMenu(event: MouseEvent | KeyboardEvent, link: JournalLink) {
    event.preventDefault();
    event.stopPropagation();
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const x = 'clientX' in event ? event.clientX : rect.left;
    const y = 'clientY' in event ? event.clientY : rect.bottom;
    chipMenu = {
      link,
      x: Math.max(8, Math.min(x, window.innerWidth - 200)),
      y: Math.max(8, Math.min(y, window.innerHeight - 120)),
    };
  }

  async function unlinkFromMenu() {
    const current = chipMenu;
    chipMenu = null;
    if (current) await store.unlinkSession(current.link.id);
  }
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

  <div class="links">
    <h4>Cards e fichas ({links.length})</h4>
    <div class="chips">
      {#each links as link (link.id)}
        <span class="chip" class:character={!!link.character_id}>
          <button
            type="button"
            class="open"
            title="Abrir {labelOf(link)} · botão direito tira da sessão"
            onclick={() => openLink(link)}
            oncontextmenu={(event) => openChipMenu(event, link)}
            onkeydown={(event) => {
              if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
                openChipMenu(event, link);
              }
            }}
          >
            <Icon name={link.task_id ? 'card' : 'shield'} size="0.8em" />
            <span class="label">{labelOf(link)}</span>
          </button>
        </span>
      {/each}
    </div>

    <button class="ghost add-card" onclick={() => (pickerOpen = true)}>
      <Icon name="plus" size="1em" />
      Adicionar cards e fichas
    </button>
  </div>
</article>

{#if chipMenu}
  <button
    class="menu-backdrop"
    aria-label="Fechar menu"
    onclick={() => (chipMenu = null)}
    oncontextmenu={(event) => {
      event.preventDefault();
      chipMenu = null;
    }}
  ></button>
  <div
    class="context-menu"
    style="left: {chipMenu.x}px; top: {chipMenu.y}px"
    role="menu"
    aria-label="Ações do vínculo"
  >
    <button role="menuitem" onclick={() => void unlinkFromMenu()}>
      <Icon name="trash" size="1em" /> Tirar da sessão
    </button>
  </div>
{/if}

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

  .links {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-top: 8px;
    border-top: 1px solid var(--border);
  }

  .links h4 {
    margin: 0;
    color: var(--muted);
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  /* Etiqueta do vínculo: clique abre; botão direito remove (no menu). */
  .chip {
    display: inline-flex;
    align-items: center;
    max-width: 240px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--panel-2);
    font-size: 11px;
  }

  .chip.character {
    border-color: color-mix(in srgb, var(--accent) 40%, var(--border));
  }

  .chip .open {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
    padding: 2px 9px;
    border: none;
    border-radius: 999px;
    background: transparent;
    color: var(--text);
    font-size: 11px;
  }

  .chip .open:hover {
    background: color-mix(in srgb, var(--text) 8%, transparent);
  }

  .chip .label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* Menu do botão direito no chip. */
  .menu-backdrop {
    position: fixed;
    inset: 0;
    z-index: 1090;
    padding: 0;
    border: none;
    border-radius: 0;
    background: transparent;
    cursor: default;
  }

  .menu-backdrop:hover {
    border: none;
  }

  .context-menu {
    position: fixed;
    z-index: 1100;
    min-width: 176px;
    display: flex;
    flex-direction: column;
    padding: 4px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--panel);
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.5);
  }

  .context-menu button {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 7px 9px;
    background: transparent;
    border: none;
    border-radius: 7px;
    text-align: left;
  }

  .context-menu button:hover,
  .context-menu button:focus {
    background: var(--panel-2);
    border: none;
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
