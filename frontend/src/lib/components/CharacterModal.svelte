<script lang="ts">
  import { tick } from 'svelte';
  import { store } from '../store.svelte.js';
  import { autofocus, autoGrow, sheetField } from '../actions';
  import NumberField from './NumberField.svelte';
  import Icon from './Icon.svelte';
  import Select from './Select.svelte';
  import CharacterEntryGroup from './CharacterEntryGroup.svelte';
  import Portrait from './Portrait.svelte';
  import ImageCropper from './ImageCropper.svelte';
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
    portrait_url: string;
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
    death_saves_successes: number;
    death_saves_failures: number;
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
      portrait_url: character.portrait_url,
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
      death_saves_successes: character.death_saves_successes,
      death_saves_failures: character.death_saves_failures,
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
  /** Perícia liberada por duplo clique, fora do modo de edição. */
  let skillEditing = $state<string | null>(null);
  /** Seletor de arquivo do retrato (o botão é quem aparece). */
  let portraitInput = $state<HTMLInputElement | null>(null);
  /** URL local da imagem escolhida; enquanto existir, o recorte está aberto. */
  let cropSource = $state<string | null>(null);
  let uploading = $state(false);

  function emptyDraft(): Draft {
    return {
      name: '',
      portrait_url: '',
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
      death_saves_successes: 0,
      death_saves_failures: 0,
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
    skillEditing = null;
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

  function pickPortrait() {
    portraitInput?.click();
  }

  /** Abre o recorte com a imagem escolhida (nada é enviado ainda). */
  function onPortraitChosen(event: Event & { currentTarget: HTMLInputElement }) {
    const file = event.currentTarget.files?.[0];
    // Limpa o campo para escolher o mesmo arquivo de novo funcionar.
    event.currentTarget.value = '';
    if (!file) return;
    dropCrop();
    cropSource = URL.createObjectURL(file);
  }

  function dropCrop() {
    if (cropSource) URL.revokeObjectURL(cropSource);
    cropSource = null;
  }

  /** Sobe o recorte e grava a URL na ficha (a ficha salva por campo). */
  async function confirmCrop(blob: Blob) {
    if (!character) return;
    uploading = true;
    const url = await store.uploadImage(new File([blob], 'retrato', { type: blob.type }));
    uploading = false;
    if (!url) return;
    draft.portrait_url = url;
    void store.updateCharacter(character.id, { portrait_url: url });
    dropCrop();
  }

  function removePortrait() {
    if (!character) return;
    draft.portrait_url = '';
    void store.updateCharacter(character.id, { portrait_url: '' });
  }

  // Fechar a ficha no meio do recorte não deixa o arquivo preso na memória.
  $effect(() => () => dropCrop());

  /**
   * PV em leitura: clique soma 1, clique com o botão direito subtrai 1. Grava
   * na hora, como o passo de proficiência das perícias.
   */
  function bumpHp(field: 'hp_current' | 'hp_temp', delta: number) {
    if (!character) return;
    const current = int(draft[field], 0);
    const next = Math.max(0, current + delta);
    if (next === current) return;
    draft[field] = next;
    void store.updateCharacter(character.id, { [field]: next } as UpdateCharacter);
  }

  /**
   * Clique em qualquer ponto do card de PV dá o passo. O campo de PV máx é a
   * exceção: ele é outro controle e fica fora do clique do card.
   */
  function vitalStep(
    event: MouseEvent,
    field: 'hp_current' | 'hp_temp',
    delta: number,
  ) {
    if (mode !== 'view') return;
    if ((event.target as HTMLElement | null)?.closest('.vital-max')) return;
    if (event.type === 'contextmenu') event.preventDefault();
    bumpHp(field, delta);
  }

  /** Mesmo passo pelo teclado, com o card focado: +/seta cima e −/seta baixo. */
  function vitalKey(event: KeyboardEvent, field: 'hp_current' | 'hp_temp') {
    if (mode !== 'view') return;
    // Teclas dentro dos campos são dos campos (digitar, andar com as setas).
    if ((event.target as HTMLElement | null)?.closest('input, button')) return;
    if (event.key === '+' || event.key === 'ArrowUp') {
      event.preventDefault();
      bumpHp(field, 1);
    } else if (event.key === '-' || event.key === 'ArrowDown') {
      event.preventDefault();
      bumpHp(field, -1);
    }
  }

  function toggleSave(ability: Ability) {
    draft.saving_throws = {
      ...draft.saving_throws,
      [ability]: !draft.saving_throws[ability],
    };
  }

  /** Proficiência em passos: sem proficiência, proficiente, especialista. */
  const SKILL_DEGREES: SkillProficiency[] = ['none', 'prof', 'expert'];

  function stepSkill(key: SkillKey, delta: number) {
    const current = Math.max(0, SKILL_DEGREES.indexOf(draft.skills[key] ?? 'none'));
    const next = Math.min(SKILL_DEGREES.length - 1, Math.max(0, current + delta));
    if (next === current) return;
    draft.skills = { ...draft.skills, [key]: SKILL_DEGREES[next] };
    // Em leitura não existe Salvar: grava as perícias na hora.
    if (mode === 'view' && character) {
      void store.updateCharacter(character.id, { skills: draft.skills });
    }
  }

  function toggleArmor(key: ArmorTraining) {
    draft.armor_training = { ...draft.armor_training, [key]: !draft.armor_training[key] };
  }

  /** Cancela a edição em andamento e volta a ficha para leitura. */
  function cancelEdit() {
    if (character) draft = draftOf(character);
    fieldEditing = null;
    skillEditing = null;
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
          <input
            class="title"
            bind:value={draft.name}
            placeholder="Nova ficha"
            aria-label="Nome do personagem"
            use:autofocus
            use:sheetField={{ key: 'name', editable: canEdit('name'), onStart: () => beginField('name'), onEnd: () => endField('name') }}
          />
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
          <div class="portrait-row">
            <Portrait
              url={draft.portrait_url}
              name={draft.name}
              color={character.color}
              size={56}
            />
            <div class="portrait-actions">
              <button type="button" class="ghost" onclick={pickPortrait}>
                {draft.portrait_url ? 'Trocar imagem' : 'Escolher imagem'}
              </button>
              {#if draft.portrait_url}
                <button type="button" class="ghost danger" onclick={removePortrait}>Remover</button>
              {/if}
            </div>
            <input
              bind:this={portraitInput}
              type="file"
              accept="image/*"
              class="portrait-input"
              onchange={onPortraitChosen}
            />
          </div>
          <div class="grid">
            <label>
              Classe
              <input bind:value={draft.class} use:sheetField={{ key: 'class', editable: canEdit('class'), onStart: () => beginField('class'), onEnd: () => endField('class') }} />
            </label>
            <NumberField label="Nível" bind:value={draft.level} fieldKey="level" ariaLabel="Nível" editable={canEdit('level')} onStart={() => beginField('level')} onEnd={() => endField('level')} clickStep={mode === 'view' && fieldEditing === 'level'} min={1} max={20} />
            <label>
              Subclasse
              <input bind:value={draft.subclass} use:sheetField={{ key: 'subclass', editable: canEdit('subclass'), onStart: () => beginField('subclass'), onEnd: () => endField('subclass') }} />
            </label>
            <label>
              Espécie
              <input bind:value={draft.species} use:sheetField={{ key: 'species', editable: canEdit('species'), onStart: () => beginField('species'), onEnd: () => endField('species') }} />
            </label>
            <label>
              Antecedente
              <input bind:value={draft.background} use:sheetField={{ key: 'background', editable: canEdit('background'), onStart: () => beginField('background'), onEnd: () => endField('background') }} />
            </label>
            <NumberField label="XP" bind:value={draft.xp} fieldKey="xp" ariaLabel="XP" editable={canEdit('xp')} onStart={() => beginField('xp')} onEnd={() => endField('xp')} clickStep={mode === 'view' && fieldEditing === 'xp'} min={0} />
            <label>
              Tamanho
              <input bind:value={draft.size} use:sheetField={{ key: 'size', editable: canEdit('size'), onStart: () => beginField('size'), onEnd: () => endField('size') }} placeholder="Médio" />
            </label>
            <label>
              Deslocamento
              <input bind:value={draft.speed} use:sheetField={{ key: 'speed', editable: canEdit('speed'), onStart: () => beginField('speed'), onEnd: () => endField('speed') }} placeholder="9 m" />
            </label>
          </div>
        </section>

        <section>
          <h3>Combate</h3>
          <!-- CA e PV são os números procurados no meio da rodada: saem do grid
               e ficam grandes, em destaque. -->
          <div class="vitals">
            <div class="vital">
              <span class="vital-label">CA</span>
              <span class="vital-value">{armorClass(preview)}</span>
            </div>
            <!-- O card inteiro é o alvo do clique; o teclado usa +/− e setas. -->
            <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
            <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
            <div
              class="vital"
              class:steppable={mode === 'view'}
              role="group"
              aria-label="PV: clique soma 1, botão direito subtrai 1"
              tabindex={mode === 'view' ? 0 : -1}
              title={mode === 'view' ? 'Clique soma 1 PV; botão direito subtrai 1' : undefined}
              onclick={(event) => vitalStep(event, 'hp_current', 1)}
              oncontextmenu={(event) => vitalStep(event, 'hp_current', -1)}
              onkeydown={(event) => vitalKey(event, 'hp_current')}
            >
              <span class="vital-label">PV</span>
              <NumberField bare variant="hero" bind:value={draft.hp_current} fieldKey="hp_current" ariaLabel="PV atual" editable={canEdit('hp_current')} onStart={() => beginField('hp_current')} onEnd={() => endField('hp_current')} clickStep={mode === 'view' && fieldEditing === 'hp_current'} />
              <span class="vital-sep">/</span>
              <div class="vital-max">
                <NumberField bare variant="compact" min={0} bind:value={draft.hp_max} fieldKey="hp_max" ariaLabel="PV máx" editable={canEdit('hp_max')} onStart={() => beginField('hp_max')} onEnd={() => endField('hp_max')} clickStep={mode === 'view' && fieldEditing === 'hp_max'} />
              </div>
            </div>
            <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
            <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
            <div
              class="vital"
              class:steppable={mode === 'view'}
              role="group"
              aria-label="PV temporário: clique soma 1, botão direito subtrai 1"
              tabindex={mode === 'view' ? 0 : -1}
              title={mode === 'view' ? 'Clique soma 1 PV temporário; botão direito subtrai 1' : undefined}
              onclick={(event) => vitalStep(event, 'hp_temp', 1)}
              oncontextmenu={(event) => vitalStep(event, 'hp_temp', -1)}
              onkeydown={(event) => vitalKey(event, 'hp_temp')}
            >
              <span class="vital-label">PV temp</span>
              <NumberField bare variant="hero" min={0} bind:value={draft.hp_temp} fieldKey="hp_temp" ariaLabel="PV temp" editable={canEdit('hp_temp')} onStart={() => beginField('hp_temp')} onEnd={() => endField('hp_temp')} clickStep={mode === 'view' && fieldEditing === 'hp_temp'} />
            </div>
          </div>
          <div class="grid">
            <NumberField label="CA base" bind:value={draft.ac} fieldKey="ac" ariaLabel="CA base" editable={canEdit('ac')} onStart={() => beginField('ac')} onEnd={() => endField('ac')} clickStep={mode === 'view' && fieldEditing === 'ac'} min={0} />
            <NumberField label="Escudo" bind:value={draft.shield_bonus} fieldKey="shield_bonus" ariaLabel="Escudo" editable={canEdit('shield_bonus')} onStart={() => beginField('shield_bonus')} onEnd={() => endField('shield_bonus')} clickStep={mode === 'view' && fieldEditing === 'shield_bonus'} />
            <NumberField label="Dados de vida gastos" bind:value={draft.hit_dice_spent} fieldKey="hit_dice_spent" ariaLabel="Dados de vida gastos" editable={canEdit('hit_dice_spent')} onStart={() => beginField('hit_dice_spent')} onEnd={() => endField('hit_dice_spent')} clickStep={mode === 'view' && fieldEditing === 'hit_dice_spent'} min={0} />
            <NumberField label="Dados de vida máx" bind:value={draft.hit_dice_max} fieldKey="hit_dice_max" ariaLabel="Dados de vida máx" editable={canEdit('hit_dice_max')} onStart={() => beginField('hit_dice_max')} onEnd={() => endField('hit_dice_max')} clickStep={mode === 'view' && fieldEditing === 'hit_dice_max'} min={0} />
            <!-- Testes de morte: o mesmo par da ficha oficial (3 de cada). -->
            <NumberField label="Morte: sucessos" bind:value={draft.death_saves_successes} fieldKey="death_saves_successes" ariaLabel="Testes de morte: sucessos" editable={canEdit('death_saves_successes')} onStart={() => beginField('death_saves_successes')} onEnd={() => endField('death_saves_successes')} clickStep={mode === 'view' && fieldEditing === 'death_saves_successes'} min={0} max={3} />
            <NumberField label="Morte: falhas" bind:value={draft.death_saves_failures} fieldKey="death_saves_failures" ariaLabel="Testes de morte: falhas" editable={canEdit('death_saves_failures')} onStart={() => beginField('death_saves_failures')} onEnd={() => endField('death_saves_failures')} clickStep={mode === 'view' && fieldEditing === 'death_saves_failures'} min={0} max={3} />
            <NumberField label="Iniciativa (bônus)" bind:value={draft.initiative_bonus} fieldKey="initiative_bonus" ariaLabel="Iniciativa (bônus)" editable={canEdit('initiative_bonus')} onStart={() => beginField('initiative_bonus')} onEnd={() => endField('initiative_bonus')} clickStep={mode === 'view' && fieldEditing === 'initiative_bonus'} />
            <label class="inline">
              <input type="checkbox" bind:checked={draft.heroic_inspiration} use:sheetField={{ key: 'heroic_inspiration', editable: canEdit('heroic_inspiration'), onStart: () => beginField('heroic_inspiration'), onEnd: () => endField('heroic_inspiration') }} />
              Inspiração heroica
            </label>
          </div>
          <dl class="derived">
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
                <NumberField
                  bare
                  variant="lg"
                  min={1}
                  max={30}
                  bind:value={draft[ability.key]}
                  fieldKey={ability.key}
                  ariaLabel={ability.label}
                  editable={canEdit(ability.key)}
                  onStart={() => beginField(ability.key)}
                  onEnd={() => endField(ability.key)}
                  clickStep={mode === 'view' && fieldEditing === ability.key}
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
              Use + e − para mudar a proficiência.
            {:else}
              Duplo clique numa perícia libera o + e o − dela.
            {/if}
          </p>
          <div class="skill-groups">
            {#each SKILL_GROUPS as group (group.ability)}
              <div class="skill-group">
                <span class="group-name">{group.label}</span>
                {#each group.skills as skill (skill.key)}
                  {@const degree = draft.skills[skill.key]}
                  {@const canEditSkill = mode === 'edit' || skillEditing === skill.key}
                  <div
                    class="skill"
                    class:trained={degree === 'prof'}
                    class:expert={degree === 'expert'}
                    class:static={!canEditSkill}
                    role="group"
                    aria-label="{skill.label}: {proficiencyLabel(degree)}"
                    title="{skill.label}: {proficiencyLabel(degree)}"
                    ondblclick={() => {
                      if (mode !== 'edit') skillEditing = skill.key;
                    }}
                  >
                    <span class="marker">{degree === 'expert' ? 'E' : degree === 'prof' ? 'P' : ''}</span>
                    <span class="skill-name">{skill.label}</span>
                    <span class="skill-mod">{signed(skillMod(preview, skill.key))}</span>
                    <button
                      type="button"
                      class="step"
                      tabindex="-1"
                      disabled={!canEditSkill}
                      title="Diminuir proficiência"
                      aria-label="Diminuir proficiência de {skill.label}"
                      onclick={() => stepSkill(skill.key, -1)}>−</button
                    >
                    <button
                      type="button"
                      class="step"
                      tabindex="-1"
                      disabled={!canEditSkill}
                      title="Aumentar proficiência"
                      aria-label="Aumentar proficiência de {skill.label}"
                      onclick={() => stepSkill(skill.key, 1)}>+</button
                    >
                  </div>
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
              <input bind:value={draft.weapon_profs} use:sheetField={{ key: 'weapon_profs', editable: canEdit('weapon_profs'), onStart: () => beginField('weapon_profs'), onEnd: () => endField('weapon_profs') }} placeholder="Armas simples, marciais" />
            </label>
            <label class="wide">
              Ferramentas
              <input bind:value={draft.tool_profs} use:sheetField={{ key: 'tool_profs', editable: canEdit('tool_profs'), onStart: () => beginField('tool_profs'), onEnd: () => endField('tool_profs') }} placeholder="Ferramentas de ladrão" />
            </label>
            <label class="wide">
              Idiomas
              <input bind:value={draft.languages} use:sheetField={{ key: 'languages', editable: canEdit('languages'), onStart: () => beginField('languages'), onEnd: () => endField('languages') }} placeholder="Comum, élfico" />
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
                  <NumberField
                    bare
                    variant="compact"
                    min={0}
                    bind:value={draft.spell_slots[String(level)].total}
                    fieldKey="spell_slots"
                    ariaLabel="Espaços totais de nível {level}"
                    editable={canEdit('spell_slots')}
                    onStart={() => beginField('spell_slots')}
                    onEnd={() => endField('spell_slots')}
                    clickStep={mode === 'view' && fieldEditing === 'spell_slots'}
                  />
                  <NumberField
                    bare
                    variant="compact"
                    min={0}
                    bind:value={draft.spell_slots[String(level)].expended}
                    fieldKey="spell_slots"
                    ariaLabel="Espaços gastos de nível {level}"
                    editable={canEdit('spell_slots')}
                    onStart={() => beginField('spell_slots')}
                    onEnd={() => endField('spell_slots')}
                    clickStep={mode === 'view' && fieldEditing === 'spell_slots'}
                  />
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
            <input bind:value={draft.alignment} use:sheetField={{ key: 'alignment', editable: canEdit('alignment'), onStart: () => beginField('alignment'), onEnd: () => endField('alignment') }} placeholder="Neutro e bom" />
          </label>
          <label>
            Aparência
            <textarea rows="2" bind:value={draft.appearance} use:autoGrow={draft.appearance} use:sheetField={{ key: 'appearance', editable: canEdit('appearance'), onStart: () => beginField('appearance'), onEnd: () => endField('appearance') }}></textarea>
          </label>
          <label>
            História e personalidade
            <textarea rows="3" bind:value={draft.backstory} use:autoGrow={draft.backstory} use:sheetField={{ key: 'backstory', editable: canEdit('backstory'), onStart: () => beginField('backstory'), onEnd: () => endField('backstory') }}></textarea>
          </label>
          <label>
            Equipamento
            <textarea rows="2" bind:value={draft.equipment} use:autoGrow={draft.equipment} use:sheetField={{ key: 'equipment', editable: canEdit('equipment'), onStart: () => beginField('equipment'), onEnd: () => endField('equipment') }}></textarea>
          </label>
          <label>
            Notas
            <textarea rows="2" bind:value={draft.notes} use:autoGrow={draft.notes} use:sheetField={{ key: 'notes', editable: canEdit('notes'), onStart: () => beginField('notes'), onEnd: () => endField('notes') }}></textarea>
          </label>
        </section>

        <section>
          <h3>Moedas</h3>
          <div class="coins">
            {#each COINS as coin (coin.key)}
              <NumberField
                label={coin.label}
                min={0}
                bind:value={draft.coins[coin.key]}
                fieldKey="coins"
                ariaLabel="Moedas em {coin.label}"
                editable={canEdit('coins')}
                onStart={() => beginField('coins')}
                onEnd={() => endField('coins')}
                clickStep={mode === 'view' && fieldEditing === 'coins'}
              />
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

  {#if cropSource}
    <ImageCropper
      source={cropSource}
      busy={uploading}
      onConfirm={confirmCrop}
      onCancel={dropCrop}
    />
  {/if}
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

  .portrait-row {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .portrait-actions {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  /* O seletor nativo fica escondido: quem abre é o botão do retrato. */
  .portrait-input {
    display: none;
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
    padding: 12px 16px 0;
  }

  header .heading {
    margin-right: auto;
  }

  .heading {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
  }

  /* O nome é o título da ficha: em leitura parece título, editável no duplo
     clique (ou direto no modo edição). */
  .modal .heading .title {
    width: 100%;
    padding: 1px 0;
    border-color: transparent;
    background: transparent;
    font-size: 17px;
    font-weight: 600;
    line-height: 1.25;
  }

  .modal .heading .title:not(:read-only) {
    padding: 1px 6px;
    border-color: var(--border);
    background: var(--panel-2);
  }

  .modal .heading .title:read-only {
    padding: 1px 0;
    border-color: transparent;
    background: transparent;
    font-size: 17px;
    font-weight: 600;
    cursor: default;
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
    padding: 1px 0;
    font-size: 13px;
    line-height: 1.35;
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
    max-height: none;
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
    gap: 12px;
    padding: 12px 16px;
    overflow-y: auto;
  }

  section {
    display: flex;
    flex-direction: column;
    gap: 6px;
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
    grid-template-columns: repeat(auto-fit, minmax(115px, 1fr));
    gap: 6px 8px;
  }

  label {
    display: flex;
    flex-direction: column;
    gap: 2px;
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

  /* CA e PV: os dois números que se procura no meio da rodada. */
  .vitals {
    display: grid;
    /* PV temp ocupa metade da largura do PV. */
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr) minmax(0, 0.575fr);
    gap: 6px;
  }

  .vital {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 2px 8px;
    border: 1px solid color-mix(in srgb, var(--accent) 40%, var(--border));
    border-radius: 9px;
    /* Mais escuro que os campos: em edição a caixa do número precisa
       aparecer dentro do card. */
    background: color-mix(in srgb, var(--accent) 9%, var(--panel));
  }

  .vital-label {
    color: var(--muted);
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.08em;
  }

  /* Card que dá o passo no PV: o card inteiro é o alvo do clique. */
  .vital.steppable {
    cursor: pointer;
    user-select: none;
  }

  .vital.steppable:hover {
    border-color: var(--accent);
  }

  .vital.steppable:focus-visible {
    outline: none;
    border-color: var(--accent);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 35%, transparent);
  }

  .vital.steppable:active {
    background: color-mix(in srgb, var(--accent) 20%, var(--panel));
  }

  /* PV máx continua sendo um campo: clique nele não mexe no PV atual. */
  .vital-max {
    cursor: default;
  }

  .vital-sep {
    color: var(--muted);
    font-size: 14px;
  }

  /* CA total: número derivado, sem campo — o mesmo peso do PV. */
  .vital-value {
    color: var(--text);
    font-size: 26px;
    font-weight: 700;
    letter-spacing: -0.02em;
    line-height: 1.3;
  }

  .vital-max {
    flex: 0 0 auto;
    width: 64px;
  }

  .derived {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    margin: 0;
    padding: 5px 8px;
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
    grid-template-columns: repeat(auto-fit, minmax(86px, 1fr));
    gap: 6px;
  }

  .ability {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    padding: 5px 4px;
    border: 1px solid var(--border);
    border-radius: 9px;
    background: var(--panel-2);
  }

  .ability-name {
    color: var(--muted);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.06em;
  }

  .ability :global(.number-field) {
    width: 100%;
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
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: 8px;
  }

  .skill-group {
    display: flex;
    flex-direction: column;
    gap: 1px;
    padding: 6px;
    border: 1px solid var(--border);
    border-radius: 9px;
    background: var(--panel-2);
  }

  .group-name {
    color: var(--muted);
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  /* Linha de perícia: nome, modificador e os botões −/+ no fim. */
  .skill {
    display: grid;
    grid-template-columns: 14px 1fr auto 20px 20px;
    align-items: center;
    gap: 6px;
    padding: 1px 4px;
    border-radius: 6px;
    color: var(--text);
    font-size: 12px;
  }

  .skill.static {
    cursor: default;
  }

  .skill.trained {
    background: var(--accent-soft);
  }

  .skill.expert {
    background: color-mix(in srgb, var(--accent) 22%, transparent);
  }

  .skill .step {
    --btn-bg: transparent;
    --btn-bg-hover: color-mix(in srgb, var(--text) 12%, transparent);
    --btn-border: var(--border);
    --btn-border-hover: color-mix(in srgb, var(--text) 25%, transparent);
    --btn-fg: var(--muted);
    width: 20px;
    height: 20px;
    padding: 0;
    justify-content: center;
    border-radius: 5px;
    font-size: 13px;
    font-weight: 600;
    line-height: 1;
    opacity: 0;
    transition: opacity 0.1s ease;
  }

  /* Em leitura aparecem ao passar o mouse; liberadas pela edição, ficam fixas. */
  .skill:hover .step:not(:disabled),
  .skill:not(.static) .step {
    opacity: 1;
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
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: 4px;
  }

  .slot {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 6px;
    border: 1px solid var(--border);
    border-radius: 7px;
    background: var(--panel-2);
  }

  .slot-level {
    color: var(--text);
    font-size: 12px;
    font-weight: 600;
    min-width: 22px;
  }

  .slot :global(.number-field) {
    flex: 1;
    min-width: 0;
  }

  .coins {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(76px, 1fr));
    gap: 6px;
  }

  footer {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 10px 16px;
    border-top: 1px solid var(--border);
  }

  .spacer {
    flex: 1;
  }
</style>
