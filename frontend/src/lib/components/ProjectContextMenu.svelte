<script lang="ts">
  import { store } from '../store.svelte.js';
  import Icon from './Icon.svelte';
  import type { Project, ProjectProfile } from '../types';

  let {
    project,
    x,
    y,
    onclose,
  }: { project: Project; x: number; y: number; onclose: () => void } = $props();

  /** Dimensões aproximadas do menu, para mantê-lo dentro da viewport. */
  const MENU_WIDTH = 190;
  const MENU_HEIGHT = 330;

  const left = $derived(Math.max(8, Math.min(x, window.innerWidth - MENU_WIDTH - 8)));
  const top = $derived(Math.max(8, Math.min(y, window.innerHeight - MENU_HEIGHT - 8)));

  /** Confirmação de remoção exibida no próprio menu (sem `confirm()` nativo). */
  let confirmingRemove = $state(false);

  /** Move o projeto para outro perfil (ou o compartilha entre os dois). */
  async function assignProfile(profile: ProjectProfile) {
    await store.updateProject(project.id, { profile });
    onclose();
  }

  function removeProject() {
    confirmingRemove = true;
  }

  /** Abre o gerenciador de categorias do projeto. */
  function openCategories() {
    store.categoryManagerProjectId = project.id;
    onclose();
  }

  async function confirmRemove() {
    const id = project.id;
    onclose();
    await store.deleteProject(id);
  }

  // Fecha o menu ao apertar Esc, rolar a página ou redimensionar a janela.
  $effect(() => {
    const close = () => onclose();
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', onEscape);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('keydown', onEscape);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  });
</script>

<button
  class="menu-backdrop"
  aria-label="Fechar menu"
  onclick={onclose}
  oncontextmenu={(event) => {
    event.preventDefault();
    onclose();
  }}
></button>
<div
  class="context-menu"
  style="left: {left}px; top: {top}px"
  role="menu"
  aria-label="Ações do projeto"
>
  {#if confirmingRemove}
    <div class="remove-confirm">
      <p>Remover <strong>{project.name}</strong> e tudo dentro dele?</p>
      <div class="confirm-actions">
        <button class="danger" onclick={() => void confirmRemove()}>Remover</button>
        <button onclick={() => (confirmingRemove = false)}>Cancelar</button>
      </div>
    </div>
  {:else}
    <div class="menu-label">Perfil do projeto</div>
    <button
      role="menuitemradio"
      aria-checked={project.profile === 'me'}
      class:chosen={project.profile === 'me'}
      onclick={() => void assignProfile('me')}
    >
      <span>Lindo</span>
      {#if project.profile === 'me'}<span class="check">✓</span>{/if}
    </button>
    <button
      role="menuitemradio"
      aria-checked={project.profile === 'her'}
      class:chosen={project.profile === 'her'}
      onclick={() => void assignProfile('her')}
    >
      <span>Linda</span>
      {#if project.profile === 'her'}<span class="check">✓</span>{/if}
    </button>
    <button
      role="menuitemradio"
      aria-checked={project.profile === 'shared'}
      class:chosen={project.profile === 'shared'}
      onclick={() => void assignProfile('shared')}
    >
      <span>Compartilhado</span>
      {#if project.profile === 'shared'}<span class="check">✓</span>{/if}
    </button>

    {#if project.profile === 'dnd'}
      <button
        role="menuitemcheckbox"
        aria-checked={store.sectionsEditable}
        class:chosen={store.sectionsEditable}
        onclick={() => {
          store.toggleSectionsEditing(project.id);
          onclose();
        }}
      >
        <Icon name="pencil" size="1em" /> Editar colunas
        {#if store.sectionsEditable}<span class="check">✓</span>{/if}
      </button>
      <button
        role="menuitemcheckbox"
        aria-checked={project.show_catalogs}
        class:chosen={project.show_catalogs}
        title="Mostra o catálogo do livro nas colunas Background, Species, Classes e Feats"
        onclick={() => {
          void store.updateProject(project.id, { show_catalogs: !project.show_catalogs });
          onclose();
        }}
      >
        <Icon name="book" size="1em" /> Catálogos do livro
        {#if project.show_catalogs}<span class="check">✓</span>{/if}
      </button>
    {/if}

    <div class="menu-sep"></div>

    <button role="menuitem" onclick={openCategories}>
      <Icon name="tag" size="1em" /> Categorias…
    </button>

    <div class="menu-sep"></div>

    <button role="menuitem" class="danger" onclick={removeProject}>
      <Icon name="trash" size="1em" /> Remover projeto
    </button>
  {/if}
</div>

<style>
  .menu-backdrop {
    position: fixed;
    inset: 0;
    z-index: 1090;
    padding: 0;
    border: none;
    border-radius: 0;
    background: transparent;
    cursor: default;
  }

  .menu-backdrop:hover {
    border: none;
  }

  .context-menu {
    position: fixed;
    z-index: 1100;
    min-width: 190px;
    display: flex;
    flex-direction: column;
    padding: 4px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--panel);
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.5);
  }

  .context-menu button {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 7px 9px;
    background: transparent;
    border: none;
    border-radius: 7px;
    text-align: left;
  }

  .context-menu button:hover,
  .context-menu button:focus {
    background: var(--panel-2);
    border: none;
  }

  .context-menu button.chosen {
    color: var(--text);
  }

  .context-menu .check {
    margin-left: auto;
    color: var(--accent);
  }

  .context-menu .menu-label {
    padding: 6px 9px 4px;
    color: var(--muted);
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .context-menu .menu-sep {
    height: 1px;
    margin: 4px 2px;
    background: var(--border);
  }

  .remove-confirm {
    padding: 8px 9px;
  }

  .remove-confirm p {
    margin: 0 0 10px;
    color: var(--text);
    font-size: 13px;
    line-height: 1.35;
  }

  .confirm-actions {
    display: flex;
    gap: 6px;
  }

  .confirm-actions button {
    justify-content: center;
    flex: 1;
    border: 1px solid var(--border);
  }

  .confirm-actions button.danger {
    background: var(--danger-bg);
    border-color: transparent;
  }

  .context-menu button.danger {
    color: var(--danger);
  }
</style>
