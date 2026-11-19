<script lang="ts">
  import { store } from '../store.svelte.js';
  import { autofocus, composerKeys } from '../actions';
  import TaskCard from './TaskCard.svelte';
  import type { Section } from '../types';

  let { section = null, done = false }: { section?: Section | null; done?: boolean } = $props();

  let adding = $state(false);
  let title = $state('');
  let dragOver = $state(false);

  const sectionId = $derived(section?.id ?? null);
  const tasks = $derived(done ? store.tasksInDone() : store.tasksInSection(sectionId));
  const label = $derived(done ? 'Done' : (section?.name ?? 'Inbox'));

  function onDragOver(event: DragEvent) {
    event.preventDefault();
    dragOver = true;
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    dragOver = false;
    const taskId = event.dataTransfer?.getData('text/plain');
    if (taskId) {
      // Soltar no fundo da coluna Done conclui o card; nas demais, vai para o fim.
      if (done) store.moveTaskToDone(taskId, null);
      else store.moveTaskBefore(taskId, sectionId, null);
    }
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const value = title.trim();
    if (!value) return;
    await store.createTask({ title: value, section_id: sectionId });
    title = '';
    // Mantém aberto para adicionar várias em sequência.
  }

  function rename(event: Event) {
    if (!section) return;
    const value = (event.currentTarget as HTMLInputElement).value.trim();
    if (value && value !== section.name) {
      store.renameSection(section.id, value);
    }
  }

  function remove() {
    if (section && confirm(`Remover a seção "${section.name}"? As tarefas vão para o Inbox.`)) {
      store.deleteSection(section.id);
    }
  }

  function cancel() {
    adding = false;
    title = '';
  }

  // Atalho `n`: abre o composer de nova tarefa. Pessoal usa o Inbox; no
  // acervo da campanha (sem Inbox) usa a seção pedida — a primeira.
  $effect(() => {
    if (done || !store.pendingNewTask) return;
    const target = store.pendingNewSectionId;
    const isTarget = sectionId === null ? target === null : sectionId === target;
    if (!isTarget) return;
    store.pendingNewTask = false;
    store.pendingNewSectionId = null;
    adding = true;
  });
</script>

<section
  class="column"
  class:dragover={dragOver}
  aria-label={label}
  ondragover={onDragOver}
  ondragleave={() => (dragOver = false)}
  ondrop={onDrop}
>
  <header class="column-header">
    <span class="count">{tasks.length}</span>
    {#if done}
      <span class="name static">Done</span>
    {:else if section && store.sectionsEditable}
      <input
        class="name"
        value={section.name}
        onchange={rename}
        aria-label="Nome da seção"
      />
      <button class="ghost danger" title="Remover seção" onclick={remove}>×</button>
    {:else if section}
      <span class="name static">{section.name}</span>
    {:else}
      <span class="name static">Inbox</span>
    {/if}
  </header>

  <div class="cards">
    {#each tasks as task (task.id)}
      <TaskCard {task} doneTarget={done} />
    {/each}
  </div>

  {#if !done}
    {#if adding}
      <form class="composer" onsubmit={submit}>
        <textarea
          bind:value={title}
          placeholder="Título da tarefa"
          rows="2"
          use:autofocus
          use:composerKeys={cancel}
        ></textarea>
        <div class="row">
          <button type="submit" class="primary">Adicionar</button>
          <button type="button" class="ghost" onclick={cancel}>Fechar</button>
        </div>
        <small class="hint">Enter cria · Esc fecha</small>
      </form>
    {:else}
      <button class="ghost add-card" onclick={() => (adding = true)}>+ Adicionar tarefa</button>
    {/if}
  {/if}
</section>

<style>
  .column {
    flex: 0 0 var(--section-width, 280px);
    display: flex;
    flex-direction: column;
    gap: var(--section-gap, 8px);
    min-height: 0;
    padding: var(--section-pad, 10px);
    border: 1px solid var(--section-outline, var(--border));
    border-radius: 10px;
    background: var(--section-surface, var(--panel));
  }

  .column.dragover {
    border-color: var(--accent);
    background: var(--accent-soft);
  }

  .column-header {
    flex: none;
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .count {
    min-width: 22px;
    height: 22px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 999px;
    background: var(--panel-2);
    color: var(--muted);
    font-size: 12px;
  }

  .name {
    flex: 1;
    background: transparent;
    border-color: transparent;
    font-weight: 600;
    padding: 4px 6px;
  }

  .name:hover {
    border-color: var(--border);
  }

  .name.static {
    color: var(--muted);
  }

  .cards {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
    overflow-y: auto;
  }

  .composer textarea {
    resize: vertical;
  }

  .row {
    display: flex;
    gap: 6px;
    margin-top: 6px;
  }

  .add-card {
    flex: none;
    text-align: left;
  }

  .composer .hint {
    display: block;
    margin-top: 4px;
    color: var(--muted);
    font-size: 10px;
  }

  .composer {
    flex: none;
  }
</style>
