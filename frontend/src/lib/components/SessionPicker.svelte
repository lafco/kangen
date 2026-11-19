<script lang="ts">
  import { store } from '../store.svelte.js';
  import { rankFuzzy } from '../fuzzy.js';
  import { autofocus } from '../actions';
  import type { JournalEntry, Task } from '../types';

  let { session, onclose }: { session: JournalEntry; onclose: () => void } = $props();

  /** Máximo de cards listados por busca. */
  const MAX = 40;

  let q = $state('');
  let active = $state(0);
  let inputEl = $state<HTMLInputElement | null>(null);

  const campaign = $derived(store.mesaCampaign);
  const attached = $derived(store.sessionCards(session.id));
  const attachedIds = $derived(new Set(attached.map((card) => card.id)));

  /** Acervo da campanha que ainda não está nesta sessão. */
  const available = $derived(store.tasks.filter((task) => !attachedIds.has(task.id)));

  function sectionName(task: Task): string {
    if (!campaign) return '';
    return (
      store.sectionsFor(campaign.id).find((section) => section.id === task.section_id)?.name ??
      'Sem seção'
    );
  }

  const rows = $derived(
    rankFuzzy(q, available, (task) => task.title, MAX).map((match) => ({
      task: match.item,
      indices: match.indices,
      meta: sectionName(match.item),
    })),
  );

  /** Armazena o card na sessão e continua aberto para o próximo. */
  async function choose(index = active) {
    const row = rows[index];
    if (!row) return;
    await store.updateTask(row.task.id, { session_id: session.id });
    q = '';
    active = 0;
    inputEl?.focus();
  }

  function move(delta: number) {
    const size = rows.length;
    if (size === 0) return;
    active = (active + delta + size) % size;
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      // Esc limpa a busca antes de fechar: dá para corrigir sem sair.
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
      void choose();
    }
  }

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
</script>

<svelte:window onkeydown={onKeydown} />

<div class="overlay">
  <button class="backdrop" aria-label="Fechar" onclick={onclose}></button>

  <div
    class="palette"
    role="dialog"
    aria-modal="true"
    aria-label="Adicionar cards à sessão"
  >
    <div class="head">
      <span class="session">{session.title || 'Sessão sem título'}</span>
      <span class="count">{attached.length} cards nesta sessão</span>
    </div>
    <input
      class="search"
      bind:this={inputEl}
      bind:value={q}
      oninput={() => (active = 0)}
      placeholder="Buscar card do acervo…"
      aria-label="Buscar card do acervo"
      use:autofocus
    />
    <ul class="list">
      {#each rows as row, i (row.task.id)}
        <li>
          <button
            class="item"
            class:active={i === active}
            onclick={() => {
              active = i;
              void choose(i);
            }}
            onmouseenter={() => (active = i)}
          >
            <span class="text">
              {#each segments(row.task.title, row.indices) as part}{#if part.hit}<mark
                    >{part.text}</mark
                  >{:else}{part.text}{/if}{/each}
            </span>
            <span class="meta">{row.meta}</span>
          </button>
        </li>
      {:else}
        <li class="empty">
          {q.trim() ? 'Nada encontrado no acervo' : 'Todos os cards já estão nesta sessão'}
        </li>
      {/each}
    </ul>
    <p class="hint">Enter adiciona e continua aqui · Esc fecha</p>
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

  .head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 16px 0;
  }

  .session {
    font-size: 13px;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .count {
    flex: none;
    color: var(--muted);
    font-size: 11px;
  }

  .search {
    width: 100%;
    border: none;
    border-radius: 0;
    border-bottom: 1px solid var(--border);
    padding: 12px 16px;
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
    max-height: 46vh;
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

  .hint {
    margin: 0;
    padding: 8px 16px 12px;
    border-top: 1px solid var(--border);
    color: var(--muted);
    font-size: 11px;
  }
</style>
