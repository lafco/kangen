<script lang="ts">
  import { tick } from 'svelte';
  import { autoGrow } from '../actions';
  import { ESCAPE, escapeLayer } from '../escape';
  import { store } from '../store.svelte.js';
  import { richText } from '../bestiary.js';
  import { fold } from '../fuzzy.js';
  import {
    abilitiesText,
    armorText,
    className,
    classFeatures,
    classSubclasses,
    classSubclassTitle,
    classTable,
    classText,
    levelRows,
    progressionText,
    skillsText,
    spellcastingText,
    subclassText,
  } from '../classes.js';
  import type { DndFeature } from '../types';

  const cls = $derived(store.classInView);

  /** Nome, apresentação e equipamento já resolvidos para pt-BR. */
  const nome = $derived(cls ? className(cls) : '');
  const texto = $derived(cls ? classText(cls) : { description: '', starting_equipment: '' });
  const tituloSubclasse = $derived(cls ? classSubclassTitle(cls) : '');
  const tabela = $derived(cls ? classTable(cls) : []);
  const subclasses = $derived(cls ? classSubclasses(cls) : []);

  /** Características agrupadas por nível, na ordem do livro. */
  const featuresByLevel = $derived.by(() => {
    const groups: { level: number; features: DndFeature[] }[] = [];
    for (const feature of cls ? classFeatures(cls) : []) {
      const last = groups[groups.length - 1];
      if (last && last.level === feature.level) last.features.push(feature);
      else groups.push({ level: feature.level, features: [feature] });
    }
    return groups;
  });

  const spell = $derived(spellcastingText(cls?.spellcasting ?? {}));
  const progression = $derived(progressionText(cls?.spellcasting ?? {}));
  const subclass = $derived(cls ? subclassText(cls) : '');

  /**
   * Subclasse pedida pela ficha: o card abre já nela, sem caçar na lista.
   * O nome pode chegar em português ou no do livro.
   */
  const focusSubclass = $derived(store.classFocusSubclass);

  const focusIndex = $derived.by(() => {
    const needle = fold(focusSubclass ?? '');
    if (needle === '' || !cls) return -1;
    const translated = classSubclasses(cls);
    return cls.subclasses.findIndex(
      (raw, index) =>
        fold(translated[index]?.name ?? raw.name) === needle ||
        fold(raw.name) === needle ||
        fold(raw.short_name) === needle,
    );
  });

  let modalEl = $state<HTMLDivElement | null>(null);

  /** Característica pedida pela ficha, para rolar e destacar. */
  const focusFeature = $derived(store.classFocusFeature);
  /** Nome (dobrado) da característica destacada por alguns segundos. */
  let highlighted = $state<string | null>(null);

  // Rola até a característica pedida e a deixa destacada por um instante:
  // é o "abrir no card" da ficha, que sabe qual característica pedir.
  $effect(() => {
    if (!cls || !focusFeature) return;
    const needle = fold(focusFeature);
    void tick().then(() => {
      const nodes = modalEl?.querySelectorAll<HTMLElement>('[data-feature]') ?? [];
      const node = [...nodes].find((item) => fold(item.dataset.feature ?? '') === needle);
      if (!node) return;
      // Abre a subclasse que contém a característica, se for o caso.
      node.closest('details')?.setAttribute('open', '');
      node.scrollIntoView({ block: 'center' });
      highlighted = needle;
    });
  });

  $effect(() => {
    if (highlighted === null) return;
    const timer = setTimeout(() => (highlighted = null), 2600);
    return () => clearTimeout(timer);
  });

  // Rola até a subclasse focada quando o card termina de renderizar.
  $effect(() => {
    if (!cls || focusIndex < 0) return;
    const index = focusIndex;
    void tick().then(() => {
      modalEl?.querySelectorAll<HTMLElement>('.subclass')[index]?.scrollIntoView({
        block: 'start',
      });
    });
  });

  /** Esc fecha o card (só ele: a pilha de camadas cuida do que está por baixo). */
  $effect(() => {
    if (!cls) return;
    return escapeLayer(ESCAPE.card, () => store.closeClass());
  });

  /** Notas do mestre sobre a classe. */
  let notes = $state('');
  let savingNotes = $state(false);
  let savedNotes = $state(false);
  let notesSyncedId: string | null = null;

  $effect(() => {
    const current = cls;
    if (!current || current.id === notesSyncedId) return;
    notesSyncedId = current.id;
    notes = current.notes;
    savedNotes = false;
  });

  async function saveNotes() {
    const current = cls;
    if (!current) return;
    savingNotes = true;
    await store.saveClassNotes(current.id, notes);
    savingNotes = false;
    savedNotes = true;
  }
</script>

{#if cls}
  <div class="overlay">
    <button class="backdrop" aria-label="Fechar" onclick={() => store.closeClass()}></button>

    <div
      class="modal"
      role="dialog"
      aria-modal="true"
      aria-label="Classe {nome}"
      style="--c-color: {cls.color || 'var(--accent)'}"
      bind:this={modalEl}
    >
      <header>
        <div class="titles">
          <h2>{nome}</h2>
          {#if nome !== cls.name}
            <p class="native">{cls.name}</p>
          {/if}
          <p class="sub">
            {cls.source} 2024{#if cls.source_page} · p. {cls.source_page}{/if} · dado de vida
            d{cls.hit_die}
            {#if subclass}· {subclass}{/if}
          </p>
        </div>
        <button class="ghost" title="Fechar" onclick={() => store.closeClass()}>×</button>
      </header>

      <div class="rule"></div>

      {#if texto.description}
        <section class="body">{@html richText(texto.description)}</section>
      {/if}

      <dl class="traits">
        <div>
          <dt>Atributos principais</dt>
          <dd>{abilitiesText(cls.primary_abilities)}</dd>
        </div>
        <div>
          <dt>Resistências</dt>
          <dd>{abilitiesText(cls.saving_throws)}</dd>
        </div>
        <div>
          <dt>Perícias</dt>
          <dd>
            {cls.skill_count === 0
              ? '—'
              : `${cls.skill_count} à escolha${cls.skill_options.length > 0
                  ? ` (${skillsText(cls.skill_options)})`
                  : ''}`}
          </dd>
        </div>
        <div>
          <dt>Armaduras</dt>
          <dd>{cls.armor_training.length > 0 ? armorText(cls.armor_training) : '—'}</dd>
        </div>
        <div>
          <dt>Armas</dt>
          <dd>{cls.weapon_proficiencies.length > 0 ? cls.weapon_proficiencies.join(', ') : '—'}</dd>
        </div>
        <div>
          <dt>Ferramentas</dt>
          <dd>{cls.tool_proficiencies.length > 0 ? cls.tool_proficiencies.join(', ') : '—'}</dd>
        </div>
        {#if spell}
          <div>
            <dt>Conjuração</dt>
            <dd>{spell}{#if progression}<small> ({progression})</small>{/if}</dd>
          </div>
        {/if}
      </dl>

      {#if texto.starting_equipment}
        <section class="equipment">
          <h3>Equipamento inicial</h3>
          <div class="body">{@html richText(texto.starting_equipment)}</div>
        </section>
      {/if}

      {#if tabela.length > 0}
        <section class="levels">
          <h3>Tabela de níveis</h3>
          {#each tabela as group, index (index)}
            {#if group.title}
              <h4>{group.title}</h4>
            {/if}
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Nível</th>
                    {#each group.columns as column, columnIndex (columnIndex)}
                      <th>{column}</th>
                    {/each}
                  </tr>
                </thead>
                <tbody>
                  {#each levelRows(group.rows) as row (row.level)}
                    <tr>
                      <th scope="row">{row.level}</th>
                      {#each row.cells as cell, cellIndex (cellIndex)}
                        <td>{cell}</td>
                      {/each}
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
          {/each}
        </section>
      {/if}

      {#if featuresByLevel.length > 0}
        <section class="features">
          <h3>Características de classe</h3>
          {#each featuresByLevel as group (group.level)}
            <div class="level">
              <h4>Nível {group.level}</h4>
              {#each group.features as feature (feature.name + feature.level)}
                <article
                  class="feature"
                  class:focused={highlighted === fold(feature.name)}
                  data-feature={feature.name}
                >
                  <h5>{feature.name}</h5>
                  <div class="body">{@html richText(feature.body)}</div>
                </article>
              {/each}
            </div>
          {/each}
        </section>
      {/if}

      {#if subclasses.length > 0}
        <section class="subclasses">
          <h3>{tituloSubclasse || 'Subclasses'}</h3>
          {#each subclasses as item, index (item.name)}
            <details class="subclass" open={index === focusIndex}>
              <summary>
                <span class="sub-name">{item.name}</span>
                {#if item.page}<small>p. {item.page}</small>{/if}
                <span class="sub-count">{item.features.length} características</span>
              </summary>
              {#if item.description}
                <div class="body">{@html richText(item.description)}</div>
              {/if}
              {#each item.features as feature (feature.name + feature.level)}
                <article
                  class="feature"
                  class:focused={highlighted === fold(feature.name)}
                  data-feature={feature.name}
                >
                  <h5>{feature.name} <small>nível {feature.level}</small></h5>
                  <div class="body">{@html richText(feature.body)}</div>
                </article>
              {/each}
            </details>
          {/each}
        </section>
      {/if}

      <section class="notes">
        <h3>Notas do mestre</h3>
        <textarea
          rows="3"
          bind:value={notes}
          use:autoGrow={notes}
          placeholder="Como você usa esta classe na campanha, ajustes, combinações…"
        ></textarea>
        <div class="notes-actions">
          {#if savedNotes}<span class="saved">Salvo</span>{/if}
          <button
            class="primary"
            disabled={savingNotes || notes === cls.notes}
            onclick={() => void saveNotes()}
          >
            {savingNotes ? 'Salvando…' : 'Salvar notas'}
          </button>
        </div>
      </section>
    </div>
  </div>
{/if}

<style>
  .overlay {
    position: fixed;
    inset: 0;
    z-index: var(--z-card);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
  }

  .backdrop {
    position: absolute;
    inset: 0;
    background: color-mix(in srgb, #000 55%, transparent);
    border: 0;
  }

  .modal {
    position: relative;
    width: min(820px, 100%);
    max-height: calc(100vh - 48px);
    overflow: auto;
    padding: 18px 22px 22px;
    border: 1px solid var(--border);
    border-top: 3px solid var(--c-color);
    border-radius: 12px;
    background: var(--panel);
    box-shadow: 0 24px 60px color-mix(in srgb, #000 40%, transparent);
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

  h2 {
    margin: 0;
    font-size: 20px;
  }

  .native {
    margin: 2px 0 0;
    color: var(--muted);
    font-size: 12px;
  }

  .sub {
    margin: 2px 0 0;
    color: var(--muted);
    font-size: 12px;
  }

  .rule {
    height: 2px;
    margin: 10px 0 14px;
    background: var(--c-color);
    opacity: 0.5;
  }

  h3 {
    margin: 18px 0 8px;
    font-size: 13px;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  h4 {
    margin: 12px 0 6px;
    font-size: 12px;
    color: var(--muted);
  }

  h5 {
    margin: 10px 0 3px;
    font-size: 13px;
  }

  h5 small {
    color: var(--muted);
    font-size: 10px;
    font-weight: 400;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .body {
    font-size: 13px;
    line-height: 1.5;
  }

  .body :global(p) {
    margin: 0 0 8px;
  }

  .body :global(ul) {
    margin: 0 0 8px;
    padding-left: 20px;
  }

  .body :global(table) {
    width: 100%;
    margin: 6px 0 10px;
    border-collapse: collapse;
    font-size: 12px;
  }

  .body :global(th),
  .body :global(td) {
    padding: 3px 6px;
    border: 1px solid var(--border);
    text-align: left;
  }

  .body :global(th) {
    background: color-mix(in srgb, var(--text) 6%, transparent);
    font-weight: 600;
  }

  .traits {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 6px 18px;
    margin: 0;
    padding: 10px 12px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel-2);
  }

  .traits div {
    display: flex;
    gap: 6px;
    font-size: 12px;
  }

  .traits dt {
    flex: none;
    color: var(--muted);
  }

  .traits dd {
    margin: 0;
  }

  .levels .table-wrap {
    overflow-x: auto;
    border: 1px solid var(--border);
    border-radius: 8px;
  }

  .levels table {
    width: 100%;
    border-collapse: collapse;
    font-size: 11px;
    white-space: nowrap;
  }

  .levels th,
  .levels td {
    padding: 3px 8px;
    border-bottom: 1px solid var(--border);
    text-align: left;
  }

  .levels thead th {
    position: sticky;
    top: 0;
    background: var(--panel-2);
    font-weight: 600;
  }

  .levels tbody th {
    color: var(--muted);
    font-weight: 600;
    text-align: center;
  }

  .levels tbody tr:last-child th,
  .levels tbody tr:last-child td {
    border-bottom: 0;
  }

  .feature {
    padding: 0 0 4px;
  }

  /* Característica pedida pela ficha: fica marcada por alguns segundos, para o
     olho achar o texto que o jogador acabou de clicar. */
  .feature.focused {
    margin: 0 -6px;
    padding: 2px 6px 4px;
    border-radius: 6px;
    background: color-mix(in srgb, var(--accent) 14%, transparent);
    box-shadow: inset 2px 0 0 var(--accent);
  }

  .feature + .feature {
    margin-top: 4px;
  }

  .subclass {
    margin-bottom: 6px;
    padding: 8px 12px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel-2);
  }

  .subclass summary {
    display: flex;
    align-items: baseline;
    gap: 8px;
    cursor: pointer;
    font-size: 13px;
  }

  .sub-name {
    font-weight: 600;
  }

  .subclass summary small {
    color: var(--muted);
    font-size: 11px;
  }

  .sub-count {
    margin-left: auto;
    color: var(--muted);
    font-size: 11px;
  }

  .notes textarea {
    width: 100%;
    resize: vertical;
    font-size: 13px;
  }

  .notes-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 10px;
    margin-top: 6px;
  }

  .saved {
    color: var(--muted);
    font-size: 11px;
  }
</style>
