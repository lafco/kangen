<script lang="ts">
  import { store } from '../store.svelte.js';
  import { rankFuzzy } from '../fuzzy.js';
  import {
    ENVIRONMENTS,
    KINDS,
    SIZES,
    SIZE_ORDER,
    crText,
    crValue,
    environmentText,
    hpShort,
    kindText,
    monsterName,
    sizeText,
  } from '../bestiary.js';
  import type { MonsterSummary } from '../types';
  import CombatStrip from './CombatStrip.svelte';
  import Select from './Select.svelte';

  /**
   * Quantos cards por vez. Montar os 565 de uma vez trava a aba por segundos;
   * o botão "Mostrar mais" avança de página, e o contador deixa claro que a
   * lista continua — antes ela cortava em 240 em silêncio e parecia incompleta.
   */
  const PAGE = 120;
  let shown = $state(PAGE);

  /** Filtro novo volta para a primeira página. */
  $effect(() => {
    void [q, kind, size, environment, maxCr];
    shown = PAGE;
  });

  let q = $state('');
  let kind = $state('');
  let size = $state('');
  let environment = $state('');
  let maxCr = $state('');

  /** Faixas de ND para o filtro, do mais fraco ao mais forte. */
  const CR_STEPS: { value: string; label: string }[] = [
    { value: '0.125', label: 'até 1/8' },
    { value: '0.25', label: 'até 1/4' },
    { value: '0.5', label: 'até 1/2' },
    { value: '1', label: 'até 1' },
    { value: '2', label: 'até 2' },
    { value: '3', label: 'até 3' },
    { value: '5', label: 'até 5' },
    { value: '8', label: 'até 8' },
    { value: '11', label: 'até 11' },
    { value: '15', label: 'até 15' },
    { value: '20', label: 'até 20' },
    { value: '24', label: 'até 24' },
    { value: '30', label: 'até 30' },
  ];

  /** Tipos presentes no bestiário, na ordem em português. */
  const kinds = $derived(
    [...new Set(store.bestiary.map((monster) => monster.kind).filter(Boolean))].sort((a, b) =>
      kindText(a).localeCompare(kindText(b), 'pt-BR'),
    ),
  );

  /** Ambientes presentes no bestiário, na ordem em português. */
  const environments = $derived(
    [...new Set(store.bestiary.flatMap((monster) => monster.environment ?? []))].sort((a, b) =>
      environmentText(a).localeCompare(environmentText(b), 'pt-BR'),
    ),
  );

  const hasFilters = $derived(
    q.trim() !== '' || kind !== '' || size !== '' || environment !== '' || maxCr !== '',
  );

  /** Opções dos filtros: o Select do app, com o vazio como "todos". */
  const kindOptions = $derived([
    { value: '', label: 'Todo tipo' },
    ...kinds.map((value) => ({ value, label: KINDS[value] ?? value })),
  ]);

  const sizeOptions = [
    { value: '', label: 'Todo tamanho' },
    ...SIZE_ORDER.map((value) => ({ value, label: SIZES[value] ?? value })),
  ];

  const environmentOptions = $derived([
    { value: '', label: 'Todo ambiente' },
    ...environments.map((value) => ({ value, label: environmentText(value) })),
  ]);

  const crOptions = [
    { value: '', label: 'Todo ND' },
    ...CR_STEPS.map((step) => ({ value: step.value, label: `ND ${step.label}` })),
  ];

  /** Bestiário filtrado; a busca fuzzy só ordena o que sobrou. */
  const filtered = $derived.by(() => {
    const limit = maxCr === '' ? Number.POSITIVE_INFINITY : Number(maxCr);
    return store.bestiary
      .filter((monster) => (kind === '' ? true : monster.kind === kind))
      .filter((monster) => (size === '' ? true : monster.size.split('/').includes(size)))
      .filter((monster) =>
        environment === '' ? true : (monster.environment ?? []).includes(environment),
      )
      .filter((monster) => crValue(monster) <= limit)
      .sort(
        (a, b) =>
          crValue(a) - crValue(b) || a.name.localeCompare(b.name, 'pt-BR'),
      );
  });

  /** Tudo que casa com a busca, pelo nome em português e pelo do livro. */
  const matches = $derived(
    rankFuzzy(q, filtered, (monster) => monsterName(monster), 0, (monster) => monster.name),
  );

  /** Só a página que está na tela. */
  const rows = $derived(matches.slice(0, shown));

  function clearFilters() {
    q = '';
    kind = '';
    size = '';
    environment = '';
    maxCr = '';
  }

  /** Tipo e família, quando existem, na linha de meta. */
  function detail(monster: MonsterSummary): string {
    return [kindText(monster.kind), monster.family].filter(Boolean).join(' · ');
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
      id="bestiary-search"
      class="search"
      data-search="page"
      bind:value={q}
      placeholder="Buscar por nome…"
      aria-label="Buscar monstro por nome"
    />
    <Select class="auto" bind:value={kind} options={kindOptions} ariaLabel="Tipo de criatura" />
    <Select class="auto" bind:value={size} options={sizeOptions} ariaLabel="Tamanho" />
    <Select
      class="auto"
      bind:value={environment}
      options={environmentOptions}
      ariaLabel="Ambiente"
    />
    <Select
      class="auto"
      bind:value={maxCr}
      options={crOptions}
      ariaLabel="Nível de desafio máximo"
    />
    <span class="count">
      {#if hasFilters}
        {matches.length} de {store.bestiary.length}
      {:else}
        {store.bestiary.length} no bestiário
      {/if}
      {#if rows.length < matches.length}· {rows.length} na tela{/if}
    </span>
    {#if hasFilters}
      <button class="ghost" onclick={clearFilters}>Limpar</button>
    {/if}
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
        {@const nome = monsterName(match.item)}
        <li>
          <button
            class="monster"
            title="Abrir a ficha de {nome}"
            data-mesa-item={match.item.id}
            data-mesa-active={store.mesaActiveId === match.item.id ? '' : undefined}
            onclick={() => void store.openMonster(match.item.id)}
          >
          <div class="top">
            <span class="name">
              {#each segments(nome, match.indices) as part}{#if part.hit}<mark
                    >{part.text}</mark
                  >{:else}{part.text}{/if}{/each}
            </span>
            <span class="cr" title="Nível de desafio">{crText(match.item.cr)}</span>
          </div>
          <div class="meta">
            {#if match.item.size}
              <span class="size" title="Tamanho">{sizeText(match.item.size)}</span>
            {/if}
            <span class="detail">{detail(match.item)}</span>
          </div>
          <div class="stats">
            <span title="Classe de armadura">CA {match.item.ac}</span>
            <span title={match.item.hp_formula || 'Pontos de vida'}
              >{hpShort(match.item)}</span
            >
          </div>
          {#if match.item.combat_head}
            <CombatStrip
              stats={[match.item.combat_head]}
              density="compact"
              label="Golpe principal de {nome}"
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
  .bestiary {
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
    min-width: 0;
  }

  /* Duas linhas no máximo: nome longo não empurra CA/PV para fora do card. */
  .name {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    min-width: 0;
    overflow: hidden;
    overflow-wrap: anywhere;
    color: var(--text);
    font-size: 13px;
    font-weight: 600;
  }

  .cr {
    flex: none;
    color: var(--muted);
    font-size: 11px;
  }

  .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 5px;
    min-width: 0;
    color: var(--muted);
    font-size: 11px;
  }

  /* O selo de tamanho nunca estica o card: corta com reticências se faltar. */
  .size {
    flex: 0 1 auto;
    max-width: 100%;
    padding: 0 4px;
    border: 1px solid var(--border);
    border-radius: 4px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* Tipo e família numa linha só; o que sobrar fica nas reticências. */
  .detail {
    flex: 1 1 60px;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .stats {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    color: var(--muted);
    font-size: 11px;
  }

  .load-more {
    align-self: center;
    padding: 6px 14px;
    font-size: 12px;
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
