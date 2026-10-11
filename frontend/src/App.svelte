<script lang="ts">
  import { onMount } from 'svelte';
  import { store } from './lib/store.svelte.js';
  import Sidebar from './lib/components/Sidebar.svelte';
  import Board from './lib/components/Board.svelte';
  import Calendar from './lib/components/Calendar.svelte';
  import TaskModal from './lib/components/TaskModal.svelte';
  import Shortcuts from './lib/components/Shortcuts.svelte';

  onMount(() => {
    store.initialize();
  });
</script>

<div class="app">
  <Sidebar />
  <main class="main">
    {#if store.error}
      <div class="banner">
        <span>{store.error}</span>
        <button class="ghost" onclick={() => (store.error = null)}>fechar</button>
      </div>
    {/if}

    {#if store.loading}
      <div class="placeholder">Carregando…</div>
    {:else if store.showGlobalCalendar}
      <Calendar tasks={store.calendarTasks} global />
    {:else if store.selectedProject}
      <div class="view-switch">
        <button
          class="ghost"
          class:active={store.view === 'board'}
          onclick={() => store.setView('board')}
        >
          Board
        </button>
        <button
          class="ghost"
          class:active={store.view === 'calendar'}
          onclick={() => store.setView('calendar')}
        >
          Calendário
        </button>
      </div>
      {#if store.view === 'board'}
        <Board />
      {:else}
        <Calendar tasks={store.tasks} />
      {/if}
    {:else}
      <div class="placeholder">Crie um projeto para começar</div>
    {/if}
  </main>
</div>

<TaskModal />
<Shortcuts />

<style>
  .app {
    display: grid;
    grid-template-columns: 240px 1fr;
    height: 100%;
  }

  .main {
    min-width: 0;
    overflow: auto;
    padding: 16px 20px;
  }

  .banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 12px;
    padding: 8px 12px;
    border: 1px solid var(--danger);
    border-radius: 8px;
    background: #3a1d1d;
    color: #ffd7d7;
  }

  .placeholder {
    padding: 48px;
    color: var(--muted);
    text-align: center;
  }

  .view-switch {
    display: inline-flex;
    gap: 4px;
    margin-bottom: 12px;
    padding: 2px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--panel);
  }

  .view-switch button {
    border-color: transparent;
    border-radius: 999px;
    padding: 4px 14px;
  }

  .view-switch button.active {
    background: var(--accent-soft);
    border-color: var(--accent);
    color: var(--text);
  }
</style>
