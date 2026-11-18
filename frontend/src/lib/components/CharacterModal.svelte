<script lang="ts">
  import { store } from '../store.svelte.js';
  import { autofocus } from '../actions';
  import Icon from './Icon.svelte';
  import { ABILITIES, abilityModifier, armorClass, initiative, passivePerception, proficiencyBonus, savingThrowMod, signed } from '../dnd';
  import type { Ability, Character, UpdateCharacter } from '../types';

  /** Valores editáveis do modal; numéricos já convertidos para número. */
  interface Draft {
    name: string;
    class: string;
    level: number;
    subclass: string;
    species: string;
    background: string;
    xp: number;
    size: string;
    speed: string;
    ac: number;
    shield_bonus: number;
    hp_current: number;
    hp_max: number;
    hp_temp: number;
    hit_dice_spent: number;
    hit_dice_max: number;
    initiative_bonus: number;
    heroic_inspiration: boolean;
    strength: number;
    dexterity: number;
    constitution: number;
    intelligence: number;
    wisdom: number;
    charisma: number;
    saving_throws: Partial<Record<Ability, boolean>>;
    appearance: string;
    backstory: string;
    alignment: string;
    equipment: string;
    notes: string;
  }

  function draftOf(character: Character): Draft {
    return {
      name: character.name,
      class: character.class,
      level: character.level,
      subclass: character.subclass,
      species: character.species,
      background: character.background,
      xp: character.xp,
      size: character.size,
      speed: character.speed,
      ac: character.ac,
      shield_bonus: character.shield_bonus,
      hp_current: character.hp_current,
      hp_max: character.hp_max,
      hp_temp: character.hp_temp,
      hit_dice_spent: character.hit_dice_spent,
      hit_dice_max: character.hit_dice_max,
      initiative_bonus: character.initiative_bonus,
      heroic_inspiration: character.heroic_inspiration,
      strength: character.strength,
      dexterity: character.dexterity,
      constitution: character.constitution,
      intelligence: character.intelligence,
      wisdom: character.wisdom,
      charisma: character.charisma,
      saving_throws: { ...character.saving_throws },
      appearance: character.appearance,
      backstory: character.backstory,
      alignment: character.alignment,
      equipment: character.equipment,
      notes: character.notes,
    };
  }

  const character = $derived(store.editingCharacter);
  const profile = $derived(store.mesaCampaign);

  let draft = $state<Draft>(emptyDraft());
  let syncedId = $state<string | null>(null);
  let confirmingRemove = $state(false);

  function emptyDraft(): Draft {
    return {
      name: '',
      class: '',
      level: 1,
      subclass: '',
      species: '',
      background: '',
      xp: 0,
      size: '',
      speed: '',
      ac: 10,
      shield_bonus: 0,
      hp_current: 0,
      hp_max: 0,
      hp_temp: 0,
      hit_dice_spent: 0,
      hit_dice_max: 0,
      initiative_bonus: 0,
      heroic_inspiration: false,
      strength: 10,
      dexterity: 10,
      constitution: 10,
      intelligence: 10,
      wisdom: 10,
      charisma: 10,
      saving_throws: {},
      appearance: '',
      backstory: '',
      alignment: '',
      equipment: '',
      notes: '',
    };
  }

  // Sincroniza o rascunho apenas ao abrir outra ficha, para um refresh do
  // WebSocket não sobrescrever uma edição ainda não salva.
  $effect(() => {
    const current = character;
    if (!current) {
      syncedId = null;
      return;
    }
    if (current.id === syncedId) return;
    syncedId = current.id;
    draft = draftOf(current);
    confirmingRemove = false;
  });

  /** Ficha com os valores do rascunho, para os cálculos derivados da exibição. */
  const preview = $derived(character ? { ...character, ...draft } : null);

  const dirty = $derived.by(() => {
    if (!character) return false;
    const current = draftOf(character);
    return Object.keys(current).some(
      (key) =>
        JSON.stringify(current[key as keyof Draft]) !==
        JSON.stringify(draft[key as keyof Draft]),
    );
  });

  /** Campos numéricos vazios viram `undefined` no rascunho: não são enviados. */
  function payload(): UpdateCharacter {
    const out: Record<string, unknown> = { ...draft };
    for (const [key, value] of Object.entries(out)) {
      if (value === undefined) delete out[key];
    }
    return out as UpdateCharacter;
  }

  async function save() {
    if (!character) return;
    const name = draft.name.trim();
    if (!name) return;
    await store.updateCharacter(character.id, { ...payload(), name });
    store.closeCharacter();
  }

  async function remove() {
    if (!character) return;
    await store.deleteCharacter(character.id);
  }

  async function toggleArchived() {
    if (!character) return;
    await store.toggleCharacterArchived(character.id);
  }

  /** Fecha salvando se algo mudou; senão apenas fecha. */
  function saveAndClose() {
    if (dirty) void save();
    else store.closeCharacter();
  }

  function toggleSave(ability: Ability) {
    draft.saving_throws = {
      ...draft.saving_throws,
      [ability]: !draft.saving_throws[ability],
    };
  }

  $effect(() => {
    if (!character) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      saveAndClose();
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  });
</script>

{#if character && preview}
  <div class="overlay">
    <button class="backdrop" aria-label="Fechar" onclick={() => store.closeCharacter()}></button>

    <div class="modal" role="dialog" aria-modal="true" aria-label="Ficha de personagem">
      <header>
        <div class="heading">
          <h2>{draft.name || 'Nova ficha'}</h2>
          <span class="campaign">{profile?.name ?? ''}</span>
        </div>
        <button class="ghost" onclick={() => store.closeCharacter()}>×</button>
      </header>

      <div class="body">
        <section>
          <h3>Identidade</h3>
          <div class="grid">
            <label class="wide">
              Nome
              <input bind:value={draft.name} use:autofocus />
            </label>
            <label>
              Classe
              <input bind:value={draft.class} />
            </label>
            <label>
              Nível
              <input type="number" min="1" max="20" bind:value={draft.level} />
            </label>
            <label>
              Subclasse
              <input bind:value={draft.subclass} />
            </label>
            <label>
              Espécie
              <input bind:value={draft.species} />
            </label>
            <label>
              Antecedente
              <input bind:value={draft.background} />
            </label>
            <label>
              XP
              <input type="number" min="0" bind:value={draft.xp} />
            </label>
            <label>
              Tamanho
              <input bind:value={draft.size} placeholder="Médio" />
            </label>
            <label>
              Deslocamento
              <input bind:value={draft.speed} placeholder="9 m" />
            </label>
          </div>
        </section>

        <section>
          <h3>Combate</h3>
          <div class="grid">
            <label>
              CA
              <input type="number" bind:value={draft.ac} />
            </label>
            <label>
              Escudo
              <input type="number" bind:value={draft.shield_bonus} />
            </label>
            <label>
              PV atual
              <input type="number" bind:value={draft.hp_current} />
            </label>
            <label>
              PV máx
              <input type="number" min="0" bind:value={draft.hp_max} />
            </label>
            <label>
              PV temp
              <input type="number" min="0" bind:value={draft.hp_temp} />
            </label>
            <label>
              Dados de vida gastos
              <input type="number" min="0" bind:value={draft.hit_dice_spent} />
            </label>
            <label>
              Dados de vida máx
              <input type="number" min="0" bind:value={draft.hit_dice_max} />
            </label>
            <label>
              Iniciativa (bônus)
              <input type="number" bind:value={draft.initiative_bonus} />
            </label>
            <label class="inline">
              <input type="checkbox" bind:checked={draft.heroic_inspiration} />
              Inspiração heroica
            </label>
          </div>
          <dl class="derived">
            <div><dt>CA total</dt><dd>{armorClass(preview)}</dd></div>
            <div><dt>Iniciativa</dt><dd>{signed(initiative(preview))}</dd></div>
            <div><dt>Proficiência</dt><dd>{signed(proficiencyBonus(preview))}</dd></div>
            <div><dt>Perc. passiva</dt><dd>{passivePerception(preview)}</dd></div>
          </dl>
        </section>

        <section>
          <h3>Atributos</h3>
          <div class="abilities">
            {#each ABILITIES as ability (ability.key)}
              <div class="ability">
                <span class="ability-name">{ability.short}</span>
                <input
                  type="number"
                  min="1"
                  max="30"
                  aria-label={ability.label}
                  bind:value={draft[ability.key]}
                />
                <span class="mod">{signed(abilityModifier(draft[ability.key]))}</span>
                <button
                  type="button"
                  class="save"
                  class:trained={draft.saving_throws[ability.key]}
                  aria-pressed={!!draft.saving_throws[ability.key]}
                  title="Proficiente no teste de resistência de {ability.label}"
                  onclick={() => toggleSave(ability.key)}
                >
                  resistência {signed(savingThrowMod(preview, ability.key))}
                </button>
              </div>
            {/each}
          </div>
        </section>

        <section>
          <h3>Aparência, história e notas</h3>
          <label>
            Tendência
            <input bind:value={draft.alignment} placeholder="Neutro e bom" />
          </label>
          <label>
            Aparência
            <textarea rows="2" bind:value={draft.appearance}></textarea>
          </label>
          <label>
            História e personalidade
            <textarea rows="3" bind:value={draft.backstory}></textarea>
          </label>
          <label>
            Equipamento
            <textarea rows="2" bind:value={draft.equipment}></textarea>
          </label>
          <label>
            Notas
            <textarea rows="2" bind:value={draft.notes}></textarea>
          </label>
        </section>
      </div>

      <footer>
        {#if confirmingRemove}
          <button class="ghost danger" onclick={remove}>Remover mesmo</button>
          <button class="ghost" onclick={() => (confirmingRemove = false)}>Cancelar</button>
        {:else}
          <button class="ghost danger" onclick={() => (confirmingRemove = true)}>
            <Icon name="trash" size="0.9em" />
            Remover
          </button>
          <button class="ghost" onclick={toggleArchived}>
            <Icon name={character.archived ? 'restore' : 'archive'} size="0.9em" />
            {character.archived ? 'Desarquivar' : 'Arquivar'}
          </button>
        {/if}
        <div class="spacer"></div>
        <button class="ghost" onclick={() => store.closeCharacter()}>Cancelar</button>
        <button class="primary" onclick={save} disabled={!draft.name.trim()}>Salvar</button>
      </footer>
    </div>
  </div>
{/if}

<style>
  .overlay {
    position: fixed;
    inset: 0;
    z-index: 100;
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding: 32px 16px;
    overflow-y: auto;
  }

  .backdrop {
    position: absolute;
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

  .modal {
    position: relative;
    z-index: 1;
    width: 100%;
    max-width: 640px;
    display: flex;
    flex-direction: column;
    max-height: calc(100vh - 64px);
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--panel);
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5);
  }

  header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
    padding: 16px 18px 0;
  }

  .heading {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  h2 {
    margin: 0;
    font-size: 16px;
  }

  .campaign {
    color: var(--muted);
    font-size: 12px;
  }

  .body {
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: 14px 18px;
    overflow-y: auto;
  }

  section {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  h3 {
    margin: 0;
    color: var(--muted);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
    gap: 10px;
  }

  label {
    display: flex;
    flex-direction: column;
    gap: 4px;
    color: var(--muted);
    font-size: 11px;
  }

  label.wide {
    grid-column: span 2;
  }

  label.inline {
    flex-direction: row;
    align-items: center;
    gap: 6px;
    color: var(--text);
    font-size: 12px;
    align-self: end;
    padding-bottom: 6px;
  }

  label.inline input {
    width: auto;
  }

  .derived {
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
    margin: 0;
    padding: 8px 10px;
    border-radius: 8px;
    background: var(--panel-2);
    font-size: 12px;
  }

  .derived div {
    display: flex;
    gap: 5px;
  }

  .derived dt {
    color: var(--muted);
  }

  .derived dd {
    margin: 0;
    color: var(--text);
    font-weight: 600;
  }

  .abilities {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(88px, 1fr));
    gap: 8px;
  }

  .ability {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: 8px 6px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--panel-2);
  }

  .ability-name {
    color: var(--muted);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.06em;
  }

  .ability input {
    width: 100%;
    text-align: center;
    font-size: 16px;
    font-weight: 600;
    padding: 4px;
  }

  .mod {
    color: var(--text);
    font-size: 12px;
  }

  .save {
    --btn-bg: transparent;
    --btn-bg-hover: color-mix(in srgb, var(--text) 8%, transparent);
    --btn-border: var(--border);
    --btn-fg: var(--muted);
    width: 100%;
    justify-content: center;
    padding: 2px 4px;
    font-size: 10px;
    font-weight: 500;
  }

  .save.trained {
    --btn-bg: var(--accent-soft);
    --btn-border: color-mix(in srgb, var(--accent) 45%, transparent);
    --btn-fg: var(--text);
  }

  footer {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 12px 18px;
    border-top: 1px solid var(--border);
  }

  .spacer {
    flex: 1;
  }
</style>
