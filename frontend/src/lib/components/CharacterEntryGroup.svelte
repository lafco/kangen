<script lang="ts">
  import { tick } from 'svelte';
  import { store } from '../store.svelte.js';
  import { autoGrow } from '../actions';
  import CombatStrip from './CombatStrip.svelte';
  import Icon from './Icon.svelte';
  import { entriesOf, spellLevelLabel } from '../dnd';
  import { castingTimeText, levelShort, rangeText, schoolText } from '../spells.js';
  import { featCategoryLabel, featName } from '../feats.js';
  import FuzzySelect from './FuzzySelect.svelte';
  import type { CharacterEntry, EntryKind } from '../types';

  /** Um grupo de blocos repetíveis: título, lista e composer de novo item. */
  let {
    kind,
    title,
    placeholder,
    editable = false,
    staleIds = new Set<string>(),
    bookText,
    openOrigin,
  }: {
    kind: EntryKind;
    title: string;
    placeholder: string;
    editable?: boolean;
    /**
     * Linhas derivadas do livro que o nível atual não pede mais e que ficaram
     * na ficha por terem sido editadas (o recálculo nunca apaga edição).
     */
    staleIds?: Set<string>;
    /**
     * Texto do livro da linha derivada, para o botão "trazer o texto". Devolve
     * vazio quando não há o que trazer (linha escrita à mão, catálogo sem ela).
     */
    bookText?: (entry: CharacterEntry) => string;
    /**
     * Abre a origem da linha derivada no catálogo (a característica dentro do
     * card da classe). Ausente = o grupo só abre magia, talento e espécie.
     */
    openOrigin?: (entry: CharacterEntry) => void;
  } = $props();

  let adding = $state(false);
  let saving = $state(false);
  let draftName = $state('');
  let inputEl = $state<HTMLInputElement | null>(null);
  /** Linha liberada por duplo clique, fora do modo de edição da ficha. */
  let editingRowId = $state<string | null>(null);

  const entries = $derived(entriesOf(store.characterEntries, kind));

  /**
   * Magias na ordem da ficha de conjurador: nível e, dentro dele, nome.
   *
   * A posição da linha é a ordem de criação, que serve para os outros grupos;
   * para magia o que se procura na mesa é o nível.
   */
  const spellEntries = $derived(
    [...entries].sort(
      (a, b) =>
        (a.level ?? 0) - (b.level ?? 0) || a.name.localeCompare(b.name, 'pt-BR'),
    ),
  );

  /** Magias e talentos entram pelo catálogo; o resto é texto livre. */
  const fromCatalog = $derived(kind === 'spell' || kind === 'feat');

  /**
   * Característica e traço trazem o texto do livro inteiro na linha.
   *
   * Nesses dois grupos as notas são o corpo do traço (Markdown de um parágrafo
   * a uma lista inteira), então viram `<textarea>` que cresce com o conteúdo —
   * uma linha de `<input>` esconderia o texto que o jogador precisa ler na mesa.
   */
  const longNotes = $derived(kind === 'trait' || kind === 'feature');

  const spellOptions = $derived(
    store.spells.map((spell) => ({
      id: spell.id,
      label: `${spell.name} (${levelShort(spell.level)}${
        spell.school ? `, ${schoolText(spell.school)}` : ''
      })`,
    })),
  );

  /** Talentos do livro, com a categoria: "Iniciado em Magia (Origem)". */
  const featOptions = $derived(
    store.feats.map((feat) => ({
      id: feat.id,
      label: `${featName(feat)}${feat.category ? ` (${featCategoryLabel(feat.category)})` : ''}`,
    })),
  );

  const catalogOptions = $derived(kind === 'feat' ? featOptions : spellOptions);

  const catalogPlaceholder = $derived(
    kind === 'feat' ? 'Escolher do catálogo de talentos' : 'Escolher do catálogo de magias',
  );

  const catalogEmpty = $derived(
    kind === 'feat' ? 'Nenhum talento encontrado' : 'Nenhuma magia encontrada',
  );

  /**
   * Vincula o item do catálogo: o servidor copia a ficha do livro. A escolha
   * não fecha o seletor — preencher as magias (ou talentos) do personagem é
   * escolher vários.
   */
  async function addFromCatalog(id: string) {
    if (saving) return;
    saving = true;
    if (kind === 'feat') await store.createCharacterEntry(kind, '', { feat_id: id });
    else await store.createCharacterEntry(kind, '', { spell_id: id });
    saving = false;
  }

  /** Abre a ficha da magia, do talento ou da espécie vinculada. */
  function openLinked(entry: CharacterEntry) {
    if (entry.spell_id) void store.openSpell(entry.spell_id);
    else if (entry.feat_id) void store.openFeat(entry.feat_id);
    else if (entry.species_id) void store.openSpecies(entry.species_id);
    else openOrigin?.(entry);
  }

  /** A linha pode abrir alguma coisa no catálogo? */
  function hasOrigin(entry: CharacterEntry): boolean {
    if (entry.spell_id || entry.feat_id || entry.species_id) return true;
    return entry.origin_key !== null && openOrigin !== undefined;
  }

  /** Se a linha aponta para o catálogo (dica do botão de abrir). */
  function linkedTitle(entry: CharacterEntry): string {
    if (entry.spell_id) return 'Abrir a magia no catálogo';
    if (entry.feat_id) return 'Abrir o talento no catálogo';
    if (entry.species_id) return 'Abrir a espécie no catálogo';
    return 'Abrir no card da classe';
  }

  /** Texto do livro da linha derivada, quando há. */
  function sourceText(entry: CharacterEntry): string {
    if (entry.origin_key === null) return '';
    return bookText?.(entry) ?? '';
  }

  /**
   * Traz o texto do livro para as notas da linha.
   *
   * A nota é do jogador: se ele já escreveu algo, a substituição é confirmada
   * (o texto do livro continua no card da classe, não se perde nada).
   */
  async function fillFromBook(entry: CharacterEntry): Promise<void> {
    const text = sourceText(entry).trim();
    if (text === '') return;
    const current = entry.notes.trim();
    if (current !== '' && current !== text) {
      if (!confirm(`Substituir as notas de "${entry.name}" pelo texto do livro?`)) return;
    }
    await store.updateCharacterEntry(entry.id, { notes: text });
  }

  /** O catálogo do grupo já foi carregado? */
  function loadCatalog(): void {
    if (kind === 'feat') {
      if (store.feats.length === 0) void store.loadFeats();
      return;
    }
    if (store.spells.length === 0) void store.loadSpells();
  }

  /** Se a linha aceita edição agora. */
  function rowEditable(id: string): boolean {
    return editable || editingRowId === id;
  }

  async function startAdd() {
    if (fromCatalog) loadCatalog();
    adding = true;
    draftName = '';
    await tick();
    inputEl?.focus();
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const name = draftName.trim();
    if (!name || saving) return;
    saving = true;
    const created = await store.createCharacterEntry(kind, name);
    saving = false;
    draftName = '';
    adding = false;
    if (created) await tick();
    inputEl?.blur();
  }

  /** Fecha o composer sem criar nada. */
  function cancelAdd() {
    adding = false;
    draftName = '';
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    cancelAdd();
  }

  function patchText(entry: CharacterEntry, field: 'name' | 'notes', event: Event) {
    const value = (event.currentTarget as HTMLInputElement | HTMLTextAreaElement).value;
    if (value !== entry[field]) void store.updateCharacterEntry(entry.id, { [field]: value });
  }

  function patchOptionalText(
    entry: CharacterEntry,
    field: 'atk_bonus' | 'damage',
    event: Event,
  ) {
    const value = (event.currentTarget as HTMLInputElement).value;
    if (value !== (entry[field] ?? '')) {
      void store.updateCharacterEntry(entry.id, { [field]: value });
    }
  }

  /** Marcadores da magia na ordem em que o livro os imprime. */
  const SPELL_FLAGS = [
    { key: 'concentration', label: 'C', title: 'Concentração' },
    { key: 'ritual', label: 'R', title: 'Ritual' },
    { key: 'material', label: 'M', title: 'Material' },
  ] as const;

  /**
   * Tempo e alcance numa linha só. Passam pelo vocabulário da magia porque o
   * banco guarda o texto do livro em inglês ("1 bonus action", "60 feet").
   */
  function spellMeta(entry: CharacterEntry): string {
    const parts = [
      castingTimeText(entry.casting_time ?? ''),
      rangeText(entry.range ?? ''),
    ];
    return parts.filter((part) => part.trim() !== '').join(' · ');
  }

  /** Só os marcadores que a magia tem: chip apagado só ocupava espaço. */
  function spellFlags(entry: CharacterEntry) {
    return SPELL_FLAGS.filter((flag) => entry[flag.key]);
  }

  /** Dica do chip: nome, nível, tempo/alcance e as notas quando houver. */
  function spellTitle(entry: CharacterEntry): string {
    const head = `${entry.name} (${spellLevelLabel(entry.level ?? 0)}${
      spellMeta(entry) ? ` · ${spellMeta(entry)}` : ''
    })`;
    return entry.notes.trim() ? `${head} — ${entry.notes.trim()}` : head;
  }
</script>

<!-- Grupo vazio não ocupa espaço na leitura; no modo edição aparece para
     oferecer o botão de adicionar. -->
{#if entries.length > 0 || editable}
<section>
  <h3>{title}</h3>

  {#if kind === 'spell' && entries.length > 0}
    <!-- Magia em chip: a linha inteira é o botão que abre a magia no catálogo
         (como o chip do equipamento), com o resumo de combate do livro ao
         lado do nome. Duas colunas no lugar de uma linha gigante por magia. -->
    <div class="spell-grid">
      {#each spellEntries as entry (entry.id)}
        {@const meta = spellMeta(entry)}
        <div class="spell-cell">
          <div class="spell-chip">
            <button
              type="button"
              class="spell-open"
              title={spellTitle(entry)}
              aria-label="Abrir {entry.name} no catálogo"
              onclick={() => openLinked(entry)}
            >
              <span class="level">{spellLevelLabel(entry.level ?? 0)}</span>
              <span class="name">{entry.name}</span>
              {#if entry.combat.length > 0}
                <span class="spell-combat">
                  <CombatStrip
                    stats={entry.combat}
                    density="compact"
                    showRange={false}
                    label="Combate de {entry.name}"
                  />
                </span>
              {:else}
                <span class="spell-meta">{meta}</span>
              {/if}
              {#if spellFlags(entry).length > 0}
                <span class="flags">
                  {#each spellFlags(entry) as flag (flag.key)}
                    <span class="flag" title={flag.title}>{flag.label}</span>
                  {/each}
                </span>
              {/if}
            </button>
            {#if editable}
              <button
                type="button"
                class="ghost remove"
                title="Remover"
                aria-label="Remover {entry.name}"
                onclick={() => void store.deleteCharacterEntry(entry.id)}
              >
                <Icon name="trash" size="0.8em" />
              </button>
            {/if}
          </div>
          {#if editable}
            <input
              class="notes"
              value={entry.notes}
              placeholder="Notas"
              aria-label="Notas de {entry.name}"
              onchange={(event) => patchText(entry, 'notes', event)}
            />
          {/if}
        </div>
      {/each}
    </div>
  {:else if entries.length > 0}
    <ul class="entries">
      {#each entries as entry (entry.id)}
        {@const canEditRow = rowEditable(entry.id)}
        <li
          class="entry {kind}"
          class:readonly={!canEditRow}
          ondblclick={() => {
            if (!editable) editingRowId = entry.id;
          }}
          onfocusout={(event) => {
            if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node)) {
              if (editingRowId === entry.id) editingRowId = null;
            }
          }}
        >
          <div class="name-row">
            <input
              class="name"
              value={entry.name}
              readonly={!canEditRow}
              aria-label="Nome de {title.toLowerCase()}"
              onchange={(event) => patchText(entry, 'name', event)}
            />
            {#if staleIds.has(entry.id)}
              <span
                class="badge-old"
                title="Veio do livro em outro nível e continua na ficha porque você editou. Apague se não valer mais."
              >antiga</span>
            {/if}
            {#if sourceText(entry).trim() !== '' && entry.notes.trim() !== sourceText(entry).trim()}
              <!-- Trazer o texto do livro: a linha derivada nasce só com o nome
                   (o texto inteiro pesaria na ficha), e este botão o copia para
                   as notas daquela característica. -->
              <button
                type="button"
                class="ghost spell-link"
                title="Trazer o texto do livro para as notas"
                aria-label="Trazer o texto do livro de {entry.name}"
                onclick={() => void fillFromBook(entry)}
              >
                <Icon name="book" size="0.85em" />
              </button>
            {/if}
            {#if hasOrigin(entry)}
              <button
                type="button"
                class="ghost spell-link"
                title={linkedTitle(entry)}
                aria-label="Abrir {entry.name} no catálogo"
                onclick={() => openLinked(entry)}
              >
                <Icon name="card" size="0.85em" />
              </button>
            {/if}
          </div>

          {#if kind === 'weapon'}
            {#if canEditRow}
              <input
                class="short"
                value={entry.atk_bonus ?? ''}
                placeholder="Ataque/DC"
                aria-label="Bônus de ataque de {entry.name}"
                onchange={(event) => patchOptionalText(entry, 'atk_bonus', event)}
              />
              <input
                class="short"
                value={entry.damage ?? ''}
                placeholder="Dano e tipo"
                aria-label="Dano de {entry.name}"
                onchange={(event) => patchOptionalText(entry, 'damage', event)}
              />
            {:else}
              <!-- Leitura: o mesmo resumo de combate do monstro e da magia,
                   no lugar dos dois campos de texto. -->
              <div class="combat-cell">
                <CombatStrip
                  stats={entry.combat}
                  density="compact"
                  label="Dano de {entry.name}"
                />
              </div>
            {/if}
          {/if}

          {#if longNotes}
            <textarea
              class="notes"
              rows="1"
              value={entry.notes}
              readonly={!canEditRow}
              placeholder="Notas"
              aria-label="Notas de {entry.name}"
              use:autoGrow={entry.notes}
              onchange={(event) => patchText(entry, 'notes', event)}
            ></textarea>
          {:else}
            <input
              class="notes"
              value={entry.notes}
              readonly={!canEditRow}
              placeholder="Notas"
              aria-label="Notas de {entry.name}"
              onchange={(event) => patchText(entry, 'notes', event)}
            />
          {/if}

          {#if canEditRow}
            <button
              type="button"
              class="ghost remove"
              title="Remover"
              aria-label="Remover {entry.name}"
              onclick={() => void store.deleteCharacterEntry(entry.id)}
            >
              <Icon name="trash" size="0.85em" />
            </button>
          {:else}
            <span></span>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}

  {#if adding}
    {#if fromCatalog}
      <!-- Magia e talento só entram pelo catálogo: o seletor ocupa a linha
           inteira e o Escape (com a lista fechada) sai do composer, tratado
           aqui porque o keydown sobe da lista. -->
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <div class="add-row catalog" onkeydown={onKeydown} role="group" aria-label={title}>
        <div class="picker">
          <FuzzySelect
            options={catalogOptions}
            placeholder={catalogPlaceholder}
            emptyText={catalogEmpty}
            keepOpen
            onSelect={(id) => void addFromCatalog(id)}
          />
        </div>
        <button type="button" class="ghost" onclick={cancelAdd}>Pronto</button>
      </div>
    {:else}
      <form class="add-row" onsubmit={submit}>
        <input
          bind:this={inputEl}
          bind:value={draftName}
          {placeholder}
          aria-label={placeholder}
          onkeydown={onKeydown}
        />
        <button type="submit" class="primary" disabled={!draftName.trim() || saving}>
          Adicionar
        </button>
        <button type="button" class="ghost" onclick={cancelAdd}>Cancelar</button>
      </form>
    {/if}
  {:else if editable}
    <button type="button" class="ghost add" onclick={startAdd}>
      <Icon name="plus" size="0.85em" />
      {placeholder}
    </button>
  {/if}
</section>
{/if}

<style>
  section {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  h3 {
    margin: 0;
    color: var(--muted);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .name-row {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
  }

  .name-row .name {
    flex: 1 1 auto;
    min-width: 0;
  }

  .spell-link {
    --btn-bg: transparent;
    --btn-border: transparent;
    --btn-fg: var(--muted);
    flex: none;
    padding: 2px 4px;
  }

  .spell-link:hover {
    --btn-fg: var(--accent);
  }

  /* Seletor do catálogo: ocupa a linha e encolhe junto com ela. */
  .add-row.catalog {
    align-items: center;
  }

  .picker {
    flex: 1 1 auto;
    min-width: 0;
  }

  /* Linha de nível anterior que ficou por ter sido editada. */
  .badge-old {
    flex: none;
    padding: 0 5px;
    border: 1px solid color-mix(in srgb, var(--warn) 55%, transparent);
    border-radius: 999px;
    color: var(--warn);
    font-size: 9px;
    letter-spacing: 0.04em;
    line-height: 1.6;
    text-transform: uppercase;
  }

  .entries {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  /* Magia em chip: a linha inteira é o botão que abre a magia, então cada uma
     ocupa o mesmo tanto do equipamento. Duas colunas quando couber — são
     poucas magias por nível e a ficha tem largura de sobra. */
  .spell-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(310px, 1fr));
    gap: 4px 6px;
  }

  .spell-cell {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  .spell-chip {
    display: flex;
    align-items: center;
    gap: 2px;
    min-width: 0;
    border: 1px solid color-mix(in srgb, var(--accent) 26%, var(--border));
    border-radius: 999px;
    background: var(--panel-2);
    overflow: hidden;
  }

  .spell-open {
    --btn-bg: transparent;
    --btn-bg-hover: transparent;
    --btn-border: transparent;
    --btn-fg: var(--text);
    flex: 1 1 auto;
    display: flex;
    align-items: baseline;
    gap: 6px;
    min-width: 0;
    padding: 3px 4px 3px 9px;
    border-radius: 0;
    font-size: 12px;
    font-weight: 400;
    text-align: left;
  }

  .spell-open:hover .name {
    color: var(--accent);
  }

  .spell-open .level {
    flex: none;
    color: var(--muted);
    font-size: 10px;
    font-weight: 600;
    text-transform: uppercase;
  }

  .spell-open .name {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    font-weight: 500;
    text-overflow: ellipsis;
  }

  /* Resumo de combate (resistência, dados, tipo): ocupa o resto do chip e
     reticencia em vez de empurrar a borda. */
  .spell-combat,
  .spell-meta {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    color: var(--muted);
    font-size: 11px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .spell-open .flags {
    flex: none;
    gap: 3px;
  }

  /* Marcador da magia no chip: só a letra, sem moldura. */
  .spell-open .flag {
    min-width: 0;
    padding: 0;
    border: none;
    background: transparent;
    color: var(--muted);
    font-size: 10px;
  }

  .spell-chip .remove {
    flex: none;
    width: 19px;
    height: 19px;
    padding: 0;
    justify-content: center;
    border-color: transparent;
    background: transparent;
    color: var(--muted);
  }

  .spell-chip .remove:hover {
    background: var(--danger-bg);
    color: var(--danger-text);
  }

  /* Notas da magia: só no modo edição, numa linha por baixo do chip. */
  .spell-cell .notes {
    padding: 3px 9px;
    font-size: 11px;
  }

  .entry {
    display: grid;
    grid-template-columns: 2fr 1fr 1fr 1fr auto;
    align-items: center;
    gap: 6px;
  }

  /* Arma em leitura: o resumo ocupa as duas colunas dos campos de texto. */
  .combat-cell {
    grid-column: span 2;
    min-width: 0;
  }

  .entry.feature,
  .entry.trait,
  .entry.feat,
  .entry.attunement {
    grid-template-columns: 2fr 3fr auto;
  }

  /* Característica e traço têm notas longas: o nome fica no topo da linha, ao
     lado da primeira linha do texto, em vez de flutuar no meio do parágrafo. */
  .entry.feature,
  .entry.trait {
    align-items: start;
  }

  .entry input,
  .entry textarea {
    padding: 5px 7px;
    font-size: 12px;
  }

  /* Corpo do traço: quebra de linha de Markdown aparece como no livro. */
  .entry textarea.notes {
    line-height: 1.4;
    white-space: pre-wrap;
  }

  /* Linha em leitura: some a moldura e o texto ganha destaque. */
  .entry.readonly input:read-only,
  .entry.readonly textarea:read-only {
    border-color: transparent;
    background: transparent;
    padding-left: 0;
    cursor: default;
    color: var(--text);
  }

  .flags {
    display: flex;
    gap: 4px;
  }

  /* Marcador da magia: só leitura, então é selo de uma letra. */
  .flag {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 18px;
    padding: 1px 4px;
    border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
    border-radius: 4px;
    background: var(--accent-soft);
    font-size: 10px;
    font-weight: 600;
    cursor: help;
  }

  .remove {
    padding: 4px;
  }

  .add-row {
    display: flex;
    gap: 6px;
  }

  .add {
    align-self: flex-start;
    padding: 3px 6px;
    font-size: 12px;
  }
</style>
