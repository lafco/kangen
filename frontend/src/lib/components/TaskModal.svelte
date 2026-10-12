<script lang="ts">
  import { store } from '../store.svelte.js';
  import { autofocus } from '../actions';
  import Icon from './Icon.svelte';

  /** Ano padrão do vencimento: usado quando o ano não é informado. */
  const currentYear = new Date().getFullYear();

  let title = $state('');
  let notes = $state('');
  let dueDay = $state('');
  let dueMonth = $state('');
  let dueYear = $state(String(currentYear));
  let priority = $state(0);
  let sectionId = $state<string | null>(null);
  let completed = $state(false);
  let recurrenceFreq = $state('');
  let recurrenceInterval = $state(1);

  let newChecklist = $state('');
  let newComment = $state('');
  let newLabel = $state('');
  let newLabelColor = $state('#4f8cff');

  let modalEl = $state<HTMLDivElement | null>(null);
  let monthEl = $state<HTMLInputElement | null>(null);
  let yearEl = $state<HTMLInputElement | null>(null);
  let datePickerEl = $state<HTMLInputElement | null>(null);

  const task = $derived(store.editingTask);
  const sections = $derived(
    store.selectedProject ? store.sectionsFor(store.selectedProject.id) : [],
  );
  const checklist = $derived(task ? store.checklistOfTask(task.id) : []);
  const comments = $derived(store.taskComments);

  /** Vencimento efetivo em ISO (`yyyy-mm-dd`); `null` se o dia/mês estão vazios. */
  const dueDateIso = $derived(buildIso());

  /** Se algum campo principal foi alterado em relação à tarefa salva. */
  const dirty = $derived(
    task !== null &&
      (title !== task.title ||
        notes !== task.notes ||
        dueDateIso !== task.due_date ||
        priority !== task.priority ||
        sectionId !== task.section_id ||
        completed !== task.completed ||
        (recurrenceFreq === '' ? null : recurrenceFreq) !== task.recurrence_freq ||
        recurrenceInterval !== task.recurrence_interval),
  );

  // Sincroniza os campos locais só ao abrir outra tarefa. Comparar por `id`
  // evita que um refresh vindo do WebSocket (ex.: ao criar um item de checklist)
  // sobrescreva edições ainda não salvas no modal.
  let syncedTaskId: string | null = null;
  $effect(() => {
    const current = task;
    if (!current) {
      syncedTaskId = null;
      return;
    }
    if (current.id === syncedTaskId) return;
    syncedTaskId = current.id;
    title = current.title;
    notes = current.notes;
    const due = current.due_date;
    if (due) {
      const [year, month, day] = due.split('-');
      dueDay = day ?? '';
      dueMonth = month ?? '';
      dueYear = year ?? String(currentYear);
    } else {
      dueDay = '';
      dueMonth = '';
      dueYear = String(currentYear);
    }
    priority = current.priority;
    sectionId = current.section_id;
    completed = current.completed;
    recurrenceFreq = current.recurrence_freq ?? '';
    recurrenceInterval = current.recurrence_interval;
    newChecklist = '';
    newComment = '';
  });

  async function save() {
    if (!task) return;
    await store.updateTask(task.id, {
      title,
      notes,
      due_date: dueDay === '' && dueMonth === '' ? null : (dueDateIso ?? task.due_date),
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

  /** Fecha salvando se algo mudou; senão apenas fecha. */
  function saveAndClose() {
    if (dirty) void save();
    else store.closeTask();
  }

  /**
   * Campos de digitação do modal em ordem de documento (ignora botões e
   * checkboxes), usados para navegar com Enter / Ctrl+Enter.
   */
  function editableFields(): HTMLElement[] {
    if (!modalEl) return [];
    return Array.from(
      modalEl.querySelectorAll<HTMLElement>(
        'input:not([type="checkbox"]):not([type="radio"]), select, textarea',
      ),
    ).filter((el) => !el.hasAttribute('disabled') && el.tabIndex >= 0 && el.offsetParent !== null);
  }

  /** Foca o campo seguinte (`1`) ou o anterior (`-1`) ao campo atual. */
  function focusAdjacentField(current: Element, direction: 1 | -1) {
    const fields = editableFields();
    const next =
      direction === 1
        ? fields.find(
            (el) =>
              current.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING,
          )
        : fields
            .filter(
              (el) =>
                el.compareDocumentPosition(current) & Node.DOCUMENT_POSITION_FOLLOWING,
            )
            .pop();
    next?.focus();
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      saveAndClose();
      return;
    }
    if (event.key !== 'Enter') return;

    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (!target.matches('input, select, textarea')) return;

    // Ctrl/Cmd + Enter volta para o campo anterior.
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      focusAdjacentField(target, -1);
      return;
    }

    // Nos formulários inline (checklist, comentário, etiqueta) o Enter continua
    // confirmando o item em vez de avançar.
    if (target.closest('form')) return;
    // Em <textarea>, Shift+Enter quebra linha em vez de avançar.
    if (target instanceof HTMLTextAreaElement && event.shiftKey) return;

    event.preventDefault();
    focusAdjacentField(target, 1);
  }

  // Atalhos valem enquanto o modal está aberto.
  $effect(() => {
    const el = modalEl;
    if (!el) return;
    el.addEventListener('keydown', onKeydown);
    return () => el.removeEventListener('keydown', onKeydown);
  });

  /** Monta a data ISO (`yyyy-mm-dd`) a partir dos campos; `null` se inválida. */
  function buildIso(): string | null {
    if (dueDay === '' || dueMonth === '' || dueYear.length !== 4) return null;
    const day = Number(dueDay);
    const month = Number(dueMonth);
    const year = Number(dueYear);
    const date = new Date(year, month - 1, day);
    if (
      date.getFullYear() !== year ||
      date.getMonth() !== month - 1 ||
      date.getDate() !== day
    ) {
      return null;
    }
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${year}-${pad(month)}-${pad(day)}`;
  }

  /** Mantém apenas dígitos, limitando ao número de caracteres do campo. */
  function onlyDigits(value: string, max: number): string {
    return value.replace(/\D/g, '').slice(0, max);
  }

  function onDayInput(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const value = onlyDigits(input.value, 2);
    dueDay = value;
    input.value = value;
    // Avança para o mês ao completar 2 dígitos (ou ao digitar 4-9).
    if (value.length === 2 || Number(value[0]) > 3) monthEl?.focus();
  }

  function onMonthInput(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const value = onlyDigits(input.value, 2);
    dueMonth = value;
    input.value = value;
    // Avança para o ano ao completar 2 dígitos (ou ao digitar 2-9).
    if (value.length === 2 || Number(value[0]) > 1) yearEl?.focus();
  }

  function onYearInput(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const value = onlyDigits(input.value, 4);
    dueYear = value;
    input.value = value;
  }

  /** Abre o seletor de calendário nativo. */
  function openCalendar() {
    const el = datePickerEl;
    if (!el) return;
    if (typeof el.showPicker === 'function') {
      try {
        el.showPicker();
        return;
      } catch {
        // Alguns navegadores exigem que o gatilho seja um clique direto.
      }
    }
    el.focus();
    el.click();
  }

  /** Ao escolher no calendário nativo, distribui a data nos três campos. */
  function onPickDate(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    if (!input.value) {
      dueDay = '';
      dueMonth = '';
      dueYear = String(currentYear);
      return;
    }
    const [year, month, day] = input.value.split('-');
    dueDay = day ?? '';
    dueMonth = month ?? '';
    dueYear = year ?? String(currentYear);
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

    <div class="modal" role="dialog" aria-modal="true" aria-label="Editar tarefa" bind:this={modalEl}>
      <header>
        <h2>Editar tarefa</h2>
        <button class="ghost" onclick={() => store.closeTask()}>×</button>
      </header>

      <div class="body">
        <label>
          Coluna
          <select bind:value={sectionId}>
            <option value={null}>Inbox</option>
            {#each sections as section (section.id)}
              <option value={section.id}>{section.name}</option>
            {/each}
          </select>
        </label>

        <div class="title-row">
          <label>
            Título
            <input bind:value={title} use:autofocus />
          </label>
          <label class="inline">
            <input type="checkbox" bind:checked={completed} />
            Concluída
          </label>
        </div>

        <label>
          Vencimento
          <div class="due-row">
            <input
              class="due-part"
              type="text"
              inputmode="numeric"
              maxlength="2"
              placeholder="dd"
              aria-label="Dia"
              value={dueDay}
              oninput={onDayInput}
            />
            <span class="sep">/</span>
            <input
              class="due-part"
              type="text"
              inputmode="numeric"
              maxlength="2"
              placeholder="mm"
              aria-label="Mês"
              bind:this={monthEl}
              value={dueMonth}
              oninput={onMonthInput}
            />
            <span class="sep">/</span>
            <input
              class="due-part year"
              type="text"
              inputmode="numeric"
              maxlength="4"
              placeholder="aaaa"
              aria-label="Ano"
              bind:this={yearEl}
              value={dueYear}
              oninput={onYearInput}
            />
            <button
              type="button"
              class="calendar-btn"
              title="Escolher no calendário"
              aria-label="Escolher no calendário"
              onclick={openCalendar}
            >
              <Icon name="calendar" size="1.05em" />
            </button>
            <input
              class="calendar-input"
              type="date"
              tabindex="-1"
              aria-hidden="true"
              bind:this={datePickerEl}
              value={dueDateIso ?? ''}
              onchange={onPickDate}
            />
          </div>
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

        <label>
          Prioridade
          <select bind:value={priority}>
            <option value={0}>Nenhuma</option>
            <option value={1}>Baixa</option>
            <option value={2}>Média</option>
            <option value={3}>Alta</option>
          </select>
        </label>

        <label>
          Notas
          <textarea bind:value={notes} rows="3"></textarea>
        </label>

        <section>
          <h3>Checklist</h3>
          <ul>
            {#each checklist as item (item.id)}
              <li class:done={item.done}>
                <button
                  class="check-row"
                  class:done={item.done}
                  title={item.done ? 'Desmarcar' : 'Marcar como concluído'}
                  onclick={() => store.updateChecklistItem(item.id, { done: !item.done })}
                >
                  <span class="check" class:done={item.done}>{item.done ? '✓' : ''}</span>
                  <span class="check-label">{item.content}</span>
                </button>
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

  .title-row {
    display: flex;
    align-items: flex-end;
    gap: 12px;
  }

  .title-row > label:first-child {
    flex: 1;
  }

  /* Alinha o checkbox com a linha de texto do input (padding vertical de 7px). */
  .title-row .inline {
    padding-bottom: 7px;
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

  .due-row {
    display: flex;
    align-items: center;
    gap: 6px;
    position: relative;
  }

  .due-part {
    width: 46px;
    text-align: center;
  }

  .due-part.year {
    width: 64px;
  }

  .sep {
    color: var(--muted);
  }

  .calendar-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 6px 8px;
    color: var(--muted);
  }

  .calendar-btn:hover {
    color: var(--text);
  }

  /* Input nativo mantido renderizado (para `showPicker()`), mas invisível. */
  .calendar-input {
    position: absolute;
    left: 0;
    bottom: 0;
    width: 1px;
    height: 1px;
    padding: 0;
    border: none;
    opacity: 0;
    pointer-events: none;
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

  .check-row {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 4px 6px;
    background: transparent;
    border-color: transparent;
    border-radius: 6px;
    text-align: left;
  }

  .check-row:hover {
    background: var(--panel-2);
    border-color: var(--border);
  }

  .check-label {
    flex: 1;
    word-break: break-word;
  }

  .check-row.done .check-label {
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

  .comment time {
    color: var(--muted);
    font-size: 11px;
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
