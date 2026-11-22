<script lang="ts">
  /**
   * Resumo de combate: bônus, dados, tipo de dano, alcance e resistência.
   *
   * É o mesmo componente para monstro, magia e arma — o resumo já chega pronto
   * do servidor, então aqui só se escolhe o que cabe: no card cabe uma linha
   * (`compact`); na ficha aberta, uma linha por golpe com o nome na frente.
   */
  import {
    combatCheckText,
    combatRangeText,
    damageTypeColor,
    damageTypeText,
    resolveDamage,
  } from '../combat.js';
  import type { CombatStat } from '../types';

  let {
    stats,
    density = 'full',
    summonLevel = 0,
    label = '',
    showRange = true,
    class: className = '',
  }: {
    stats: (CombatStat | null | undefined)[];
    /** `compact` cabe no card; `full` é a lista da ficha aberta. */
    density?: 'compact' | 'full';
    /** Nível do espaço usado num convocado (resolve o dano da fórmula). */
    summonLevel?: number;
    /** Rótulo de acessibilidade da lista. */
    label?: string;
    /** `false` quando a tela já imprime o alcance por conta própria. */
    showRange?: boolean;
    class?: string;
  } = $props();

  const rows = $derived(stats.filter((stat): stat is CombatStat => !!stat));
  const range = $derived(showRange ? combatRangeText : () => '');
</script>

{#snippet pieces(stat: CombatStat)}
  {#if combatCheckText(stat)}
    <span class="check" title={stat.dc ? 'CD do teste de resistência' : 'Bônus de ataque'}>
      {combatCheckText(stat)}
    </span>
  {/if}
  {#if stat.damage}
    <span class="dice" title="Dano">{resolveDamage(stat.damage, summonLevel)}</span>
  {/if}
  {#each stat.damage_types as type (type)}
    <span class="type" style="--c: {damageTypeColor(type)}">{damageTypeText(type)}</span>
  {/each}
  {#if range(stat.range)}
    <span class="range" title="Alcance">{range(stat.range)}</span>
  {/if}
  {#if stat.note}
    <span class="note">{stat.note}</span>
  {/if}
{/snippet}

{#if rows.length > 0}
  {#if density === 'compact'}
    <!-- Card: dentro de um botão, então só spans (um <ul> ali seria inválido). -->
    <span class="combat compact {className}" role="list" aria-label={label || 'Resumo de combate'}>
      {#each rows as stat (stat.from + stat.name)}
        <span class="line" role="listitem">
          {@render pieces(stat)}
        </span>
      {/each}
    </span>
  {:else}
    <ul class="combat full {className}" aria-label={label || 'Resumo de combate'}>
      {#each rows as stat (stat.from + stat.name)}
        <li>
          <span class="name">{stat.name}</span>
          {@render pieces(stat)}
        </li>
      {/each}
    </ul>
  {/if}
{/if}

<style>
  .combat {
    display: flex;
    flex-direction: column;
    gap: 3px;
    margin: 0;
    padding: 0;
  }

  .compact {
    display: block;
  }

  .compact .line,
  li {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 5px;
    line-height: 1.5;
  }

  /* Card: uma linha só, cortada com reticências se não couber. */
  .compact .line {
    flex-wrap: nowrap;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    font-size: 11px;
  }

  /* O último pedaço (nota, fórmula) encolhe e reticencia em vez de vazar. */
  .compact .line > :last-child {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .full li {
    font-size: 12px;
  }

  .name {
    font-weight: 600;
  }

  /* O número que se procura no meio da rodada vem primeiro e em destaque. */
  .check {
    padding: 0 4px;
    border-radius: 4px;
    background: color-mix(in srgb, var(--accent) 16%, transparent);
    color: var(--accent);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .dice {
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .type {
    padding: 0 5px;
    border-radius: 4px;
    background: color-mix(in srgb, var(--c) 20%, transparent);
    color: var(--c);
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.02em;
    text-transform: uppercase;
  }

  .compact .type {
    font-size: 9px;
  }

  .range,
  .note {
    color: var(--muted);
  }

  .note {
    font-size: 10px;
    font-style: italic;
  }
</style>
