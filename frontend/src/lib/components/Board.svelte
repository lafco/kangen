<script lang="ts">
  import { store } from '../store.svelte.js';
  import { autofocus, composerKeys } from '../actions';
  import Column from './Column.svelte';
  import Select from './Select.svelte';
  import ViewSwitch from './ViewSwitch.svelte';
  import ProjectContextMenu from './ProjectContextMenu.svelte';

  let adding = $state(false);
  let name = $state('');
  let searchTimer: ReturnType<typeof setTimeout> | null = null;
  /** Posição do menu de contexto aberto sobre o título do projeto. */
  let projectMenu = $state<{ x: number; y: number } | null>(null);

  const project = $derived(store.selectedProject);
  /**
   * Campanha de RPG não tem Inbox nem Done: o acervo são as seções do tipo,
   * o card não se conclui e não há filtro de status.
   */
  const dnd = $derived(store.profile === 'dnd');
  /**
   * Colunas do board: na campanha, NPCs e Encontros saem daqui porque a Mesa
   * tem aba própria para cada um.
   */
  const sections = $derived(
    project
      ? store.sectionsFor(project.id).filter((section) => !dnd || !store.isMesaSection(section))
      : [],
  );
  const hasFilters = $derived(
    store.filters.q.trim() !== '' || store.filters.status !== 'all',
  );
  /** Coluna pedida na busca (`mage/class`) e escopo que não existe. */
  const scoped = $derived(store.boardSearch.section);
  const unknownScope = $derived(store.boardSearch.unknown);
  /** Colunas à vista: com busca por coluna, só a coluna pedida aparece. */
  const shownSections = $derived(
    scoped ? sections.filter((section) => section.id === scoped.id) : sections,
  );

  /** Tira o `/coluna` da busca, mantendo o termo. */
  function clearScope() {
    store.filters.q = store.boardSearch.term;
    void store.applyFilters();
  }

  function onSearch() {
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(() => store.applyFilters(), 300);
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const value = name.trim();
    if (!value) return;
    await store.createSection(value);
    name = '';
    adding = false;
  }

  function cancel() {
    adding = false;
    name = '';
  }

  function openProjectMenu(event: MouseEvent) {
    event.preventDefault();
    projectMenu = { x: event.clientX, y: event.clientY };
  }
</script>

{#if project}
  <header class="board-header">
    <div class="titles" role="group" aria-label="Projeto" oncontextmenu={openProjectMenu}>
      <h1>{project.name}</h1>
      {#if project.description}<p class="desc">{project.description}</p>{/if}
    </div>
    <div class="actions">
      {#if store.profile !== 'dnd'}
        <ViewSwitch />
      {/if}
    </div>
  </header>

  <div class="toolbar">
    <input
      id="task-search"
      class="search"
      data-search="page"
      bind:value={store.filters.q}
      oninput={onSearch}
      placeholder={dnd ? 'Buscar cards…  (termo/coluna filtra a coluna)' : 'Buscar tarefas…'}
      aria-label="Buscar tarefas"
    />
    {#if scoped}
      <span class="scope" title="Busca restrita a esta coluna">
        {scoped.name}
        <button class="ghost" title="Tirar o filtro de coluna" onclick={clearScope}>×</button>
      </span>
    {:else if unknownScope}
      <span class="scope unknown" title="Colunas: {sections.map((s) => s.name).join(', ')}">
        coluna “{unknownScope}” não existe
      </span>
    {/if}
    {#if !dnd}
      <Select
        class="auto"
        bind:value={store.filters.status}
        onchange={() => store.applyFilters()}
        ariaLabel="Status das tarefas"
        options={[
          { value: 'all', label: 'Todas as tarefas' },
          { value: 'open', label: 'Abertas' },
          { value: 'completed', label: 'Concluídas' },
        ]}
      />
    {/if}    {#if hasFilters}
      <button class="ghost" onclick={() => store.clearFilters()}>Limpar filtros</button>
    {/if}
  </div>

  <div class="board" class:rpg={dnd}>
    {#if store.filters.status !== 'completed'}
      {#if !dnd}
        <Column section={null} />
      {/if}
      {#each shownSections as section (section.id)}
        <Column {section} />
      {/each}
    {/if}

    {#if !dnd && store.filters.status !== 'open'}
      <Column done />
    {/if}

    {#if store.filters.status !== 'completed' && !scoped && (!dnd || store.sectionsEditable)}
      <div class="add-section">
        {#if adding}
          <form onsubmit={submit}>
            <input
              bind:value={name}
              placeholder="Nome da seção"
              use:autofocus
              use:composerKeys={cancel}
            />
            <div class="row">
              <button type="submit" class="primary">Criar</button>
              <button type="button" class="ghost" onclick={cancel}>Cancelar</button>
            </div>
          </form>
        {:else}
          <button class="ghost" onclick={() => (adding = true)}>+ Nova seção</button>
        {/if}
      </div>
    {/if}
  </div>

  {#if projectMenu}
    <ProjectContextMenu
      {project}
      x={projectMenu.x}
      y={projectMenu.y}
      onclose={() => (projectMenu = null)}
    />
  {/if}
{/if}

<style>
  .board-header {
    flex: none;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 16px;
  }

  /* Seletor Board/Calendário alinhado à direita, na mesma linha do título. */
  .actions {
    display: flex;
    flex: none;
    align-items: center;
    gap: 12px;
  }

  h1 {
    margin: 0;
    font-size: 20px;
  }

  .desc {
    margin: 4px 0 0;
    color: var(--muted);
  }

  .board {
    flex: 1;
    min-height: 0;
    display: flex;
    gap: var(--section-column-gap, 8px);
    align-items: stretch;
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: none; /* Firefox */
  }

  .board::-webkit-scrollbar {
    display: none; /* Chromium / WebKit */
  }

  /* Acervo da campanha: as colunas passam da tela com facilidade, então a
     barra horizontal fica visível (diferente do board pessoal). */
  .board.rpg {
    padding-bottom: 6px;
    scrollbar-width: thin;
  }

  .board.rpg::-webkit-scrollbar {
    display: block;
    height: 8px;
  }

  .board.rpg::-webkit-scrollbar-thumb {
    background: var(--border);
    border-radius: 999px;
  }

  .toolbar {
    flex: none;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-bottom: 14px;
  }

  .toolbar .search {
    max-width: 260px;
  }

  /* Coluna reconhecida na busca (`mage/class`), com o × para tirar o filtro. */
  .scope {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 2px 2px 2px 9px;
    border: 1px solid var(--accent);
    border-radius: 999px;
    background: var(--accent-soft);
    color: var(--text);
    font-size: 12px;
  }

  .scope button {
    padding: 0 6px;
    font-size: 13px;
    line-height: 1.2;
  }

  .scope.unknown {
    border-color: var(--border);
    border-style: dashed;
    background: transparent;
    color: var(--muted);
  }

  .add-section {
    flex: 0 0 var(--section-width, 280px);
  }

  .add-section form {
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 10px;
  }

  .row {
    display: flex;
    gap: 6px;
    margin-top: 6px;
  }
</style>
