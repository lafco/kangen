<script lang="ts">
  import { store } from '../store.svelte.js';
  import { rankFuzzy } from '../fuzzy.js';
  import {
    SCHOOL_ORDER,
    castingTimeText,
    castingTimeTrigger,
    levelShort,
    rangeText,
    schoolText,
  } from '../spells.js';
  import type { SpellSummary } from '../types';
  import CombatStrip from './CombatStrip.svelte';
  import Select from './Select.svelte';

  /**
   * Quantas magias por vez. As 393 do livro numa página só deixam a aba lenta
   * pra abrir; o botão "Mostrar mais" avança de página.
   */
  const PAGE = 120;
  let shown = $state(PAGE);

  let q = $state('');
  let level = $state('');
  let school = $state('');
  let concentration = $state(false);
  let ritual = $state(false);

  /** Filtro novo volta para a primeira página. */
  $effect(() => {
    void [q, level, school, concentration, ritual];
    shown = PAGE;
  });

  /** Níveis presentes no catálogo, do truque ao 9º. */
  const levels = $derived(
    [...new Set(store.spells.map((spell) => spell.level))].sort((a, b) => a - b),
  );

  const hasFilters = $derived(
    q.trim() !== '' || level !== '' || school !== '' || concentration || ritual,
  );

  /** Opções dos filtros: o Select do app, com o vazio como "todos". */
  const levelOptions = $derived([
    { value: '', label: 'Todo nível' },
    ...levels.map((value) => ({ value: String(value), label: levelShort(value) })),
  ]);

  const schoolOptions = [
    { value: '', label: 'Toda escola' },
    ...SCHOOL_ORDER.map((value) => ({ value, label: schoolText(value) })),
  ];

  /** Catálogo filtrado; a busca fuzzy só ordena o que sobrou. */
  const filtered = $derived.by(() =>
    store.spells
      .filter((spell) => (level === '' ? true : String(spell.level) === level))
      .filter((spell) => (school === '' ? true : spell.school === school))
      .filter((spell) => !concentration || spell.concentration)
      .filter((spell) => !ritual || spell.ritual),
  );

  /** A busca olha o catálogo inteiro, não só a página. */
  const matches = $derived(rankFuzzy(q, filtered, (spell) => spell.name, 0));

  const rows = $derived(matches.slice(0, shown));

  function clearFilters() {
    q = '';
    level = '';
    school = '';
    concentration = false;
    ritual = false;
  }

  /** Tempo de conjuração em português, na linha de meta. */
  function detail(spell: SpellSummary): string {
    return castingTimeText(spell.casting_time);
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

<div class="spells">
  <div class="toolbar">
    <input
      id="spell-search"
      class="search"
      data-search="page"
      bind:value={q}
      placeholder="Buscar por nome…"
      aria-label="Buscar magia por nome"
    />
    <Select class="auto" bind:value={level} options={levelOptions} ariaLabel="Nível da magia" />
    <Select class="auto" bind:value={school} options={schoolOptions} ariaLabel="Escola de magia" />
    <button
      type="button"
      class="chip"
      class:on={concentration}
      aria-pressed={concentration}
      title="Mostrar só magias que exigem concentração"
      onclick={() => (concentration = !concentration)}
    >
      Concentração
    </button>
    <button
      type="button"
      class="chip"
      class:on={ritual}
      aria-pressed={ritual}
      title="Mostrar só magias que podem ser conjuradas como ritual"
      onclick={() => (ritual = !ritual)}
    >
      Ritual
    </button>
    <span class="count">
      {#if hasFilters}
        {matches.length} de {store.spells.length}
      {:else}
        {store.spells.length} no catálogo
      {/if}
      {#if rows.length < matches.length}· {rows.length} na tela{/if}
    </span>
    {#if hasFilters}
      <button class="ghost" onclick={clearFilters}>Limpar</button>
    {/if}
  </div>

  {#if store.spells.length === 0}
    <div class="empty">
      <p>Catálogo de magias vazio.</p>
      <p class="hint">
        O catálogo global vem do import do Player's Handbook
        (<code>scripts/import-spells.py</code>).
      </p>
    </div>
  {:else if rows.length === 0}
    <div class="empty"><p>Nenhuma magia com esses filtros.</p></div>
  {:else}
    <ul class="list">
      {#each rows as match (match.item.id)}
        {@const cast = castingTimeTrigger(match.item.casting_time)}
        <li>
          <button
            class="spell"
            title="Abrir a ficha de {match.item.name}"
            onclick={() => void store.openSpell(match.item.id)}
          >
            <div class="top">
              <span class="name">
                {#each segments(match.item.name, match.indices) as part}{#if part.hit}<mark
                      >{part.text}</mark
                    >{:else}{part.text}{/if}{/each}
              </span>
              {#if match.item.translated_at}
                <span class="pt" title="Traduzida para português">PT</span>
              {/if}
              <span class="level" title="Nível">{levelShort(match.item.level)}</span>
            </div>
            <div class="meta">
              {#if match.item.school}
                <span class="school">{schoolText(match.item.school)}</span>
              {/if}
              <span>{detail(match.item)}</span>
            </div>
            <div class="stats">
              {#if cast && cast.tag}
                <span class="when" title={cast.text}>{cast.tag}</span>
              {/if}
              {#if match.item.range}
                <span title="Alcance">{rangeText(match.item.range)}</span>
              {/if}
              {#if match.item.concentration}
                <span title="Concentração">conc.</span>
              {/if}
              {#if match.item.ritual}
                <span title="Ritual">ritual</span>
              {/if}
            </div>
            {#if match.item.combat_head}
              <CombatStrip
                stats={[match.item.combat_head]}
                density="compact"
                showRange={false}
                class="card-combat"
                label="Combate de {match.item.name}"
              />
            {/if}
          </button>
        </li>
      {/each}
    </ul>
    {#if rows.length < matches.length}
      <button class="ghost load-more" onclick={() => (shown += PAGE)}>
        Mostrar mais {Math.min(PAGE, matches.length - rows.length)} de {matches.length -
          rows.length}
      </button>
    {/if}
  {/if}
</div>

<style>
  .spells {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-height: 0;
  }

  /* Mesma barra de filtros do board: busca, selects do app e "Limpar". */
  .toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .toolbar .search {
    flex: 1 1 180px;
    max-width: 260px;
  }

  /* Filtro de sim/não: um botão que acende, no mesmo formato dos selects ao
     lado. Com checkbox nativo o campo herdava a largura de 100% do app.css e
     passava por cima do rótulo. */
  /* Mesma altura e mesmo texto dos selects ao lado: só entram a cor de
     desligado e o acendimento. */
  .chip {
    --btn-fg: var(--muted);
    padding: 7px 9px;
    font-weight: 400;
  }

  .chip.on {
    --btn-bg: color-mix(in srgb, var(--accent) 16%, transparent);
    --btn-bg-hover: color-mix(in srgb, var(--accent) 24%, transparent);
    --btn-border: color-mix(in srgb, var(--accent) 55%, transparent);
    --btn-border-hover: color-mix(in srgb, var(--accent) 75%, transparent);
    --btn-fg: var(--accent);
    font-weight: 600;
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

  .spell {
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

  .level {
    flex: none;
    color: var(--muted);
    font-size: 11px;
  }

  .pt {
    flex: none;
    padding: 0 3px;
    border-radius: 3px;
    background: color-mix(in srgb, var(--accent) 18%, transparent);
    color: var(--accent);
    font-size: 9px;
    font-weight: 600;
    letter-spacing: 0.04em;
  }

  .meta {
    display: flex;
    gap: 5px;
    color: var(--muted);
    font-size: 11px;
  }

  .school {
    flex: none;
    padding: 0 4px;
    border: 1px solid var(--border);
    border-radius: 4px;
    white-space: nowrap;
  }

  .stats {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    color: var(--muted);
    font-size: 11px;
  }

  /* Quando a magia pode ser conjurada ("ao acertar", "ao cair"): é a
     condição que o livro imprime junto do tempo, em duas palavras. */
  .when {
    margin: -1px 0;
    padding: 0 4px;
    border-radius: 4px;
    background: color-mix(in srgb, var(--accent) 14%, transparent);
    color: var(--accent);
    white-space: nowrap;
  }

  .load-more {
    align-self: center;
    padding: 6px 14px;
    font-size: 12px;
  }

  /* O resumo de combate fica abaixo dos números, como terceira linha do card. */
  :global(.card-combat) {
    margin-top: 1px;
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
