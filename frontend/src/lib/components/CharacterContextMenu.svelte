<script lang="ts">
  import { store } from '../store.svelte.js';
  import Icon from './Icon.svelte';
  import type { Character } from '../types';

  let {
    character,
    x,
    y,
    onclose,
  }: { character: Character; x: number; y: number; onclose: () => void } = $props();

  /** Dimensões aproximadas do menu, para mantê-lo dentro da viewport. */
  const MENU_WIDTH = 190;
  const MENU_HEIGHT = 130;

  const left = $derived(Math.max(8, Math.min(x, window.innerWidth - MENU_WIDTH - 8)));
  const top = $derived(Math.max(8, Math.min(y, window.innerHeight - MENU_HEIGHT - 8)));

  /** Confirmação de remoção exibida no próprio menu (sem `confirm()` nativo). */
  let confirmingRemove = $state(false);

  /** Abre a ficha no modal, onde o resto dos campos é editado. */
  function edit() {
    onclose();
    void store.openCharacter(character.id);
  }

  async function confirmRemove() {
    const id = character.id;
    onclose();
    await store.deleteCharacter(id);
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
  aria-label="Ações da ficha"
>
  {#if confirmingRemove}
    <div class="remove-confirm">
      <p>Excluir <strong>{character.name}</strong> e a ficha inteira?</p>
      <div class="confirm-actions">
        <button class="danger" onclick={() => void confirmRemove()}>Excluir</button>
        <button onclick={() => (confirmingRemove = false)}>Cancelar</button>
      </div>
    </div>
  {:else}
    <button role="menuitem" onclick={edit}>
      <Icon name="pencil" size="1em" /> Editar
    </button>
    <div class="menu-sep"></div>
    <button role="menuitem" class="danger" onclick={() => (confirmingRemove = true)}>
      <Icon name="trash" size="1em" /> Excluir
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

  .context-menu button.danger {
    color: var(--danger);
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
</style>
