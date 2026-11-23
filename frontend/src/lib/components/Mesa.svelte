<script lang="ts">
  import { tick } from 'svelte';
  import { store } from '../store.svelte.js';
  import { autofocus, composerKeys } from '../actions';
  import Icon from './Icon.svelte';
  import Select from './Select.svelte';
  import CharacterModal from './CharacterModal.svelte';
  import NpcSheet from './NpcSheet.svelte';
  import CharacterContextMenu from './CharacterContextMenu.svelte';
  import SessionBlock from './SessionBlock.svelte';
  import Bestiary from './Bestiary.svelte';
  import Portrait from './Portrait.svelte';
  import Spells from './Spells.svelte';
  import Items from './Items.svelte';
  import TaskCard from './TaskCard.svelte';
  import { fold, fuzzyScore, rankFuzzy } from '../fuzzy';
  import { armorClass, classLabel, initiative, passivePerception, signed } from '../dnd';
  import { NPC_ATTITUDES, NPC_STATUSES } from '../npc.js';
  import { MESA_TAB_GROUPS } from '../mesa.js';
  import type { Character, MesaView } from '../types';

  /** Texto do campo de busca de cada aba (Magias, Itens e Bestiário têm o próprio). */
  const SEARCH_PLACEHOLDER: Record<MesaView, string> = {
    npcs: 'Buscar NPC por nome…',
    encontros: 'Buscar encontro por nome…',
    sessoes: 'Buscar sessão por título ou notas…',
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
    pcs: 'Nova ficha',
    magias: 'Nova magia',
    itens: 'Novo item',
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

  /** Campanha filtrada nas abas (etiqueta); `null` = todas. */
  const campaign = $derived(store.mesaCampaign);
  const campaigns = $derived(store.campaigns);
  const characters = $derived(store.mesaCharacters);
  const sessions = $derived(store.mesaSessions);
  const view = $derived(store.mesaView);

  /** Sessões fora da lista padrão: arquivadas só aparecem com o filtro. */
  type ArchiveFilter = 'active' | 'archived' | 'all';
  let archiveFilter = $state<ArchiveFilter>('active');
  const archiveOptions = [
    { value: 'active', label: 'Não arquivadas' },
    { value: 'archived', label: 'Arquivadas' },
    { value: 'all', label: 'Todas as sessões' },
  ];
  /** Dia filtrado no calendário (ISO); `null` = mês inteiro. */
  let sessionDay = $state<string | null>(null);
  /** Calendário escondido atrás do ícone da barra de busca. */
  let showCalendar = $state(false);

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

  /** Aba de cards (NPCs/Encontros): a seção da Mesa dá o conteúdo. */
  const cardTab = $derived(view === 'npcs' || view === 'encontros' ? view : null);
  const section = $derived((cardTab && store.mesaSection(cardTab)) || null);
  /** Cards da aba, já filtrados pela campanha escolhida no filtro. */
  const allCards = $derived(
    (cardTab ? store.mesaCards(cardTab) : []).filter(
      (card) => !store.selectedCampaignId || card.campaign_id === store.selectedCampaignId,
    ),
  );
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
    view === 'npcs' || view === 'encontros' || view === 'sessoes' || view === 'pcs',
  );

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

  /** Sessões no escopo dos filtros (campanha + arquivadas) do calendário. */
  const sessionsInScope = $derived(
    sessions.filter(
      (session) =>
        (!store.selectedCampaignId || session.project_id === store.selectedCampaignId) &&
        (archiveFilter === 'all' || session.archived === (archiveFilter === 'archived')),
    ),
  );

  /**
   * Sessões: o escopo dos filtros, o dia escolhido no calendário e a busca. O
   * título casa por fuzzy (o mesmo destaque do resto do app) e as notas por
   * trecho, para achar a noite em que algo aconteceu.
   */
  const sessionsShown = $derived.by(() => {
    let list = sessionsInScope;
    if (sessionDay) list = list.filter((session) => session.entry_date === sessionDay);
    const term = query.trim();
    if (!term) return list;
    const needle = fold(term);
    return list.filter(
      (session) =>
        fuzzyScore(term, session.title) !== null ||
        fold(session.content ?? '').includes(needle),
    );
  });

  /** Dia 1 do mês em exibição no calendário (`AAAA-MM`). */
  function monthKey(date = new Date()): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  }
  let month = $state(monthKey());
  const monthLabel = $derived.by(() => {
    const [year, monthNumber] = month.split('-').map(Number);
    const label = new Date(year, monthNumber - 1, 1).toLocaleDateString('pt-BR', {
      month: 'long',
      year: 'numeric',
    });
    return label.charAt(0).toUpperCase() + label.slice(1);
  });

  function shiftMonth(delta: number) {
    const [year, monthNumber] = month.split('-').map(Number);
    month = monthKey(new Date(year, monthNumber - 1 + delta, 1));
    sessionDay = null;
  }

  /** Grade do mês: segunda a domingo, com as casas vazias do começo. */
  const monthCells = $derived.by(() => {
    const [year, monthNumber] = month.split('-').map(Number);
    const first = new Date(year, monthNumber - 1, 1);
    const offset = (first.getDay() + 6) % 7;
    const total = new Date(year, monthNumber, 0).getDate();
    const cells: { iso: string | null; day: number | null }[] = [];
    for (let index = 0; index < offset; index += 1) cells.push({ iso: null, day: null });
    for (let day = 1; day <= total; day += 1) {
      const iso = `${year}-${String(monthNumber).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      cells.push({ iso, day });
    }
    return cells;
  });

  /**
   * Prévia do calendário: quantas sessões (não arquivadas e arquivadas) cada
   * dia do mês tem, para achar a noite sem abrir a lista.
   */
  const sessionsByDay = $derived.by(() => {
    const map = new Map<string, { active: number; archived: number }>();
    for (const session of sessions) {
      if (!session.entry_date) continue;
      if (store.selectedCampaignId && session.project_id !== store.selectedCampaignId) continue;
      if (!session.entry_date.startsWith(month)) continue;
      const entry = map.get(session.entry_date) ?? { active: 0, archived: 0 };
      if (session.archived) entry.archived += 1;
      else entry.active += 1;
      map.set(session.entry_date, entry);
    }
    return map;
  });

  function toggleDay(iso: string) {
    sessionDay = sessionDay === iso ? null : iso;
  }

  /** Dia e mês no formato curto ("07/11") do filtro e da lista vazia. */
  function dayLabel(iso: string): string {
    const [, monthNumber, day] = iso.split('-');
    return `${day}/${monthNumber}`;
  }

  /** Dica do dia no calendário: quantas sessões (e se só arquivadas). */
  function dayTitle(iso: string): string {
    const marks = sessionsByDay.get(iso);
    if (!marks) return 'Sem sessão';
    const total = marks.active + marks.archived;
    const count = `${total} ${total === 1 ? 'sessão' : 'sessões'}`;
    return marks.active === 0 ? `${count} (arquivadas)` : count;
  }

  /** Contador do campo de busca: quantos sobraram do que a aba tem. */
  const searchTotal = $derived(view === 'pcs' ? characters.length : cards.length);
  const searchFound = $derived(
    view === 'pcs' ? charactersShown.length : cardsShown.length,
  );

  const campaignOptions = $derived([
    { value: null, label: 'Todas as campanhas' },
    ...campaigns.map((project) => ({ value: project.id as string | null, label: project.name })),
  ]);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const value = name.trim();
    if (!value || saving) return;
    saving = true;
    const created = await store.createCharacter(value, className, store.selectedCampaignId);
    saving = false;
    name = '';
    className = '';
    adding = false;
    if (created) {
      store.startEditingCharacter = true;
      // Ficha recém-criada nasce maximizada na lista, pronta para preencher.
      void store.openCharacter(created.id, true);
    }
  }

  function cancel() {
    adding = false;
    name = '';
    className = '';
  }

  /** Atalho `n` na Mesa: abre o composer da aba em exibição. */
  $effect(() => {
    if (!store.pendingMesaComposer) return;
    store.pendingMesaComposer = false;
    void openComposer();
  });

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
    // As abas de catálogo (Itens, Magias, Bestiário) não têm composer: o botão
    // "Novo" some nelas, e o `n` não faz nada.
    if (view === 'itens' || view === 'magias' || view === 'bestiario') return;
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
    const created = await store.createTask({
      title,
      section_id: section.id,
      campaign_id: store.selectedCampaignId,
    });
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

  /** Limpa a busca da aba e os filtros de ficha (atitude e situação). */
  function clearSearch() {
    query = '';
    npcAttitude = 'all';
    npcStatus = 'all';
  }

  /** Menu de contexto da ficha (botão direito) na aba PCs. */
  let characterMenu = $state<{ character: Character; x: number; y: number } | null>(null);

  function openCharacterMenu(event: MouseEvent, character: Character) {
    event.preventDefault();
    event.stopPropagation();
    store.mesaActiveId = character.id;
    characterMenu = { character, x: event.clientX, y: event.clientY };
  }
</script>

<div class="mesa">
  <header>
    <h1>Mesa</h1>

    <div class="tab-groups" role="group" aria-label="Abas da Mesa">
      {#each MESA_TAB_GROUPS as group (group.tabs[0].id)}
        <div
          class="view-switch"
          role="group"
          aria-label={group.tabs.map((tab) => tab.label).join(' e ')}
        >
          {#each group.tabs as tab (tab.id)}
            <button
              class:active={view === tab.id}
              aria-pressed={view === tab.id}
              title={group.key ? `${tab.label} (${group.key})` : tab.label}
              onclick={() => store.setMesaView(tab.id)}>{tab.label}</button
            >
          {/each}
        </div>
      {/each}
    </div>

    <div class="spacer"></div>
    {#if view !== 'bestiario' && view !== 'magias' && view !== 'itens'}
      <button class="primary" onclick={openComposer} disabled={saving || (!!cardTab && !section)}>
        <Icon name="plus" size="1em" />
        <span>{NEW_LABEL[view]}</span>
      </button>
    {/if}
  </header>

  {#snippet campaignFilter()}
    <Select
      value={store.selectedCampaignId}
      options={campaignOptions}
      ariaLabel="Filtrar por campanha"
      onchange={(id) => store.selectCampaign(id)}
      compact
    />
  {/snippet}

  {#if searchable}
    <div class="tab-search">
      <input
        id="mesa-search"
        class="search"
        data-search="page"
        bind:value={query}
        placeholder={SEARCH_PLACEHOLDER[view]}
        aria-label={SEARCH_PLACEHOLDER[view]}
      />
      {#if view === 'sessoes'}
        {@render campaignFilter()}
        <Select
          bind:value={archiveFilter}
          options={archiveOptions}
          ariaLabel="Filtrar por arquivadas"
          compact
        />
        {#if sessionDay}
          <button class="ghost" onclick={() => (sessionDay = null)}>
            Dia {dayLabel(sessionDay)}
          </button>
        {/if}
        <span class="count">{sessionsShown.length} de {sessionsInScope.length}</span>
      {:else if cardTab}
        {@render campaignFilter()}
        {#if view === 'npcs' && allCards.length > 0}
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
          {#if npcFiltered || query.trim() !== ''}
            <span class="count">{cardsShown.length} de {allCards.length}</span>
          {/if}
        {/if}
      {:else if view === 'pcs'}
        {@render campaignFilter()}
      {/if}

      {#if query.trim() !== '' && (view === 'pcs' || view === 'encontros')}
        <span class="count">{searchFound} de {searchTotal}</span>
      {/if}

      {#if query.trim() !== '' || (view === 'npcs' && npcFiltered)}
        <button class="ghost" onclick={clearSearch}>Limpar</button>
      {/if}

      {#if view === 'sessoes'}
        <div
          class="cal-anchor"
          role="presentation"
          onkeydown={(event) => {
            if (event.key === 'Escape') showCalendar = false;
          }}
        >
          <button
            class="ghost cal-toggle"
            class:active={showCalendar}
            title={showCalendar ? 'Ocultar calendário' : 'Mostrar calendário'}
            aria-label={showCalendar ? 'Ocultar calendário' : 'Mostrar calendário'}
            aria-pressed={showCalendar}
            onclick={() => (showCalendar = !showCalendar)}
          >
            <Icon name="calendar" size="1em" />
          </button>

          {#if showCalendar}
            <button
              type="button"
              class="cal-backdrop"
              tabindex="-1"
              aria-label="Fechar calendário"
              onclick={(event) => {
                event.preventDefault();
                showCalendar = false;
              }}
            ></button>

            <!-- Popover do mês: dia com sessão fica marcado, o clique filtra o dia. -->
            <div class="session-calendar">
              <div class="cal-head">
                <button class="ghost" title="Mês anterior" onclick={() => shiftMonth(-1)}>‹</button>
                <span class="cal-month">{monthLabel}</span>
                <button class="ghost" title="Próximo mês" onclick={() => shiftMonth(1)}>›</button>
              </div>
              <div class="cal-grid">
                {#each ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'] as weekday}
                  <span class="cal-week">{weekday}</span>
                {/each}
                {#each monthCells as cell}
                  {#if cell.iso}
                    {@const marks = sessionsByDay.get(cell.iso)}
                    <button
                      class="cal-day"
                      class:has={!!marks}
                      class:archived={!!marks && marks.active === 0}
                      class:selected={sessionDay === cell.iso}
                      title={dayTitle(cell.iso)}
                      onclick={() => toggleDay(cell.iso as string)}>{cell.day}</button
                    >
                  {:else}
                    <span class="cal-day"></span>
                  {/if}
                {/each}
              </div>
              {#if sessionDay}
                <button class="ghost cal-clear" onclick={() => (sessionDay = null)}>
                  Limpar dia
                </button>
              {/if}
            </div>
          {/if}
        </div>
      {/if}
    </div>
  {/if}

  {#if store.characterInline && store.editingCharacterId}
    <!-- Ficha de PC na própria lista: o card maximiza no lugar da grade. -->
    <CharacterModal inline />
  {:else if store.npcSheetInline && store.editingNpcTaskId}
    <!-- Mesmo caso para o card de NPC: a ficha cresce na listagem. -->
    <NpcSheet inline />
  {:else if !store.mesaProject}
    <div class="empty">
      <p>A Mesa não tem o acervo interno.</p>
      <p class="hint">Reinicie o servidor para criar o projeto da Mesa.</p>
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

    {#if sessionsInScope.length === 0}
      <div class="empty">
        {#if archiveFilter === 'archived'}
          <p>Nenhuma sessão arquivada.</p>
          <p class="hint">Arquivar tira a sessão da lista; ela volta com o filtro "Arquivadas".</p>
        {:else if campaign}
          <p>Nenhuma sessão em {campaign.name}.</p>
          <p class="hint">
            A sessão é o planejamento da próxima noite e, depois de jogar, o histórico dela.
            Troque o filtro para "Todas as campanhas" para ver o resto.
          </p>
        {:else}
          <p>Nenhuma sessão ainda.</p>
          <p class="hint">
            A sessão é o planejamento da próxima noite e, depois de jogar, o histórico dela.
            A história corrida da campanha fica nas notas de mundo.
          </p>
        {/if}
      </div>
    {:else if sessionsShown.length === 0}
      <div class="empty">
        {#if sessionDay}
          <p>Nenhuma sessão em {dayLabel(sessionDay)}.</p>
          <p class="hint">Toque no dia de novo (ou em "Dia …") para voltar ao mês.</p>
        {:else}
          <p>Nenhuma sessão com "{query.trim()}".</p>
          <p class="hint">A busca olha o título e as notas da sessão.</p>
        {/if}
      </div>
    {:else}
      <div class="sessions">
        {#each sessionsShown as session (session.id)}
          <SessionBlock {session} />
        {/each}
      </div>
    {/if}
  {:else if cardTab}
    {#if !section}
      <div class="empty">
        <p>A Mesa não tem a coluna {cardTab === 'npcs' ? 'NPCs' : 'Encontros'}.</p>
        <p class="hint">Reinicie o servidor para remontar o acervo da Mesa.</p>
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
      {#if allCards.length === 0}
        <div class="empty">
          <p>Nada em {section.name} ainda.</p>
          <p class="hint">
            O card nasce com a campanha do filtro, quando houver uma; a etiqueta pode mudar no
            card.
          </p>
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
            <TaskCard task={card} draggable={false} sheetInline={view === 'npcs'} />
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
        {#if campaign}
          <p>Nenhuma ficha em {campaign.name}.</p>
          <p class="hint">Troque o filtro para "Todas as campanhas" ou crie uma ficha nova.</p>
        {:else}
          <p>Nenhuma ficha ainda.</p>
          <p class="hint">Cada ficha guarda a página 1 da ficha de DnD 2024.</p>
        {/if}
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
            data-mesa-item={character.id}
            data-mesa-active={store.mesaActiveId === character.id ? '' : undefined}
            onclick={() => void store.openCharacter(character.id, true)}
            oncontextmenu={(event) => openCharacterMenu(event, character)}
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

<!-- A ficha em modal só existe fora do modo inline: dentro da lista quem
     renderiza é o branch do conteúdo, no fluxo da grade. -->
{#if !(store.characterInline && store.editingCharacterId)}
  <CharacterModal />
{/if}

{#if characterMenu}
  <CharacterContextMenu
    character={characterMenu.character}
    x={characterMenu.x}
    y={characterMenu.y}
    onclose={() => (characterMenu = null)}
  />
{/if}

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

  /* Calendário das sessões: popover ancorado no ícone da barra de busca. */
  .cal-anchor {
    position: relative;
    display: flex;
    margin-left: auto;
  }

  /* Fundo invisível que fecha o popover ao clicar fora dele. */
  .cal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 1999;
    padding: 0;
    border: none;
    border-radius: 0;
    background: transparent;
    --btn-bg: transparent;
    --btn-bg-hover: transparent;
    --btn-border: transparent;
    --btn-border-hover: transparent;
    cursor: default;
  }

  /* Popover do mês: o dia com sessão fica marcado, o clique filtra. */
  .session-calendar {
    position: absolute;
    top: calc(100% + 6px);
    right: 0;
    z-index: 2000;
    display: flex;
    flex-direction: column;
    gap: 4px;
    width: fit-content;
    padding: 8px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--panel-2);
    box-shadow: 0 10px 24px color-mix(in srgb, #000 35%, transparent);
  }

  .cal-clear {
    align-self: stretch;
    font-size: 11px;
  }

  .cal-head {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .cal-head button {
    padding: 1px 8px;
    font-size: 14px;
  }

  .cal-month {
    flex: 1;
    color: var(--text);
    font-size: 12px;
    font-weight: 600;
    text-align: center;
  }

  .cal-grid {
    display: grid;
    grid-template-columns: repeat(7, 26px);
    gap: 2px;
  }

  .cal-week {
    color: var(--muted);
    font-size: 10px;
    line-height: 1.6;
    text-align: center;
  }

  .cal-day {
    --btn-bg: transparent;
    --btn-bg-hover: color-mix(in srgb, var(--text) 10%, transparent);
    --btn-border: transparent;
    --btn-fg: var(--muted);
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 26px;
    height: 24px;
    padding: 0;
    border-radius: 6px;
    font-size: 11px;
    font-weight: 500;
  }

  .cal-day.has {
    --btn-fg: var(--text);
    --btn-bg: color-mix(in srgb, var(--accent) 22%, transparent);
  }

  .cal-day.has.archived {
    --btn-bg: color-mix(in srgb, var(--muted) 20%, transparent);
    opacity: 0.8;
  }

  .cal-day.selected {
    --btn-border: var(--accent);
    --btn-fg: var(--text);
    background: color-mix(in srgb, var(--accent) 32%, transparent);
  }

  .spacer {
    flex: 1;
  }

  /* Abas da Mesa: um grupo por tecla, cada um com o próprio trilho. */
  .tab-groups {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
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

  .tab-search :global(.select) {
    width: 200px;
  }

  .tab-search .count {
    color: var(--muted);
    font-size: 12px;
  }

  /* Ícone do calendário: estado aberto do popover. */
  .tab-search .cal-toggle.active {
    --btn-bg: color-mix(in srgb, var(--accent) 22%, transparent);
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
