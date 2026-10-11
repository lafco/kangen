<script lang="ts">
  import { store } from '../store.svelte.js';
  import { autofocus, composerKeys } from '../actions';
  import Column from './Column.svelte';

  let adding = $state(false);
  let name = $state('');
  let searchTimer: ReturnType<typeof setTimeout> | null = null;

  const project = $derived(store.selectedProject);
  const sections = $derived(project ? store.sectionsFor(project.id) : []);
  const hasFilters = $derived(
    store.filters.q.trim() !== '' ||
      store.filters.priority !== null ||
      store.filters.labelId !== null ||
      store.filters.hideCompleted,
  );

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

  function removeProject() {
    if (project && confirm(`Remover o projeto "${project.name}" e tudo dentro dele?`)) {
      store.deleteProject(project.id);
    }
  }
</script>

{#if project}
  <header class="board-header">
    <div class="titles">
      <h1>{project.name}</h1>
      {#if project.description}<p class="desc">{project.description}</p>{/if}
    </div>
    <button class="ghost danger" onclick={removeProject}>Remover projeto</button>
  </header>

  <div class="toolbar">
    <input
      id="task-search"
      class="search"
      bind:value={store.filters.q}
      oninput={onSearch}
      placeholder="Buscar tarefas…"
      aria-label="Buscar tarefas"
    />
    <select
      bind:value={store.filters.priority}
      onchange={() => store.applyFilters()}
      aria-label="Prioridade"
    >
      <option value={null}>Todas as prioridades</option>
      <option value={1}>Baixa</option>
      <option value={2}>Média</option>
      <option value={3}>Alta</option>
    </select>
    <select
      bind:value={store.filters.labelId}
      onchange={() => store.applyFilters()}
      aria-label="Etiqueta"
    >
      <option value={null}>Todas as etiquetas</option>
      {#each store.labels as label (label.id)}
        <option value={label.id}>{label.name}</option>
      {/each}
    </select>
    <label class="toggle">
      <input
        type="checkbox"
        bind:checked={store.filters.hideCompleted}
        onchange={() => store.applyFilters()}
      />
      Ocultar concluídas
    </label>
    {#if hasFilters}
      <button class="ghost" onclick={() => store.clearFilters()}>Limpar filtros</button>
    {/if}
  </div>

  <div class="board">
    <Column section={null} />
    {#each sections as section (section.id)}
      <Column {section} />
    {/each}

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
  </div>
{/if}

<style>
  .board-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 16px;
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
    display: flex;
    gap: 14px;
    align-items: flex-start;
    overflow-x: auto;
    padding-bottom: 16px;
  }

  .toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-bottom: 14px;
  }

  .toolbar .search {
    max-width: 260px;
  }

  .toolbar select {
    width: auto;
  }

  .toolbar .toggle {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--muted);
    font-size: 13px;
    white-space: nowrap;
  }

  .toolbar .toggle input {
    width: auto;
  }

  .add-section {
    flex: 0 0 240px;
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
