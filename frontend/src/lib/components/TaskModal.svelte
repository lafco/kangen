<script lang="ts">
  import { store } from '../store.svelte.js';

  let title = $state('');
  let notes = $state('');
  let dueDate = $state('');
  let priority = $state(0);
  let sectionId = $state<string | null>(null);
  let completed = $state(false);
  let recurrenceFreq = $state('');
  let recurrenceInterval = $state(1);

  let newSubtask = $state('');
  let newChecklist = $state('');
  let newComment = $state('');
  let newLabel = $state('');
  let newLabelColor = $state('#4f8cff');

  const task = $derived(store.editingTask);
  const sections = $derived(
    store.selectedProject ? store.sectionsFor(store.selectedProject.id) : [],
  );
  const subtasks = $derived(task ? store.subtasksOf(task.id) : []);
  const checklist = $derived(store.taskChecklist);
  const comments = $derived(store.taskComments);
  const activities = $derived(store.taskActivities);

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
    recurrenceFreq = current.recurrence_freq ?? '';
    recurrenceInterval = current.recurrence_interval;
    newSubtask = '';
    newChecklist = '';
    newComment = '';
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
      recurrence_freq: recurrenceFreq === '' ? null : recurrenceFreq,
      recurrence_interval: recurrenceInterval,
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

  async function addChecklistItem(event: SubmitEvent) {
    event.preventDefault();
    const value = newChecklist.trim();
    if (!value) return;
    await store.createChecklistItem(value);
    newChecklist = '';
  }

  async function addComment(event: SubmitEvent) {
    event.preventDefault();
    const value = newComment.trim();
    if (!value) return;
    await store.createComment(value);
    newComment = '';
  }

  async function addLabel(event: SubmitEvent) {
    event.preventDefault();
    const value = newLabel.trim();
    if (!value) return;
    await store.createLabel(value, newLabelColor);
    newLabel = '';
  }

  function formatTime(iso: string): string {
    const date = new Date(iso);
    return date.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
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

      <div class="body">
        <label>
          Título
          <input bind:value={title} />
        </label>

        <label>
          Notas
          <textarea bind:value={notes} rows="3"></textarea>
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

        <label>
          Repetição
          <div class="repeat">
            <select bind:value={recurrenceFreq}>
              <option value="">Nunca</option>
              <option value="daily">Diária</option>
              <option value="weekly">Semanal</option>
              <option value="monthly">Mensal</option>
              <option value="yearly">Anual</option>
            </select>
            {#if recurrenceFreq}
              <span class="every">a cada</span>
              <input
                class="interval"
                type="number"
                min="1"
                bind:value={recurrenceInterval}
              />
            {/if}
          </div>
          {#if recurrenceFreq}
            <small class="hint">Ao concluir, a tarefa avança para a próxima ocorrência.</small>
          {/if}
        </label>

        <section>
          <h3>Etiquetas</h3>
          <div class="chips">
            {#each store.labels as label (label.id)}
              <button
                class="chip"
                class:on={store.isLabelAttached(task.id, label.id)}
                style="--c: {label.color}"
                onclick={() => store.toggleTaskLabel(task.id, label.id)}
              >
                {label.name}
              </button>
            {:else}
              <span class="empty">Nenhuma etiqueta no projeto</span>
            {/each}
          </div>
          <form class="inline-form" onsubmit={addLabel}>
            <input bind:value={newLabel} placeholder="Nova etiqueta" />
            <input class="color" type="color" bind:value={newLabelColor} aria-label="Cor" />
            <button type="submit" class="primary">Criar</button>
          </form>
        </section>

        <section>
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
          <form class="inline-form" onsubmit={addSubtask}>
            <input bind:value={newSubtask} placeholder="Nova subtarefa" />
            <button type="submit" class="primary">Adicionar</button>
          </form>
        </section>

        <section>
          <h3>Checklist</h3>
          <ul>
            {#each checklist as item (item.id)}
              <li class:done={item.done}>
                <button
                  class="check"
                  class:done={item.done}
                  onclick={() => store.updateChecklistItem(item.id, { done: !item.done })}
                >
                  {item.done ? '✓' : ''}
                </button>
                <span>{item.content}</span>
                <button class="ghost danger" onclick={() => store.deleteChecklistItem(item.id)}>
                  ×
                </button>
              </li>
            {:else}
              <li class="empty">Sem itens</li>
            {/each}
          </ul>
          <form class="inline-form" onsubmit={addChecklistItem}>
            <input bind:value={newChecklist} placeholder="Novo item" />
            <button type="submit" class="primary">Adicionar</button>
          </form>
        </section>

        <section>
          <h3>Comentários</h3>
          <ul class="comments">
            {#each comments as comment (comment.id)}
              <li>
                <div class="comment">
                  <p>{comment.body}</p>
                  <time>{formatTime(comment.created_at)}</time>
                </div>
                <button class="ghost danger" onclick={() => store.deleteComment(comment.id)}>
                  ×
                </button>
              </li>
            {:else}
              <li class="empty">Nenhum comentário</li>
            {/each}
          </ul>
          <form class="inline-form" onsubmit={addComment}>
            <input bind:value={newComment} placeholder="Escrever comentário" />
            <button type="submit" class="primary">Enviar</button>
          </form>
        </section>

        <section>
          <h3>Histórico</h3>
          <ul class="activity">
            {#each activities as activity (activity.id)}
              <li>
                <span class="kind">{activity.kind}</span>
                {#if activity.detail}<span class="detail">{activity.detail}</span>{/if}
                <time>{formatTime(activity.created_at)}</time>
              </li>
            {:else}
              <li class="empty">Sem histórico</li>
            {/each}
          </ul>
        </section>
      </div>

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
    padding: 32px 16px;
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
    max-width: 560px;
    display: flex;
    flex-direction: column;
    max-height: calc(100vh - 64px);
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--panel);
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5);
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 18px 0;
  }

  header h2 {
    margin: 0;
    font-size: 16px;
  }

  .body {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px 18px;
    overflow-y: auto;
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

  .repeat {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .repeat .every {
    color: var(--muted);
  }

  .repeat .interval {
    width: 80px;
  }

  .hint {
    margin-top: 2px;
    color: var(--muted);
  }

  section h3 {
    margin: 0 0 6px;
    font-size: 13px;
  }

  section ul {
    list-style: none;
    margin: 0 0 8px;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  section li {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  section li > span {
    flex: 1;
  }

  section li.done > span {
    color: var(--muted);
    text-decoration: line-through;
  }

  section li.empty,
  .empty {
    color: var(--muted);
    font-size: 13px;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 8px;
  }

  .chip {
    padding: 2px 10px;
    border-radius: 999px;
    border: 1px solid var(--c, var(--border));
    color: var(--c, var(--text));
    background: transparent;
    font-size: 12px;
  }

  .chip.on {
    background: var(--c, var(--accent));
    color: #05130b;
  }

  .inline-form {
    display: flex;
    gap: 6px;
  }

  .inline-form .color {
    width: 40px;
    padding: 2px;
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

  .comments li {
    align-items: flex-start;
  }

  .comment {
    flex: 1;
    background: var(--panel-2);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 8px 10px;
  }

  .comment p {
    margin: 0 0 4px;
    white-space: pre-wrap;
    word-break: break-word;
  }

  .comment time,
  .activity time {
    color: var(--muted);
    font-size: 11px;
  }

  .activity li {
    align-items: baseline;
    font-size: 13px;
  }

  .activity .kind {
    flex: 0 0 auto;
    color: var(--accent);
    font-size: 11px;
    text-transform: uppercase;
  }

  .activity .detail {
    flex: 1;
    color: var(--muted);
  }

  footer {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 12px 18px;
    border-top: 1px solid var(--border);
  }

  .spacer {
    flex: 1;
  }
</style>
