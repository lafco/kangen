<script lang="ts">
  import { store } from '../store.svelte.js';
  import CombatStrip from './CombatStrip.svelte';
  import Icon from './Icon.svelte';
  import Select from './Select.svelte';
  import FuzzySelect from './FuzzySelect.svelte';
  import { CONDITIONS, conditionColor, conditionLabel, isSummon, summonStats } from '../dnd';
  import { monsterName } from '../bestiary.js';
  import type { Combatant } from '../types';

  /**
   * Painel do combate: a lista de iniciativa com PV, o turno e a rodada.
   *
   * O nome de cada criatura é só leitura: PC, NPC e monstro vêm dos cards do
   * acervo e do bestiário. O que se edita na linha é a iniciativa (o mestre
   * digita o que cada jogador rolou) e o PV, pelo campo de dano.
   *
   * O dano roda no servidor porque é ele que consome o PV temporário e leva o
   * PV do PC de volta para a ficha.
   */

  const combat = $derived(store.activeCombat);
  const units = $derived(store.combatantsByInitiative);
  const standing = $derived(store.combatStanding);
  const fullscreen = $derived(store.combatLayout === 'fullscreen');
  /** Modo leitura: o aparelho dos jogadores só olha a mesa. */
  const readOnly = $derived(store.combatRole === 'player');

  /** Dano digitado por combatente (o campo é a fonte da verdade até o Enter). */
  let drafts = $state<Record<string, string>>({});
  /** Menu de contexto da linha (botão direito). */
  let rowMenu = $state<{ unit: Combatant; x: number; y: number } | null>(null);
  /** Menu do cabeçalho. */
  let menuOpen = $state(false);
  /** Combatente com o seletor de condições aberto. */
  let conditionsFor = $state<string | null>(null);
  /** Combatente com os números (CA, PV, nível da magia) abertos para ajuste. */
  let adjustFor = $state<string | null>(null);
  /** Adicionar criatura ao combate. */
  let adding = $state(false);
  let addKind = $state<'monster' | 'character' | 'npc'>('monster');
  let addQuantity = $state(1);
  let npcName = $state('');
  let npcHp = $state(1);
  let npcAc = $state(10);
  let characterPick = $state<string | null>(null);

  const characterOptions = $derived(
    store.mesaCharacters
      .filter((character) => !store.combatants.some((unit) => unit.character_id === character.id))
      .map((character) => ({
        value: character.id,
        label: `${character.name}${character.class ? ` · ${character.class}` : ''}`,
      })),
  );
  const monsterOptions = $derived(
    store.bestiary
      .filter((monster) => !monster.archived)
      .map((monster) => ({
        id: monster.id,
        label: `${monsterName(monster)}${monster.cr ? ` · CR ${monster.cr}` : ''}`,
      })),
  );

  /** Resumo dos golpes do monstro (vazio em PC e NPC). */
  function attacksOf(unit: Combatant) {
    return monsterOf(unit)?.combat ?? [];
  }

  /** Stat block do monstro da linha (`null` em PC e NPC). */
  function monsterOf(unit: Combatant) {
    return unit.monster_id ? (store.combatMonsters[unit.monster_id] ?? null) : null;
  }

  /** Se a linha é um convocado (CA/PV e dano dependem do nível da magia). */
  function summonOf(unit: Combatant) {
    const monster = monsterOf(unit);
    return !!monster && isSummon(monster);
  }

  /** Ficha do PC da linha (`null` em monstro e NPC). */
  function sheetOf(unit: Combatant) {
    return unit.character_id
      ? (store.characters.find((item) => item.id === unit.character_id) ?? null)
      : null;
  }

  /** PC caído: 0 PV ou menos. É quando os testes de morte aparecem. */
  function isDown(unit: Combatant): boolean {
    return unit.kind === 'pc' && unit.hp_current <= 0;
  }

  /** Clique no ponto N grava N+1; clicar no último preenchido volta um. */
  function bumpSave(unit: Combatant, kind: 'successes' | 'failures', index: number) {
    if (!unit.character_id) return;
    const current = store.deathSavesOf(unit.character_id);
    const value = current[kind] === index + 1 ? index : index + 1;
    void store.setDeathSaves(unit.character_id, {
      [kind]: value,
    } as { successes?: number; failures?: number });
  }

  /** Estabilizado: zera os dois marcadores. */
  function stabilize(unit: Combatant) {
    if (!unit.character_id) return;
    void store.setDeathSaves(unit.character_id, { successes: 0, failures: 0 });
  }

  /** Concentração: grava o nome da magia (vazio limpa). */
  function saveConcentration(unit: Combatant, event: Event) {
    const value = (event.currentTarget as HTMLInputElement).value.trim();
    if (value === unit.concentrating) return;
    void store.updateCombatant(unit.id, { concentrating: value });
  }

  function openAdjust(unit: Combatant) {
    rowMenu = null;
    adjustFor = adjustFor === unit.id ? null : unit.id;
    conditionsFor = null;
  }

  function saveNumber(unit: Combatant, field: 'ac' | 'hp_max', event: Event) {
    const value = Number.parseInt((event.currentTarget as HTMLInputElement).value, 10);
    if (!Number.isFinite(value) || value < 0) return;
    if (field === 'ac' && value === unit.ac) return;
    if (field === 'hp_max' && value === unit.hp_max) return;
    const patch = field === 'ac' ? { ac: value } : { hp_max: value };
    // Baixar o PV máximo não deixa o PV atual acima do teto.
    const current = field === 'hp_max' && unit.hp_current > value ? { hp_current: value } : {};
    void store.updateCombatant(unit.id, { ...patch, ...current });
  }

  /**
   * Nível da magia do convocado: resolve o dano ("summonSpellLevel") e, quando
   * a fórmula do livro é simples, também CA e PV. Se o mestre já ajustou CA ou
   * PV na mão, o nível não passa por cima.
   */
  function saveSummonLevel(unit: Combatant, event: Event) {
    const value = Number.parseInt((event.currentTarget as HTMLInputElement).value, 10);
    if (!Number.isFinite(value) || value < 0 || value > 9) return;
    const monster = monsterOf(unit);
    if (!monster) return;
    const stats = summonStats(monster, value);
    const filled = {
      ...(stats.ac !== null ? { ac: stats.ac } : {}),
      ...(stats.hp !== null
        ? { hp_max: stats.hp, hp_current: unit.hp_current === unit.hp_max ? stats.hp : unit.hp_current }
        : {}),
    };
    void store.updateCombatant(unit.id, { summon_level: value, ...filled });
  }

  function percent(unit: Combatant): number {
    if (unit.hp_max <= 0) return unit.hp_current > 0 ? 1 : 0;
    return Math.max(0, Math.min(1, unit.hp_current / unit.hp_max));
  }

  /** Rótulo da barra: cheia por padrão, âmbar no meio, vermelha no fim. */
  function barClass(unit: Combatant): string {
    const value = percent(unit);
    if (value <= 0.25) return 'low';
    if (value <= 0.6) return 'mid';
    return '';
  }

  /**
   * Aplica o campo de dano. Número é dano; com "+" na frente, cura — assim
   * uma tecla só resolve os dois sentidos sem botões extras na linha.
   */
  async function applyDamage(unit: Combatant) {
    const raw = drafts[unit.id]?.trim();
    if (!raw) return;
    const amount = Number.parseInt(raw.replace(/^\+/, ''), 10);
    drafts = { ...drafts, [unit.id]: '' };
    if (!Number.isFinite(amount) || amount <= 0) return;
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

  /** Abre a ficha do PC ou o stat block do monstro. */
  function openUnit(unit: Combatant) {
    if (unit.kind === 'pc' && unit.character_id) {
      void store.openCharacter(unit.character_id);
    } else if (unit.monster_id) {
      void store.openMonster(unit.monster_id);
    }
  }

  function canOpenUnit(unit: Combatant): boolean {
    return (unit.kind === 'pc' && !!unit.character_id) || !!unit.monster_id;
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

  /**
   * Soma (ou tira) uma rodada de uma condição.
   *
   * Clique no chip soma uma rodada, botão direito tira uma; ao chegar a zero a
   * condição sai. Condição sem prazo ("até tirar") não tem número para baixar,
   * então o botão direito remove de vez — é o único jeito de tirá-la, já que o
   * chip não tem mais o "×".
   */
  function bumpCondition(unit: Combatant, key: string, delta: 1 | -1) {
    const current = unit.conditions ?? [];
    const index = current.findIndex((condition) => condition.key === key);

    if (index === -1) {
      // Só o clique cria, e a condição nasce "até tirar": as rodadas são
      // contadas a cada clique no chip, não digitadas.
      if (delta < 0) return;
      void store.updateCombatant(unit.id, { conditions: [...current, { key, rounds: null }] });
      return;
    }

    if (delta > 0) {
      const next = current.map((condition, position) =>
        position === index
          ? { ...condition, rounds: (condition.rounds ?? 0) + 1 }
          : condition,
      );
      void store.updateCombatant(unit.id, { conditions: next });
      return;
    }

    const condition = current[index];
    const rounds = condition.rounds ?? null;
    if (rounds === null || rounds <= 1) {
      void store.updateCombatant(unit.id, {
        conditions: current.filter((_, position) => position !== index),
      });
      return;
    }
    void store.updateCombatant(unit.id, {
      conditions: current.map((item, position) =>
        position === index ? { ...item, rounds: rounds - 1 } : item,
      ),
    });
  }

  function openConditions(unit: Combatant) {
    conditionsFor = conditionsFor === unit.id ? null : unit.id;
    adjustFor = null;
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
  <aside class="combat" class:full={fullscreen} class:player={readOnly} aria-label="Combate {combat.name}">
    <header>
      <span class="round" title="Rodada atual">Rodada {combat.round}</span>
      <span class="title">
        <b>{combat.name}</b>
        <small>
          {standing.standing} de {standing.total} em pé
          {#if combat.session_id}
            · sessão
          {/if}
        </small>
      </span>
      <button
        class="ghost swap"
        title={readOnly
          ? 'Voltar ao modo mestre (edita dano, condições e turno)'
          : 'Modo jogadores: só leitura, para o celular da mesa'}
        onclick={() => (store.combatRole = readOnly ? 'master' : 'player')}
      >
        {readOnly ? 'Mestre' : 'Jogadores'}
      </button>
      {#if !readOnly}
        <button
          class="ghost icon"
          title="Ações do combate"
          aria-label="Ações do combate"
          onclick={() => (menuOpen = !menuOpen)}
        >
          ⋯
        </button>
      {/if}
      <button
        class="ghost icon"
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
        {@const attacks = attacksOf(unit)}
        <article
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

            <div class="ident">
              <div class="name-row">
                <span class="nm" title={unit.name}>{unit.name}</span>
                {#if unit.kind === 'pc'}
                  <span class="tag">PC</span>
                {/if}
                {#if unit.concentrating}
                  <span class="tag conc" title="Concentração">conc: {unit.concentrating}</span>
                {/if}
                {#if unit.summon_level > 0}
                  <span class="tag summon" title="Nível da magia que convocou">magia {unit.summon_level}</span>
                {/if}
                {#if unit.defeated}
                  <span class="tag down">fora</span>
                {/if}
              </div>
              {#if (unit.conditions ?? []).length > 0}
                <div class="statuses">
                  {#each unit.conditions ?? [] as condition (condition.key)}
                    <button
                      class="status"
                      style="--c: {conditionColor(condition.key)}"
                      title="Clique: +1 rodada · Botão direito: −1 rodada (remove ao chegar a zero)"
                      aria-label="Somar uma rodada de {conditionLabel(condition.key)} em {unit.name}"
                      onclick={() => bumpCondition(unit, condition.key, 1)}
                      oncontextmenu={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        bumpCondition(unit, condition.key, -1);
                      }}
                    >
                      {conditionLabel(condition.key)}
                      {#if condition.rounds !== null && condition.rounds !== undefined}
                        <em>{condition.rounds}</em>
                      {/if}
                    </button>
                  {/each}
                </div>
              {/if}
            </div>

            <span class="ac" title="Classe de armadura">
              <small>CA</small>
              {unit.ac}
            </span>

            {#if canOpenUnit(unit) && !readOnly}
              <button
                class="ghost tool"
                title="Abrir a ficha"
                aria-label="Abrir a ficha de {unit.name}"
                onclick={() => openUnit(unit)}
              >
                <Icon name={unit.kind === 'pc' ? 'shield' : 'card'} size="1.15em" />
              </button>
            {/if}
            {#if !readOnly}
            <button
              class="ghost tool"
              class:on={conditionsFor === unit.id}
              title="Condições"
              aria-label="Condições de {unit.name}"
              aria-expanded={conditionsFor === unit.id}
              onclick={() => openConditions(unit)}
            >
              <Icon name="plus" size="1.15em" />
            </button>
            {/if}
          </div>

          {#if attacks.length > 0}
            <div class="attacks" aria-label="Ataques de {unit.name}">
              {#each attacks as attack (attack.from + attack.name)}
                <button
                  class="attack"
                  title="{attack.name} · abrir o stat block de {unit.name}"
                  onclick={() => openUnit(unit)}
                >
                  <b>{attack.name}</b>
                  <CombatStrip
                    stats={[attack]}
                    density="compact"
                    showRange={false}
                    summonLevel={unit.summon_level}
                  />
                </button>
              {/each}
            </div>
          {/if}

          {#if isDown(unit) && sheetOf(unit)}
            {@const saves = store.deathSavesOf(unit.character_id!)}
            <div class="saves" class:dead={saves.failures >= 3}>
              <span class="saves-label">Morte</span>
              {#each [0, 1, 2] as index (index)}
                <button
                  class="dot ok"
                  class:on={saves.successes > index}
                  title="Sucesso {index + 1} de 3"
                  aria-label="Sucesso {index + 1} de 3"
                  aria-pressed={saves.successes > index}
                  disabled={readOnly}
                  onclick={() => bumpSave(unit, 'successes', index)}
                >✓</button>
              {/each}
              {#each [0, 1, 2] as index (index)}
                <button
                  class="dot bad"
                  class:on={saves.failures > index}
                  title="Falha {index + 1} de 3"
                  aria-label="Falha {index + 1} de 3"
                  aria-pressed={saves.failures > index}
                  disabled={readOnly}
                  onclick={() => bumpSave(unit, 'failures', index)}
                >✗</button>
              {/each}
              {#if saves.failures >= 3}
                <span class="saves-state dead">morto</span>
              {:else if saves.successes >= 3}
                <span class="saves-state stable">estável</span>
              {:else if !readOnly}
                <button class="mini" title="Estabilizar (zera os testes)" onclick={() => stabilize(unit)}>
                  estabilizar
                </button>
              {/if}
            </div>
          {/if}

          <div class="vitals">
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
            {#if unit.defeated && unit.kind !== 'pc'}
              <button class="back" title="Voltar ao combate" onclick={() => toggleDefeated(unit)}>
                voltar
              </button>
            {:else if readOnly}
              <span class="dmg-readonly" aria-hidden="true"></span>
            {:else}
              <input
                class="dmg"
                inputmode="numeric"
                placeholder="dano"
                title="Dano no PV. Com + na frente, cura."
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
            {/if}
          </div>

          {#if adjustFor === unit.id}
            <div class="conditions adjust">
              <span class="adjust-title">Ajustar os números</span>
              <div class="adjust-grid">
                <label>
                  CA
                  <input
                    type="number"
                    min="0"
                    max="40"
                    value={unit.ac}
                    onchange={(event) => saveNumber(unit, 'ac', event)}
                  />
                </label>
                <label>
                  PV máx.
                  <input
                    type="number"
                    min="0"
                    value={unit.hp_max}
                    onchange={(event) => saveNumber(unit, 'hp_max', event)}
                  />
                </label>
                <label>
                  Concentração
                  <input
                    type="text"
                    value={unit.concentrating}
                    placeholder="magia"
                    aria-label="Magia em concentração de {unit.name}"
                    onchange={(event) => saveConcentration(unit, event)}
                  />
                </label>
                {#if summonOf(unit)}
                  <label>
                    Nível da magia
                    <input
                      type="number"
                      min="0"
                      max="9"
                      value={unit.summon_level}
                      title="Nível do espaço usado na conjuração: entra no dano e, quando o livro dá a fórmula, na CA e no PV"
                      onchange={(event) => saveSummonLevel(unit, event)}
                    />
                  </label>
                {/if}
              </div>
              {#if summonOf(unit)}
                <p class="adjust-hint">
                  O convocado não tem CA e PV fixos no livro: eles saem do nível da magia.
                </p>
              {/if}
            </div>
          {/if}

          {#if conditionsFor === unit.id}
            <div class="conditions">
              <div class="cond-grid">
                {#each CONDITIONS as condition (condition.key)}
                  {@const active = (unit.conditions ?? []).some((item) => item.key === condition.key)}
                  <button
                    class="cond-option"
                    class:on={active}
                    style="--c: {condition.color}"
                    aria-pressed={active}
                    title="Clique: aplica (ou soma uma rodada) · Botão direito: −1 rodada"
                    onclick={() => bumpCondition(unit, condition.key, 1)}
                    oncontextmenu={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      bumpCondition(unit, condition.key, -1);
                    }}
                  >
                    {condition.label}
                  </button>
                {/each}
              </div>
            </div>
          {/if}
        </article>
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
            <input class="qty" type="number" min="1" aria-label="Quantos entram" bind:value={addQuantity} />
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
            <input class="npc-name" placeholder="Nome do NPC" aria-label="Nome do NPC" bind:value={npcName} />
            <input class="qty" type="number" min="1" aria-label="PV" title="PV" bind:value={npcHp} />
            <input class="qty" type="number" min="0" aria-label="CA" title="CA" bind:value={npcAc} />
            <button type="submit" class="primary mini" disabled={!npcName.trim()}>Entrar</button>
          </form>
        {/if}
      </div>
    {/if}

    {#if readOnly}
      <footer class="readonly-foot">
        <span>Rodada {combat.round} · {standing.standing} de {standing.total} em pé</span>
      </footer>
    {:else}
      <footer>
        <button class="primary big" onclick={() => void store.advanceTurn()} disabled={standing.standing === 0}>
          Próximo <Icon name="chevron-right" size="0.95em" />
        </button>
        <button class="big" onclick={() => void store.nextRound()}>Nova rodada</button>
        <span class="spacer"></span>
        <button class="ghost tool" class:on={adding} title="Adicionar criatura" onclick={toggleAdding}>
          <Icon name="plus" size="1.15em" />
        </button>
      </footer>
    {/if}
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
    <button role="menuitem" onclick={() => openAdjust(rowMenu!.unit)}>
      <Icon name="gear" size="1em" /> Ajustar CA e PV
    </button>
    <button role="menuitem" onclick={() => toggleDefeated(rowMenu!.unit)}>
      <Icon name="restore" size="1em" />
      {rowMenu.unit.defeated ? 'Voltar ao combate' : 'Tirar do turno'}
    </button>
    <button
      role="menuitem"
      onclick={() => {
        const unit = rowMenu!.unit;
        rowMenu = null;
        void store.rerollInitiative(unit.id);
      }}
    >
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
    top: 10px;
    right: 10px;
    bottom: 10px;
    width: 464px;
    border-radius: 14px;
  }

  /* Tela cheia: o combate ocupa a janela e a lista vira coluna legível. */
  .combat.full {
    inset: 0;
  }

  .combat.full > * {
    width: 100%;
    max-width: 900px;
    margin-inline: auto;
  }

  /* Em tela estreita o painel vira a tela: 464px não cabe com a mesa. */
  @media (max-width: 860px) {
    .combat:not(.full) {
      inset: 6px;
      width: auto;
      border-radius: 14px;
    }
  }

  header {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 12px;
    border-bottom: 1px solid var(--border);
    background: var(--panel-2);
  }

  .round {
    flex: none;
    padding: 3px 10px;
    border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
    border-radius: 999px;
    background: color-mix(in srgb, var(--accent) 12%, transparent);
    color: var(--accent);
    font-size: 11.5px;
    font-weight: 700;
    white-space: nowrap;
  }

  .title {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
    line-height: 1.3;
  }

  .title b {
    overflow: hidden;
    font-size: 14px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .title small {
    color: var(--muted);
    font-size: 11px;
  }

  .list {
    flex: 1;
    overflow-y: auto;
  }

  /* --- Linha de cada criatura -------------------------------------------- */
  .unit {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 8px 12px;
    border-bottom: 1px solid color-mix(in srgb, var(--border) 60%, transparent);
  }

  .unit.cur {
    background: color-mix(in srgb, var(--accent) 9%, transparent);
    box-shadow: inset 3px 0 0 var(--accent);
  }

  .unit.down {
    opacity: 0.5;
  }

  .head {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    min-width: 0;
  }

  /* Iniciativa: o número que se edita na linha. */
  .init {
    flex: none;
    width: 42px;
    height: 34px;
    padding: 0;
    border: 1px solid transparent;
    border-radius: 8px;
    background: transparent;
    color: var(--muted);
    font: inherit;
    font-size: 15px;
    font-weight: 700;
    text-align: center;
    -moz-appearance: textfield;
    appearance: textfield;
    transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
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

  .ident {
    display: flex;
    flex-direction: column;
    gap: 4px;
    flex: 1;
    min-width: 0;
  }

  .name-row {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .nm {
    overflow: hidden;
    color: var(--text);
    font-size: 14px;
    font-weight: 600;
    line-height: 1.3;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tag {
    flex: none;
    padding: 1px 5px;
    border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
    border-radius: 5px;
    color: var(--accent);
    font-size: 9.5px;
    font-weight: 700;
    letter-spacing: 0.03em;
  }

  .tag.down {
    border-color: var(--border);
    color: var(--muted);
  }

  /* Alternador mestre/jogadores: discreto, mas sempre à mão. */
  .swap {
    flex: none;
    padding: 3px 9px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: transparent;
    color: var(--muted);
    font-size: 11px;
    font-weight: 600;
  }

  .swap:hover {
    color: var(--text);
    border-color: color-mix(in srgb, var(--border) 55%, var(--text) 35%);
  }

  .tag.conc {
    border-color: color-mix(in srgb, #38bdf8 45%, var(--border));
    color: #38bdf8;
    text-transform: none;
  }

  /* Testes de morte do PC caído: três sucessos, três falhas. */
  .saves {
    display: flex;
    align-items: center;
    gap: 3px;
    font-size: 11px;
  }

  .saves-label {
    margin-right: 2px;
    color: var(--muted);
    font-size: 10px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .dot {
    width: 22px;
    height: 22px;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--panel-2);
    color: transparent;
    font-size: 11px;
    line-height: 1;
  }

  .dot:disabled {
    opacity: 0.6;
  }

  .dot.ok.on {
    border-color: color-mix(in srgb, var(--ok) 60%, transparent);
    background: color-mix(in srgb, var(--ok) 22%, transparent);
    color: var(--ok);
  }

  .dot.bad {
    margin-left: 0;
  }

  .dot.bad:first-of-type {
    margin-left: 6px;
  }

  .dot.bad.on {
    border-color: color-mix(in srgb, var(--danger) 60%, transparent);
    background: color-mix(in srgb, var(--danger) 22%, transparent);
    color: var(--danger);
  }

  .saves-state {
    margin-left: 6px;
    padding: 1px 6px;
    border-radius: 5px;
    font-size: 10.5px;
    font-weight: 700;
    letter-spacing: 0.03em;
  }

  .saves-state.dead {
    border: 1px solid color-mix(in srgb, var(--danger) 55%, transparent);
    color: var(--danger);
  }

  .saves-state.stable {
    border: 1px solid color-mix(in srgb, var(--ok) 55%, transparent);
    color: var(--ok);
  }

  .saves .mini {
    margin-left: 4px;
    padding: 2px 7px;
    font-size: 11px;
  }

  /* Modo leitura: espaço reservado no lugar dos controles de dano. */
  .dmg-readonly {
    display: none;
  }

  .readonly-foot {
    justify-content: center;
    color: var(--muted);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }

  /* No modo leitura a linha ganha respiro: nada de controles, só a mesa. */
  .combat.player .unit {
    padding: 10px 12px;
    gap: 6px;
  }

  .combat.player .nm {
    font-size: 15px;
  }

  .combat.player .hp b {
    font-size: 16px;
  }

  .tag.summon {
    border-color: color-mix(in srgb, var(--accent) 35%, var(--border));
    color: var(--muted);
  }

  /* Status: uma linha só deles, cada condição com a sua cor. */
  .statuses {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .status {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 2px 9px;
    border: 1px solid color-mix(in srgb, var(--c) 55%, transparent);
    border-radius: 999px;
    background: color-mix(in srgb, var(--c) 16%, transparent);
    color: var(--c);
    font-size: 11.5px;
    font-weight: 600;
    line-height: 1.5;
    white-space: nowrap;
    cursor: pointer;
    user-select: none;
  }

  .status:hover {
    border-color: color-mix(in srgb, var(--c) 85%, transparent);
    background: color-mix(in srgb, var(--c) 26%, transparent);
  }

  .status em {
    font-style: normal;
    opacity: 0.85;
    font-variant-numeric: tabular-nums;
  }

  /* CA: número grande, do lado do nome. */
  .ac {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    flex: none;
    min-width: 54px;
    height: 34px;
    padding: 0 9px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel-2);
    color: var(--text);
    font-size: 17px;
    font-weight: 700;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }

  .ac small {
    color: var(--muted);
    font-size: 9.5px;
    font-weight: 700;
    letter-spacing: 0.06em;
  }

  /* Abrir ficha e condições: alvo grande, ao alcance do dedo e do mouse. */
  .tool {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: 34px;
    height: 34px;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel-2);
    color: var(--muted);
  }

  .tool:hover {
    color: var(--text);
    border-color: color-mix(in srgb, var(--border) 55%, var(--text) 35%);
  }

  .tool.on {
    border-color: color-mix(in srgb, var(--accent) 55%, transparent);
    background: color-mix(in srgb, var(--accent) 18%, transparent);
    color: var(--text);
  }

  /* --- PV e dano ---------------------------------------------------------- */
  .vitals {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .bar {
    flex: 1;
    min-width: 40px;
    height: 8px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--text) 10%, transparent);
    overflow: hidden;
  }

  .bar i {
    display: block;
    height: 100%;
    border-radius: 999px;
    background: color-mix(in srgb, var(--ok) 75%, transparent);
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
    min-width: 52px;
    color: var(--muted);
    font-size: 12.5px;
    font-variant-numeric: tabular-nums;
    text-align: right;
    white-space: nowrap;
  }

  .hp b {
    color: var(--text);
    font-size: 14px;
    font-weight: 700;
  }

  .temp {
    flex: none;
    padding: 1px 5px;
    border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
    border-radius: 5px;
    color: var(--accent);
    font-size: 10.5px;
    font-weight: 600;
  }

  .dmg {
    flex: none;
    width: 96px;
    height: 34px;
    padding: 0 10px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel-2);
    color: var(--text);
    font: inherit;
    font-size: 13px;
    text-align: center;
  }

  .dmg::placeholder {
    color: var(--muted);
  }

  .dmg:focus {
    border-color: color-mix(in srgb, var(--accent) 55%, transparent);
    background: var(--panel);
    outline: none;
  }

  .unit.cur .dmg {
    border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
  }

  .back {
    flex: none;
    height: 34px;
    padding: 0 12px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel-2);
    color: var(--text);
    font-size: 12px;
  }

  /* --- Ataques do monstro -------------------------------------------------- */
  .attacks {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .attack {
    display: inline-flex;
    align-items: baseline;
    gap: 4px;
    max-width: 100%;
    padding: 2px 7px;
    border: 1px solid color-mix(in srgb, var(--border) 80%, transparent);
    border-radius: 7px;
    background: color-mix(in srgb, var(--text) 4%, transparent);
    color: var(--muted);
    font-size: 11px;
    white-space: nowrap;
  }

  .attack:hover {
    border-color: color-mix(in srgb, var(--border) 55%, var(--text) 35%);
    background: color-mix(in srgb, var(--text) 8%, transparent);
  }

  /* Nome do ataque pode ser longo ("Pancada Psíquica (Apenas Devorador de
     Mentes)"): o chip cresce até o fim da linha e o nome usa todo o espaço
     que sobra do bônus e dos dados, cortando o mínimo possível. Só corta com
     reticências quando não cabe nem assim. */
  .attack b {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    color: var(--text);
    font-weight: 600;
    text-overflow: ellipsis;
  }

  /* No chip do combate o resumo vem sem moldura: a linha já tem a sua. */
  .attack :global(.check) {
    padding: 0;
    background: none;
    color: var(--accent);
    font-weight: 700;
  }

  .attack :global(.type) {
    padding: 0;
    background: none;
    color: var(--muted);
  }

  .attack :global(.dice) {
    flex: none;
    font-variant-numeric: tabular-nums;
  }

  /* Separador entre o bônus de ataque e os dados de dano. */
  .attack :global(.check) + :global(.dice)::before {
    content: '· ';
    opacity: 0.55;
  }

  /* --- Seletor de condições ------------------------------------------------ */
  .conditions {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 9px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--panel-2);
  }

  .adjust-title {
    color: var(--muted);
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .adjust-grid {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 12px;
  }

  /* Campos lado a lado, cada um no tamanho do conteúdo (o rótulo do app é
     `label` em bloco; aqui vira coluna curta). */
  .adjust-grid label {
    display: flex;
    flex: 0 0 auto;
    flex-direction: column;
    gap: 3px;
    color: var(--muted);
    font-size: 11.5px;
  }

  .adjust-grid input {
    width: 88px;
    height: 32px;
    padding: 0 8px;
    border: 1px solid var(--border);
    border-radius: 7px;
    background: var(--panel);
    color: var(--text);
    font: inherit;
    font-size: 13px;
  }

  .adjust-grid input[type='text'] {
    width: 150px;
  }

  .adjust-grid input:focus {
    border-color: color-mix(in srgb, var(--accent) 55%, transparent);
    outline: none;
  }

  .adjust-hint {
    margin: 0;
    color: var(--muted);
    font-size: 11px;
    opacity: 0.85;
  }

  .cond-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }

  .cond-option {
    --btn-bg: transparent;
    --btn-border: color-mix(in srgb, var(--c) 40%, var(--border));
    --btn-bg-hover: color-mix(in srgb, var(--c) 18%, transparent);
    --btn-fg: var(--text);
    padding: 4px 10px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 500;
  }

  .cond-option.on {
    --btn-bg: color-mix(in srgb, var(--c) 25%, transparent);
    --btn-border: color-mix(in srgb, var(--c) 70%, transparent);
    --btn-fg: var(--text);
  }

  /* --- Adicionar criatura -------------------------------------------------- */
  .add {
    display: flex;
    flex-direction: column;
    gap: 7px;
    padding: 9px 12px;
    border-top: 1px solid var(--border);
    background: var(--panel-2);
  }

  .add-row {
    display: flex;
    align-items: center;
    gap: 7px;
  }

  .add-row .qty {
    width: 58px;
    height: 32px;
    flex: none;
  }

  .add-row .npc-name {
    flex: 1;
    min-width: 90px;
    height: 32px;
  }

  .qty,
  .npc-name {
    padding: 0 8px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel);
    color: var(--text);
    font: inherit;
    font-size: 12.5px;
  }

  footer {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 12px;
    border-top: 1px solid var(--border);
    background: var(--panel-2);
  }

  .spacer {
    flex: 1;
  }

  .big {
    height: 38px;
    padding: 0 16px;
    font-size: 13.5px;
  }

  footer .tool {
    width: 38px;
    height: 38px;
  }

  .empty {
    margin: 0;
    padding: 28px 16px;
    color: var(--muted);
    font-size: 12.5px;
    text-align: center;
  }

  .icon {
    padding: 0;
    width: 30px;
    height: 30px;
    justify-content: center;
    font-size: 15px;
  }

  .mini {
    padding: 4px 9px;
    font-size: 12px;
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
    min-width: 210px;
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
    top: 52px;
    right: 14px;
  }

  .context-menu button {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 8px 10px;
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
