<script lang="ts">
  import { autoGrow } from '../actions';
  import { store } from '../store.svelte.js';
  import {
    ABILITIES as ABILITY_LABELS,
    alignmentText,
    defenseList,
    environmentText,
    kindText,
    modifier,
    monsterName,
    richText,
    senseText,
    signed,
    sizeText,
    skillList,
    speedText,
    thousands,
    treasureText,
    typeTagsText,
  } from '../bestiary.js';
  import { levelShort, schoolText, usageText } from '../spells.js';
  import { mergeBlocks, pick } from '../content.svelte.js';
  import FuzzySelect from './FuzzySelect.svelte';
  import Select from './Select.svelte';
  import type { MonsterEntry, MonsterSpell } from '../types';
  import CombatStrip from './CombatStrip.svelte';

  const monster = $derived(store.monsterInView);

  const sizeLabel = $derived(sizeText(monster?.size ?? ''));
  /** Nome em português quando traduzido; senão o do livro. */
  const nome = $derived(monster ? monsterName(monster) : '');
  const kindLabel = $derived(kindText(monster?.kind ?? ''));
  const alignmentLabel = $derived(alignmentText(monster?.alignment ?? []));
  const typeTags = $derived(typeTagsText(monster?.type_tags ?? []));
  /** Deslocamento em metros, como a tradução oficial imprime. */
  const speedLabel = $derived(speedText(monster?.speed));

  /** Atributos com o bônus de resistência, quando o monstro é proficiente. */
  const abilities = $derived.by(() => {
    if (!monster) return [];
    const scores = monster as unknown as Record<string, number>;
    return Object.entries(ABILITY_LABELS).map(([key, info]) => ({
      key,
      label: info.short,
      title: info.label,
      score: Number(scores[key] ?? 0),
      save: monster.saves?.[key],
    }));
  });

  // O seletor de magias usa o catálogo: carrega na primeira ficha aberta.
  $effect(() => {
    if (!monster || store.spells.length > 0) return;
    void store.loadSpells();
  });

  /** Tradução parcial do stat block: o que estiver traduzido vence o inglês. */
  const translated = $derived(monster?.translation ?? {});

  /**
   * Bloco no idioma escolhido para o conteúdo: a tradução, senão o original.
   *
   * `mergeBlocks` respeita o interruptor de Configurações — com o idioma em
   * inglês devolve os blocos do livro.
   */
  function blocks(
    key: 'traits' | 'actions' | 'bonus_actions' | 'reactions' | 'legendary_actions',
  ): MonsterEntry[] {
    const source = (monster?.[key] as MonsterEntry[] | undefined) ?? [];
    return mergeBlocks(source, translated[key]);
  }

  /** Texto corrido (covil, efeitos regionais) no idioma do conteúdo. */
  function prose(key: 'lair_actions' | 'regional_effects'): string {
    return pick(translated[key], monster?.[key] ?? '');
  }

  /**
   * Magias do monstro agrupadas pela frequência com que as conjura ("À Vontade",
   * "1/Dia Cada", "Preparada"…), na ordem do livro.
   */
  const spellGroups = $derived.by(() => {
    const groups: { usage: string; spells: MonsterSpell[] }[] = [];
    for (const link of store.monsterSpells) {
      const group = groups.find((item) => item.usage === link.usage);
      if (group) group.spells.push(link);
      else groups.push({ usage: link.usage, spells: [link] });
    }
    return groups;
  });

  // --- Magias do monstro --------------------------------------------------

  /** Frequência que será aplicada à próxima magia adicionada. */
  let nextUsage = $state('At Will');

  /** Frequências que um monstro costuma ter (o rótulo vem traduzido da UI). */
  const USAGE_OPTIONS = [
    'At Will',
    'Prepared',
    '1/Day',
    '1/Day Each',
    '2/Day Each',
    '3/Day',
    'After a Long Rest',
  ];

  const spellOptions = $derived(
    store.spells.map((spell) => ({
      id: spell.id,
      label: `${spell.name} (${levelShort(spell.level)}${
        spell.school ? `, ${schoolText(spell.school)}` : ''
      })`,
    })),
  );

  function addSpell(spellId: string) {
    const current = monster;
    if (!current) return;
    void store.addMonsterSpell(current.id, spellId, nextUsage);
  }

  function removeSpell(linkId: string) {
    const current = monster;
    if (!current) return;
    void store.removeMonsterSpell(current.id, linkId);
  }

  /** Dica do chip: nome do livro, nível, escola e espaços do nível. */
  function chipTitle(link: MonsterSpell): string {
    const parts = [levelShort(link.level)];
    if (link.school) parts.push(schoolText(link.school));
    if (link.slots) parts.push(`${link.slots} espaços`);
    return `${link.name} (${parts.join(', ')})`;
  }

  /** Blocos de texto do stat block, na ordem em que o livro imprime. */
  const entries = $derived<[string, MonsterEntry[]][]>(
    monster
      ? [
          ['Traços', blocks('traits')],
          ['Ações', blocks('actions')],
          ['Ações bônus', blocks('bonus_actions')],
          ['Reações', blocks('reactions')],
        ]
      : [],
  );

  /**
   * Esc fecha a ficha.
   *
   * Com a ficha de uma magia aberta por cima (chip de conjuração), o Esc é
   * dela: sem isso, uma tecla fecharia as duas.
   */
  $effect(() => {
    if (!monster || store.spellInView) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      store.closeMonster();
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  });

  /** Notas do DM: texto livre salvo no monstro. */
  let notes = $state('');
  let savingNotes = $state(false);
  let notesSyncedId: string | null = null;

  $effect(() => {
    const current = monster;
    if (!current || current.id === notesSyncedId) return;
    notesSyncedId = current.id;
    notes = current.notes;
  });

  async function saveNotes() {
    const current = monster;
    if (!current) return;
    savingNotes = true;
    await store.saveMonsterNotes(current.id, notes);
    savingNotes = false;
  }

  /** "HTML mínimo" do livro (negrito e itálico), já escapado. */
  const html = richText;
</script>

{#if monster}
  <div class="overlay">
    <button class="backdrop" aria-label="Fechar" onclick={() => store.closeMonster()}></button>

    <div
      class="modal"
      role="dialog"
      aria-modal="true"
      aria-label="Ficha de {nome}"
      style="--m-color: {monster.color || 'var(--accent)'}"
    >
      <header>
        <div class="titles">
          <h2>{nome}</h2>
          {#if nome !== monster.name}
            <p class="native">{monster.name}</p>
          {/if}
          <p class="sub">
            {sizeLabel}{#if kindLabel} {kindLabel.toLowerCase()}{/if}{#if typeTags}
              ({typeTags}){/if}{#if alignmentLabel} · {alignmentLabel}{/if}
          </p>
        </div>
        <div class="head-actions">
          <button class="ghost" title="Fechar" onclick={() => store.closeMonster()}>×</button>
        </div>
      </header>

      <div class="rule"></div>

      <dl class="core">
        <div>
          <dt title="Armor Class">CA</dt>
          <dd>
            {monster.ac}{#if monster.ac_note}<small> ({monster.ac_note})</small>{/if}
          </dd>
        </div>
        <div>
          <dt title="Hit Points">PV</dt>
          <dd>
            {#if monster.hp_average > 0}
              {monster.hp_average} <small>({monster.hp_formula})</small>
            {:else}
              <!-- Convocação: o valor depende do tamanho, só a fórmula é real. -->
              <small>{monster.hp_formula || '—'}</small>
            {/if}
          </dd>
        </div>
        <div>
          <dt title="Speed">Deslocamento</dt>
          <dd>{speedLabel}</dd>
        </div>
        <div>
          <dt title="Initiative">Iniciativa</dt>
          <dd>
            {monster.initiative_bonus >= 0 ? `+${monster.initiative_bonus}` : monster.initiative_bonus}
            <small>({10 + monster.initiative_bonus})</small>
          </dd>
        </div>
        <div>
          <dt title="Challenge Rating">ND</dt>
          <dd>
            {monster.cr || '—'}
            {#if monster.xp > 0}
              <small>
                ({thousands(monster.xp)} XP{#if monster.xp_lair && monster.xp_lair !== monster.xp}
                  · {thousands(monster.xp_lair)} no covil{/if} · PB +{monster.proficiency_bonus})
              </small>
            {/if}
          </dd>
        </div>
        <div>
          <dt title="Passive Perception">Perc. passiva</dt>
          <dd>{monster.passive_perception}</dd>
        </div>
      </dl>

      <div class="abilities">
        {#each abilities as ability (ability.key)}
          <div class="ability">
            <span class="label" title={ability.title}>{ability.label}</span>
            <span class="score">{ability.score}</span>
            <span class="mod">{modifier(ability.score)}</span>
            {#if ability.save !== undefined}
              <span class="save" title="Teste de resistência">resist. {signed(ability.save)}</span>
            {/if}
          </div>
        {/each}
      </div>

      {#if monster.combat?.length}
        <section class="combat">
          <h3>Combate</h3>
          <CombatStrip stats={monster.combat} label="Golpes de {nome}" />
        </section>
      {/if}

      {#if monster.skills && Object.keys(monster.skills).length > 0}
        <p class="line"><b>Perícias</b> {skillList(monster.skills)}</p>
      {/if}
      {#if monster.resistances.length > 0}
        <p class="line"><b>Resistências</b> {defenseList(monster.resistances)}</p>
      {/if}
      {#if monster.immunities.length > 0}
        <p class="line"><b>Imunidades</b> {defenseList(monster.immunities)}</p>
      {/if}
      {#if monster.vulnerabilities.length > 0}
        <p class="line"><b>Vulnerabilidades</b> {defenseList(monster.vulnerabilities)}</p>
      {/if}
      {#if monster.condition_immunities.length > 0}
        <p class="line">
          <b>Imunidades a condições</b>
          {defenseList(monster.condition_immunities)}
        </p>
      {/if}
      {#if monster.senses.length > 0}
        <p class="line"><b>Sentidos</b> {monster.senses.map(senseText).join(', ')}</p>
      {/if}
      {#if monster.languages.length > 0}
        <p class="line"><b>Idiomas</b> {monster.languages.join(', ')}</p>
      {/if}
      {#if monster.gear.length > 0}
        <p class="line"><b>Equipamento</b> {monster.gear.join(', ')}</p>
      {/if}
      {#if monster.environment.length > 0}
        <p class="line">
          <b>Ambiente</b>
          {monster.environment.map(environmentText).join(', ')}
        </p>
      {/if}
      {#if monster.treasure.length > 0}
        <p class="line"><b>Tesouro</b> {monster.treasure.map(treasureText).join(', ')}</p>
      {/if}

      {#each entries as [heading, list] (heading)}
        {#if list && list.length > 0}
          <section>
            <h3>{heading}</h3>
            {#each list as entry (entry.name)}
              <p><b>{entry.name}.</b> {@html html(entry.body)}</p>
            {/each}
          </section>
        {/if}
      {/each}

      <section class="spells">
        <h3>Magias</h3>
        {#each spellGroups as group (group.usage)}
            <div class="group">
              <span class="usage">{usageText(group.usage)}</span>
              <div class="chips">
                {#each group.spells as link (link.id)}
                  <span class="chip">
                    <button
                      class="chip-name"
                      title={chipTitle(link)}
                      onclick={() => void store.openSpell(link.spell_id)}
                    >
                      {pick(link.translated_name, link.name)}
                      {#if link.slots}<small>{link.slots}</small>{/if}
                    </button>
                    <button
                      class="chip-remove"
                      title="Tirar {link.name} da ficha"
                      aria-label="Tirar {link.name} da ficha"
                      onclick={() => removeSpell(link.id)}
                    >
                      ×
                    </button>
                  </span>
                {/each}
              </div>
            </div>
        {/each}
        <div class="spell-add">
          <FuzzySelect
            options={spellOptions}
            placeholder="Adicionar magia do catálogo"
            emptyText="Nenhuma magia encontrada"
            onSelect={addSpell}
          />
          <Select
            value={nextUsage}
            options={USAGE_OPTIONS.map((usage) => ({ value: usage, label: usageText(usage) }))}
            ariaLabel="Frequência da magia"
            onchange={(value) => value && (nextUsage = value)}
          />
        </div>
      </section>

      {#if blocks('legendary_actions').length > 0}
        <section>
          <h3>Ações lendárias</h3>
          <p class="hint">
            {monster.legendary_uses} por rodada
            {#if monster.legendary_uses_lair && monster.legendary_uses_lair !== monster.legendary_uses}
              ({monster.legendary_uses_lair} no covil)
            {/if}, uma de cada vez, depois do turno de outra criatura.
          </p>
          {#each blocks('legendary_actions') as entry (entry.name)}
            <p><b>{entry.name}.</b> {@html html(entry.body)}</p>
          {/each}
        </section>
      {/if}

      {#if prose('lair_actions')}
        <section>
          <h3>Ações de covil</h3>
          <p>{@html html(prose('lair_actions'))}</p>
        </section>
      {/if}

      {#if prose('regional_effects')}
        <section>
          <h3>Efeitos regionais</h3>
          <p>{@html html(prose('regional_effects'))}</p>
        </section>
      {/if}

      <section class="notes">
        <h3>Notas do mestre</h3>
        <textarea
          rows="3"
          bind:value={notes}
          use:autoGrow={notes}
          placeholder="Como você narra esse monstro, ajustes, ganchos…"
          aria-label="Notas do mestre sobre {nome}"
        ></textarea>
        {#if notes !== monster.notes}
          <button class="primary" onclick={saveNotes} disabled={savingNotes}>
            {savingNotes ? 'Salvando…' : 'Salvar notas'}
          </button>
        {/if}
      </section>

      <footer>
        <span>{monster.source}{#if monster.source_page} p. {monster.source_page}{/if}</span>
        {#if monster.family}<span>· {monster.family}</span>{/if}
        {#if monster.project_id === null && store.mesaCampaign}
          <span class="spacer"></span>
          <button
            class="ghost"
            title="Copia para {store.mesaCampaign.name} e deixa editar à vontade"
            onclick={() => void store.duplicateMonsterToCampaign(monster.id)}
          >
            Usar nesta campanha
          </button>
        {/if}
      </footer>
    </div>
  </div>
{/if}

<style>
  .overlay {
    position: fixed;
    inset: 0;
    z-index: 1900;
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding: 40px 16px;
    overflow-y: auto;
  }

  .backdrop {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    padding: 0;
    border: none;
    border-radius: 0;
    background: rgba(0, 0, 0, 0.55);
    cursor: default;
  }

  .backdrop:hover {
    border: none;
  }

  /* Ficha no papel do livro: fundo próprio, tipografia de stat block. */
  .modal {
    position: relative;
    z-index: 1;
    width: 100%;
    max-width: 620px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 18px 20px 16px;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--panel);
    box-shadow: 0 24px 70px rgba(0, 0, 0, 0.6);
    font-size: 13px;
    line-height: 1.45;
  }

  header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }

  .titles {
    min-width: 0;
  }

  .native {
    margin: 2px 0 0;
    color: var(--muted);
    font-size: 12px;
  }

  h2 {
    margin: 0;
    color: var(--text);
    font-size: 22px;
    line-height: 1.15;
    letter-spacing: 0.01em;
  }

  .sub {
    margin: 2px 0 0;
    color: var(--muted);
    font-size: 12px;
    font-style: italic;
  }

  /* Selo de ficha com trechos em português. */

  .rule {
    height: 2px;
    background: color-mix(in srgb, var(--m-color, var(--accent)) 60%, transparent);
  }

  .core {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
    gap: 6px 16px;
    margin: 0;
  }

  .core div {
    display: flex;
    gap: 6px;
    min-width: 0;
  }

  .core dt {
    flex: none;
    color: var(--m-color, var(--accent));
    font-weight: 700;
  }

  .core dd {
    margin: 0;
    min-width: 0;
  }

  .core small {
    color: var(--muted);
    font-size: 11px;
  }

  .abilities {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 4px;
    padding: 8px 0;
    border-top: 1px solid var(--border);
    border-bottom: 1px solid var(--border);
  }

  .ability {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1px;
  }

  .ability .label {
    color: var(--m-color, var(--accent));
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.06em;
  }

  .ability .score {
    font-size: 15px;
    font-weight: 600;
  }

  .ability .mod {
    color: var(--muted);
    font-size: 11px;
  }

  .ability .save {
    color: var(--muted);
    font-size: 9px;
  }

  .line {
    margin: 0;
  }

  .line b {
    color: var(--m-color, var(--accent));
  }

  section {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  /* O resumo de combate é o atalho: fica entre os números e os traços, com a
     mesma calha de quem consulta o stat block no meio da rodada. */
  section.combat {
    padding: 6px 8px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: color-mix(in srgb, var(--m-color, var(--accent)) 6%, transparent);
  }

  section h3 {
    margin: 6px 0 0;
    padding-bottom: 2px;
    border-bottom: 1px solid var(--border);
    color: var(--m-color, var(--accent));
    font-size: 14px;
  }

  section p {
    margin: 0;
  }

  section p :global(strong) {
    color: var(--text);
  }

  .hint {
    color: var(--muted);
    font-size: 11px;
    font-style: italic;
  }

  .head-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    flex: none;
  }

  footer {
    display: flex;
    align-items: center;
    gap: 6px;
    padding-top: 8px;
    border-top: 1px solid var(--border);
    color: var(--muted);
    font-size: 11px;
  }

  footer .spacer {
    flex: 1;
  }

  footer button {
    padding: 2px 8px;
    font-size: 11px;
  }

  /* Notas do mestre: texto livre do mestre sobre como rodar o monstro. */
  .notes textarea {
    width: 100%;
    font-family: inherit;
    font-size: 12px;
    line-height: 1.4;
  }

  .notes .primary {
    align-self: flex-start;
    padding: 3px 10px;
    font-size: 11px;
  }
</style>
