<script lang="ts">
  import { store } from '../store.svelte.js';
  import { autofocus, composerKeys } from '../actions';

  let adding = $state(false);
  let name = $state('');

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const value = name.trim();
    if (!value) return;
    await store.createProject(value);
    name = '';
    adding = false;
  }

  function cancel() {
    adding = false;
    name = '';
  }
</script>

<aside class="sidebar">
  <div class="brand-row">
    <span class="brand">kanb</span>
    <button
      class="ghost gear"
      title="Configurações"
      aria-label="Configurações"
      onclick={() => (store.settingsOpen = true)}
    >
      ⚙
    </button>
  </div>

  <nav>
    <button
      class="item"
      class:active={store.showGlobalCalendar}
      onclick={() => store.openGlobalCalendar()}
    >
      🗓 Agenda
    </button>

    <div class="sep"></div>

    {#each store.projects as project (project.id)}
      <div
        class="project-row"
        class:active={!store.showGlobalCalendar && project.id === store.selectedProjectId}
      >
        <input
          type="color"
          class="swatch"
          value={project.color}
          title="Cor do projeto"
          aria-label="Cor do projeto {project.name}"
          onchange={(event) =>
            store.updateProject(project.id, { color: event.currentTarget.value })}
        />
        <button
          class="item"
          onclick={() => {
            store.showGlobalCalendar = false;
            store.selectProject(project.id);
          }}
        >
          {project.name}
        </button>
      </div>
    {:else}
      <p class="empty">Nenhum projeto</p>
    {/each}
  </nav>

  {#if adding}
    <form onsubmit={submit}>
      <input
        bind:value={name}
        placeholder="Nome do projeto"
        use:autofocus
        use:composerKeys={cancel}
      />
      <div class="row">
        <button type="submit" class="primary">Criar</button>
        <button type="button" class="ghost" onclick={cancel}>Cancelar</button>
      </div>
    </form>
  {:else}
    <button class="ghost add" onclick={() => (adding = true)}>+ Novo projeto</button>
  {/if}

  <div class="status" class:online={store.connected}>
    <span class="dot"></span>
    {store.connected ? 'ao vivo' : 'offline'}
  </div>
</aside>

<style>
  .sidebar {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 16px 12px;
    border-right: 1px solid var(--border);
    background: var(--panel);
    overflow-y: auto;
  }

  .brand-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .brand {
    font-size: 18px;
    font-weight: 700;
    letter-spacing: 0.5px;
    padding: 0 4px;
  }

  .gear {
    padding: 4px 8px;
    font-size: 15px;
    line-height: 1;
  }

  nav {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .item {
    text-align: left;
    background: transparent;
    border-color: transparent;
    padding: 8px 10px;
    border-radius: 8px;
  }

  .item.active {
    background: var(--panel-2);
    border-color: var(--border);
  }

  .project-row {
    display: flex;
    align-items: center;
    gap: 2px;
    border: 1px solid transparent;
    border-radius: 8px;
  }

  .project-row.active {
    background: var(--panel-2);
    border-color: var(--border);
  }

  .project-row .item {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* Pequeno quadrado de cor que abre o seletor nativo ao clicar. */
  .swatch {
    flex: 0 0 auto;
    width: 16px;
    height: 16px;
    min-width: 16px;
    padding: 0;
    margin-left: 6px;
    border: 1px solid var(--border);
    border-radius: 5px;
    background: transparent;
    cursor: pointer;
    -webkit-appearance: none;
    appearance: none;
    overflow: hidden;
  }

  .swatch::-webkit-color-swatch-wrapper {
    padding: 0;
  }

  .swatch::-webkit-color-swatch {
    border: none;
    border-radius: 3px;
  }

  .swatch::-moz-color-swatch {
    border: none;
    border-radius: 3px;
  }

  .sep {
    height: 1px;
    margin: 4px 2px;
    background: var(--border);
  }

  .add {
    text-align: left;
  }

  .empty {
    color: var(--muted);
    padding: 4px 10px;
  }

  .row {
    display: flex;
    gap: 6px;
    margin-top: 6px;
  }

  .status {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: auto;
    padding: 6px 10px 0;
    color: var(--muted);
    font-size: 12px;
  }

  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--muted);
  }

  .status.online .dot {
    background: var(--ok);
  }
</style>
