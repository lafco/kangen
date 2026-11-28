<script lang="ts">
  import { store } from '../store.svelte.js';
  import { fold, rankFuzzy } from '../fuzzy.js';
  import { autofocus } from '../actions';

  let { onclose }: { onclose: () => void } = $props();

  type Scope = 'card' | 'project';

  /**
   * Entradas da fase inicial, mantidas curtas: escopos (pedem um termo)
   * e comandos (executam direto).
   */
  type Entry =
    | { kind: 'scope'; id: string; label: string; hint: string; prefix: string }
    | { kind: 'command'; id: string; label: string; hint?: string; run: () => void };

  const SCOPES: Entry[] = [
    { kind: 'scope', id: 'card', label: 'Card:', hint: 'buscar um card', prefix: 'Card:' },
    { kind: 'scope', id: 'project', label: 'Projeto:', hint: 'buscar um projeto', prefix: 'Projeto:' },
  ];

  const COMMANDS: Entry[] = [
    {
      kind: 'command',
      id: 'daily-note',
      label: 'Nota do dia',
      run: () => void store.openNotes(),
    },
  ];

  const ENTRIES: Entry[] = [...SCOPES, ...COMMANDS];

  /** Máximo de itens exibidos por escopo. */
  const MAX = 30;

  let q = $state('');
  let active = $state(0);
  let inputEl = $state<HTMLInputElement | null>(null);

  type Item = {
    id: string;
    label: string;
    /** Texto secundário (ex.: o projeto do card). */
    meta?: string;
    /** Índices casados em `label`, para realçar. */
    indices: number[];
    /** Se `true`, escolher o item não fecha a palette (ex.: escolher um escopo). */
    keepOpen?: boolean;
    run: () => void;
  };

  /** Palavras aceitas antes dos dois-pontos (sem acento e sem caixa). */
  const SCOPE_ALIASES: Record<string, Scope> = {
    card: 'card',
    cards: 'card',
    projeto: 'project',
    projetos: 'project',
  };

  /** Escopo digitado e o termo restante. */
  const parsed = $derived.by(() => {
    const sep = q.indexOf(':');
    if (sep > 0) {
      const head = fold(q.slice(0, sep)).replace(/\s+/g, '');
      const scope = SCOPE_ALIASES[head] ?? null;
      if (scope) return { scope, term: q.slice(sep + 1) };
    }
    return { scope: null as Scope | null, term: q };
  });

  const projectList = $derived(store.visibleProjects.filter((p) => !p.is_journal));

  function projectName(id: string | null): string {
    if (!id) return '';
    return store.projects.find((p) => p.id === id)?.name ?? '';
  }

  /** Avança para a fase seguinte, fixando o prefixo do escopo no campo. */
  function enterScope(prefix: string) {
    q = `${prefix} `;
    active = 0;
    inputEl?.focus();
  }

  function openProject(id: string) {
    store.showGlobalCalendar = false;
    store.showJournal = false;
    store.showCanvas = false;
    void store.selectProject(id);
    store.setView('board');
  }

  /** Fase inicial: escopos e comandos. */
  const initialRows = $derived.by(() =>
    ENTRIES.map((entry) =>
      entry.kind === 'scope'
        ? {
            id: `scope-${entry.id}`,
            label: entry.label,
            meta: entry.hint,
            keepOpen: true,
            run: () => enterScope(entry.prefix),
            indices: [] as number[],
          }
        : {
            id: `cmd-${entry.id}`,
            label: entry.label,
            meta: entry.hint,
            run: entry.run,
            indices: [] as number[],
          },
    ),
  );

  const rows = $derived.by<Item[]>(() => {
    const { scope, term } = parsed;

    // Fase 1: escopos e comandos.
    if (!scope) {
      return rankFuzzy(term, initialRows, (row) => row.label, 0).map((m) => ({
        ...m.item,
        indices: m.indices,
      }));
    }

    // Escopo de card: os cards de todos os projetos visíveis.
    if (scope === 'card') {
      return rankFuzzy(term, store.visibleCalendarTasks, (t) => t.title, MAX).map((m) => ({
        id: `card-${m.item.id}`,
        label: m.item.title,
        meta: projectName(m.item.project_id),
        indices: m.indices,
        run: () => void store.openTaskInProject(m.item.project_id, m.item.id),
      }));
    }

    // Escopo de projeto.
    return rankFuzzy(term, projectList, (p) => p.name, MAX).map((m) => ({
      id: `project-${m.item.id}`,
      label: m.item.name,
      indices: m.indices,
      run: () => openProject(m.item.id),
    }));
  });

  /** Fatia o texto em trechos marcados/não marcados para realçar o casamento. */
  function segments(text: string, indices: number[]) {
    const hits = new Set(indices);
    const parts: { text: string; hit: boolean }[] = [];
    Array.from(text).forEach((char, i) => {
      const hit = hits.has(i);
      const last = parts[parts.length - 1];
      if (last && last.hit === hit) last.text += char;
      else parts.push({ text: char, hit });
    });
    return parts;
  }

  /** O número de linhas muda com o termo: mantém o índice válido. */
  $effect(() => {
    if (active > rows.length - 1) active = 0;
  });

  function move(delta: number) {
    const size = rows.length;
    if (size === 0) return;
    active = (active + delta + size) % size;
  }

  function choose() {
    const row = rows[active];
    if (!row) return;
    row.run();
    if (!row.keepOpen) onclose();
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      // Esc volta um passo: com texto, limpa o escopo; vazio, fecha a palette.
      if (q !== '') {
        q = '';
        active = 0;
      } else {
        onclose();
      }
      return;
    }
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
    <input
      class="search"
      bind:this={inputEl}
      bind:value={q}
      oninput={() => (active = 0)}
      placeholder="Card: ou Projeto:…"
      aria-label="Command palette"
      use:autofocus
    />
    <ul class="list">
      {#each rows as row, i (row.id)}
        <li>
          <button
            class="item"
            class:active={i === active}
            onclick={() => {
              active = i;
              choose();
            }}
            onmouseenter={() => (active = i)}
          >
            <span class="text">
              {#each segments(row.label, row.indices) as part}{#if part.hit}<mark
                    >{part.text}</mark
                  >{:else}{part.text}{/if}{/each}
            </span>
            {#if row.meta}<span class="meta">{row.meta}</span>{/if}
          </button>
        </li>
      {:else}
        <li class="empty">Nada encontrado</li>
      {/each}
    </ul>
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

  .item .meta {
    flex: 0 0 auto;
    color: var(--muted);
    font-size: 12px;
  }

  mark {
    padding: 0;
    background: transparent;
    color: var(--accent);
    font-weight: 600;
  }

  .empty {
    padding: 12px;
    color: var(--muted);
    font-size: 13px;
    text-align: center;
  }
</style>
