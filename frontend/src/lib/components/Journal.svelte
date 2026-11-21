<script lang="ts">
  import { autoGrow } from '../actions';
  import { store } from '../store.svelte.js';
  import TaskCard from './TaskCard.svelte';
  import Icon from './Icon.svelte';
  import Select from './Select.svelte';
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

  interface SlashCommand {
    id: string;
    label: string;
    hint: string;
  }

  const SLASH_COMMANDS: SlashCommand[] = [
    { id: 'card', label: 'Criar card', hint: 'título + notas + checklist' },
    { id: 'checklist', label: 'Checklist', hint: '1.' },
    { id: 'data', label: 'Data de hoje', hint: '' },
    { id: 'hora', label: 'Hora atual', hint: '' },
  ];

  const textareas = new Map<string, HTMLTextAreaElement>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  /** Coluna das notas gerais: recebe o foco quando as Notas abrem na lista. */
  let listEl = $state<HTMLElement | null>(null);
  /** Último foco aplicado (token do store + dia) para não repetir a cada render. */
  let focused = { token: -1, date: '' };
  let charWidth = 0;

  let slash = $state<{
    entryId: string;
    start: number;
    end: number;
    query: string;
    top: number;
    left: number;
  } | null>(null);
  let slashIndex = $state(0);

  const date = $derived(store.journalDate);
  const entries = $derived(store.journalEntries);
  const mode = $derived(store.journalMode);
  /** No RPG as Notas não têm dia: só notas gerais, sem o alternador Dia/Notas. */
  const notesOnly = $derived(store.journalNotesOnly);
  const notes = $derived(store.journalNotes);
  const cards = $derived(store.journalDayTasks);
  const projects = $derived(store.visibleProjects.filter((p) => !p.is_journal));

  const slashMatches = $derived.by(() => {
    const current = slash;
    if (!current) return [];
    const query = current.query.toLowerCase();
    return SLASH_COMMANDS.filter((c) => c.id.startsWith(query));
  });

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

  // --- Autosave --------------------------------------------------------------

  function registerTextarea(node: HTMLTextAreaElement, id: string) {
    textareas.set(id, node);
    return {
      destroy() {
        textareas.delete(id);
      },
    };
  }

  // Foca uma anotação ao abrir as Notas (`f`), trocar de dia ou criar uma nova.
  // O token também dispara o foco quando as Notas já estão abertas.
  $effect(() => {
    const token = store.journalFocusToken;
    const targetId = store.journalFocusEntryId;
    const date = store.journalDate;
    const entries = store.journalEntries;
    const notes = store.journalNotes;
    if (focused.token === token && focused.date === date) return;
    // No RPG o `f` abre a lista: o foco vai para a coluna das notas (as setas
    // rolam a lista), sem entrar em nenhuma nota.
    if (!targetId && store.journalNotesOnly) {
      if (!listEl) return;
      focused = { token, date };
      listEl.focus();
      return;
    }
    // `null` = primeira do modo em exibição: a anotação diária do dia ou a
    // primeira nota geral. Senão, a anotação pedida (que pode ser uma nota).
    const target = targetId
      ? (entries.find((e) => e.id === targetId) ?? notes.find((n) => n.id === targetId))
      : entries[0];
    // Aguarda as anotações em exibição serem carregadas.
    if (!target) return;
    // A nota solta não tem dia: só a anotação diária depende do dia em exibição.
    if (target.entry_date !== null && target.entry_date !== date) return;
    const el = textareas.get(target.id);
    if (!el) return;
    focused = { token, date };
    el.focus();
    const end = el.value.length;
    el.setSelectionRange(end, end);
  });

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

  // --- Notas soltas (mesmo autosave, só que por nota) ------------------------

  function scheduleSaveNote(note: JournalEntry, value: string) {
    const pending = timers.get(note.id);
    if (pending) clearTimeout(pending);
    timers.set(
      note.id,
      setTimeout(() => {
        timers.delete(note.id);
        void store.updateJournalNote(note.id, { content: value });
      }, 600),
    );
  }

  function saveNoteNow(note: JournalEntry, value: string) {
    const pending = timers.get(note.id);
    if (pending) clearTimeout(pending);
    timers.delete(note.id);
    void store.updateJournalNote(note.id, { content: value });
  }

  /** O título é gravado ao sair do campo, como os demais campos da ficha. */
  function saveNoteTitle(note: JournalEntry, value: string) {
    const title = value.trim();
    if (title === note.title) return;
    void store.updateJournalNote(note.id, { title });
  }

  /** Apaga a nota sem deixar um autosave pendente batendo na rota já removida. */
  function removeNote(note: JournalEntry) {
    const pending = timers.get(note.id);
    if (pending) clearTimeout(pending);
    timers.delete(note.id);
    void store.deleteJournalNote(note.id);
  }

  // --- Convenção: 1ª linha = título; listas = checklist; resto = notas -------

  function parseCardNote(content: string): {
    title: string;
    notes: string;
    checklist: string[];
  } {
    const lines = content.split('\n');
    let title = '';
    let i = 0;
    for (; i < lines.length; i++) {
      if (lines[i].trim()) {
        title = lines[i].trim();
        i++;
        break;
      }
    }
    const notes: string[] = [];
    const checklist: string[] = [];
    for (; i < lines.length; i++) {
      const numbered = lines[i].match(/^\s*\d+[.)]\s+(.+)$/);
      const bullet = lines[i].match(/^\s*[-*]\s+(?:\[[ xX]?\]\s*)?(.+)$/);
      if (numbered) checklist.push(numbered[1].trim());
      else if (bullet) checklist.push(bullet[1].trim());
      else notes.push(lines[i]);
    }
    return { title, notes: notes.join('\n').trim(), checklist };
  }

  /** Conteúdo atual do editor (o textarea é a fonte da verdade, evita defasagem). */
  function currentContent(entry: JournalEntry): string {
    return textareas.get(entry.id)?.value ?? entry.content;
  }

  async function createCardFromContent(content: string) {
    const { title, notes, checklist } = parseCardNote(content);
    if (!title) return;
    await store.createCardFromNote({ title, notes, checklist });
  }

  /** Linha atual do cursor (quando não há seleção). */
  function currentLine(el: HTMLTextAreaElement): string {
    const pos = el.selectionStart;
    const start = el.value.lastIndexOf('\n', pos - 1) + 1;
    const end = el.value.indexOf('\n', pos);
    return el.value.slice(start, end === -1 ? undefined : end);
  }

  function createFromSelection(entry: JournalEntry) {
    const el = textareas.get(entry.id);
    if (!el) return;
    const selection = el.value.slice(el.selectionStart, el.selectionEnd).trim();
    const title = selection || currentLine(el).trim();
    if (title) void store.createCardFromNote({ title });
  }

  /** Cria um card pai + um card filho para cada item de lista da anotação. */
  async function createFromChecklist(entry: JournalEntry) {
    const el = textareas.get(entry.id);
    const content = currentContent(entry);
    const { title, notes, checklist } = parseCardNote(content);
    if (!title || checklist.length === 0) return;
    await store.createCardWithChildren({ title, notes, children: checklist });
    // Marca os checkboxes `- [ ]` como enviados.
    const updated = content.replace(/^(\s*[-*]\s*)\[ \](\s+)/gm, '$1[x]$2');
    if (updated !== content) {
      if (el) el.value = updated;
      await store.updateJournalEntry(entry.id, updated);
    }
  }

  function migrateCard(cardId: string, projectId: string) {
    if (projectId) void store.updateTask(cardId, { project_id: projectId });
  }

  // --- Menu de comandos "/" --------------------------------------------------

  function measureChar(el: HTMLTextAreaElement): number {
    if (charWidth) return charWidth;
    const style = getComputedStyle(el);
    const span = document.createElement('span');
    span.style.fontFamily = style.fontFamily;
    span.style.fontSize = style.fontSize;
    span.style.fontWeight = style.fontWeight;
    span.style.whiteSpace = 'pre';
    span.textContent = '0000000000';
    document.body.appendChild(span);
    charWidth = span.getBoundingClientRect().width / 10;
    span.remove();
    return charWidth;
  }

  function caretCoords(el: HTMLTextAreaElement, pos: number): { top: number; left: number } {
    const rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    const lineHeight = parseFloat(style.lineHeight) || 18;
    const padTop = parseFloat(style.paddingTop) || 0;
    const padLeft = parseFloat(style.paddingLeft) || 0;
    const width = measureChar(el);
    const before = el.value.slice(0, pos);
    const lineIndex = (before.match(/\n/g)?.length ?? 0) + 1;
    const col = pos - before.lastIndexOf('\n') - 1;
    return {
      top: rect.top + padTop + lineIndex * lineHeight - el.scrollTop,
      left: rect.left + padLeft + col * width - el.scrollLeft,
    };
  }

  function updateSlash(entry: JournalEntry, el: HTMLTextAreaElement) {
    const pos = el.selectionStart;
    const lineStart = el.value.lastIndexOf('\n', pos - 1) + 1;
    const line = el.value.slice(lineStart, pos);
    const match = line.match(/^\/(\w*)$/);
    if (!match) {
      slash = null;
      return;
    }
    const { top, left } = caretCoords(el, pos);
    slash = { entryId: entry.id, start: lineStart, end: pos, query: match[1], top, left };
    slashIndex = 0;
  }

  function replaceToken(el: HTMLTextAreaElement, start: number, end: number, text: string): string {
    const next = el.value.slice(0, start) + text + el.value.slice(end);
    el.value = next;
    const caret = start + text.length;
    el.focus();
    el.setSelectionRange(caret, caret);
    return next;
  }

  async function applySlash(entryId: string, commandId: string) {
    const current = slash;
    slash = null;
    const entry = store.journalEntries.find((e) => e.id === entryId);
    const el = textareas.get(entryId);
    if (!current || !entry || !el) return;

    let inserted = '';
    if (commandId === 'checklist') inserted = '1. ';
    else if (commandId === 'data') {
      const [year, month, day] = store.journalDate.split('-');
      inserted = `${day}/${month}/${year}`;
    } else if (commandId === 'hora') {
      inserted = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    }

    const next = replaceToken(el, current.start, current.end, inserted);
    await store.updateJournalEntry(entry.id, next);
    if (commandId === 'card') await createCardFromContent(next);
  }

  function onInput(entry: JournalEntry, event: Event) {
    const el = event.currentTarget as HTMLTextAreaElement;
    scheduleSave(entry, el.value);
    updateSlash(entry, el);
  }

  function onKeydown(entry: JournalEntry, event: KeyboardEvent) {
    const menuOpen = !!slash && slash.entryId === entry.id && slashMatches.length > 0;
    if (event.key === 'Escape') {
      event.preventDefault();
      // Fecha o menu de comandos; fora dele, tira o foco para liberar os atalhos.
      if (menuOpen) slash = null;
      else (event.currentTarget as HTMLTextAreaElement).blur();
      return;
    }
    if (!menuOpen) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      slashIndex = (slashIndex + 1) % slashMatches.length;
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      slashIndex = (slashIndex - 1 + slashMatches.length) % slashMatches.length;
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault();
      void applySlash(entry.id, slashMatches[slashIndex].id);
    }
  }

  function onBlur(entry: JournalEntry, event: FocusEvent) {
    saveNow(entry, (event.currentTarget as HTMLTextAreaElement).value);
    setTimeout(() => {
      if (slash && slash.entryId === entry.id) slash = null;
    }, 150);
  }
</script>

<div class="journal">
  <header>
    {#if mode === 'day'}
      <div class="head-left">
        <div class="nav">
          <button class="ghost" title="Dia anterior" onclick={() => shiftDay(-1)}>‹</button>
          <button class="ghost" title="Próximo dia" onclick={() => shiftDay(1)}>›</button>
        </div>
        <h2>{dateLabel}</h2>
      </div>
    {:else}
      <h2 class="section-title">Notas</h2>
    {/if}
    <div class="head-right">
      {#if !notesOnly}
        <div class="view-switch" role="group" aria-label="Modo das notas">
          <button
            class:active={mode === 'day'}
            aria-pressed={mode === 'day'}
            onclick={() => store.setJournalMode('day')}>Dia</button
          >
          <button
            class:active={mode === 'notes'}
            aria-pressed={mode === 'notes'}
            onclick={() => store.setJournalMode('notes')}>Notas</button
          >
        </div>
      {/if}
      {#if mode === 'day'}
        <button class="ghost" disabled={isToday} onclick={() => store.setJournalDate(todayKey())}>
          Hoje
        </button>
      {/if}
    </div>
  </header>

  {#if mode === 'notes'}
    <!-- Notas gerais: sem dia, sem cards e sem campanha. -->
    <section class="editor-col" bind:this={listEl} tabindex="-1">
      {#each notes as note (note.id)}
        <article class="entry">
          <input
            class="note-title"
            value={note.title}
            placeholder="Título (opcional)"
            aria-label="Título da nota"
            onblur={(event) => saveNoteTitle(note, event.currentTarget.value)}
          />
          <textarea
            value={note.content}
            use:autoGrow={note.content}
            use:registerTextarea={note.id}
            oninput={(event) => scheduleSaveNote(note, event.currentTarget.value)}
            onblur={(event) => saveNoteNow(note, event.currentTarget.value)}
          ></textarea>
          <div class="entry-actions">
            <div class="spacer"></div>
            <button
              class="ghost danger"
              title="Apagar nota"
              onclick={() => removeNote(note)}
            >
              ×
            </button>
          </div>
        </article>
      {:else}
        <p class="empty">Nenhuma nota ainda.</p>
      {/each}

      <button class="ghost add-note" onclick={() => void store.addJournalEntry()}>
        <Icon name="plus" size="1em" />
        Nova nota
      </button>
    </section>
  {:else}
    <div class="columns">
      <section class="editor-col">
        {#each entries as entry (entry.id)}
          <article class="entry">
            <textarea
              value={entry.content}
              use:autoGrow={entry.content}
              use:registerTextarea={entry.id}
              oninput={(event) => onInput(entry, event)}
              onkeydown={(event) => onKeydown(entry, event)}
              onblur={(event) => onBlur(entry, event)}
            ></textarea>
            <div class="entry-actions">
              <button class="ghost" onclick={() => createCardFromContent(currentContent(entry))}>
                <Icon name="card" size="1em" />
                Card
              </button>
              <button class="ghost" onclick={() => createFromSelection(entry)}>
                <Icon name="plus" size="1em" />
                Seleção
              </button>
              <button
                class="ghost"
                title="Cria um card pai com um card filho para cada item"
                onclick={() => createFromChecklist(entry)}
              >
                <Icon name="checklist" size="1em" />
                Itens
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
            <small class="entry-hint">Digite / para comandos</small>
          </article>
        {:else}
          <p class="empty">Nenhuma anotação neste dia.</p>
        {/each}

        <button class="ghost add-note" onclick={() => void store.addJournalEntry()}>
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
              <Select
                compact
                value=""
                placeholder="Projeto…"
                ariaLabel="Mover para projeto"
                options={[
                  { value: '', label: 'Projeto…' },
                  ...projects.map((project) => ({ value: project.id, label: project.name })),
                ]}
                onchange={(projectId) => migrateCard(card.id, String(projectId))}
              />
            </label>
          </div>
        {:else}
          <p class="empty">Nenhum card. Crie a partir das anotações.</p>
        {/each}
      </aside>
    </div>
  {/if}
</div>

{#if slash && slashMatches.length > 0}
  <div class="slash-menu" style="top: {slash.top}px; left: {slash.left}px">
    {#each slashMatches as command, index (command.id)}
      <button
        class="slash-item"
        class:active={index === slashIndex}
        onclick={() => applySlash(slash!.entryId, command.id)}
      >
        <span>{command.label}</span>
        {#if command.hint}<small>{command.hint}</small>{/if}
      </button>
    {/each}
  </div>
{/if}

<style>
  .journal {
    display: flex;
    flex-direction: column;
    gap: 12px;
    height: 100%;
    min-height: 0;
  }

  /* Alinha o header ao mesmo grid de `.columns` para centralizar a data
     sobre a coluna de escrita, não sobre a tela inteira. */
  header {
    display: grid;
    grid-template-columns: 1fr 300px;
    align-items: center;
    gap: 16px;
  }

  .head-left {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
  }

  .head-right {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
  }

  /* Alternador Dia/Notas: mesmo trilho do alternador de visões da Mesa. */
  .view-switch {
    display: flex;
    gap: 2px;
    padding: 2px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--panel-2);
  }

  .view-switch button {
    --btn-bg: transparent;
    --btn-bg-hover: color-mix(in srgb, var(--text) 8%, transparent);
    --btn-border: transparent;
    --btn-fg: var(--muted);
    padding: 3px 10px;
    border-radius: 999px;
    font-size: 12px;
  }

  .view-switch button.active {
    --btn-bg: var(--panel);
    --btn-fg: var(--text);
    --btn-border: var(--border);
  }

  header h2 {
    margin: 0;
    font-size: 18px;
    text-transform: capitalize;
    text-align: center;
  }

  /* Sem navegação de data, o título fica alinhado à coluna de escrita. */
  header h2.section-title {
    text-align: left;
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
    flex: 1;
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

  .note-title {
    font-weight: 600;
  }

  .entry textarea {
    /* Caderno: teto maior que o padrão, porque a anotação é o texto principal. */
    --textarea-max: min(60vh, 520px);
    min-height: 160px;
    font-family: ui-monospace, monospace;
    font-size: 13px;
    line-height: 1.5;
  }

  .entry-hint {
    align-self: flex-end;
    color: var(--muted);
    font-size: 10px;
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

  .empty {
    color: var(--muted);
    font-size: 13px;
  }

  .slash-menu {
    position: fixed;
    z-index: 2000;
    min-width: 220px;
    display: flex;
    flex-direction: column;
    padding: 4px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--panel);
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.5);
  }

  .slash-item {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 1px;
    padding: 6px 8px;
    background: transparent;
    border: none;
    border-radius: 7px;
    text-align: left;
  }

  .slash-item.active {
    background: var(--accent-soft);
  }

  .slash-item small {
    color: var(--muted);
    font-size: 11px;
  }
</style>
