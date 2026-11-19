<script lang="ts">
  import { store } from '../store.svelte.js';
  import Icon from './Icon.svelte';
  import Select from './Select.svelte';
  import FuzzySelect from './FuzzySelect.svelte';
  import { CONDITIONS, conditionLabel } from '../dnd';
  import type { CombatCondition, Combatant } from '../types';

  /**
   * Painel do combate: a lista de iniciativa com PV, o turno e a rodada.
   *
   * Lê tudo do store (o combate vive no servidor, então a mesa no tablet e o
   * notebook do mestre mostram a mesma ordem). O dano roda no servidor porque
   * é ele que consome o PV temporário e leva o PV do PC de volta para a ficha.
   */

  const combat = $derived(store.activeCombat);
  const units = $derived(store.combatantsByInitiative);
  const standing = $derived(store.combatStanding);
  const fullscreen = $derived(store.combatLayout === 'fullscreen');

  /** Dano digitado por combatente (o campo é a fonte da verdade até o Enter). */
  let drafts = $state<Record<string, string>>({});
  /** Menu de contexto da linha (botão direito). */
  let rowMenu = $state<{ unit: Combatant; x: number; y: number } | null>(null);
  /** Menu do cabeçalho. */
  let menuOpen = $state(false);
  /** Combatente com o seletor de condições aberto. */
  let conditionsFor = $state<string | null>(null);
  /** Rodadas da condição que será adicionada (vazio = até tirar). */
  let conditionRounds = $state<number | null>(null);
  /** Adicionar criatura ao combate. */
  let adding = $state(false);
  let addKind = $state<'monster' | 'character' | 'npc'>('monster');
  let addQuantity = $state(1);
  let npcName = $state('');
  let npcHp = $state(1);
  let npcAc = $state(10);
  let characterPick = $state<string | null>(null);

  const characterOptions = $derived(
    store.campaignCharacters
      .filter((character) => !store.combatants.some((unit) => unit.character_id === character.id))
      .map((character) => ({ value: character.id, label: `${character.name}${character.class ? ` · ${character.class}` : ''}` })),
  );
  const monsterOptions = $derived(
    store.bestiary
      .filter((monster) => !monster.archived)
      .map((monster) => ({
        id: monster.id,
        label: `${monster.name}${monster.cr ? ` · CR ${monster.cr}` : ''}`,
      })),
  );

  function percent(unit: Combatant): number {
    if (unit.hp_max <= 0) return unit.hp_current > 0 ? 1 : 0;
    return Math.max(0, Math.min(1, unit.hp_current / unit.hp_max));
  }

  /** Rótulo da barra: verde por padrão, âmbar no meio, vermelho no fim. */
  function barClass(unit: Combatant): string {
    const value = percent(unit);
    if (value <= 0.25) return 'low';
    if (value <= 0.6) return 'mid';
    return '';
  }

  async function applyDamage(unit: Combatant) {
    const raw = drafts[unit.id]?.trim();
    if (!raw) return;
    const amount = Number.parseInt(raw.replace(/^\+/, ''), 10);
    drafts = { ...drafts, [unit.id]: '' };
    if (!Number.isFinite(amount) || amount <= 0) return;
    // "+" na frente cura; o resto é dano.
    await store.changeCombatantHp(unit.id, Math.abs(amount), raw.startsWith('+'));
  }

  function clearDraftOnEscape(event: KeyboardEvent, unit: Combatant) {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    drafts = { ...drafts, [unit.id]: '' };
    (event.currentTarget as HTMLInputElement).blur();
  }

  function saveInitiative(unit: Combatant, event: Event) {
    const value = Number.parseInt((event.currentTarget as HTMLInputElement).value, 10);
    if (!Number.isFinite(value) || value === unit.initiative) return;
    void store.updateCombatant(unit.id, { initiative: value });
  }

  function saveName(unit: Combatant, event: Event) {
    const value = (event.currentTarget as HTMLInputElement).value.trim();
    if (!value || value === unit.name) return;
    void store.updateCombatant(unit.id, { name: value });
  }

  /** Abre a ficha do PC ou o stat block do monstro. */
  function openUnit(unit: Combatant) {
    if (unit.kind === 'pc' && unit.character_id) {
      void store.openCharacter(unit.character_id);
    } else if (unit.monster_id) {
      void store.openMonster(unit.monster_id);
    }
  }

  function openRowMenu(event: MouseEvent, unit: Combatant) {
    event.preventDefault();
    rowMenu = {
      unit,
      x: Math.max(8, Math.min(event.clientX, window.innerWidth - 220)),
      y: Math.max(8, Math.min(event.clientY, window.innerHeight - 160)),
    };
  }

  function toggleDefeated(unit: Combatant) {
    rowMenu = null;
    void store.updateCombatant(unit.id, { defeated: !unit.defeated });
  }

  function removeUnit(unit: Combatant) {
    rowMenu = null;
    if (!confirm(`Tirar ${unit.name} do combate? A ficha e o monstro ficam.`)) return;
    void store.removeCombatant(unit.id);
  }

  /** Liga/desliga uma condição do combatente. */
  function toggleCondition(unit: Combatant, key: string) {
    const current = unit.conditions ?? [];
    const has = current.some((condition) => condition.key === key);
    // Campo de número vazio chega como `null`: a condição fica sem prazo.
    const rounds =
      conditionRounds !== null && Number.isFinite(conditionRounds) && conditionRounds > 0
        ? Math.round(conditionRounds)
        : null;
    const next: CombatCondition[] = has
      ? current.filter((condition) => condition.key !== key)
      : [...current, { key, rounds }];
    void store.updateCombatant(unit.id, { conditions: next });
  }

  function removeCondition(unit: Combatant, key: string) {
    void store.updateCombatant(unit.id, {
      conditions: (unit.conditions ?? []).filter((condition) => condition.key !== key),
    });
  }

  function openConditions(unit: Combatant) {
    conditionsFor = conditionsFor === unit.id ? null : unit.id;
    conditionRounds = null;
  }

  async function addMonster(id: string) {
    await store.addCombatant({ monster_id: id, quantity: addQuantity });
    addQuantity = 1;
  }

  async function addCharacter(id: string) {
    await store.addCombatant({ character_id: id });
  }

  async function addNpc(event: SubmitEvent) {
    event.preventDefault();
    const name = npcName.trim();
    if (!name) return;
    await store.addCombatant({ name, hp_max: npcHp, ac: npcAc });
    npcName = '';
    npcHp = 1;
    npcAc = 10;
  }

  function toggleAdding() {
    adding = !adding;
    if (adding && store.bestiary.length === 0) void store.loadBestiary();
  }

  async function finish() {
    menuOpen = false;
    if (!confirm('Encerrar o combate? Ele fica no histórico da sessão.')) return;
    await store.finishCombat();
  }

  async function discard() {
    menuOpen = false;
    if (combat && confirm('Apagar este combate (sem histórico)?')) {
      await store.discardCombat(combat.id);
    }
  }
</script>

{#if combat && store.combatOpen}
  <aside class="combat" class:full={fullscreen} aria-label="Combate {combat.name}">
    <header>
      <span class="round" title="Rodada atual">Rodada {combat.round}</span>
      <span class="title">
        <input
          class="name"
          value={combat.name}
          aria-label="Nome do combate"
          onchange={(event) => {
            const name = (event.currentTarget as HTMLInputElement).value.trim();
            if (name && name !== combat.name) void store.setCombatName(combat.id, name);
          }}
        />
        <small>
          {standing.standing} de {standing.total} em pé
          {#if combat.session_id}
            · sessão
          {/if}
        </small>
      </span>
      <button
        class="ghost mini"
        title="Ações do combate"
        aria-label="Ações do combate"
        onclick={() => (menuOpen = !menuOpen)}
      >
        ⋯
      </button>
      <button
        class="ghost mini"
        title="Fechar o painel (o combate continua)"
        aria-label="Fechar o painel do combate"
        onclick={() => store.closeCombatPanel()}
      >
        ×
      </button>
    </header>

    <div class="list">
      {#each units as unit (unit.id)}
        {@const isTurn = unit.id === combat.turn_combatant_id}
        <div
          class="unit"
          class:cur={isTurn}
          class:down={unit.defeated}
          role="group"
          aria-label="{unit.name}, iniciativa {unit.initiative}"
          oncontextmenu={(event) => openRowMenu(event, unit)}
        >
          <div class="head">
            <input
              class="init"
              type="number"
              value={unit.initiative}
              title="Iniciativa (empate desempata pelo bônus de Destreza)"
              aria-label="Iniciativa de {unit.name}"
              onchange={(event) => saveInitiative(unit, event)}
              onkeydown={(event) =>
                event.key === 'Enter' && (event.currentTarget as HTMLInputElement).blur()}
            />
            <input
              class="nm"
              value={unit.name}
              title="Renomear (botão direito abre as ações da linha)"
              aria-label="Nome de {unit.name}"
              onchange={(event) => saveName(unit, event)}
              onkeydown={(event) =>
                event.key === 'Enter' && (event.currentTarget as HTMLInputElement).blur()}
            />
            {#if unit.kind === 'pc'}
              <span class="tag">PC</span>
            {/if}
            <span class="ac" title="Classe de armadura">CA {unit.ac}</span>
            {#if unit.monster_id || unit.kind === 'pc'}
              <button
                class="ghost mini open-unit"
                title="Abrir a ficha"
                aria-label="Abrir a ficha de {unit.name}"
                onclick={() => openUnit(unit)}
              >
                <Icon name={unit.kind === 'pc' ? 'shield' : 'card'} size="0.85em" />
              </button>
            {/if}
            {#each unit.conditions ?? [] as condition (condition.key)}
              <span class="cond">
                {conditionLabel(condition.key)}
                {#if condition.rounds !== null && condition.rounds !== undefined}
                  · {condition.rounds}
                {/if}
                <button
                  class="cond-x"
                  title="Tirar {conditionLabel(condition.key)}"
                  aria-label="Tirar {conditionLabel(condition.key)} de {unit.name}"
                  onclick={() => removeCondition(unit, condition.key)}
                >
                  ×
                </button>
              </span>
            {/each}
            <button
              class="ghost mini cond-add"
              title="Condições"
              aria-label="Condições de {unit.name}"
              aria-expanded={conditionsFor === unit.id}
              onclick={() => openConditions(unit)}
            >
              +
            </button>
          </div>

          <div class="body">
            <span
              class="bar"
              class:mid={barClass(unit) === 'mid'}
              class:low={barClass(unit) === 'low'}
            >
              <i style="width: {percent(unit) * 100}%"></i>
            </span>
            <span class="hp"><b>{unit.hp_current}</b>/{unit.hp_max}</span>
            {#if unit.hp_temp > 0}
              <span class="temp" title="PV temporário">+{unit.hp_temp}</span>
            {/if}
            {#if unit.defeated}
              <button class="mini back" title="Voltar ao combate" onclick={() => toggleDefeated(unit)}>
                voltar
              </button>
            {:else}
              <div class="dmg">
                <button class="mini" title="5 de dano" onclick={() => void store.changeCombatantHp(unit.id, 5)}>−5</button>
                <button class="mini" title="1 de dano" onclick={() => void store.changeCombatantHp(unit.id, 1)}>−1</button>
                <input
                  class="dmg-input"
                  inputmode="numeric"
                  placeholder="dano"
                  aria-label="Dano em {unit.name} (+ para curar)"
                  bind:value={drafts[unit.id]}
                  onkeydown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      void applyDamage(unit);
                    } else {
                      clearDraftOnEscape(event, unit);
                    }
                  }}
                  onblur={() => void applyDamage(unit)}
                />
                <button class="mini" title="5 de cura" onclick={() => void store.changeCombatantHp(unit.id, 5, true)}>+5</button>
              </div>
            {/if}
          </div>

          {#if conditionsFor === unit.id}
            <div class="conditions">
              <label class="rounds">
                Rodadas
                <input
                  type="number"
                  min="1"
                  placeholder="sem prazo"
                  bind:value={conditionRounds}
                  aria-label="Rodadas da nova condição"
                />
              </label>
              <div class="cond-grid">
                {#each CONDITIONS as condition (condition.key)}
                  {@const active = (unit.conditions ?? []).some((item) => item.key === condition.key)}
                  <button
                    class="cond-option"
                    class:on={active}
                    aria-pressed={active}
                    onclick={() => toggleCondition(unit, condition.key)}
                  >
                    {condition.label}
                  </button>
                {/each}
              </div>
            </div>
          {/if}
        </div>
      {:else}
        <p class="empty">Nenhum combatente. Adicione monstros e fichas abaixo.</p>
      {/each}
    </div>

    {#if adding}
      <div class="add">
        <Select
          ariaLabel="O que adicionar"
          compact
          options={[
            { value: 'monster', label: 'Monstro do bestiário' },
            { value: 'character', label: 'Ficha de PC' },
            { value: 'npc', label: 'NPC avulso' },
          ]}
          bind:value={addKind}
        />
        {#if addKind === 'monster'}
          <div class="add-row">
            <input
              class="qty"
              type="number"
              min="1"
              aria-label="Quantos entram"
              bind:value={addQuantity}
            />
            <FuzzySelect
              options={monsterOptions}
              placeholder="Adicionar monstro do bestiário"
              emptyText="Nenhum monstro encontrado"
              onSelect={(id) => void addMonster(id)}
            />
          </div>
        {:else if addKind === 'character'}
          <Select
            ariaLabel="Ficha que entra no combate"
            placeholder={characterOptions.length
              ? 'Escolher ficha'
              : 'Todos os PCs já estão no combate'}
            options={characterOptions}
            bind:value={characterPick}
            onchange={(id) => {
              characterPick = null;
              if (id) void addCharacter(id);
            }}
          />
        {:else}
          <form class="add-row" onsubmit={addNpc}>
            <input
              class="npc-name"
              placeholder="Nome do NPC"
              aria-label="Nome do NPC"
              bind:value={npcName}
            />
            <input class="qty" type="number" min="1" aria-label="PV" title="PV" bind:value={npcHp} />
            <input class="qty" type="number" min="0" aria-label="CA" title="CA" bind:value={npcAc} />
            <button type="submit" class="primary mini" disabled={!npcName.trim()}>Entrar</button>
          </form>
        {/if}
      </div>
    {/if}

    <footer>
      <button class="primary" onclick={() => void store.advanceTurn()} disabled={standing.standing === 0}>
        Próximo <Icon name="chevron-right" size="0.9em" />
      </button>
      <button onclick={() => void store.nextRound()}>Nova rodada</button>
      <span class="spacer"></span>
      <button class="ghost" class:on={adding} title="Adicionar criatura" onclick={toggleAdding}>
        <Icon name="plus" size="1em" />
      </button>
    </footer>
  </aside>
{/if}

{#if menuOpen && combat}
  <button class="menu-backdrop" aria-label="Fechar menu" onclick={() => (menuOpen = false)}></button>
  <div class="context-menu" role="menu" aria-label="Ações do combate">
    <button role="menuitem" onclick={() => { menuOpen = false; void store.rollMonstersInitiative(); }}>
      <Icon name="restore" size="1em" /> Rolar iniciativa dos monstros
    </button>
    <button role="menuitem" onclick={() => void finish()}>
      <Icon name="check" size="1em" /> Encerrar combate
    </button>
    <button role="menuitem" class="danger" onclick={() => void discard()}>
      <Icon name="trash" size="1em" /> Apagar combate
    </button>
  </div>
{/if}

{#if rowMenu}
  <button class="menu-backdrop" aria-label="Fechar menu" onclick={() => (rowMenu = null)}></button>
  <div
    class="context-menu"
    role="menu"
    aria-label="Ações de {rowMenu.unit.name}"
    style="left: {rowMenu.x}px; top: {rowMenu.y}px"
  >
    <button role="menuitem" onclick={() => toggleDefeated(rowMenu!.unit)}>
      <Icon name="restore" size="1em" />
      {rowMenu.unit.defeated ? 'Voltar ao combate' : 'Tirar do turno'}
    </button>
    <button role="menuitem" onclick={() => { const unit = rowMenu!.unit; rowMenu = null; void store.rerollInitiative(unit.id); }}>
      <Icon name="repeat" size="1em" /> Rolar iniciativa
    </button>
    <button role="menuitem" class="danger" onclick={() => removeUnit(rowMenu!.unit)}>
      <Icon name="trash" size="1em" /> Tirar do combate
    </button>
  </div>
{/if}

<style>
  .combat {
    position: fixed;
    z-index: 90;
    display: flex;
    flex-direction: column;
    background: var(--panel);
    border: 1px solid color-mix(in srgb, var(--accent) 30%, var(--border));
    box-shadow: 0 18px 60px rgba(0, 0, 0, 0.45);
    overflow: hidden;
  }

  /* Painel lateral: a mesa (notas, fichas) continua visível à esquerda. */
  .combat:not(.full) {
    top: 12px;
    right: 12px;
    bottom: 12px;
    width: 368px;
    border-radius: 12px;
  }

  /* Tela cheia: o combate ocupa a janela e a lista vira uma coluna legível
     (linha de 1000px de largura não se lê de relance). */
  .combat.full {
    inset: 0;
  }

  .combat.full > * {
    width: 100%;
    max-width: 820px;
    margin-inline: auto;
  }

  /* Em tela estreita o painel vira a tela: 368px não cabe com a mesa. */
  @media (max-width: 720px) {
    .combat:not(.full) {
      inset: 6px;
      width: auto;
      border-radius: 12px;
    }
  }

  header {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 9px 10px;
    border-bottom: 1px solid var(--border);
    background: var(--panel-2);
  }

  .round {
    flex: none;
    padding: 2px 8px;
    border: 1px solid color-mix(in srgb, var(--accent) 40%, transparent);
    border-radius: 999px;
    color: var(--accent);
    font-size: 11px;
    font-weight: 600;
    white-space: nowrap;
  }

  .title {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
    line-height: 1.25;
  }

  .title small {
    color: var(--muted);
    font-size: 11px;
  }

  .name {
    width: 100%;
    padding: 1px 4px;
    border: 1px solid transparent;
    border-radius: 6px;
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: 13.5px;
    font-weight: 600;
  }

  .name:hover,
  .name:focus {
    border-color: var(--border);
    background: var(--panel);
  }

  .list {
    flex: 1;
    overflow-y: auto;
  }

  /* Cada criatura: nome na primeira faixa, PV e dano na segunda. */
  .unit {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 7px 10px;
    border-bottom: 1px solid color-mix(in srgb, var(--border) 60%, transparent);
  }

  .unit .head,
  .unit .body {
    display: flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
  }

  /* A barra toma o espaço que sobra na faixa do PV. */
  .unit .body .bar {
    flex: 1;
    min-width: 40px;
  }

  .unit.cur {
    background: color-mix(in srgb, var(--accent) 10%, transparent);
    box-shadow: inset 2px 0 0 var(--accent);
  }

  .unit.down {
    opacity: 0.45;
  }

  .init {
    width: 34px;
    padding: 3px 2px;
    border: 1px solid transparent;
    border-radius: 6px;
    background: transparent;
    color: var(--muted);
    font: inherit;
    font-size: 13px;
    font-weight: 700;
    text-align: center;
    -moz-appearance: textfield;
    appearance: textfield;
  }

  .init::-webkit-inner-spin-button,
  .init::-webkit-outer-spin-button {
    margin: 0;
    -webkit-appearance: none;
    appearance: none;
  }

  .init:hover,
  .init:focus {
    border-color: var(--border);
    background: var(--panel-2);
    color: var(--text);
  }

  .unit.cur .init {
    color: var(--accent);
  }

  .nm {
    flex: 1;
    min-width: 40px;
    padding: 1px 3px;
    border: 1px solid transparent;
    border-radius: 5px;
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: 12.5px;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .nm:hover,
  .nm:focus {
    border-color: var(--border);
    background: var(--panel-2);
  }

  .tag {
    flex: none;
    padding: 0 4px;
    border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
    border-radius: 4px;
    color: var(--accent);
    font-size: 9.5px;
    font-weight: 600;
  }

  .bar {
    height: 5px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--text) 10%, transparent);
    overflow: hidden;
  }

  .bar i {
    display: block;
    height: 100%;
    border-radius: 999px;
    background: color-mix(in srgb, var(--text) 45%, transparent);
    transition: width 0.15s ease;
  }

  .bar.mid i {
    background: var(--warn);
  }

  .bar.low i {
    background: var(--danger);
  }

  .hp {
    flex: none;
    min-width: 44px;
    color: var(--muted);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    text-align: right;
    white-space: nowrap;
  }

  .hp b {
    color: var(--text);
    font-weight: 600;
  }

  .temp {
    flex: none;
    padding: 0 4px;
    border: 1px solid color-mix(in srgb, var(--accent) 40%, transparent);
    border-radius: 4px;
    color: var(--accent);
    font-size: 10px;
  }

  .ac {
    flex: none;
    color: var(--muted);
    font-size: 10px;
    white-space: nowrap;
  }

  .dmg {
    display: flex;
    align-items: center;
    gap: 3px;
    flex: none;
    margin-left: 2px;
  }

  .back {
    flex: none;
    margin-left: auto;
  }

  .dmg-input {
    width: 48px;
    padding: 3px 2px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--panel-2);
    color: var(--text);
    font: inherit;
    font-size: 12px;
    text-align: center;
  }

  .unit.cur .dmg-input {
    border-color: color-mix(in srgb, var(--accent) 55%, transparent);
  }

  .dmg-input::placeholder {
    color: var(--muted);
  }

  /* Condições: chips na linha do nome e o seletor abaixo da linha. */
  .cond {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    flex: none;
    padding: 0 2px 0 4px;
    border: 1px solid var(--border);
    border-radius: 4px;
    background: var(--panel-2);
    color: var(--muted);
    font-size: 10px;
    font-weight: 500;
  }

  .cond-x {
    padding: 0 2px;
    border: none;
    background: transparent;
    color: var(--muted);
    font-size: 11px;
    line-height: 1;
  }

  .cond-x:hover {
    background: transparent;
    border: none;
    color: var(--text);
  }

  .cond-add {
    flex: none;
    padding: 0 5px;
    font-size: 11px;
  }

  .conditions {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel-2);
  }

  .rounds {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--muted);
    font-size: 11px;
  }

  .rounds input {
    width: 84px;
    padding: 2px 6px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--panel);
    color: var(--text);
    font: inherit;
    font-size: 11px;
  }

  .cond-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .cond-option {
    padding: 2px 7px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 400;
  }

  .cond-option.on {
    --btn-bg: color-mix(in srgb, var(--accent) 22%, transparent);
    --btn-border: color-mix(in srgb, var(--accent) 55%, transparent);
    --btn-fg: var(--text);
  }

  .add {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px 10px;
    border-top: 1px solid var(--border);
    background: var(--panel-2);
  }

  .add-row {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .add-row .qty {
    width: 52px;
    flex: none;
  }

  .add-row .npc-name {
    flex: 1;
    min-width: 80px;
  }

  .qty,
  .npc-name {
    padding: 4px 6px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--panel);
    color: var(--text);
    font: inherit;
    font-size: 12px;
  }

  footer {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 9px 10px;
    border-top: 1px solid var(--border);
    background: var(--panel-2);
  }

  .spacer {
    flex: 1;
  }

  footer .ghost.on {
    --btn-bg: color-mix(in srgb, var(--accent) 18%, transparent);
    --btn-border: color-mix(in srgb, var(--accent) 45%, transparent);
    --btn-fg: var(--text);
  }

  .empty {
    margin: 0;
    padding: 24px 16px;
    color: var(--muted);
    font-size: 12px;
    text-align: center;
  }

  .mini {
    padding: 3px 6px;
    font-size: 11px;
  }

  .open-unit {
    flex: none;
    padding: 1px 3px;
  }

  .menu-backdrop {
    position: fixed;
    inset: 0;
    z-index: 1090;
    padding: 0;
    border: none;
    border-radius: 0;
    background: transparent;
    cursor: default;
  }

  .context-menu {
    position: fixed;
    z-index: 1100;
    min-width: 196px;
    display: flex;
    flex-direction: column;
    padding: 4px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--panel);
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.5);
  }

  /* O menu do cabeçalho não tem coordenada: ancora no canto de cima. */
  .context-menu:not([style]) {
    top: 48px;
    right: 14px;
  }

  .context-menu button {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 7px 9px;
    border: none;
    background: transparent;
    text-align: left;
  }

  .context-menu button:hover,
  .context-menu button:focus {
    border: none;
    background: var(--panel-2);
  }

  .context-menu .danger {
    color: var(--danger);
  }
</style>
