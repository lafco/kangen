<script lang="ts">
  import { store } from '../store.svelte.js';
  import Icon from './Icon.svelte';

  const project = $derived(
    store.projects.find((p) => p.id === store.categoryManagerProjectId) ?? null,
  );
  const categories = $derived(project ? store.categoriesForProject(project.id) : []);

  let newName = $state('');
  let newColor = $state('#4f8cff');

  function close() {
    store.categoryManagerProjectId = null;
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!project) return;
    const value = newName.trim();
    if (!value) return;
    const created = await store.createCategory(project.id, value, newColor);
    if (created) newName = '';
  }

  function rename(categoryId: string, event: Event) {
    const value = (event.currentTarget as HTMLInputElement).value.trim();
    if (!value) return;
    void store.updateCategory(categoryId, { name: value });
  }

  function recolor(categoryId: string, event: Event) {
    const value = (event.currentTarget as HTMLInputElement).value;
    void store.updateCategory(categoryId, { color: value });
  }

  function remove(category: { id: string; name: string }) {
    if (confirm(`Remover a categoria "${category.name}" dos cards deste projeto?`)) {
      void store.deleteCategory(category.id);
    }
  }

  $effect(() => {
    if (!store.categoryManagerProjectId) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  });
</script>

{#if project}
  <div class="overlay">
    <button class="backdrop" aria-label="Fechar" onclick={close}></button>
    <div
      class="modal"
      role="dialog"
      aria-modal="true"
      aria-label="Categorias de {project.name}"
    >
      <header>
        <div>
          <h2>Categorias</h2>
          <p class="subtitle">{project.name}</p>
        </div>
        <button class="ghost" onclick={close}>×</button>
      </header>

      <p class="hint">
        Categorias são exclusivas deste projeto. Aplique-as nos cards pelo botão direito.
      </p>

      <ul class="list">
        {#each categories as category (category.id)}
          <li>
            <input
              type="color"
              class="swatch"
              value={category.color}
              title="Cor da categoria"
              aria-label="Cor da categoria {category.name}"
              onchange={(event) => recolor(category.id, event)}
            />
            <input
              class="name"
              value={category.name}
              onchange={(event) => rename(category.id, event)}
              aria-label="Nome da categoria"
            />
            <button
              class="ghost danger remove"
              title="Remover categoria"
              aria-label="Remover categoria {category.name}"
              onclick={() => remove(category)}
            >
              <Icon name="trash" size="0.95em" />
            </button>
          </li>
        {:else}
          <li class="empty">Nenhuma categoria ainda.</li>
        {/each}
      </ul>

      <form class="add" onsubmit={submit}>
        <input
          type="color"
          class="swatch"
          bind:value={newColor}
          title="Cor da nova categoria"
          aria-label="Cor da nova categoria"
        />
        <input
          class="name"
          bind:value={newName}
          placeholder="Nova categoria"
          aria-label="Nome da nova categoria"
        />
        <button type="submit" class="primary">Adicionar</button>
      </form>
    </div>
  </div>
{/if}

<style>
  .overlay {
    position: fixed;
    inset: 0;
    z-index: 1200;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
  }

  .backdrop {
    position: absolute;
    inset: 0;
    padding: 0;
    border: none;
    border-radius: 0;
    background: rgba(0, 0, 0, 0.55);
    cursor: default;
  }

  .backdrop:hover {
    border: none;
  }

  .modal {
    position: relative;
    z-index: 1;
    width: min(440px, 100%);
    max-height: min(560px, 90vh);
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 16px;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--panel);
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.6);
    overflow: hidden;
  }

  header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }

  h2 {
    margin: 0;
    font-size: 18px;
  }

  .subtitle {
    margin: 2px 0 0;
    color: var(--muted);
    font-size: 12px;
  }

  .hint {
    margin: 0;
    color: var(--muted);
    font-size: 12px;
  }

  .list {
    list-style: none;
    margin: 0;
    padding: 0;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .list li {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .empty {
    padding: 8px 2px;
    color: var(--muted);
    font-size: 13px;
  }

  .swatch {
    flex: 0 0 auto;
    width: 26px;
    height: 26px;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: 7px;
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
    border-radius: 5px;
  }

  .swatch::-moz-color-swatch {
    border: none;
    border-radius: 5px;
  }

  .name {
    flex: 1;
    min-width: 0;
  }

  .remove {
    flex: 0 0 auto;
    padding: 5px 7px;
    line-height: 1;
  }

  .add {
    display: flex;
    align-items: center;
    gap: 8px;
    padding-top: 4px;
    border-top: 1px solid var(--border);
  }

  .add button {
    flex: 0 0 auto;
  }
</style>
