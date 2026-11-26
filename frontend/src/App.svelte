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
  import Plantas from './lib/components/Plantas.svelte';
  import Mesa from '@kangen/rpg/components/Mesa.svelte';
  import TaskModal from './lib/components/TaskModal.svelte';
  import MonsterModal from '@kangen/rpg/components/MonsterModal.svelte';
  import SpellModal from '@kangen/rpg/components/SpellModal.svelte';
  import ClassModal from '@kangen/rpg/components/ClassModal.svelte';
  import SpeciesModal from '@kangen/rpg/components/SpeciesModal.svelte';
  import BackgroundModal from '@kangen/rpg/components/BackgroundModal.svelte';
  import FeatModal from '@kangen/rpg/components/FeatModal.svelte';
  import ItemModal from '@kangen/rpg/components/ItemModal.svelte';
  import NpcSheet from '@kangen/rpg/components/NpcSheet.svelte';
  import CombatPanel from '@kangen/rpg/components/CombatPanel.svelte';
  import CategoryManager from './lib/components/CategoryManager.svelte';
  import Settings from './lib/components/Settings.svelte';
  import Shortcuts from './lib/components/Shortcuts.svelte';
  import UndoToast from './lib/components/UndoToast.svelte';

  /**
   * No app desktop (Tauri) a janela não tem decoração nativa, então mostramos
   * uma faixa fina no topo que serve para arrastar a janela. O shell Tauri
   * carrega o SPA com `?desktop=1` para sinalizar esse modo.
   */
  let desktop = $state(new URLSearchParams(window.location.search).has('desktop'));

  /** O calendário ocupa a altura disponível (sem barra de rolagem no tamanho padrão). */
  const calendarView = $derived(
    store.showGlobalCalendar ||
      (!!store.selectedProject &&
        !store.showJournal &&
        !store.showCanvas &&
        !store.showPlantas &&
        store.view === 'calendar'),
  );

  /**
   * A campanha do perfil dnd não tem calendário: o projeto abre sempre no
   * board, que é o acervo da campanha (Agenda não existe nesse perfil).
   */
  const projectBoard = $derived(store.profile === 'dnd' || store.view === 'board');

  /**
   * No board a página não rola: a área das seções ocupa o espaço restante e
   * cada seção rola os próprios cards internamente.
   */
  const boardView = $derived(
    !!store.selectedProject &&
      !store.showGlobalCalendar &&
      !store.showJournal &&
      !store.showCanvas &&
      !store.showPlantas &&
      projectBoard,
  );

  /** O módulo Plantas também ocupa a altura toda (lista + timeline internas). */
  const plantasView = $derived(store.showPlantas);

  /** A Mesa usa a altura toda (grade de fichas com rolagem própria). */
  const mesaView = $derived(store.showMesa);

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
      categoryStyle: store.categoryStyle,
      categoryRadius: store.categoryRadius,
      fontSize: store.fontSize,
      fontWeight: store.fontWeight,
      sectionWidth: store.sectionWidth,
      sectionColumnGap: store.sectionColumnGap,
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
    void store.profile;
    void store.meAvatar;
    void store.herAvatar;
    void store.fontFamily;
    void store.fontSize;
    void store.fontWeight;
    void store.showProjectOnAgenda;
    void store.boardCardSize;
    void store.agendaCardSize;
    void store.badgeStyle;
    void store.badgeRadius;
    void store.categoryStyle;
    void store.categoryRadius;
    void store.badgeIcon;
    void store.sectionWidth;
    void store.sectionColumnGap;
    void store.sectionSurface;
    void store.sidebarWidth;
    void store.sidebarSurface;
    void store.calendarDensity;
    void store.calendarShowWeekends;
    void store.calendarHideCompletedByDefault;
    void store.calendarViewMode;
    void store.viewSwitchStyle;
    void store.theme;
    void store.accentColor;
    void store.combatLayout;
    store.savePreferences();
  });
</script>

<div class="app" class:desktop>
  {#if desktop}
    <div class="dragbar" data-tauri-drag-region title="Arraste para mover a janela">
      <span class="grip" data-tauri-drag-region></span>
    </div>
  {/if}
  <Sidebar />
  <main
    class="main"
    class:canvas={store.showCanvas}
    class:calendar-view={calendarView}
    class:board-view={boardView}
    class:plantas-view={plantasView}
    class:mesa-view={mesaView}
  >
    {#if store.error}
      <div class="banner">
        <span>{store.error}</span>
        <button class="ghost" onclick={() => (store.error = null)}>fechar</button>
      </div>
    {/if}

    {#if store.loading}
      <div class="placeholder">Carregando…</div>
    {:else if store.showGlobalCalendar}
      <Calendar tasks={store.visibleCalendarTasks} global />
    {:else if store.showJournal}
      <Journal />
    {:else if store.showCanvas}
      <Canvas />
    {:else if store.showPlantas}
      <Plantas />
    {:else if store.showMesa}
      <Mesa />
    {:else if store.selectedProject}
      {#if projectBoard}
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
<MonsterModal />
<SpellModal />
<ClassModal />
<SpeciesModal />
<BackgroundModal />
<FeatModal />
<ItemModal />
<!-- Ficha de NPC aberta dentro da lista da Mesa é renderizada por ela; aqui
     fica só a modal, usada pelos outros pontos de acesso. -->
{#if !(store.npcSheetInline && store.showMesa)}
  <NpcSheet />
{/if}
<CombatPanel />
<CategoryManager />
<Settings />
<Shortcuts />
<UndoToast />

<style>
  .app {
    display: grid;
    grid-template-columns: var(--sidebar-width, 240px) 1fr;
    height: 100%;
  }

  /* Reserva a faixa de arraste acima do conteúdo no app desktop. */
  .app.desktop {
    grid-template-rows: 14px 1fr;
  }

  .dragbar {
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--panel);
    border-bottom: 1px solid var(--border);
    cursor: default;
    user-select: none;
  }

  .dragbar .grip {
    width: 40px;
    height: 3px;
    border-radius: 999px;
    background: var(--muted);
    opacity: 0.35;
    transition: opacity 0.15s;
  }

  .dragbar:hover .grip {
    opacity: 0.7;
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

  /* O calendário preenche a altura da janela; as células se ajustam ao espaço
     em vez de forçar uma barra de rolagem no tamanho padrão da janela. */
  .main.calendar-view {
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  /* No board a página fica fixa; o scroll acontece só dentro das seções. */
  .main.board-view {
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  /* O módulo Plantas ocupa a altura toda; a timeline rola internamente. */
  .main.plantas-view {
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  /* A Mesa ocupa a altura toda; a grade de fichas rola internamente. */
  .main.mesa-view {
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  .main.mesa-view :global(.mesa) {
    flex: 1;
    overflow-y: auto;
  }

  .banner {
    flex: none;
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


</style>
