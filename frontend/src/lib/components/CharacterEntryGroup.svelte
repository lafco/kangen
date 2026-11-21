<script lang="ts">
  import { tick } from 'svelte';
  import { store } from '../store.svelte.js';
  import CombatStrip from './CombatStrip.svelte';
  import Icon from './Icon.svelte';
  import { entriesOf, spellLevelLabel } from '../dnd';
  import { levelShort, schoolText } from '../spells.js';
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

  /** Vincula a magia do catálogo: o servidor copia a ficha do livro. */
  async function addFromCatalog(spellId: string) {
    if (saving) return;
    saving = true;
    await store.createCharacterEntry(kind, '', { spell_id: spellId });
    saving = false;
    adding = false;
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

  function onKeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    adding = false;
    draftName = '';
  }

  function patchText(entry: CharacterEntry, field: 'name' | 'notes', event: Event) {
    const value = (event.currentTarget as HTMLInputElement).value;
    if (value !== entry[field]) void store.updateCharacterEntry(entry.id, { [field]: value });
  }

  function patchOptionalText(
    entry: CharacterEntry,
    field: 'casting_time' | 'range' | 'atk_bonus' | 'damage',
    event: Event,
  ) {
    const value = (event.currentTarget as HTMLInputElement).value;
    if (value !== (entry[field] ?? '')) {
      void store.updateCharacterEntry(entry.id, { [field]: value });
    }
  }

  function patchLevel(entry: CharacterEntry, event: Event) {
    const value = Number((event.currentTarget as HTMLSelectElement).value);
    if (value !== entry.level) void store.updateCharacterEntry(entry.id, { level: value });
  }

  function patchFlag(entry: CharacterEntry, field: 'concentration' | 'ritual' | 'material') {
    void store.updateCharacterEntry(entry.id, { [field]: !entry[field] });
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
            <select
              class="level"
              value={entry.level ?? 0}
              aria-label="Nível da magia {entry.name}"
              disabled={!canEditRow}
              onchange={(event) => patchLevel(entry, event)}
            >
              {#each [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as level (level)}
                <option value={level}>{spellLevelLabel(level)}</option>
              {/each}
            </select>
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
            <input
              class="short"
              value={entry.casting_time ?? ''}
            readonly={!canEditRow}
              placeholder="Tempo"
              aria-label="Tempo de conjuração de {entry.name}"
              onchange={(event) => patchOptionalText(entry, 'casting_time', event)}
            />
            <input
              class="short"
              value={entry.range ?? ''}
            readonly={!canEditRow}
              placeholder="Alcance"
              aria-label="Alcance de {entry.name}"
              onchange={(event) => patchOptionalText(entry, 'range', event)}
            />
            <div class="flags" role="group" aria-label="Marcadores de {entry.name}">
              {#each [{ key: 'concentration', label: 'C' }, { key: 'ritual', label: 'R' }, { key: 'material', label: 'M' }] as flag (flag.key)}
                <button
                  type="button"
                  class="flag"
                  class:on={entry[flag.key as 'concentration' | 'ritual' | 'material']}
                  title={flag.key === 'concentration'
                    ? 'Concentração'
                    : flag.key === 'ritual'
                      ? 'Ritual'
                      : 'Material'}
                  aria-pressed={entry[flag.key as 'concentration' | 'ritual' | 'material']}
                  disabled={!canEditRow}
                  onclick={() => patchFlag(entry, flag.key as 'concentration' | 'ritual' | 'material')}
                >
                  {flag.label}
                </button>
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
    <form class="add-row" onsubmit={submit}>
      {#if fromCatalog}
        <FuzzySelect
          options={spellOptions}
          placeholder="Escolher do catálogo de magias"
          emptyText="Nenhuma magia encontrada"
          onSelect={(id) => void addFromCatalog(id)}
        />
        <span class="or">ou</span>
      {/if}
      <input
        bind:this={inputEl}
        bind:value={draftName}
        placeholder={fromCatalog ? 'Magia de casa (texto livre)' : placeholder}
        aria-label={fromCatalog ? 'Magia de casa' : placeholder}
        onkeydown={onKeydown}
      />
      <button type="submit" class="primary" disabled={!draftName.trim() || saving}>
        Adicionar
      </button>
      <button
        type="button"
        class="ghost"
        onclick={() => {
          adding = false;
          draftName = '';
        }}>Cancelar</button
      >
    </form>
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

  .or {
    color: var(--muted);
    font-size: 11px;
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

  .entry.spell {
    grid-template-columns: 96px 2fr 1fr 1fr auto auto;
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

  .entry input,
  .entry select {
    padding: 5px 7px;
    font-size: 12px;
  }

  /* Linha em leitura: some a moldura e o texto ganha destaque. */
  .entry.readonly input:read-only,
  .entry.readonly select:disabled {
    border-color: transparent;
    background: transparent;
    padding-left: 0;
    cursor: default;
    color: var(--text);
  }

  .entry.readonly .flag {
    --btn-bg: transparent;
    --btn-border: transparent;
    --btn-fg: var(--muted);
  }

  .flags {
    display: flex;
    gap: 4px;
  }

  .flag {
    --btn-bg: transparent;
    --btn-bg-hover: color-mix(in srgb, var(--text) 8%, transparent);
    --btn-border: var(--border);
    --btn-fg: var(--muted);
    width: 26px;
    justify-content: center;
    padding: 4px 0;
    font-size: 11px;
    font-weight: 600;
  }

  .flag.on {
    --btn-bg: var(--accent-soft);
    --btn-border: color-mix(in srgb, var(--accent) 45%, transparent);
    --btn-fg: var(--text);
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
