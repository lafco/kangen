<script lang="ts">
  import { store } from '../store.svelte.js';
  import { autofocus } from '../actions';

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
  <div class="brand">kanb</div>

  <nav>
    {#each store.projects as project (project.id)}
      <button
        class="item"
        class:active={project.id === store.selectedProjectId}
        onclick={() => store.selectProject(project.id)}
      >
        {project.name}
      </button>
    {:else}
      <p class="empty">Nenhum projeto</p>
    {/each}
  </nav>

  {#if adding}
    <form onsubmit={submit}>
      <input bind:value={name} placeholder="Nome do projeto" use:autofocus />
      <div class="row">
        <button type="submit" class="primary">Criar</button>
        <button type="button" class="ghost" onclick={cancel}>Cancelar</button>
      </div>
    </form>
  {:else}
    <button class="ghost add" onclick={() => (adding = true)}>+ Novo projeto</button>
  {/if}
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

  .brand {
    font-size: 18px;
    font-weight: 700;
    letter-spacing: 0.5px;
    padding: 0 4px;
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
</style>
