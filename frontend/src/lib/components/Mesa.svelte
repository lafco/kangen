<script lang="ts">
  import { tick } from 'svelte';
  import { store } from '../store.svelte.js';
  import { autofocus, composerKeys } from '../actions';
  import Icon from './Icon.svelte';
  import Select from './Select.svelte';
  import CharacterModal from './CharacterModal.svelte';
  import SessionBlock from './SessionBlock.svelte';
  import Bestiary from './Bestiary.svelte';
  import Spells from './Spells.svelte';
  import TaskCard from './TaskCard.svelte';
  import { armorClass, classLabel, initiative, passivePerception, signed } from '../dnd';
  import type { Character, MesaView } from '../types';

  const TABS: { id: MesaView; label: string }[] = [
    { id: 'npcs', label: 'NPCs' },
    { id: 'encontros', label: 'Encontros' },
    { id: 'sessoes', label: 'Sessões' },
    { id: 'pcs', label: 'PCs' },
    { id: 'magias', label: 'Magias' },
    { id: 'bestiario', label: 'Bestiário' },
  ];

  /** Rótulo do botão principal de cada aba. */
  const NEW_LABEL: Record<MesaView, string> = {
    npcs: 'Novo NPC',
    encontros: 'Novo encontro',
    sessoes: 'Nova sessão',
    pcs: 'Nova ficha',
    magias: 'Nova magia',
    bestiario: 'Novo monstro',
  };

  let adding = $state(false);
  let saving = $state(false);
  let name = $state('');
  let className = $state('');

  let addingSession = $state(false);
  let sessionTitle = $state('');

  let addingCard = $state(false);
  let cardTitle = $state('');

  const campaign = $derived(store.mesaCampaign);
  const campaigns = $derived(store.campaigns);
  const characters = $derived(store.campaignCharacters);
  const sessions = $derived(store.mesaSessions);
  const view = $derived(store.mesaView);

  /** Aba de cards (NPCs/Encontros): a seção da campanha dá o conteúdo. */
  const cardTab = $derived(view === 'npcs' || view === 'encontros' ? view : null);
  const section = $derived((cardTab && store.campaignSection(cardTab)) || null);
  const cards = $derived((cardTab && store.mesaCards(cardTab)) || []);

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
    if (cardTab) {
      addingCard = true;
      cardTitle = '';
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

  /** Card da aba NPCs/Encontros: cai na seção do tipo, já no acervo. */
  async function submitCard(event: SubmitEvent) {
    event.preventDefault();
    const title = cardTitle.trim();
    if (!title || saving || !section) return;
    saving = true;
    const created = await store.createTask({ title, section_id: section.id });
    saving = false;
    cardTitle = '';
    addingCard = false;
    // Encontro já abre o modal: monstros e loot são o que se preenche nele.
    if (created && cardTab === 'encontros') void store.openTask(created.id);
  }

  function cancelCard() {
    addingCard = false;
    cardTitle = '';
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
      {#each TABS as tab (tab.id)}
        <button
          class:active={view === tab.id}
          aria-pressed={view === tab.id}
          onclick={() => store.setMesaView(tab.id)}>{tab.label}</button
        >
      {/each}
    </div>

    <div class="spacer"></div>
    {#if view !== 'bestiario' && view !== 'magias'}
      <button class="primary" onclick={openComposer} disabled={!campaign || saving}>
        <Icon name="plus" size="1em" />
        <span>{NEW_LABEL[view]}</span>
      </button>
    {/if}
  </header>

  {#if !campaign}
    <div class="empty">
      <p>Nenhuma campanha neste perfil.</p>
      <p class="hint">
        Crie uma campanha na barra lateral: no perfil Mesa todo projeto novo é uma campanha,
        e ela já nasce com as colunas do acervo.
      </p>
    </div>
  {:else if view === 'bestiario'}
    <Bestiary />
  {:else if view === 'magias'}
    <Spells />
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
        <p class="hint">
          A sessão é o planejamento da próxima noite e, depois de jogar, o histórico dela.
          A história corrida da campanha fica nas notas de mundo.
        </p>
      </div>
    {:else}
      <div class="sessions">
        {#each sessions as session (session.id)}
          <SessionBlock {session} />
        {/each}
      </div>
    {/if}
  {:else if cardTab}
    {#if !section}
      <div class="empty">
        <p>A campanha não tem a coluna {cardTab === 'npcs' ? 'NPCs' : 'Encontros'}.</p>
        <p class="hint">
          Crie a coluna no board de {campaign.name} para esta aba listar os cards dela.
        </p>
      </div>
    {:else}
      {#if addingCard}
        <form class="composer" onsubmit={submitCard}>
          <input
            bind:value={cardTitle}
            placeholder={cardTab === 'npcs' ? 'Nome do NPC' : 'Nome do encontro'}
            use:autofocus
            use:composerKeys={cancelCard}
          />
          <button type="submit" class="primary" disabled={!cardTitle.trim() || saving}>Criar</button>
          <button type="button" class="ghost" onclick={cancelCard}>Cancelar</button>
        </form>
      {/if}
      {#if cards.length === 0}
        <div class="empty">
          <p>Nada em {section.name} ainda.</p>
          <p class="hint">Os cards criados aqui são os mesmos do board, na coluna {section.name}.</p>
        </div>
      {:else}
        <div class="cards-grid">
          {#each cards as card (card.id)}
            <TaskCard task={card} draggable={false} />
          {/each}
        </div>
      {/if}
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

  /* Alternador de abas da Mesa. */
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

  /* NPCs e encontros são cards do acervo: grade mais estreita, como no board. */
  .cards-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 8px;
    align-items: start;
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

  /* Sessões: cada uma é um bloco com data, notas e os cards criados nela. */
  .sessions {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
</style>
