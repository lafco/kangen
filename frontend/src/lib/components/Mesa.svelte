<script lang="ts">
  import { tick } from 'svelte';
  import { store } from '../store.svelte.js';
  import { autofocus, composerKeys } from '../actions';
  import Icon from './Icon.svelte';
  import Select from './Select.svelte';
  import CharacterModal from './CharacterModal.svelte';
  import { armorClass, classLabel, initiative, passivePerception, signed } from '../dnd';
  import type { Character, JournalEntry } from '../types';

  let adding = $state(false);
  let saving = $state(false);
  let name = $state('');
  let className = $state('');

  let addingSession = $state(false);
  let sessionTitle = $state('');
  /** Sessão com a remoção em confirmação (evita perder texto por engano). */
  let confirmingDeleteId = $state<string | null>(null);

  const campaign = $derived(store.mesaCampaign);
  const campaigns = $derived(store.campaigns);
  const characters = $derived(store.campaignCharacters);
  const sessions = $derived(store.sessions);
  /** Cards e fichas da campanha em exibição, para vincular às sessões. */
  const campaignCards = $derived(
    campaign
      ? store.visibleCalendarTasks
          .filter((task) => task.project_id === campaign.id)
          .map((task) => ({ value: task.id, label: task.title }))
      : [],
  );
  const campaignCharactersOptions = $derived(
    characters.map((character) => ({ value: character.id, label: character.name })),
  );
  /** Última escolha de cada seletor de vínculo, por sessão. */
  let cardPick = $state<Record<string, string | null>>({});
  let characterPick = $state<Record<string, string | null>>({});

  async function pickCard(session: JournalEntry, taskId: string | null) {
    if (!taskId) return;
    cardPick = { ...cardPick, [session.id]: null };
    await store.linkSessionTask(session.id, taskId);
  }

  async function pickCharacter(session: JournalEntry, characterId: string | null) {
    if (!characterId) return;
    characterPick = { ...characterPick, [session.id]: null };
    await store.linkSessionCharacter(session.id, characterId);
  }
  const view = $derived(store.mesaView);

  const campaignOptions = $derived(
    campaigns.map((project) => ({ value: project.id, label: project.name })),
  );

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const value = name.trim();
    if (!value || saving) return;
    saving = true;
    const created = await store.createCharacter(value, className);
    saving = false;
    name = '';
    className = '';
    adding = false;
    if (created) {
      store.startEditingCharacter = true;
      void store.openCharacter(created.id);
    }
  }

  function cancel() {
    adding = false;
    name = '';
    className = '';
  }

  async function openComposer() {
    if (view === 'sessoes') {
      addingSession = true;
      sessionTitle = '';
      await tick();
      return;
    }
    adding = true;
    await tick();
  }

  async function submitSession(event: SubmitEvent) {
    event.preventDefault();
    const title = sessionTitle.trim();
    if (!title || saving) return;
    saving = true;
    const created = await store.createSession(title);
    saving = false;
    sessionTitle = '';
    addingSession = false;
    if (created) await tick();
  }

  function cancelSession() {
    addingSession = false;
    sessionTitle = '';
  }

  // --- Notas de sessão: salvamento com respiro ------------------------------

  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  function saveContent(session: JournalEntry, content: string) {
    if (content === session.content) return;
    void store.updateSession(session.id, { content });
  }

  function scheduleContent(session: JournalEntry, event: Event) {
    const content = (event.currentTarget as HTMLTextAreaElement).value;
    const pending = timers.get(session.id);
    if (pending) clearTimeout(pending);
    timers.set(
      session.id,
      setTimeout(() => {
        timers.delete(session.id);
        saveContent(session, content);
      }, 600),
    );
  }

  /** Ao sair do campo, grava na hora em vez de esperar o respiro. */
  function flushContent(session: JournalEntry, event: Event) {
    const pending = timers.get(session.id);
    if (!pending) return;
    clearTimeout(pending);
    timers.delete(session.id);
    saveContent(session, (event.currentTarget as HTMLTextAreaElement).value);
  }

  function saveTitle(session: JournalEntry, event: Event) {
    const title = (event.currentTarget as HTMLInputElement).value.trim();
    if (title && title !== session.title) void store.updateSession(session.id, { title });
  }

  async function removeSession(session: JournalEntry) {
    if (confirmingDeleteId !== session.id) {
      confirmingDeleteId = session.id;
      return;
    }
    confirmingDeleteId = null;
    await store.deleteSession(session.id);
  }

  /** Iniciais do nome, usadas como retrato enquanto não há imagem. */
  function initials(character: Character): string {
    return character.name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('');
  }
</script>

<div class="mesa">
  <header>
    <h1>Mesa</h1>
    {#if campaigns.length > 1}
      <Select
        value={campaign?.id ?? null}
        options={campaignOptions}
        ariaLabel="Campanha"
        onchange={(id) => id && store.selectCampaign(id)}
      />
    {:else if campaign}
      <span class="campaign">{campaign.name}</span>
    {/if}

    <div class="view-switch" role="group" aria-label="Visão da mesa">
      <button
        class:active={view === 'fichas'}
        aria-pressed={view === 'fichas'}
        onclick={() => store.setMesaView('fichas')}>Fichas</button
      >
      <button
        class:active={view === 'sessoes'}
        aria-pressed={view === 'sessoes'}
        onclick={() => store.setMesaView('sessoes')}>Sessões</button
      >
    </div>

    <div class="spacer"></div>
    <button class="primary" onclick={openComposer} disabled={!campaign || saving}>
      <Icon name="plus" size="1em" />
      <span>{view === 'sessoes' ? 'Nova sessão' : 'Nova ficha'}</span>
    </button>
  </header>

  {#if !campaign}
    <div class="empty">
      <p>Nenhuma campanha neste perfil.</p>
      <p class="hint">Crie uma campanha na barra lateral: no perfil Mesa todo projeto novo é uma campanha.</p>
    </div>
  {:else if view === 'sessoes'}
    {#if addingSession}
      <form class="composer" onsubmit={submitSession}>
        <input
          bind:value={sessionTitle}
          placeholder="Título da sessão (ex.: Sessão 3, a taverna)"
          use:autofocus
          use:composerKeys={cancelSession}
        />
        <button type="submit" class="primary" disabled={!sessionTitle.trim() || saving}>Criar</button>
        <button type="button" class="ghost" onclick={cancelSession}>Cancelar</button>
      </form>
    {/if}
    {#if sessions.length === 0}
      <div class="empty">
        <p>Nenhuma sessão em {campaign.name}.</p>
        <p class="hint">Cada sessão é uma nota da campanha, com título e o texto que você quiser.</p>
      </div>
    {:else}
      <div class="sessions">
        {#each sessions as session (session.id)}
          <article class="session">
            <div class="session-head">
              <input
                class="session-title"
                value={session.title}
                placeholder="Título da sessão"
                aria-label="Título da sessão"
                onchange={(event) => saveTitle(session, event)}
              />
              {#if confirmingDeleteId === session.id}
                <button class="ghost danger" onclick={() => removeSession(session)}>Remover mesmo</button>
                <button class="ghost" onclick={() => (confirmingDeleteId = null)}>Cancelar</button>
              {:else}
                <button
                  class="ghost remove"
                  title="Remover sessão"
                  aria-label="Remover sessão {session.title || 'sem título'}"
                  onclick={() => removeSession(session)}
                >
                  <Icon name="trash" size="0.9em" />
                </button>
              {/if}
            </div>
            <textarea
              rows="7"
              value={session.content}
              placeholder="O que aconteceu, o que preparar para a próxima..."
              aria-label="Notas da sessão {session.title || 'sem título'}"
              oninput={(event) => scheduleContent(session, event)}
              onblur={(event) => flushContent(session, event)}
            ></textarea>

            <div class="links">
              {#each store.linksOfSession(session.id) as link (link.id)}
                <button
                  type="button"
                  class="chip"
                  title="Remover vínculo"
                  aria-label="Remover vínculo com {link.task_title ?? link.character_name}"
                  onclick={() => void store.unlinkSession(link.id)}
                >
                  <Icon name={link.task_id ? 'card' : 'shield'} size="0.8em" />
                  <span class="label">{link.task_title ?? link.character_name}</span>
                  <span class="x" aria-hidden="true">×</span>
                </button>
              {/each}

              {#if campaignCards.length > 0}
                <Select
                  compact
                  value={cardPick[session.id] ?? null}
                  options={campaignCards}
                  placeholder="Vincular card…"
                  ariaLabel="Vincular card à sessão {session.title || 'sem título'}"
                  onchange={(taskId) => void pickCard(session, taskId)}
                />
              {/if}
              {#if campaignCharactersOptions.length > 0}
                <Select
                  compact
                  value={characterPick[session.id] ?? null}
                  options={campaignCharactersOptions}
                  placeholder="Vincular ficha…"
                  ariaLabel="Vincular ficha à sessão {session.title || 'sem título'}"
                  onchange={(characterId) => void pickCharacter(session, characterId)}
                />
              {/if}
            </div>
          </article>
        {/each}
      </div>
    {/if}
  {:else}
    {#if adding}
      <form class="composer" onsubmit={submit}>
        <input
          bind:value={name}
          placeholder="Nome do personagem"
          use:autofocus
          use:composerKeys={cancel}
        />
        <input
          bind:value={className}
          placeholder="Classe (opcional)"
          use:composerKeys={cancel}
        />
        <button type="submit" class="primary" disabled={!name.trim() || saving}>Criar</button>
        <button type="button" class="ghost" onclick={cancel}>Cancelar</button>
      </form>
    {/if}

    {#if characters.length === 0}
      <div class="empty">
        <p>Nenhuma ficha em {campaign.name}.</p>
        <p class="hint">Cada ficha guarda a página 1 da ficha de DnD 2024.</p>
      </div>
    {:else}
      <div class="grid">
        {#each characters as character (character.id)}
          <button
            class="sheet"
            class:archived={character.archived}
            onclick={() => void store.openCharacter(character.id)}
          >
            <span class="top">
              <span class="portrait">
                {#if character.portrait_url}
                  <img src={character.portrait_url} alt="" />
                {:else}
                  {initials(character)}
                {/if}
              </span>
              <span class="identity">
                <span class="name">
                  {character.name}
                  {#if character.heroic_inspiration}
                    <span class="inspiration" title="Inspiração heroica">★</span>
                  {/if}
                </span>
                <span class="meta">{classLabel(character)}</span>
                {#if character.species || character.subclass}
                  <span class="meta">
                    {[character.species, character.subclass].filter(Boolean).join(' · ')}
                  </span>
                {/if}
              </span>
            </span>

            <span class="stats">
              <span class="stat">
                <b>{armorClass(character)}</b>
                <small>CA</small>
              </span>
              <span class="stat">
                <b>{character.hp_current}/{character.hp_max}</b>
                <small>PV</small>
              </span>
              <span class="stat">
                <b>{signed(initiative(character))}</b>
                <small>iniciativa</small>
              </span>
              <span class="stat">
                <b>{passivePerception(character)}</b>
                <small>perc. passiva</small>
              </span>
            </span>
          </button>
        {/each}
      </div>
    {/if}
  {/if}
</div>

<CharacterModal />

<style>
  .mesa {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  header {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }

  header h1 {
    margin: 0;
    font-size: 18px;
  }

  .campaign {
    color: var(--muted);
    font-size: 13px;
  }

  header :global(.select) {
    width: 200px;
  }

  .spacer {
    flex: 1;
  }

  /* Alternador fichas/sessões. */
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

  .composer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 10px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--panel-2);
  }

  .composer input:first-child {
    flex: 2 1 200px;
  }

  .composer input:nth-child(2) {
    flex: 1 1 140px;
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

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
    gap: 10px;
  }

  .sheet {
    --btn-bg: var(--panel);
    --btn-bg-hover: var(--panel-2);
    --btn-border: var(--border);
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px;
    white-space: normal;
    font-weight: 400;
    text-align: left;
  }

  .sheet.archived {
    opacity: 0.55;
  }

  .top {
    display: flex;
    align-items: flex-start;
    gap: 10px;
  }

  .portrait {
    display: flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    width: 42px;
    height: 42px;
    border-radius: 50%;
    background: var(--panel-2);
    border: 1px solid var(--border);
    color: var(--muted);
    font-size: 14px;
    font-weight: 600;
    overflow: hidden;
  }

  .portrait img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .identity {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .name {
    display: flex;
    align-items: center;
    gap: 4px;
    color: var(--text);
    font-size: 14px;
    font-weight: 600;
    line-height: 1.25;
  }

  .inspiration {
    color: var(--accent);
    font-size: 12px;
  }

  .meta {
    color: var(--muted);
    font-size: 12px;
  }

  .stats {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
    padding-top: 8px;
    border-top: 1px solid var(--border);
  }

  .stat {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1px;
  }

  .stat b {
    color: var(--text);
    font-size: 13px;
    font-weight: 600;
  }

  .stat small {
    color: var(--muted);
    font-size: 10px;
    line-height: 1.1;
    text-align: center;
  }

  /* Notas de sessão. */
  .sessions {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .session {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--panel);
  }

  .session-head {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .session-title {
    flex: 1;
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

  .session textarea {
    resize: vertical;
    min-height: 120px;
    font-size: 13px;
    line-height: 1.5;
  }

  .remove {
    padding: 4px;
  }

  /* Vínculos da sessão: cards e fichas como etiquetas removíveis. */
  .links {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }

  .chip {
    --btn-bg: var(--panel-2);
    --btn-bg-hover: color-mix(in srgb, var(--text) 12%, transparent);
    --btn-border: var(--border);
    --btn-fg: var(--text);
    max-width: 220px;
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 500;
  }

  /* Título longo não estica a linha: corta com reticências. */
  .chip .label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .chip .x {
    color: var(--muted);
    font-size: 12px;
  }

  .chip:hover .x {
    color: var(--text);
  }

  .links :global(.select) {
    width: 150px;
  }
</style>
