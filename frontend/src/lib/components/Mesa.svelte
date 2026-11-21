<script lang="ts">
  import { tick } from 'svelte';
  import { store } from '../store.svelte.js';
  import { autofocus, composerKeys } from '../actions';
  import Icon from './Icon.svelte';
  import Select from './Select.svelte';
  import CharacterModal from './CharacterModal.svelte';
  import SessionBlock from './SessionBlock.svelte';
  import Bestiary from './Bestiary.svelte';
  import Portrait from './Portrait.svelte';
  import Spells from './Spells.svelte';
  import Items from './Items.svelte';
  import TaskCard from './TaskCard.svelte';
  import { fold, fuzzyScore, rankFuzzy } from '../fuzzy';
  import { armorClass, classLabel, initiative, passivePerception, signed } from '../dnd';
  import { NPC_ATTITUDES, NPC_STATUSES } from '../npc.js';
  import type { MesaView } from '../types';

  const TABS: { id: MesaView; label: string }[] = [
    { id: 'npcs', label: 'NPCs' },
    { id: 'encontros', label: 'Encontros' },
    { id: 'sessoes', label: 'Sessões' },
    { id: 'notas', label: 'Notas' },
    { id: 'pcs', label: 'PCs' },
    { id: 'magias', label: 'Magias' },
    { id: 'itens', label: 'Itens' },
    { id: 'bestiario', label: 'Bestiário' },
  ];

  /** Tecla que foca a aba: `p` e `m` alternam dentro do próprio grupo. */
  const TAB_KEYS: Partial<Record<MesaView, string>> = {
    pcs: 'p',
    npcs: 'p',
    encontros: 'e',
    sessoes: 's',
    magias: 'g',
    itens: 'm',
    bestiario: 'm',
  };

  /** Texto do campo de busca de cada aba (Magias, Itens e Bestiário têm o próprio). */
  const SEARCH_PLACEHOLDER: Record<MesaView, string> = {
    npcs: 'Buscar NPC por nome…',
    encontros: 'Buscar encontro por nome…',
    sessoes: 'Buscar sessão por título ou notas…',
    notas: 'Buscar nota pelo texto ou pela data…',
    pcs: 'Buscar ficha por nome, classe ou espécie…',
    magias: 'Buscar magia por nome…',
    itens: 'Buscar item por nome…',
    bestiario: 'Buscar monstro por nome…',
  };

  /** Rótulo do botão principal de cada aba. */
  const NEW_LABEL: Record<MesaView, string> = {
    npcs: 'Novo NPC',
    encontros: 'Novo encontro',
    sessoes: 'Nova sessão',
    notas: 'Nova nota',
    pcs: 'Nova ficha',
    magias: 'Nova magia',
    itens: 'Novo item',
    bestiario: 'Novo monstro',
  };

  /** Rótulos da data das notas (o diário tem os seus, na própria aba Notas). */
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

  function noteDateLabel(iso: string): string {
    const [year, month, day] = iso.split('-').map(Number);
    const weekday = WEEKDAYS[new Date(year, month - 1, day).getDay()];
    return `${weekday}, ${day} de ${MONTHS[month - 1]} de ${year}`;
  }

  function todayKey(): string {
    const now = new Date();
    const pad = (n: number) => (n < 10 ? `0${n}` : String(n));
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }

  /** Texto do card: um trecho da nota, sem o resto ocupar o DOM. */
  function excerpt(content: string): string {
    const text = content.trim();
    if (!text) return 'Nota vazia.';
    return text.length > 600 ? `${text.slice(0, 600).trimEnd()}…` : text;
  }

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

  /**
   * Busca da aba em exibição. Magias e Bestiário têm o próprio campo dentro da
   * aba; nas demais abas o termo vive aqui e zera ao trocar de aba.
   */
  let query = $state('');
  /** Aba da última execução do efeito: trocar de aba zera a busca. */
  let lastView = $state<MesaView | null>(null);
  $effect(() => {
    if (lastView !== view) {
      lastView = view;
      query = '';
    }
  });

  /** Filtros da aba NPCs: atitude e situação vindas da ficha. */
  let npcAttitude = $state('all');
  let npcStatus = $state('all');
  const attitudeOptions = $derived([
    { value: 'all', label: 'Todas as atitudes' },
    ...NPC_ATTITUDES.map((item) => ({ value: item.value as string, label: item.label })),
  ]);
  const statusOptions = $derived([
    { value: 'all', label: 'Todas as situações' },
    ...NPC_STATUSES.map((item) => ({ value: item.value as string, label: item.label })),
  ]);

  /** Aba de cards (NPCs/Encontros): a seção da campanha dá o conteúdo. */
  const cardTab = $derived(view === 'npcs' || view === 'encontros' ? view : null);
  const section = $derived((cardTab && store.campaignSection(cardTab)) || null);
  const allCards = $derived((cardTab && store.mesaCards(cardTab)) || []);
  /** Na aba NPCs os filtros olham a ficha; sem ficha, o card fica fora do filtro. */
  const cards = $derived(
    cardTab !== 'npcs'
      ? allCards
      : allCards.filter((card) => {
          const sheet = store.npcSheetOf(card.id);
          if (npcAttitude !== 'all' && sheet?.attitude !== npcAttitude) return false;
          if (npcStatus !== 'all' && sheet?.status !== npcStatus) return false;
          return true;
        }),
  );
  const npcFiltered = $derived(npcAttitude !== 'all' || npcStatus !== 'all');

  /** Busca livre nas abas que não têm campo próprio. */
  const searchable = $derived(
    view === 'npcs' ||
      view === 'encontros' ||
      view === 'sessoes' ||
      view === 'notas' ||
      view === 'pcs',
  );

  /** Notas diárias da aba Notas: um card por dia, do mais recente ao mais antigo. */
  const noteDays = $derived(store.dailyNotesByDay);

  /** Notas: o texto e a data (por extenso ou ISO) casam a busca. */
  const notesShown = $derived.by(() => {
    const term = query.trim();
    if (!term) return noteDays;
    const needle = fold(term);
    return noteDays.filter(
      (day) =>
        fold(day.content).includes(needle) ||
        fold(noteDateLabel(day.date)).includes(needle) ||
        day.date.includes(term),
    );
  });

  /** Cards da aba (já filtrados por atitude/situação) que casam com a busca. */
  const cardsShown = $derived(rankFuzzy(query, cards, (card) => card.title, 0).map((m) => m.item));

  /** Fichas por nome, classe (com nível), espécie e subclasse. */
  const charactersShown = $derived(
    rankFuzzy(
      query,
      characters,
      (character) =>
        [character.name, classLabel(character), character.species, character.subclass]
          .filter(Boolean)
          .join(' '),
      0,
    ).map((m) => m.item),
  );

  /**
   * Sessões: o título casa por fuzzy (o mesmo destaque do resto do app) e as
   * notas por trecho, para achar a noite em que algo aconteceu.
   */
  const sessionsShown = $derived.by(() => {
    const term = query.trim();
    if (!term) return sessions;
    const needle = fold(term);
    return sessions.filter(
      (session) =>
        fuzzyScore(term, session.title) !== null ||
        fold(session.content ?? '').includes(needle),
    );
  });

  /** Contador do campo de busca: quantos sobraram do que a aba tem. */
  const searchTotal = $derived(
    view === 'sessoes'
      ? sessions.length
      : view === 'notas'
        ? noteDays.length
        : view === 'pcs'
          ? characters.length
          : cards.length,
  );
  const searchFound = $derived(
    view === 'sessoes'
      ? sessionsShown.length
      : view === 'notas'
        ? notesShown.length
        : view === 'pcs'
          ? charactersShown.length
          : cardsShown.length,
  );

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
    // Nota não tem formulário próprio: o botão abre o dia de hoje no diário,
    // criando a anotação quando o dia ainda está vazio.
    if (view === 'notas') {
      void store.openDailyNote();
      return;
    }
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
          title={TAB_KEYS[tab.id] ? `${tab.label} (${TAB_KEYS[tab.id]})` : tab.label}
          onclick={() => store.setMesaView(tab.id)}>{tab.label}</button
        >
      {/each}
    </div>

    <div class="spacer"></div>
    {#if view !== 'bestiario' && view !== 'magias' && view !== 'itens'}
      <button class="primary" onclick={openComposer} disabled={!campaign || saving}>
        <Icon name="plus" size="1em" />
        <span>{NEW_LABEL[view]}</span>
      </button>
    {/if}
  </header>

  {#if campaign && searchable}
    <div class="tab-search">
      <input
        id="mesa-search"
        class="search"
        data-search="page"
        bind:value={query}
        placeholder={SEARCH_PLACEHOLDER[view]}
        aria-label={SEARCH_PLACEHOLDER[view]}
      />
      {#if query.trim() !== ''}
        <span class="count">{searchFound} de {searchTotal}</span>
        <button class="ghost" onclick={() => (query = '')}>Limpar</button>
      {/if}
    </div>
  {/if}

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
  {:else if view === 'itens'}
    <Items />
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
    {:else if sessionsShown.length === 0}
      <div class="empty">
        <p>Nenhuma sessão com "{query.trim()}".</p>
        <p class="hint">A busca olha o título e as notas da sessão.</p>
      </div>
    {:else}
      <div class="sessions">
        {#each sessionsShown as session (session.id)}
          <SessionBlock {session} />
        {/each}
      </div>
    {/if}
  {:else if view === 'notas'}
    {#if noteDays.length === 0}
      <div class="empty">
        <p>Nenhuma anotação diária ainda.</p>
        <p class="hint">
          A anotação diária é global, fora da campanha: vale no RPG e nos outros perfis. Ao
          escrever um dia nas Notas, ele aparece aqui em card.
        </p>
      </div>
    {:else if notesShown.length === 0}
      <div class="empty">
        <p>Nenhuma nota com "{query.trim()}".</p>
        <p class="hint">A busca olha o texto da nota e a data.</p>
      </div>
    {:else}
      <div class="notes-grid">
        {#each notesShown as day (day.date)}
          <button
            class="note-card"
            title="Abrir a nota de {noteDateLabel(day.date)}"
            onclick={() => void store.openDailyNote(day.date)}
          >
            <span class="note-head">
              <span class="note-date">{noteDateLabel(day.date)}</span>
              {#if day.date === todayKey()}
                <span class="note-tag">hoje</span>
              {/if}
            </span>
            <span class="note-body">{excerpt(day.content)}</span>
            <span class="note-foot">
              {day.entries.length}
              {day.entries.length === 1 ? 'bloco' : 'blocos'} · abrir e editar
            </span>
          </button>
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
      {#if cardTab === 'npcs' && allCards.length > 0}
        <div class="npc-filters">
          <Select
            bind:value={npcAttitude}
            options={attitudeOptions}
            ariaLabel="Filtrar por atitude"
            compact
          />
          <Select
            bind:value={npcStatus}
            options={statusOptions}
            ariaLabel="Filtrar por situação"
            compact
          />
          {#if npcFiltered}
            <button
              class="ghost"
              onclick={() => {
                npcAttitude = 'all';
                npcStatus = 'all';
              }}>Limpar</button
            >
            <span class="count">{cardsShown.length} de {allCards.length}</span>
          {/if}
        </div>
      {/if}
      {#if allCards.length === 0}
        <div class="empty">
          <p>Nada em {section.name} ainda.</p>
          <p class="hint">Os cards criados aqui são os mesmos do board, na coluna {section.name}.</p>
        </div>
      {:else if cardsShown.length === 0}
        <div class="empty">
          {#if query.trim() !== ''}
            <p>Nenhum card com "{query.trim()}".</p>
            <p class="hint">A busca olha o nome do card.</p>
          {:else}
            <p>Nenhum NPC com esses filtros.</p>
            <p class="hint">Atitude e situação vêm da ficha do NPC.</p>
          {/if}
        </div>
      {:else}
        <div class="cards-grid">
          {#each cardsShown as card (card.id)}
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
    {:else if charactersShown.length === 0}
      <div class="empty">
        <p>Nenhuma ficha com "{query.trim()}".</p>
        <p class="hint">A busca olha o nome, a classe, a espécie e a subclasse.</p>
      </div>
    {:else}
      <div class="grid">
        {#each charactersShown as character (character.id)}
          <button
            class="sheet"
            class:archived={character.archived}
            onclick={() => void store.openCharacter(character.id)}
          >
            <span class="top">
              <Portrait
                url={character.portrait_url}
                name={character.name}
                color={character.color}
                size={42}
              />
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

  /* Busca da aba: mesma barra de filtros do board, só com o campo e o contador. */
  .tab-search {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .tab-search .search {
    flex: 1 1 180px;
    max-width: 320px;
  }

  .tab-search .count {
    color: var(--muted);
    font-size: 12px;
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

  /* Notas do dia: cards maiores, com o resumo do texto inteiro do dia. */
  .notes-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
    gap: 10px;
    align-items: stretch;
  }

  .note-card {
    --btn-bg: var(--panel);
    --btn-bg-hover: var(--panel-2);
    --btn-border: var(--border);
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-height: 168px;
    padding: 14px;
    white-space: normal;
    font-weight: 400;
    text-align: left;
  }

  .note-head {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .note-date {
    color: var(--text);
    font-size: 13px;
    font-weight: 600;
  }

  .note-tag {
    padding: 0 6px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--accent) 18%, transparent);
    color: var(--accent);
    font-size: 11px;
    line-height: 1.6;
  }

  .note-body {
    display: -webkit-box;
    flex: 1;
    overflow: hidden;
    color: var(--muted);
    font-size: 12px;
    line-height: 1.5;
    white-space: pre-wrap;
    line-clamp: 8;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 8;
  }

  .note-foot {
    color: var(--muted);
    font-size: 11px;
    opacity: 0.8;
  }

  /* Filtros da aba NPCs: duas listas curtas e o contador do filtro. */
  .npc-filters {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .npc-filters :global(.select) {
    width: 180px;
  }

  .npc-filters .count {
    color: var(--muted);
    font-size: 12px;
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
