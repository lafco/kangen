<script lang="ts">
  import { store } from '../store.svelte.js';
  import TaskCard from './TaskCard.svelte';
  import Icon from './Icon.svelte';
  import type { JournalEntry } from '../types';

  const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  const MONTHS = [
    'janeiro',
    'fevereiro',
    'março',
    'abril',
    'maio',
    'junho',
    'julho',
    'agosto',
    'setembro',
    'outubro',
    'novembro',
    'dezembro',
  ];

  const textareas = new Map<string, HTMLTextAreaElement>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  /** Dia em que o editor já foi focado (evita refocar a cada render). */
  let focusedDate: string | null = null;

  const date = $derived(store.journalDate);
  const entries = $derived(store.journalEntries);
  const cards = $derived(store.journalDayTasks);
  const projects = $derived(store.projects.filter((p) => !p.is_journal));

  function pad(n: number): string {
    return n < 10 ? `0${n}` : String(n);
  }

  function todayKey(): string {
    const now = new Date();
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }

  const dateLabel = $derived.by(() => {
    const [year, month, day] = date.split('-').map(Number);
    const weekday = WEEKDAYS[new Date(year, month - 1, day).getDay()];
    return `${weekday}, ${day} de ${MONTHS[month - 1]} de ${year}`;
  });

  const isToday = $derived(date === todayKey());

  function shiftDay(delta: number) {
    const [year, month, day] = date.split('-').map(Number);
    const next = new Date(year, month - 1, day + delta);
    store.setJournalDate(`${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`);
  }

  function registerTextarea(node: HTMLTextAreaElement, id: string) {
    textareas.set(id, node);
    // Foca o primeiro editor do dia (ao entrar pela aba ou pelo atalho `f`).
    if (focusedDate !== store.journalDate && store.journalEntries[0]?.id === id) {
      focusedDate = store.journalDate;
      node.focus();
    }
    return {
      destroy() {
        textareas.delete(id);
      },
    };
  }

  function scheduleSave(entry: JournalEntry, value: string) {
    const pending = timers.get(entry.id);
    if (pending) clearTimeout(pending);
    timers.set(
      entry.id,
      setTimeout(() => {
        timers.delete(entry.id);
        void store.updateJournalEntry(entry.id, value);
      }, 600),
    );
  }

  function saveNow(entry: JournalEntry, value: string) {
    const pending = timers.get(entry.id);
    if (pending) clearTimeout(pending);
    timers.delete(entry.id);
    void store.updateJournalEntry(entry.id, value);
  }

  function onBlur(entry: JournalEntry, event: FocusEvent) {
    saveNow(entry, (event.currentTarget as HTMLTextAreaElement).value);
  }

  /** Linha atual do cursor (quando não há seleção). */
  function currentLine(el: HTMLTextAreaElement): string {
    const pos = el.selectionStart;
    const start = el.value.lastIndexOf('\n', pos - 1) + 1;
    const end = el.value.indexOf('\n', pos);
    return el.value.slice(start, end === -1 ? undefined : end);
  }

  /** Cria um card a partir do texto selecionado (ou da linha atual). */
  function createFromSelection(entry: JournalEntry) {
    const el = textareas.get(entry.id);
    if (!el) return;
    const selection = el.value.slice(el.selectionStart, el.selectionEnd).trim();
    const title = selection || currentLine(el).trim();
    if (title) void store.createCardFromNote(title);
  }

  const CHECK_ITEM = /^\s*[-*]\s*\[ \]\s+(.+)$/;

  function uncheckedItems(content: string): string[] {
    return content
      .split('\n')
      .map((line) => line.match(CHECK_ITEM)?.[1]?.trim())
      .filter((v): v is string => !!v);
  }

  /** Converte os itens `- [ ]` não marcados em cards e os marca como enviados. */
  async function createFromChecklist(entry: JournalEntry) {
    const items = uncheckedItems(entry.content);
    if (items.length === 0) return;
    for (const title of items) {
      await store.createCardFromNote(title);
    }
    const updated = entry.content.replace(/^(\s*[-*]\s*)\[ \](\s+)/gm, '$1[x]$2');
    await store.updateJournalEntry(entry.id, updated);
  }

  function migrateCard(cardId: string, event: Event) {
    const projectId = (event.currentTarget as HTMLSelectElement).value;
    if (projectId) void store.updateTask(cardId, { project_id: projectId });
  }
</script>

<div class="journal">
  <header>
    <div class="nav">
      <button class="ghost" title="Dia anterior" onclick={() => shiftDay(-1)}>‹</button>
      <button class="ghost" title="Próximo dia" onclick={() => shiftDay(1)}>›</button>
    </div>
    <h2>{dateLabel}</h2>
    <button class="ghost" disabled={isToday} onclick={() => store.setJournalDate(todayKey())}>
      Hoje
    </button>
  </header>

  <div class="columns">
    <section class="editor-col">
      {#each entries as entry (entry.id)}
        <article class="entry">
          <textarea
            value={entry.content}
            placeholder="Escreva sobre o dia… (markdown: **negrito**, - [ ] tarefa)"
            use:registerTextarea={entry.id}
            oninput={(event) => scheduleSave(entry, event.currentTarget.value)}
            onblur={(event) => onBlur(entry, event)}
          ></textarea>
          <div class="entry-actions">
            <button class="ghost" onclick={() => createFromSelection(entry)}>
              <Icon name="card" size="1em" />
              Card da seleção
            </button>
            <button class="ghost" onclick={() => createFromChecklist(entry)}>
              <Icon name="checklist" size="1em" />
              Cards dos itens
            </button>
            <div class="spacer"></div>
            <button
              class="ghost danger"
              title="Remover anotação"
              onclick={() => store.deleteJournalEntry(entry.id)}
            >
              ×
            </button>
          </div>
        </article>
      {:else}
        <p class="empty">Nenhuma anotação neste dia.</p>
      {/each}

      <button class="ghost add-note" onclick={() => store.createJournalEntry()}>
        <Icon name="plus" size="1em" />
        Nova anotação
      </button>
    </section>

    <aside class="cards-col">
      <h3>Cards do dia ({cards.length})</h3>
      {#each cards as card (card.id)}
        <div class="card-row">
          <TaskCard task={card} />
          <label class="migrate">
            mover para
            <select value="" onchange={(event) => migrateCard(card.id, event)}>
              <option value="">Projeto…</option>
              {#each projects as project (project.id)}
                <option value={project.id}>{project.name}</option>
              {/each}
            </select>
          </label>
        </div>
      {:else}
        <p class="empty">Nenhum card. Crie a partir das anotações.</p>
      {/each}
    </aside>
  </div>
</div>

<style>
  .journal {
    display: flex;
    flex-direction: column;
    gap: 12px;
    height: 100%;
    min-height: 0;
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  header h2 {
    margin: 0;
    font-size: 18px;
    text-transform: capitalize;
  }

  .nav {
    display: flex;
    gap: 6px;
  }

  .columns {
    display: grid;
    grid-template-columns: 1fr 300px;
    gap: 16px;
    flex: 1;
    min-height: 0;
  }

  .editor-col {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-height: 0;
    overflow-y: auto;
  }

  .entry {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .entry textarea {
    min-height: 160px;
    resize: vertical;
    font-family: ui-monospace, monospace;
    font-size: 13px;
    line-height: 1.5;
  }

  .entry-actions {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .entry-actions button,
  .add-note {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  .entry-actions .spacer {
    flex: 1;
  }

  .add-note {
    align-self: flex-start;
  }

  .cards-col {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-height: 0;
    overflow-y: auto;
    padding-left: 16px;
    border-left: 1px solid var(--border);
  }

  .cards-col h3 {
    margin: 0;
    font-size: 13px;
    color: var(--muted);
  }

  .card-row {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .migrate {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--muted);
    font-size: 11px;
  }

  .migrate select {
    width: auto;
    padding: 2px 6px;
    font-size: 12px;
  }

  .empty {
    color: var(--muted);
    font-size: 13px;
  }
</style>
