<script lang="ts">
  import { store } from '../store.svelte.js';

  let title = $state('');
  let notes = $state('');
  let dueDate = $state('');
  let priority = $state(0);
  let sectionId = $state<string | null>(null);
  let completed = $state(false);
  let newSubtask = $state('');

  const task = $derived(store.editingTask);
  const sections = $derived(
    store.selectedProject ? store.sectionsFor(store.selectedProject.id) : [],
  );
  const subtasks = $derived(task ? store.subtasksOf(task.id) : []);

  // Sincroniza os campos locais quando a tarefa editada muda.
  $effect(() => {
    const current = task;
    if (!current) return;
    title = current.title;
    notes = current.notes;
    dueDate = current.due_date ?? '';
    priority = current.priority;
    sectionId = current.section_id;
    completed = current.completed;
    newSubtask = '';
  });

  async function save() {
    if (!task) return;
    await store.updateTask(task.id, {
      title,
      notes,
      due_date: dueDate === '' ? null : dueDate,
      priority,
      section_id: sectionId,
      completed,
    });
    store.closeTask();
  }

  async function remove() {
    if (task && confirm('Remover esta tarefa?')) {
      await store.deleteTask(task.id);
    }
  }

  async function addSubtask(event: SubmitEvent) {
    event.preventDefault();
    const value = newSubtask.trim();
    if (!value || !task) return;
    await store.createTask({
      title: value,
      section_id: task.section_id,
      parent_id: task.id,
    });
    newSubtask = '';
  }
</script>

{#if task}
  <div class="overlay">
    <button class="backdrop" aria-label="Fechar" onclick={() => store.closeTask()}></button>

    <div class="modal" role="dialog" aria-modal="true" aria-label="Editar tarefa">
      <header>
        <h2>Editar tarefa</h2>
        <button class="ghost" onclick={() => store.closeTask()}>×</button>
      </header>

      <label>
        Título
        <input bind:value={title} />
      </label>

      <label>
        Notas
        <textarea bind:value={notes} rows="4"></textarea>
      </label>

      <div class="grid">
        <label>
          Vencimento
          <input type="date" bind:value={dueDate} />
        </label>
        <label>
          Prioridade
          <select bind:value={priority}>
            <option value={0}>Nenhuma</option>
            <option value={1}>Baixa</option>
            <option value={2}>Média</option>
            <option value={3}>Alta</option>
          </select>
        </label>
      </div>

      <label>
        Seção
        <select bind:value={sectionId}>
          <option value={null}>Inbox</option>
          {#each sections as section (section.id)}
            <option value={section.id}>{section.name}</option>
          {/each}
        </select>
      </label>

      <label class="inline">
        <input type="checkbox" bind:checked={completed} />
        Concluída
      </label>

      <section class="subtasks">
        <h3>Subtarefas</h3>
        <ul>
          {#each subtasks as sub (sub.id)}
            <li class:done={sub.completed}>
              <button
                class="check"
                class:done={sub.completed}
                onclick={() => store.updateTask(sub.id, { completed: !sub.completed })}
              >
                {sub.completed ? '✓' : ''}
              </button>
              <span>{sub.title}</span>
              <button class="ghost danger" onclick={() => store.deleteTask(sub.id)}>×</button>
            </li>
          {:else}
            <li class="empty">Nenhuma subtarefa</li>
          {/each}
        </ul>
        <form onsubmit={addSubtask}>
          <input bind:value={newSubtask} placeholder="Nova subtarefa" />
          <button type="submit" class="primary">Adicionar</button>
        </form>
      </section>

      <footer>
        <button class="ghost danger" onclick={remove}>Remover</button>
        <div class="spacer"></div>
        <button class="ghost" onclick={() => store.closeTask()}>Cancelar</button>
        <button class="primary" onclick={save}>Salvar</button>
      </footer>
    </div>
  </div>
{/if}

<style>
  .overlay {
    position: fixed;
    inset: 0;
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding: 48px 16px;
    overflow-y: auto;
  }

  .backdrop {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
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
    width: 100%;
    max-width: 520px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 18px;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--panel);
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5);
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  header h2 {
    margin: 0;
    font-size: 16px;
  }

  label {
    display: flex;
    flex-direction: column;
    gap: 4px;
    color: var(--muted);
    font-size: 12px;
  }

  label.inline {
    flex-direction: row;
    align-items: center;
    gap: 8px;
    color: var(--text);
    font-size: 14px;
  }

  label.inline input {
    width: auto;
  }

  .grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }

  .subtasks h3 {
    margin: 0 0 6px;
    font-size: 13px;
  }

  .subtasks ul {
    list-style: none;
    margin: 0 0 8px;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .subtasks li {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .subtasks li span {
    flex: 1;
  }

  .subtasks li.done span {
    color: var(--muted);
    text-decoration: line-through;
  }

  .subtasks li.empty {
    color: var(--muted);
  }

  .subtasks form {
    display: flex;
    gap: 6px;
  }

  .check {
    flex: 0 0 auto;
    width: 18px;
    height: 18px;
    padding: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 5px;
    background: transparent;
    border: 1px solid var(--border);
    font-size: 12px;
    line-height: 1;
  }

  .check.done {
    background: var(--ok);
    border-color: var(--ok);
    color: #05130b;
  }

  footer {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 4px;
  }

  .spacer {
    flex: 1;
  }
</style>
