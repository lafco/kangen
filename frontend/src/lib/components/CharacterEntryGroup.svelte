<script lang="ts">
  import { tick } from 'svelte';
  import { store } from '../store.svelte.js';
  import CombatStrip from './CombatStrip.svelte';
  import Icon from './Icon.svelte';
  import { entriesOf, spellLevelLabel } from '../dnd';
  import { castingTimeText, levelShort, rangeText, schoolText } from '../spells.js';
  import FuzzySelect from './FuzzySelect.svelte';
  import type { CharacterEntry, EntryKind } from '../types';

  /** Um grupo de blocos repetíveis: título, lista e composer de novo item. */
  let {
    kind,
    title,
    placeholder,
    editable = false,
  }: { kind: EntryKind; title: string; placeholder: string; editable?: boolean } = $props();

  let adding = $state(false);
  let saving = $state(false);
  let draftName = $state('');
  let inputEl = $state<HTMLInputElement | null>(null);
  /** Linha liberada por duplo clique, fora do modo de edição da ficha. */
  let editingRowId = $state<string | null>(null);

  const entries = $derived(entriesOf(store.characterEntries, kind));

  /** Só o grupo de magias oferece escolher do catálogo. */
  const fromCatalog = $derived(kind === 'spell');

  const spellOptions = $derived(
    store.spells.map((spell) => ({
      id: spell.id,
      label: `${spell.name} (${levelShort(spell.level)}${
        spell.school ? `, ${schoolText(spell.school)}` : ''
      })`,
    })),
  );

  /**
   * Vincula a magia do catálogo: o servidor copia a ficha do livro. A escolha
   * não fecha o seletor — preencher as magias do personagem é escolher várias.
   */
  async function addFromCatalog(spellId: string) {
    if (saving) return;
    saving = true;
    await store.createCharacterEntry(kind, '', { spell_id: spellId });
    saving = false;
  }

  /** Abre a ficha da magia vinculada. */
  function openSpell(entry: CharacterEntry) {
    if (entry.spell_id) void store.openSpell(entry.spell_id);
  }

  /** Se a linha aceita edição agora. */
  function rowEditable(id: string): boolean {
    return editable || editingRowId === id;
  }

  async function startAdd() {
    if (fromCatalog && store.spells.length === 0) void store.loadSpells();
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
    const value = (event.currentTarget as HTMLInputElement).value;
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
</script>

<!-- Grupo vazio não ocupa espaço na leitura; no modo edição aparece para
     oferecer o botão de adicionar. -->
{#if entries.length > 0 || editable}
<section>
  <h3>{title}</h3>

  {#if entries.length > 0}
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
          {#if kind === 'spell'}
            <!-- Magia do catálogo: nível, tempo, alcance e marcadores são dados
                 do livro, então aparecem como texto, sem campo para editar. -->
            <span class="level">{spellLevelLabel(entry.level ?? 0)}</span>
          {/if}

          <div class="name-row">
            <input
              class="name"
              value={entry.name}
              readonly={!canEditRow}
              aria-label="Nome de {title.toLowerCase()}"
              onchange={(event) => patchText(entry, 'name', event)}
            />
            {#if entry.spell_id}
              <button
                type="button"
                class="ghost spell-link"
                title="Abrir a magia no catálogo"
                aria-label="Abrir {entry.name} no catálogo"
                onclick={() => openSpell(entry)}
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

          {#if kind === 'spell'}
            {@const meta = spellMeta(entry)}
            <span class="spell-meta" title={meta}>{meta}</span>
            <div class="flags">
              {#each spellFlags(entry) as flag (flag.key)}
                <span class="flag" title={flag.title}>{flag.label}</span>
              {/each}
            </div>
          {/if}

          <input
            class="notes"
            value={entry.notes}
            readonly={!canEditRow}
            placeholder="Notas"
            aria-label="Notas de {entry.name}"
            onchange={(event) => patchText(entry, 'notes', event)}
          />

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
      <!-- Magia só entra pelo catálogo: o seletor ocupa a linha inteira e o
           Escape (com a lista fechada) sai do composer, tratado aqui porque o
           keydown sobe da lista. -->
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <div class="add-row catalog" onkeydown={onKeydown} role="group" aria-label={title}>
        <div class="picker">
          <FuzzySelect
            options={spellOptions}
            placeholder="Escolher do catálogo de magias"
            emptyText="Nenhuma magia encontrada"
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

  .entries {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .entry {
    display: grid;
    grid-template-columns: 2fr 1fr 1fr 1fr auto;
    align-items: center;
    gap: 6px;
  }

  /* Magia: nível, nome, tempo/alcance, marcadores, notas e remover. Os dados
     do livro são texto, então a linha cabe sem quebrar o botão de remover. */
  .entry.spell {
    grid-template-columns: auto minmax(0, 2fr) auto auto minmax(0, 1fr) auto;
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

  .entry input {
    padding: 5px 7px;
    font-size: 12px;
  }

  /* Nível da magia e tempo/alcance: texto, não campo. */
  .entry .level,
  .entry .spell-meta {
    padding: 5px 0;
    font-size: 12px;
    white-space: nowrap;
  }

  .entry .spell-meta {
    max-width: 16em;
    overflow: hidden;
    color: var(--muted);
    text-overflow: ellipsis;
  }

  /* Linha em leitura: some a moldura e o texto ganha destaque. */
  .entry.readonly input:read-only {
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
