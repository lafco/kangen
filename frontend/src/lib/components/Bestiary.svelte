<script lang="ts">
  import { store } from '../store.svelte.js';
  import { rankFuzzy } from '../fuzzy.js';
  import type { MonsterSummary } from '../types';

  /** Máximo de monstros na lista (o bestiário inteiro passa disso). */
  const MAX = 120;

  let q = $state('');

  const rows = $derived(rankFuzzy(q, store.bestiary, (monster) => monster.name, MAX));

  /** Tipo e família, quando existem, na linha de meta. */
  function detail(monster: MonsterSummary): string {
    return [monster.kind, monster.family].filter(Boolean).join(' · ');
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

<div class="bestiary">
  <div class="toolbar">
    <input
      class="search"
      bind:value={q}
      placeholder="Buscar monstro por nome…"
      aria-label="Buscar monstro por nome"
    />
    <span class="count">
      {store.bestiary.length} no bestiário
      {#if q.trim() && rows.length < store.bestiary.length}· {rows.length} encontrados{/if}
    </span>
  </div>

  {#if store.bestiary.length === 0}
    <div class="empty">
      <p>Bestiário vazio.</p>
      <p class="hint">O bestiário global vem do import do Monster Manual 2024.</p>
    </div>
  {:else if rows.length === 0}
    <div class="empty"><p>Nenhum monstro com "{q.trim()}".</p></div>
  {:else}
    <ul class="list">
      {#each rows as match (match.item.id)}
        <li>
          <button
            class="monster"
            title="Abrir a ficha de {match.item.name}"
            onclick={() => void store.openMonster(match.item.id)}
          >
          <div class="top">
            <span class="name">
              {#each segments(match.item.name, match.indices) as part}{#if part.hit}<mark
                    >{part.text}</mark
                  >{:else}{part.text}{/if}{/each}
            </span>
            <span class="cr" title="Nível de desafio">CR {match.item.cr}</span>
          </div>
          <div class="meta">
            {#if match.item.size}<span class="size">{match.item.size}</span>{/if}
            <span>{detail(match.item)}</span>
          </div>
          <div class="stats">
            <span title="Classe de armadura">CA {match.item.ac}</span>
            <span title="Pontos de vida">{match.item.hp_average} PV</span>
            {#if match.item.xp > 0}<span>{match.item.xp} XP</span>{/if}
          </div>
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .bestiary {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-height: 0;
  }

  .toolbar {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .toolbar .search {
    max-width: 300px;
  }

  .count {
    color: var(--muted);
    font-size: 12px;
  }

  .list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    gap: 8px;
    align-items: start;
  }

  .monster {
    --btn-bg: var(--panel-2);
    --btn-bg-hover: color-mix(in srgb, var(--text) 8%, var(--panel-2));
    --btn-border: var(--border);
    --btn-fg: var(--text);
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 3px;
    width: 100%;
    padding: 8px 10px;
    border-radius: 8px;
    font-size: 12px;
    font-weight: 400;
    text-align: left;
    white-space: normal;
  }

  .top {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }

  .name {
    color: var(--text);
    font-size: 13px;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .cr {
    flex: none;
    color: var(--muted);
    font-size: 11px;
  }

  .meta {
    display: flex;
    gap: 5px;
    color: var(--muted);
    font-size: 11px;
  }

  .size {
    padding: 0 4px;
    border: 1px solid var(--border);
    border-radius: 4px;
  }

  .stats {
    display: flex;
    gap: 10px;
    color: var(--muted);
    font-size: 11px;
  }

  mark {
    padding: 0;
    background: transparent;
    color: var(--accent);
  }

  .empty {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 24px;
    border: 1px dashed var(--border);
    border-radius: 12px;
    color: var(--muted);
    text-align: center;
  }

  .empty p {
    margin: 0;
  }

  .hint {
    font-size: 12px;
    opacity: 0.75;
  }
</style>
