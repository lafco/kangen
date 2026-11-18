<script lang="ts">
  import { tick } from 'svelte';
  import { store } from '../store.svelte.js';
  import { autofocus } from '../actions';
  import Icon from './Icon.svelte';
  import Select from './Select.svelte';
  import CharacterEntryGroup from './CharacterEntryGroup.svelte';
  import {
    ABILITIES,
    ARMOR_TRAINING_OPTIONS,
    COINS,
    ENTRY_GROUPS,
    SKILL_GROUPS,
    SPELL_LEVELS,
    abilityModifier,
    armorClass,
    initiative,
    nextProficiency,
    passivePerception,
    proficiencyBonus,
    proficiencyLabel,
    savingThrowMod,
    signed,
    skillMod,
    spellAttackBonus,
    spellSaveDc,
    spellSlot,
    spellcastingModifier,
  } from '../dnd';
  import type {
    Ability,
    ArmorTraining,
    Character,
    CoinKey,
    SkillKey,
    SkillProficiency,
    SpellSlot,
    UpdateCharacter,
  } from '../types';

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
    skills: Partial<Record<SkillKey, SkillProficiency>>;
    armor_training: Partial<Record<ArmorTraining, boolean>>;
    weapon_profs: string;
    tool_profs: string;
    languages: string;
    coins: Record<CoinKey, number>;
    spellcasting_ability: string;
    spell_slots: Record<string, SpellSlot>;
    appearance: string;
    backstory: string;
    alignment: string;
    equipment: string;
    notes: string;
  }

  function coinsOf(character: Character): Record<CoinKey, number> {
    const coins = {} as Record<CoinKey, number>;
    for (const { key } of COINS) coins[key] = character.coins[key] ?? 0;
    return coins;
  }

  function slotsOf(character: Character): Record<string, SpellSlot> {
    const slots: Record<string, SpellSlot> = {};
    for (const level of SPELL_LEVELS) {
      slots[String(level)] = { ...spellSlot(character, level) };
    }
    return slots;
  }

  function emptySlots(): Record<string, SpellSlot> {
    const slots: Record<string, SpellSlot> = {};
    for (const level of SPELL_LEVELS) slots[String(level)] = { total: 0, expended: 0 };
    return slots;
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
      skills: { ...character.skills },
      armor_training: { ...character.armor_training },
      weapon_profs: character.weapon_profs,
      tool_profs: character.tool_profs,
      languages: character.languages,
      coins: coinsOf(character),
      spellcasting_ability: character.spellcasting_ability,
      spell_slots: slotsOf(character),
      appearance: character.appearance,
      backstory: character.backstory,
      alignment: character.alignment,
      equipment: character.equipment,
      notes: character.notes,
    };
  }

  const character = $derived(store.editingCharacter);
  const campaign = $derived(store.mesaCampaign);

  let draft = $state<Draft>(emptyDraft());
  let syncedId = $state<string | null>(null);
  let confirmingRemove = $state(false);
  /** `view` = ficha pronta para ler; `edit` = todos os campos liberados. */
  let mode = $state<'view' | 'edit'>('view');
  let modalEl = $state<HTMLDivElement | null>(null);
  /** Campo liberado por duplo clique, fora do modo de edição. */
  let fieldEditing = $state<string | null>(null);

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
      skills: {},
      armor_training: {},
      weapon_profs: '',
      tool_profs: '',
      languages: '',
      coins: { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 },
      spellcasting_ability: '',
      // A ficha sempre tem os nove níveis: o template acessa cada um.
      spell_slots: emptySlots(),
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
    // Ficha recém-criada abre pronta para preencher; as demais abrem em leitura.
    mode = store.startEditingCharacter ? 'edit' : 'view';
    store.startEditingCharacter = false;
    fieldEditing = null;
  });

  /** Ficha com os valores do rascunho, para os cálculos derivados da exibição. */
  const preview = $derived(
    character
      ? {
          ...character,
          ...draft,
          coins: { ...draft.coins },
          spell_slots: { ...draft.spell_slots },
        }
      : null,
  );

  const spellcastingOptions = $derived([
    { value: '', label: 'Não conjura' },
    ...ABILITIES.map((ability) => ({ value: ability.key as string, label: ability.label })),
  ]);

  /** Comparação estável de objetos, para saber se o rascunho divergiu da ficha. */
  function stable(value: unknown): string {
    return JSON.stringify(value, (_key, item) =>
      item && typeof item === 'object' && !Array.isArray(item)
        ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)))
        : item,
    );
  }

  const dirty = $derived(
    character ? stable(draftOf(character)) !== stable(draft) : false,
  );

  /** Inteiro seguro para um campo de número vazio. */
  function int(value: number, fallback = 0): number {
    return Number.isFinite(value) ? Math.trunc(value) : fallback;
  }

  /** Campos numéricos vazios viram `undefined` no rascunho: não são enviados. */
  function payload(): UpdateCharacter {
    const out: Record<string, unknown> = { ...draft };
    for (const [key, value] of Object.entries(out)) {
      if (value === undefined) delete out[key];
    }
    const coins = {} as Record<CoinKey, number>;
    for (const { key } of COINS) coins[key] = int(draft.coins[key]);
    out.coins = coins;
    const slots: Record<string, SpellSlot> = {};
    for (const level of SPELL_LEVELS) {
      const slot = draft.spell_slots[String(level)];
      const total = int(slot?.total ?? 0);
      const expended = int(slot?.expended ?? 0);
      if (total > 0 || expended > 0) slots[String(level)] = { total, expended };
    }
    out.spell_slots = slots;
    return out as UpdateCharacter;
  }

  /** Se um campo pode ser editado agora (modo edição ou duplo clique nele). */
  function canEdit(key: string): boolean {
    return mode === 'edit' || fieldEditing === key;
  }

  /** Abre a edição de um único campo, com o foco e o texto selecionado. */
  async function beginField(key: string) {
    if (mode === 'edit') return;
    fieldEditing = key;
    // Espera o campo ficar editável (readonly sai) antes de focar.
    await tick();
    const el = modalEl?.querySelector<HTMLElement>(`[data-field="${key}"]`);
    el?.focus();
    if (el instanceof HTMLInputElement) el.select();
  }

  /**
   * Fecha a edição de um único campo gravando só ele. No modo edição quem
   * grava é o Salvar, então aqui não faz nada.
   */
  function endField(key: string) {
    if (mode === 'edit' || fieldEditing !== key) return;
    fieldEditing = null;
    if (!character || !dirty) return;
    // Moedas e espaços são editados em grupo: o patch leva o objeto inteiro.
    if (key === 'coins') {
      void store.updateCharacter(character.id, { coins: payload().coins });
      return;
    }
    if (key === 'spell_slots') {
      void store.updateCharacter(character.id, { spell_slots: payload().spell_slots });
      return;
    }
    const value = draft[key as keyof Draft];
    if (value === undefined) return;
    void store.updateCharacter(character.id, { [key]: value } as UpdateCharacter);
  }

  /**
   * Liga `readonly`/`disabled` e os eventos de duplo clique e de saída do
   * campo num elemento de formulário, para não repetir isso em cada campo.
   */
  function field(node: HTMLElement, params: { key: string; editable: boolean }) {
    const apply = (editable: boolean) => {
      node.dataset.field = params.key;
      node.tabIndex = editable ? 0 : -1;
      if (node instanceof HTMLInputElement) {
        if (node.type === 'checkbox') node.disabled = !editable;
        else node.readOnly = !editable;
      } else if (node instanceof HTMLTextAreaElement) {
        node.readOnly = !editable;
      }
    };
    apply(params.editable);

    const onDblClick = () => beginField(params.key);
    const onBlur = () => endField(params.key);
    node.addEventListener('dblclick', onDblClick);
    node.addEventListener('blur', onBlur);

    return {
      update(next: { key: string; editable: boolean }) {
        params = next;
        apply(next.editable);
      },
      destroy() {
        node.removeEventListener('dblclick', onDblClick);
        node.removeEventListener('blur', onBlur);
      },
    };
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

  function toggleSave(ability: Ability) {
    draft.saving_throws = {
      ...draft.saving_throws,
      [ability]: !draft.saving_throws[ability],
    };
  }

  function cycleSkill(key: SkillKey) {
    draft.skills = { ...draft.skills, [key]: nextProficiency(draft.skills[key]) };
  }

  function toggleArmor(key: ArmorTraining) {
    draft.armor_training = { ...draft.armor_training, [key]: !draft.armor_training[key] };
  }

  /** Cancela a edição em andamento e volta a ficha para leitura. */
  function cancelEdit() {
    if (character) draft = draftOf(character);
    fieldEditing = null;
    mode = 'view';
  }

  $effect(() => {
    if (!character) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      if (fieldEditing) {
        endField(fieldEditing);
        return;
      }
      if (mode === 'edit') {
        cancelEdit();
        return;
      }
      store.closeCharacter();
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  });
</script>

{#if character && preview}
  <div class="overlay">
    <button class="backdrop" aria-label="Fechar" onclick={() => store.closeCharacter()}></button>

    <div
      class="modal"
      role="dialog"
      aria-modal="true"
      aria-label="Ficha de personagem"
      bind:this={modalEl}
    >
      <header>
        <div class="heading">
          <h2>{draft.name || 'Nova ficha'}</h2>
          <span class="campaign">{campaign?.name ?? ''}</span>
        </div>
        <div class="mode-switch" role="group" aria-label="Modo da ficha">
          <button
            class:active={mode === 'view'}
            aria-pressed={mode === 'view'}
            onclick={() => {
              if (mode !== 'view') cancelEdit();
            }}>Ver</button
          >
          <button
            class:active={mode === 'edit'}
            aria-pressed={mode === 'edit'}
            onclick={() => (mode = 'edit')}>Editar</button
          >
        </div>
        <button class="ghost" onclick={() => store.closeCharacter()}>×</button>
      </header>

      <div class="body">
        <section>
          <h3>Identidade</h3>
          <div class="grid">
            <label class="wide">
              Nome
              <input bind:value={draft.name} use:field={{ key: 'name', editable: canEdit('name') }} use:autofocus />
            </label>
            <label>
              Classe
              <input bind:value={draft.class} use:field={{ key: 'class', editable: canEdit('class') }} />
            </label>
            <label>
              Nível
              <input type="number" min="1" max="20" bind:value={draft.level} use:field={{ key: 'level', editable: canEdit('level') }} />
            </label>
            <label>
              Subclasse
              <input bind:value={draft.subclass} use:field={{ key: 'subclass', editable: canEdit('subclass') }} />
            </label>
            <label>
              Espécie
              <input bind:value={draft.species} use:field={{ key: 'species', editable: canEdit('species') }} />
            </label>
            <label>
              Antecedente
              <input bind:value={draft.background} use:field={{ key: 'background', editable: canEdit('background') }} />
            </label>
            <label>
              XP
              <input type="number" min="0" bind:value={draft.xp} use:field={{ key: 'xp', editable: canEdit('xp') }} />
            </label>
            <label>
              Tamanho
              <input bind:value={draft.size} use:field={{ key: 'size', editable: canEdit('size') }} placeholder="Médio" />
            </label>
            <label>
              Deslocamento
              <input bind:value={draft.speed} use:field={{ key: 'speed', editable: canEdit('speed') }} placeholder="9 m" />
            </label>
          </div>
        </section>

        <section>
          <h3>Combate</h3>
          <div class="grid">
            <label>
              CA
              <input type="number" bind:value={draft.ac} use:field={{ key: 'ac', editable: canEdit('ac') }} />
            </label>
            <label>
              Escudo
              <input type="number" bind:value={draft.shield_bonus} use:field={{ key: 'shield_bonus', editable: canEdit('shield_bonus') }} />
            </label>
            <label>
              PV atual
              <input type="number" bind:value={draft.hp_current} use:field={{ key: 'hp_current', editable: canEdit('hp_current') }} />
            </label>
            <label>
              PV máx
              <input type="number" min="0" bind:value={draft.hp_max} use:field={{ key: 'hp_max', editable: canEdit('hp_max') }} />
            </label>
            <label>
              PV temp
              <input type="number" min="0" bind:value={draft.hp_temp} use:field={{ key: 'hp_temp', editable: canEdit('hp_temp') }} />
            </label>
            <label>
              Dados de vida gastos
              <input type="number" min="0" bind:value={draft.hit_dice_spent} use:field={{ key: 'hit_dice_spent', editable: canEdit('hit_dice_spent') }} />
            </label>
            <label>
              Dados de vida máx
              <input type="number" min="0" bind:value={draft.hit_dice_max} use:field={{ key: 'hit_dice_max', editable: canEdit('hit_dice_max') }} />
            </label>
            <label>
              Iniciativa (bônus)
              <input type="number" bind:value={draft.initiative_bonus} use:field={{ key: 'initiative_bonus', editable: canEdit('initiative_bonus') }} />
            </label>
            <label class="inline">
              <input type="checkbox" bind:checked={draft.heroic_inspiration} use:field={{ key: 'heroic_inspiration', editable: canEdit('heroic_inspiration') }} />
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
                  bind:value={draft[ability.key]} use:field={{ key: ability.key, editable: canEdit(ability.key) }}
                />
                <span class="mod">{signed(abilityModifier(draft[ability.key]))}</span>
                <button
                  type="button"
                  class="save"
                  class:trained={draft.saving_throws[ability.key]}
                  aria-pressed={!!draft.saving_throws[ability.key]}
                  title="Proficiente no teste de resistência de {ability.label}"
                  disabled={mode !== 'edit'}
                  onclick={() => toggleSave(ability.key)}
                >
                  resistência {signed(savingThrowMod(preview, ability.key))}
                </button>
              </div>
            {/each}
          </div>
        </section>

        <section>
          <h3>Perícias</h3>
          <p class="legend">
            {#if mode === 'edit'}
              Clique para alternar entre sem proficiência, proficiente e especialista.
            {:else}
              No modo edição o clique alterna a proficiência.
            {/if}
          </p>
          <div class="skill-groups">
            {#each SKILL_GROUPS as group (group.ability)}
              <div class="skill-group">
                <span class="group-name">{group.label}</span>
                {#each group.skills as skill (skill.key)}
                  {@const degree = draft.skills[skill.key]}
                  <button
                    type="button"
                    class="skill"
                    class:trained={degree === 'prof'}
                    class:expert={degree === 'expert'}
                    class:static={mode !== 'edit'}
                    aria-label="{skill.label}: {proficiencyLabel(degree)}"
                    title="{skill.label}: {proficiencyLabel(degree)}"
                    onclick={() => mode === 'edit' && cycleSkill(skill.key)}
                  >
                    <span class="marker">{degree === 'expert' ? 'E' : degree === 'prof' ? 'P' : ''}</span>
                    <span class="skill-name">{skill.label}</span>
                    <span class="skill-mod">{signed(skillMod(preview, skill.key))}</span>
                  </button>
                {/each}
              </div>
            {/each}
          </div>
        </section>

        <section>
          <h3>Treinamento e proficiências</h3>
          <div class="armor-training">
            <span class="group-name">Armaduras</span>
            {#each ARMOR_TRAINING_OPTIONS as option (option.key)}
              <label class="inline">
                <input
                  type="checkbox"
                  checked={!!draft.armor_training[option.key]}
                  disabled={mode !== 'edit'}
                  onchange={() => toggleArmor(option.key)}
                />
                {option.label}
              </label>
            {/each}
          </div>
          <div class="grid">
            <label class="wide">
              Armas
              <input bind:value={draft.weapon_profs} use:field={{ key: 'weapon_profs', editable: canEdit('weapon_profs') }} placeholder="Armas simples, marciais" />
            </label>
            <label class="wide">
              Ferramentas
              <input bind:value={draft.tool_profs} use:field={{ key: 'tool_profs', editable: canEdit('tool_profs') }} placeholder="Ferramentas de ladrão" />
            </label>
            <label class="wide">
              Idiomas
              <input bind:value={draft.languages} use:field={{ key: 'languages', editable: canEdit('languages') }} placeholder="Comum, élfico" />
            </label>
          </div>
        </section>

        <section>
          <h3>Conjuração</h3>
          <div class="spellcasting">
            <label
              class:readonly={!canEdit('spellcasting_ability')}
              ondblclick={() => beginField('spellcasting_ability')}
            >
              Habilidade
              <Select
                value={draft.spellcasting_ability}
                options={spellcastingOptions}
                ariaLabel="Habilidade de conjuração"
                disabled={!canEdit('spellcasting_ability')}
                onchange={(value) => (draft.spellcasting_ability = value)}
              />
            </label>
            <dl class="derived">
              <div><dt>Modificador</dt><dd>{spellcastingModifier(preview) === null ? '—' : signed(spellcastingModifier(preview) as number)}</dd></div>
              <div><dt>DC</dt><dd>{spellSaveDc(preview) ?? '—'}</dd></div>
              <div><dt>Ataque</dt><dd>{spellAttackBonus(preview) === null ? '—' : signed(spellAttackBonus(preview) as number)}</dd></div>
            </dl>
          </div>
          <div class="slots">
            <span class="group-name">Espaços de magia</span>
            <div class="slot-grid">
              {#each SPELL_LEVELS as level (level)}
                <div class="slot">
                  <span class="slot-level">{level}º</span>
                  <label>
                    total
                    <input
                      type="number"
                      min="0"
                      aria-label="Espaços totais de nível {level}"
                      bind:value={draft.spell_slots[String(level)].total} use:field={{ key: 'spell_slots', editable: canEdit('spell_slots') }}
                    />
                  </label>
                  <label>
                    gastos
                    <input
                      type="number"
                      min="0"
                      aria-label="Espaços gastos de nível {level}"
                      bind:value={draft.spell_slots[String(level)].expended} use:field={{ key: 'spell_slots', editable: canEdit('spell_slots') }}
                    />
                  </label>
                </div>
              {/each}
            </div>
          </div>
        </section>

        {#each ENTRY_GROUPS as group (group.kind)}
          <CharacterEntryGroup
            kind={group.kind}
            title={group.title}
            placeholder={group.placeholder}
            editable={mode === 'edit'}
          />
        {/each}

        <section>
          <h3>Aparência, história e notas</h3>
          <label>
            Tendência
            <input bind:value={draft.alignment} use:field={{ key: 'alignment', editable: canEdit('alignment') }} placeholder="Neutro e bom" />
          </label>
          <label>
            Aparência
            <textarea rows="2" bind:value={draft.appearance} use:field={{ key: 'appearance', editable: canEdit('appearance') }}></textarea>
          </label>
          <label>
            História e personalidade
            <textarea rows="3" bind:value={draft.backstory} use:field={{ key: 'backstory', editable: canEdit('backstory') }}></textarea>
          </label>
          <label>
            Equipamento
            <textarea rows="2" bind:value={draft.equipment} use:field={{ key: 'equipment', editable: canEdit('equipment') }}></textarea>
          </label>
          <label>
            Notas
            <textarea rows="2" bind:value={draft.notes} use:field={{ key: 'notes', editable: canEdit('notes') }}></textarea>
          </label>
        </section>

        <section>
          <h3>Moedas</h3>
          <div class="coins">
            {#each COINS as coin (coin.key)}
              <label>
                {coin.label}
                <input type="number" min="0" bind:value={draft.coins[coin.key]} use:field={{ key: 'coins', editable: canEdit('coins') }} />
              </label>
            {/each}
          </div>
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
        {#if mode === 'edit'}
          <button class="ghost" onclick={cancelEdit}>Cancelar</button>
          <button class="primary" onclick={save} disabled={!draft.name.trim()}>Salvar</button>
        {:else}
          <button class="ghost" onclick={() => store.closeCharacter()}>Fechar</button>
          <button class="primary" onclick={() => (mode = 'edit')}>Editar</button>
        {/if}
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
    max-width: 780px;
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
    align-items: center;
    gap: 8px;
    padding: 16px 18px 0;
  }

  header .heading {
    margin-right: auto;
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

  /* Alternador leitura/edição. */
  .mode-switch {
    display: flex;
    gap: 2px;
    margin-left: auto;
    padding: 2px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--panel-2);
  }

  .mode-switch button {
    --btn-bg: transparent;
    --btn-bg-hover: color-mix(in srgb, var(--text) 8%, transparent);
    --btn-border: transparent;
    --btn-fg: var(--muted);
    padding: 3px 10px;
    border-radius: 999px;
    font-size: 12px;
  }

  .mode-switch button.active {
    --btn-bg: var(--panel);
    --btn-fg: var(--text);
    --btn-border: var(--border);
  }

  /* Campo em leitura: parece texto, sem moldura, e edita com duplo clique. */
  /* Campo em leitura: parece texto, sem moldura, e edita com duplo clique. */
  .modal input:read-only:not([type='checkbox']),
  .modal textarea:read-only {
    border-color: transparent;
    background: transparent;
    padding-left: 0;
    cursor: default;
    color: var(--text);
  }

  .modal input:read-only::placeholder,
  .modal textarea:read-only::placeholder {
    color: var(--muted);
    opacity: 0.6;
  }

  .modal textarea:read-only {
    resize: none;
  }

  /* O seletor de conjuração é um componente: em leitura perde a moldura. */
  :global(.modal label.readonly .select .control) {
    border-color: transparent;
    background: transparent;
    cursor: default;
  }

  .modal textarea:read-only,
  .modal input:read-only {
    pointer-events: auto;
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

  .legend {
    margin: -4px 0 0;
    color: var(--muted);
    font-size: 11px;
    opacity: 0.8;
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

  .skill-groups {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
    gap: 10px;
  }

  .skill-group {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--panel-2);
  }

  .group-name {
    color: var(--muted);
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .skill {
    --btn-bg: transparent;
    --btn-bg-hover: color-mix(in srgb, var(--text) 8%, transparent);
    --btn-border: transparent;
    --btn-fg: var(--text);
    display: grid;
    grid-template-columns: 14px 1fr auto;
    align-items: center;
    gap: 6px;
    padding: 3px 5px;
    font-size: 12px;
    font-weight: 400;
    text-align: left;
  }

  .skill.static {
    --btn-bg-hover: transparent;
    --btn-fg: var(--text);
    cursor: default;
  }

  .skill.expert {
    --btn-bg: color-mix(in srgb, var(--accent) 22%, transparent);
  }

  .skill.trained {
    --btn-bg: var(--accent-soft);
  }

  .marker {
    color: var(--accent);
    font-size: 10px;
    font-weight: 700;
    text-align: center;
  }

  .skill-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .skill-mod {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }

  .armor-training {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 14px;
  }

  .spellcasting {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 12px;
  }

  .spellcasting label {
    min-width: 170px;
  }

  .spellcasting .derived {
    flex: 1;
  }

  .slots {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .slot-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
    gap: 6px;
  }

  .slot {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 8px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel-2);
  }

  .slot-level {
    color: var(--text);
    font-size: 12px;
    font-weight: 600;
    min-width: 22px;
  }

  .slot label {
    flex: 1;
    font-size: 10px;
  }

  .slot input {
    padding: 4px 6px;
    font-size: 12px;
  }

  .coins {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(80px, 1fr));
    gap: 8px;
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
