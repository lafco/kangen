<script lang="ts">
  import { onMount } from 'svelte';
  import { store } from './lib/store.svelte.js';
  import { fontStack } from './lib/fonts';
  import { applyPreferences } from './lib/preferences';
  import Sidebar from './lib/components/Sidebar.svelte';
  import Board from './lib/components/Board.svelte';
  import Calendar from './lib/components/Calendar.svelte';
  import Journal from './lib/components/Journal.svelte';
  import Canvas from './lib/components/Canvas.svelte';
  import TaskModal from './lib/components/TaskModal.svelte';
  import Settings from './lib/components/Settings.svelte';
  import Shortcuts from './lib/components/Shortcuts.svelte';
  import UndoToast from './lib/components/UndoToast.svelte';

  onMount(() => {
    store.initialize();
  });

  // Aplica as preferências de exibição (fonte, tamanhos, balões) globalmente.
  $effect(() => {
    const root = document.documentElement;
    root.style.setProperty('--font-app', fontStack(store.fontFamily));
    applyPreferences(root, {
      boardCardSize: store.boardCardSize,
      agendaCardSize: store.agendaCardSize,
      badgeStyle: store.badgeStyle,
      badgeRadius: store.badgeRadius,
      fontSize: store.fontSize,
      fontWeight: store.fontWeight,
      sectionWidth: store.sectionWidth,
      sectionSurface: store.sectionSurface,
      sidebarWidth: store.sidebarWidth,
      sidebarSurface: store.sidebarSurface,
      calendarDensity: store.calendarDensity,
      calendarShowWeekends: store.calendarShowWeekends,
      theme: store.theme,
      accentColor: store.accentColor,
    });
  });

  // Persiste as preferências no localStorage sempre que alguma mudar.
  $effect(() => {
    void store.fontFamily;
    void store.fontSize;
    void store.fontWeight;
    void store.showProjectOnAgenda;
    void store.boardCardSize;
    void store.agendaCardSize;
    void store.badgeStyle;
    void store.badgeRadius;
    void store.badgeIcon;
    void store.sectionWidth;
    void store.sectionSurface;
    void store.sidebarWidth;
    void store.sidebarSurface;
    void store.calendarDensity;
    void store.calendarShowWeekends;
    void store.theme;
    void store.accentColor;
    store.savePreferences();
  });
</script>

<div class="app">
  <Sidebar />
  <main class="main" class:canvas={store.showCanvas}>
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
    {:else if store.showJournal}
      <Journal />
    {:else if store.showCanvas}
      <Canvas />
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
<Settings />
<Shortcuts />
<UndoToast />

<style>
  .app {
    display: grid;
    grid-template-columns: var(--sidebar-width, 240px) 1fr;
    height: 100%;
  }

  .main {
    min-width: 0;
    overflow: auto;
    padding: 16px 20px;
  }

  .main.canvas {
    overflow: hidden;
    padding: 0;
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
    background: var(--danger-bg);
    color: var(--danger-text);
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
