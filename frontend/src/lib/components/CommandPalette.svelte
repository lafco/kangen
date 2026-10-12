<script lang="ts">
  import { store } from '../store.svelte.js';
  import { autofocus } from '../actions';

  let {
    onclose,
    onhelp,
    onsearch,
  }: { onclose: () => void; onhelp: () => void; onsearch: () => void } = $props();

  type Command = {
    id: string;
    label: string;
    /** Tecla equivalente, quando existe. */
    hint?: string;
    /** Se presente, pede um texto antes de executar (ex.: nome). */
    prompt?: string;
    kind: 'command' | 'project' | 'task';
    run: (value?: string) => void | Promise<void>;
  };

  let q = $state('');
  let active = $state(0);
  /** Comando aguardando um texto (modo "input"). */
  let inputFor = $state<Command | null>(null);
  let inputValue = $state('');

  function staticCommands(): Command[] {
    const cmds: Command[] = [
      { id: 'view-board', label: 'Ir para o Board', hint: 'b', kind: 'command', run: () => { store.showGlobalCalendar = false; store.setView('board'); } },
      { id: 'view-calendar', label: 'Ir para o Calendário global', hint: 'c', kind: 'command', run: () => store.openGlobalCalendar() },
      { id: 'view-journal', label: 'Ir para as Notas', kind: 'command', run: () => store.openJournal() },
      { id: 'help', label: 'Mostrar atalhos de teclado', hint: '?', kind: 'command', run: () => onhelp() },
      { id: 'search', label: 'Buscar tarefas', hint: '/', kind: 'command', run: () => onsearch() },
      {
        id: 'new-project',
        label: 'Novo projeto',
        prompt: 'Nome do projeto',
        kind: 'command',
        run: (value) => store.createProject(value ?? ''),
      },
    ];
    if (store.selectedProjectId) {
      cmds.push(
        {
          id: 'new-task',
          label: 'Nova tarefa',
          hint: 'n',
          prompt: 'Título da tarefa',
          kind: 'command',
          run: (value) => store.createTask({ title: value ?? '', section_id: null }),
        },
        {
          id: 'new-section',
          label: 'Nova seção',
          prompt: 'Nome da seção',
          kind: 'command',
          run: (value) => store.createSection(value ?? ''),
        },
        {
          id: 'new-label',
          label: 'Nova etiqueta',
          prompt: 'Nome da etiqueta',
          kind: 'command',
          run: (value) => store.createLabel(value ?? ''),
        },
      );
    }
    return cmds;
  }

  function dynamicCommands(): Command[] {
    const items: Command[] = [];

    for (const project of store.projects) {
      if (project.is_journal) continue;
      if (project.id === store.selectedProjectId) continue;
      items.push({
        id: `project-${project.id}`,
        label: `Ir para projeto: ${project.name}`,
        kind: 'project',
        run: () => {
          store.showGlobalCalendar = false;
          store.showJournal = false;
          store.selectProject(project.id);
          store.setView('board');
        },
      });
    }

    for (const task of store.tasks) {
      items.push({
        id: `task-${task.id}`,
        label: `Abrir tarefa: ${task.title}`,
        kind: 'task',
        run: () => store.openTask(task.id),
      });
    }

    return items;
  }

  /** Lista filtrada pelo texto; `>` restringe a comandos (sem projetos/tarefas). */
  const results = $derived.by(() => {
    const raw = q.trim();
    const commandsOnly = raw.startsWith('>');
    const term = (commandsOnly ? raw.slice(1) : raw).trim().toLowerCase();

    let list = commandsOnly
      ? staticCommands()
      : [...staticCommands(), ...dynamicCommands()];

    if (term) {
      list = list.filter((c) => c.label.toLowerCase().includes(term));
    } else {
      // Sem termo, limita itens dinâmicos para não "trazer tudo".
      let projects = 0;
      let tasks = 0;
      list = list.filter((c) => {
        if (c.kind === 'project') return ++projects <= 6;
        if (c.kind === 'task') return ++tasks <= 8;
        return true;
      });
    }
    return list;
  });

  function move(delta: number) {
    const size = results.length;
    if (size === 0) return;
    active = (active + delta + size) % size;
  }

  function choose() {
    const cmd = results[active];
    if (!cmd) return;
    if (cmd.prompt) {
      inputFor = cmd;
      inputValue = '';
      return;
    }
    void cmd.run();
    onclose();
  }

  function confirmInput() {
    if (!inputFor) return;
    const value = inputValue.trim();
    if (!value) return;
    void inputFor.run(value);
    onclose();
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      if (inputFor) {
        inputFor = null;
        inputValue = '';
      } else {
        onclose();
      }
      return;
    }
    if (inputFor) return; // no modo input, o <form> cuida do Enter
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      move(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      move(-1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose();
    }
  }
</script>

<svelte:window onkeydown={onKeydown} />

<div class="overlay">
  <button class="backdrop" aria-label="Fechar" onclick={onclose}></button>

  <div class="palette" role="dialog" aria-modal="true" aria-label="Command palette">
    {#if inputFor}
      <form class="prompt" onsubmit={(event) => { event.preventDefault(); confirmInput(); }}>
        <span class="label">{inputFor.label}</span>
        <input bind:value={inputValue} placeholder={inputFor.prompt} use:autofocus />
      </form>
    {:else}
      <input
        class="search"
        bind:value={q}
        oninput={() => (active = 0)}
        placeholder="Digite um comando, projeto ou tarefa…  ( > só comandos )"
        aria-label="Command palette"
        use:autofocus
      />
      <ul class="list">
        {#each results as cmd, i (cmd.id)}
          <li>
            <button
              class="item"
              class:active={i === active}
              onclick={() => { active = i; choose(); }}
              onmouseenter={() => (active = i)}
            >
              <span class="text">{cmd.label}</span>
              {#if cmd.hint}<kbd>{cmd.hint}</kbd>{/if}
            </button>
          </li>
        {:else}
          <li class="empty">Nada encontrado</li>
        {/each}
      </ul>
    {/if}
  </div>
</div>

<style>
  .overlay {
    position: fixed;
    inset: 0;
    z-index: 2100;
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding: 96px 16px 16px;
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
    background: rgba(0, 0, 0, 0.45);
    cursor: default;
  }

  .backdrop:hover {
    border: none;
  }

  .palette {
    position: relative;
    z-index: 1;
    width: 100%;
    max-width: 560px;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--panel);
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5);
    overflow: hidden;
  }

  .search {
    width: 100%;
    border: none;
    border-radius: 0;
    border-bottom: 1px solid var(--border);
    padding: 14px 16px;
    background: transparent;
    font-size: 15px;
  }

  .search:focus {
    outline: none;
    border-color: var(--border);
  }

  .prompt {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 14px 16px;
  }

  .prompt .label {
    color: var(--muted);
    font-size: 12px;
  }

  .list {
    list-style: none;
    margin: 0;
    padding: 6px;
    max-height: 50vh;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .item {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 10px;
    background: transparent;
    border-color: transparent;
    border-radius: 8px;
    text-align: left;
  }

  .item.active {
    background: var(--accent-soft);
    border-color: var(--accent);
  }

  .item .text {
    flex: 1;
    word-break: break-word;
  }

  kbd {
    flex: 0 0 auto;
    font: inherit;
    font-size: 12px;
    color: var(--text);
    background: var(--panel-2);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 1px 7px;
  }

  .empty {
    padding: 12px;
    color: var(--muted);
    font-size: 13px;
    text-align: center;
  }
</style>
