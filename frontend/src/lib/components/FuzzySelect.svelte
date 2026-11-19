<script lang="ts">
  import { rankFuzzy } from '../fuzzy.js';

  /** Uma opção selecionável (ex.: um card existente). */
  interface FuzzyOption {
    id: string;
    label: string;
    /** Texto secundário à direita (ex.: "3 no encontro"). */
    meta?: string;
  }

  let {
    options,
    placeholder = '',
    emptyText = 'Nada encontrado',
    createLabel,
    onSelect,
    onCreate,
    keepOpen = false,
    onRemove,
  }: {
    options: FuzzyOption[];
    placeholder?: string;
    emptyText?: string;
    /** Rótulo da ação de criar; sem ela, "criar" não é oferecido. */
    createLabel?: (query: string) => string;
    onSelect: (id: string) => void;
    onCreate?: (title: string) => void;
    /**
     * Continua aberto depois de escolher, com o texto selecionado: Enter de
     * novo repete a mesma escolha e digitar por cima busca outra coisa.
     */
    keepOpen?: boolean;
    /** Shift+Enter no item destacado (ex.: tirar um do encontro). */
    onRemove?: (id: string) => void;
  } = $props();

  let inputEl = $state<HTMLInputElement | null>(null);

  /** Máximo de resultados exibidos de uma vez. */
  const MAX = 50;

  /** Id único para relacionar o input (`aria-controls`) com a lista. */
  const menuId = $props.id();

  let query = $state('');
  let open = $state(false);
  let active = $state(0);
  let menuEl = $state<HTMLDivElement | null>(null);

  const matches = $derived(rankFuzzy(query, options, (o) => o.label, MAX));

  /** Oferece "criar" quando o texto não corresponde exatamente a uma opção. */
  const canCreate = $derived(
    onCreate !== undefined &&
      query.trim() !== '' &&
      !matches.some((m) => m.item.label.toLowerCase() === query.trim().toLowerCase()),
  );

  /**
   * Linhas visíveis na lista. Quando o texto ainda não casa exatamente, a ação
   * de criar vem primeiro (Enter cria um card novo), seguida dos cards
   * encontrados (seta para baixo para vincular um deles).
   */
  type Row = { kind: 'match'; item: FuzzyOption; indices: number[] } | { kind: 'create' };

  const rows = $derived.by<Row[]>(() => {
    const list: Row[] = matches.map((m) => ({ kind: 'match', item: m.item, indices: m.indices }));
    if (canCreate) list.unshift({ kind: 'create' });
    return list;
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

  function choose(index: number) {
    const row = rows[index];
    if (!row) return;
    if (row.kind === 'match') onSelect(row.item.id);
    else onCreate?.(query.trim());
    if (keepOpen) {
      // Fica no mesmo item, com o texto selecionado: Enter repete e digitar
      // por cima troca a busca, tudo sem tirar a mão do teclado.
      open = true;
      inputEl?.focus();
      inputEl?.select();
      return;
    }
    query = '';
    open = false;
  }

  /** Shift+Enter: tira um do item destacado (só quando o pai sabe remover). */
  function removeActive() {
    const row = rows[active];
    if (!row || row.kind !== 'match' || !onRemove) return;
    onRemove(row.item.id);
    open = true;
    inputEl?.focus();
    inputEl?.select();
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      if (!open) {
        open = true;
        return;
      }
      const size = rows.length;
      if (size === 0) return;
      active = (active + (event.key === 'ArrowDown' ? 1 : -1) + size) % size;
      return;
    }

    if (event.key === 'Enter') {
      // Com busca digitada o Enter é da lista, mesmo que algo (o modal, um
      // refresh) tenha fechado o menu: o modal usa Enter para pular de campo,
      // e essa briga não pode engolir a escolha do monstro.
      const ready = rows.length > 0 && (open || query.trim() !== '');
      if (ready) {
        event.preventDefault();
        event.stopPropagation();
        if (event.shiftKey && onRemove) removeActive();
        else choose(active);
      }
      return;
    }

    // Escape só fecha a lista (quando aberta); senão deixa o modal tratar.
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      open = false;
    }
  }

  // Mantém a opção destacada visível ao navegar com as setas.
  $effect(() => {
    const index = active;
    if (!open || !menuEl) return;
    menuEl.querySelectorAll<HTMLElement>('.option')[index]?.scrollIntoView({ block: 'nearest' });
  });
</script>

<div class="fuzzy">
  <input
    bind:this={inputEl}
    bind:value={query}
    {placeholder}
    role="combobox"
    aria-expanded={open}
    aria-controls={menuId}
    aria-autocomplete="list"
    autocomplete="off"
    spellcheck="false"
    oninput={() => {
      open = true;
      active = 0;
    }}
    onfocus={() => (open = true)}
    onblur={() => (open = false)}
    {onkeydown}
  />

  {#if open}
    <div class="menu" role="listbox" id={menuId} bind:this={menuEl}>
      {#each rows as row, i (row.kind === 'match' ? row.item.id : '__create__')}
        <button
          type="button"
          class="option"
          class:active={i === active}
          class:create={row.kind === 'create'}
          role="option"
          aria-selected={i === active}
          onmousedown={(event) => event.preventDefault()}
          onclick={() => choose(i)}
          onmouseenter={() => (active = i)}
        >
          {#if row.kind === 'create'}
            {createLabel ? createLabel(query.trim()) : `Criar "${query.trim()}"`}
          {:else}
            <span class="label">
              {#each segments(row.item.label, row.indices) as part}{#if part.hit}<mark
                    >{part.text}</mark
                  >{:else}{part.text}{/if}{/each}
            </span>
            {#if row.item.meta}<span class="meta">{row.item.meta}</span>{/if}
          {/if}
        </button>
      {/each}

      {#if rows.length === 0}
        <div class="empty">{emptyText}</div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .fuzzy {
    position: relative;
  }

  .fuzzy input {
    width: 100%;
  }

  .menu {
    position: absolute;
    z-index: 5;
    top: calc(100% + 4px);
    left: 0;
    right: 0;
    max-height: 240px;
    overflow-y: auto;
    padding: 4px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel);
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.4);
  }

  .option {
    display: flex;
    align-items: baseline;
    gap: 8px;
    width: 100%;
    padding: 6px 8px;
    border-color: transparent;
    border-radius: 6px;
    background: transparent;
    text-align: left;
    word-break: break-word;
  }

  .option .label {
    flex: 1;
    min-width: 0;
  }

  .option .meta {
    flex: none;
    color: var(--muted);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
  }

  .option.active {
    background: var(--accent-soft);
    border-color: var(--accent);
  }

  .option.create {
    color: var(--muted);
  }

  mark {
    padding: 0;
    background: transparent;
    color: var(--accent);
    font-weight: 600;
  }

  .empty {
    padding: 8px;
    color: var(--muted);
    font-size: 13px;
    text-align: center;
  }
</style>
