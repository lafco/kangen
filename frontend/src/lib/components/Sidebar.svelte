<script lang="ts">
  import { store } from '../store.svelte.js';
  import { autofocus, composerKeys } from '../actions';
  import Icon from './Icon.svelte';
  import ProfileAvatar from './ProfileAvatar.svelte';
  import ProjectContextMenu from './ProjectContextMenu.svelte';
  import { HER_AVATARS, ME_AVATARS } from '../profileAvatars';
  import type { Project } from '../types';

  let adding = $state(false);
  let name = $state('');
  /** Projeto e posição do menu de contexto (botão direito na lista). */
  let projectMenu = $state<{ project: Project; x: number; y: number } | null>(null);

  let addingCanvas = $state(false);
  let canvasName = $state('');

  /**
   * Projetos comuns visíveis no perfil ativo (Notas, Plantas e o acervo interno
   * da Mesa têm abas próprias).
   */
  const projects = $derived(
    store.visibleProjects.filter(
      (p) => !p.is_journal && !p.is_mesa && p.id !== store.plantasProject?.id,
    ),
  );

  const meAvatarLabel = $derived(
    ME_AVATARS.find((option) => option.id === store.meAvatar)?.label ?? 'Meu perfil',
  );
  const herAvatarLabel = $derived(
    HER_AVATARS.find((option) => option.id === store.herAvatar)?.label ?? 'Perfil dela',
  );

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

  function openProjectMenu(event: MouseEvent, project: Project) {
    event.preventDefault();
    event.stopPropagation();
    projectMenu = { project, x: event.clientX, y: event.clientY };
  }

  async function submitCanvas(event: SubmitEvent) {
    event.preventDefault();
    const value = canvasName.trim();
    if (!value) return;
    await store.createCanvas(value);
    canvasName = '';
    addingCanvas = false;
  }

  function cancelCanvas() {
    addingCanvas = false;
    canvasName = '';
  }

  function removeCanvas(canvas: { id: string; name: string }) {
    // Sem confirmação: a remoção entra na janela de desfazer (UndoToast).
    void store.deleteCanvas(canvas.id);
  }
</script>

<aside class="sidebar">
  <div class="scroll">
    <nav>
      {#if store.personalModules}
        <button
          class="item agenda"
          class:active={store.showGlobalCalendar}
          onclick={() => store.openGlobalCalendar()}
        >
          <Icon name="calendar" size="1.05em" />
          <span>Agenda</span>
        </button>

        {#if store.plantasProject}
          <button
            class="item agenda"
            class:active={store.showPlantas}
            onclick={() => void store.openPlantas()}
          >
            <Icon name="plant" size="1.05em" />
            <span>Plantas</span>
          </button>
        {/if}
      {/if}

      <!-- Notas valem em todos os perfis; no RPG são só gerais (sem dia) e
           ficam ao lado da Mesa na sidebar. No modo hrpg a sidebar é só a
           Mesa e as campanhas. -->
      {#if !store.hrpg}
        <button
          class="item agenda"
          class:active={store.showJournal}
          onclick={() => void store.openNotes()}
        >
          <Icon name="notes" size="1.05em" />
          <span>Notas</span>
        </button>
      {/if}

      {#if store.profile === 'dnd'}
        <button
          class="item agenda"
          class:active={store.showMesa}
          onclick={() => void store.openMesa()}
        >
          <Icon name="shield" size="1.05em" />
          <span>Mesa</span>
        </button>
      {/if}

      {#if !store.hrpg}
        <button
          class="item agenda"
          class:active={store.showCanvas}
          onclick={() => void store.openCanvas()}
        >
          <Icon name="map" size="1.05em" />
          <span>Canvas</span>
        </button>
      {/if}

      <div class="sep"></div>

      {#each projects as project (project.id)}
        <div
          class="project-row"
          class:active={!store.showGlobalCalendar &&
            !store.showJournal &&
            project.id === store.selectedProjectId}
          role="group"
          aria-label={project.name}
          oncontextmenu={(event) => openProjectMenu(event, project)}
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
              store.showJournal = false;
              store.showCanvas = false;
              store.showMesa = false;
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
          placeholder={store.hrpg ? 'Nome da campanha' : 'Nome do projeto'}
          use:autofocus
          use:composerKeys={cancel}
        />
        <div class="row">
          <button type="submit" class="primary">Criar</button>
          <button type="button" class="ghost" onclick={cancel}>Cancelar</button>
        </div>
      </form>
    {:else}
      <button class="ghost add" onclick={() => (adding = true)}>
        {store.hrpg ? '+ Nova campanha' : '+ Novo projeto'}
      </button>
    {/if}

    <div class="sep"></div>

    {#if !store.hrpg}
    <div class="head">Canvas</div>
    {#each store.visibleCanvases as canvas (canvas.id)}
      <div
        class="project-row"
        class:active={store.showCanvas && canvas.id === store.selectedCanvasId}
      >
        <button class="item" onclick={() => void store.openCanvas(canvas.id)}>{canvas.name}</button>
        <button
          class="ghost mini"
          title="Remover canvas"
          aria-label="Remover canvas {canvas.name}"
          onclick={() => removeCanvas(canvas)}
        >
          <Icon name="trash" size="0.9em" />
        </button>
      </div>
    {:else}
      <p class="empty">Nenhum mapa</p>
    {/each}

    {#if addingCanvas}
      <form onsubmit={submitCanvas}>
        <input
          bind:value={canvasName}
          placeholder="Nome do canvas"
          use:autofocus
          use:composerKeys={cancelCanvas}
        />
        <div class="row">
          <button type="submit" class="primary">Criar</button>
          <button type="button" class="ghost" onclick={cancelCanvas}>Cancelar</button>
        </div>
      </form>
    {:else}
      <button class="ghost add" onclick={() => (addingCanvas = true)}>+ Novo canvas</button>
    {/if}
    {/if}
  </div>

  <div class="footer">
    {#if !store.hrpg}
      <div class="profiles" role="group" aria-label="Perfil ativo">
      <button
        class:active={store.profile === 'me'}
        class:mesa-active={store.profile === 'dnd'}
        title="Lindo — {meAvatarLabel} · botão direito abre a Mesa"
        aria-label="Ver projetos do perfil Lindo (botão direito abre a Mesa)"
        aria-pressed={store.profile === 'me'}
        onclick={() => void store.setProfile('me')}
        oncontextmenu={(event) => {
          event.preventDefault();
          void store.enterMesa();
        }}
      >
        <ProfileAvatar icon={store.meAvatar} size="1.65em" />
        {#if store.profile === 'dnd'}
          <span class="mesa-badge" aria-hidden="true">
            <Icon name="shield" size="0.7em" />
          </span>
        {/if}
      </button>
      <button
        class:active={store.profile === 'her'}
        title="Linda — {herAvatarLabel}"
        aria-label="Ver projetos do perfil Linda (avatar {herAvatarLabel})"
        aria-pressed={store.profile === 'her'}
        onclick={() => void store.setProfile('her')}
      >
        <ProfileAvatar icon={store.herAvatar} size="1.65em" />
      </button>
      </div>
    {/if}
    <div class="footer-actions">
      <button
        class="ghost icon-btn"
        title="Atalhos de teclado (?)"
        aria-label="Atalhos de teclado"
        onclick={() => (store.helpOpen = true)}
      >
        <Icon name="keyboard" size="1em" />
      </button>
      <button
        class="ghost icon-btn"
        title="Configurações"
        aria-label="Configurações"
        onclick={() => (store.settingsOpen = true)}
      >
        <Icon name="gear" size="1em" />
      </button>
    </div>
  </div>
</aside>

{#if projectMenu}
  <ProjectContextMenu
    project={projectMenu.project}
    x={projectMenu.x}
    y={projectMenu.y}
    onclose={() => (projectMenu = null)}
  />
{/if}

<style>
  .sidebar {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-height: 0;
    padding: var(--sidebar-pad, 16px 12px);
    border-right: 1px solid var(--sidebar-border, var(--border));
    background: var(--sidebar-surface, var(--panel));
    overflow: hidden;
  }

  /* Conteúdo rolável; o rodapé abaixo fica sempre visível dentro da sidebar. */
  .scroll {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    gap: 12px;
    overflow-y: auto;
  }

  .footer {
    display: flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding-top: 6px;
  }

  .footer-actions {
    display: flex;
    gap: 4px;
  }

  .icon-btn {
    display: inline-flex;
    align-items: center;
    padding: 5px 7px;
    font-size: 16px;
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

  .item.agenda {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .item.agenda:hover {
    background: var(--panel-2);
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

  .project-row:hover {
    background: var(--panel-2);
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

  .head {
    padding: 2px 10px 4px;
    color: var(--muted);
    font-size: 12px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .mini {
    flex: 0 0 auto;
    padding: 4px 6px;
    margin-right: 4px;
    line-height: 1;
    opacity: 0;
  }

  .project-row:hover .mini,
  .project-row.active .mini {
    opacity: 1;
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

  /* Alternador de perfil. */
  .profiles {
    display: flex;
    flex: 0 0 auto;
    gap: 4px;
    padding: 2px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--panel-2);
  }

  .profiles button {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    padding: 2px;
    border: 2px solid transparent;
    border-radius: 50%;
    background: transparent;
  }

  .profiles button:hover {
    background: var(--panel);
    border-color: var(--border);
  }

  .profiles button.active {
    background: var(--panel);
    border-color: var(--accent);
    box-shadow: 0 0 0 2px var(--accent-soft);
  }

  /* Mesa ativa: o perfil do Lindo hospeda o módulo, então marca o avatar. */
  .profiles button {
    position: relative;
  }

  .profiles button.mesa-active {
    border-color: color-mix(in srgb, var(--accent) 55%, transparent);
  }

  .mesa-badge {
    position: absolute;
    right: -2px;
    bottom: -2px;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--accent);
    color: #fff;
  }

</style>
