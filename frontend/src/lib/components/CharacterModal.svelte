<script lang="ts">
  import { tick } from 'svelte';
  import { store } from '../store.svelte.js';
  import { autofocus, autoGrow, sheetField } from '../actions';
  import { ESCAPE, escapeLayer } from '../escape';
  import NumberField from './NumberField.svelte';
  import FuzzyField from './FuzzyField.svelte';
  import EquipmentChips from './EquipmentChips.svelte';
  import Icon from './Icon.svelte';
  import Select from './Select.svelte';
  import CharacterEntryGroup from './CharacterEntryGroup.svelte';
  import Portrait from './Portrait.svelte';
  import ImageCropper from './ImageCropper.svelte';
  import { fold } from '../fuzzy.js';
  import { featBaseName, featForName } from '../feats.js';
  import { findCatalogItem, itemName, splitEquipmentItem } from '../items.js';
  import {
    className,
    classFeatures,
    classSubclasses,
    abilityShort,
    skillLabel,
  } from '../classes.js';
  import { backgroundName } from '../backgrounds.js';
  import { speciesName, speciesTraits } from '../species.js';
  import {
    backgroundAutofill,
    classAutofill,
    deriveEntries,
    deriveResources,
    featureBookText,
    deriveSheet,
    equipmentOptionLetters,
    equipmentOptionRows,
    equipmentSources,
    hitDieHint,
    parseOriginKey,
    planEntryReconcile,
    reconcile,
    resourceMax,
    speciesAutofill,
    speciesTraitKey,
    subclassResources,
    subclassSpellCatalog,
    subclassSpellRows,
    usedOf,
    type AbilityBlock,
    type AbilityChoice,
    type AppliedSnapshot,
    type EquipmentChoice,
    type EquipmentOption,
    type HpMode,
    type PendingChoice,
    type SubclassPicks,
    type TraitsChoice,
  } from '../autofill.js';
  import {
    ABILITIES,
    ARMOR_TRAINING_OPTIONS,
    COINS,
    ENTRY_GROUPS,
    SKILL_GROUPS,
    SPELL_LEVELS,
    abilityModifier,
    armorClass,
    entriesOf,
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
    DndBackground,
    DndClass,
    CharacterEntry,
    DerivedEntryInput,
    DndSpecies,
    DndSpeciesTrait,
    AutofillChoices,
    CoinKey,
    SkillKey,
    SkillProficiency,
    SpellSlot,
    UpdateCharacter,
  } from '../types';

  /**
   * `true` = card maximizado na lista da Mesa: ocupa o lugar da grade e o
   * "Voltar" a devolve. `false` (padrão) = modal por cima da tela.
   */
  let { inline = false }: { inline?: boolean } = $props();

  /** Valores editáveis do modal; numéricos já convertidos para número. */
  interface Draft {
    name: string;
    portrait_url: string;
    class: string;
    level: number;
    subclass: string;
    species: string;
    background: string;
    /** Classe do catálogo; `null` = nome escrito à mão (homebrew). */
    class_id: string | null;
    /** Subclasse pelo nome do livro; vazio = sem. */
    subclass_key: string;
    /** Espécie do catálogo; `null` = escrita à mão. */
    species_id: string | null;
    /** Antecedente do catálogo; `null` = escrito à mão. */
    background_id: string | null;
    /** Usos gastos dos recursos de classe (`{"rage": 2}`). */
    resources: Record<string, number>;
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
    /** `{ability: amount}` do aumento de atributo do antecedente já aplicado. */
    ability_increase: Partial<Record<Ability, number>>;
    saving_throws: Partial<Record<Ability, boolean>>;
    skills: Partial<Record<SkillKey, SkillProficiency>>;
    armor_training: Partial<Record<ArmorTraining, boolean>>;
    weapon_profs: string;
    tool_profs: string;
    resistances: string;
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
      class_id: character.class_id,
      subclass_key: character.subclass_key,
      resources: { ...character.resources },
      species_id: character.species_id,
      background_id: character.background_id,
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
      ability_increase: { ...character.ability_increase },
      saving_throws: { ...character.saving_throws },
      skills: { ...character.skills },
      armor_training: { ...character.armor_training },
      weapon_profs: character.weapon_profs,
      tool_profs: character.tool_profs,
      resistances: character.resistances,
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
  /** Snapshot do último valor que o livro aplicou em cada campo. */
  let applied = $state<AppliedSnapshot>({});
  /** `average` = média do livro; `rolled` = PV rolado na mesa. */
  let hpMode = $state<HpMode>('average');
  /** O que o jogador escolheu onde o livro oferece opções (A/B, perícia…). */
  let choices = $state<AutofillChoices>({});
  let confirmingRemove = $state(false);
  /** `view` = ficha pronta para ler; `edit` = todos os campos liberados. */
  let mode = $state<'view' | 'edit'>('view');
  let modalEl = $state<HTMLDivElement | null>(null);
  /** Campo liberado por duplo clique, fora do modo de edição. */
  let fieldEditing = $state<string | null>(null);
  /** Perícia liberada por duplo clique, fora do modo de edição. */
  let skillEditing = $state<string | null>(null);
  /** O "+" do equipamento na leitura abre a busca do catálogo. */
  let equipmentAdding = $state(false);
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
      class_id: null,
      subclass_key: '',
      resources: {},
      species_id: null,
      background_id: null,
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
      ability_increase: {},
      saving_throws: {},
      skills: {},
      armor_training: {},
      weapon_profs: '',
      tool_profs: '',
      resistances: '',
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
    applied = { ...(current.autofill?.applied ?? {}) };
    hpMode = current.autofill?.hp_mode === 'rolled' ? 'rolled' : 'average';
    choices = { ...(current.autofill?.choices ?? {}) };
    recalcUndo = null;
    changingEquipment = false;
    confirmingRemove = false;
    // Ficha recém-criada abre pronta para preencher; as demais abrem em leitura.
    mode = store.startEditingCharacter ? 'edit' : 'view';
    store.startEditingCharacter = false;
    fieldEditing = null;
    skillEditing = null;
    abilityBlock = null;
    abilityPicks = [];
    equipmentAdding = false;
  });

  /** Ficha com os valores do rascunho, para os cálculos derivados da exibição. */
  const preview = $derived(
    character
      ? {
          ...character,
          ...draft,
          coins: { ...draft.coins },
          ability_increase: { ...draft.ability_increase },
          spell_slots: { ...draft.spell_slots },
        }
      : null,
  );

  /**
   * Os catálogos são globais (valem para qualquer campanha e projeto): a ficha
   * lista o que está cadastrado e preenche a partir dele. Normalmente já vieram
   * com a Mesa; aberta por outro caminho, carrega aqui.
   */
  let catalogsLoading = false;
  $effect(() => {
    if (!character || catalogsLoading) return;
    catalogsLoading = true;
    if (store.classes.length === 0) void store.loadClasses();
    if (store.backgrounds.length === 0) void store.loadBackgrounds();
    if (store.species.length === 0) void store.loadSpecies();
    // O talento de origem precisa da lista para virar vínculo com o livro.
    if (store.feats.length === 0) void store.loadFeats();
    // O equipamento inicial vira linha com `item_id`: precisa do catálogo.
    if (!store.itemsLoaded) void store.loadItems();
  });

  const classOptions = $derived(
    store.classes
      .filter((item) => !item.archived)
      .map((item) => ({ label: className(item), alt: item.name })),
  );

  /** Classe do catálogo que casa com o texto do campo (`null` = nome livre). */
  function matchClass(name: string): DndClass | null {
    const needle = fold(name.trim());
    if (needle === '') return null;
    return (
      store.classes.find(
        (item) => fold(className(item)) === needle || fold(item.name) === needle,
      ) ?? null
    );
  }

  /** Classe pelo vínculo guardado na ficha (`null` = sem vínculo ou catálogo fora). */
  const classById = $derived(
    draft.class_id ? (store.classes.find((item) => item.id === draft.class_id) ?? null) : null,
  );

  /**
   * Classe da ficha: o vínculo manda; o texto é o que o jogador lê.
   *
   * Assim renomear ou retraduzir o catálogo não quebra a ficha, e ficha antiga
   * (sem id) continua casando pelo texto até o vínculo ser gravado.
   */
  const matchedClass = $derived(classById ?? matchClass(draft.class));

  /** Antecedente do catálogo que casa com o texto do campo (`null` = livre). */
  function matchBackground(name: string): DndBackground | null {
    const needle = fold(name.trim());
    if (needle === '') return null;
    return (
      store.backgrounds.find(
        (item) => fold(backgroundName(item)) === needle || fold(item.name) === needle,
      ) ?? null
    );
  }

/** Antecedente pelo vínculo guardado na ficha. */
  const backgroundById = $derived(
    draft.background_id
      ? (store.backgrounds.find((item) => item.id === draft.background_id) ?? null)
      : null,
  );

  /** Antecedente da ficha: o vínculo manda, o texto é o que o jogador lê. */
  const matchedBackground = $derived(backgroundById ?? matchBackground(draft.background));

  const backgroundOptions = $derived(
    store.backgrounds
      .filter((item) => !item.archived)
      .map((item) => ({ label: backgroundName(item), alt: item.name })),
  );

  /** Espécie do catálogo que casa com o texto do campo (`null` = nome livre). */
  function matchSpecies(name: string): DndSpecies | null {
    const needle = fold(name.trim());
    if (needle === '') return null;
    return (
      store.species.find(
        (item) => fold(speciesName(item)) === needle || fold(item.name) === needle,
      ) ?? null
    );
  }

/** Espécie pelo vínculo guardado na ficha. */
  const speciesById = $derived(
    draft.species_id
      ? (store.species.find((item) => item.id === draft.species_id) ?? null)
      : null,
  );

  /** Espécie da ficha: o vínculo manda, o texto é o que o jogador lê. */
  const matchedSpecies = $derived(speciesById ?? matchSpecies(draft.species));

  const speciesOptions = $derived(
    store.species
      .filter((item) => !item.archived)
      .map((item) => ({ label: speciesName(item), alt: item.name })),
  );

  /**
   * Subclasses do catálogo: só as da classe escrita no campo, quando ela é
   * reconhecida; com nome livre, todas (a classe vai na coluna da direita).
   */
  const subclassOptions = $derived.by(() => {
    const classes = matchedClass
      ? [matchedClass]
      : store.classes.filter((item) => !item.archived);
    return classes.flatMap((item) => {
      const translated = classSubclasses(item);
      return translated.map((subclass, index) => ({
        label: subclass.name,
        // O nome do livro continua casando a busca no idioma português.
        alt: item.subclasses[index]?.name,
        meta: className(item),
      }));
    });
  });

  /** Nome da subclasse no livro: é ele que fica guardado como vínculo. */
  type SubclassMatch = { cls: DndClass; name: string; key: string };

  /** Catálogo em que a subclasse é procurada: a classe da ficha, ou todas. */
  function subclassPool(): DndClass[] {
    return matchedClass ? [matchedClass] : store.classes.filter((item) => !item.archived);
  }

  /**
   * Subclasse pelo vínculo guardado na ficha (`subclass_key`).
   *
   * O nome do livro é o identificador estável: sobrevive à tradução e não
   * depende de o campo ainda mostrar o mesmo texto.
   */
  function subclassByKey(): SubclassMatch | null {
    const key = draft.subclass_key.trim();
    if (key === '') return null;
    for (const cls of subclassPool()) {
      const translated = classSubclasses(cls);
      const index = cls.subclasses.findIndex(
        (raw) => raw.name === key || raw.short_name === key,
      );
      if (index >= 0) {
        return {
          cls,
          name: translated[index]?.name ?? cls.subclasses[index].name,
          key: cls.subclasses[index].name,
        };
      }
    }
    return null;
  }

  /**
   * Subclasse pelo texto do campo, traduzido ou no original.
   *
   * Ficha antiga não tem vínculo; e a subclasse digitada à mão (fora do
   * catálogo) nunca vai ter. Quando a classe é texto livre, a busca cai no
   * catálogo inteiro.
   */
  function subclassByText(text: string): SubclassMatch | null {
    const needle = fold(text.trim());
    if (needle === '') return null;
    for (const cls of subclassPool()) {
      const translated = classSubclasses(cls);
      const index = cls.subclasses.findIndex(
        (raw, i) =>
          fold(translated[i]?.name ?? raw.name) === needle ||
          fold(raw.name) === needle ||
          fold(raw.short_name) === needle,
      );
      if (index >= 0) {
        return {
          cls,
          name: translated[index]?.name ?? cls.subclasses[index].name,
          key: cls.subclasses[index].name,
        };
      }
    }
    return null;
  }

  /** Subclasse da ficha: o vínculo manda; o texto do campo é o que se lê. */
  const matchedSubclass = $derived(subclassByKey() ?? subclassByText(draft.subclass));


  /** Linhas de talento já na ficha: é o que fecha a pendência do talento de origem. */
  const featEntries = $derived(entriesOf(store.characterEntries, 'feat'));

  /** Traços já na ficha: é o que fecha a pendência dos traços da espécie. */
  const traitEntries = $derived(entriesOf(store.characterEntries, 'trait'));

  /**
   * Traços do livro que ainda não estão na ficha.
   *
   * O casamento é por nome (sem acento e sem caixa), como o resto do catálogo:
   * o traço escrito à mão que repete o do livro também fecha a pendência, e
   * apagar uma linha da ficha só reabre a pendência daquele traço.
   */
  function missingTraits(choice: TraitsChoice): DndSpeciesTrait[] {
    const taken = new Set(traitEntries.map((entry) => fold(entry.name)));
    return choice.items.filter((trait) => !taken.has(fold(trait.name)));
  }

  /** Grau de proficiência da perícia no rascunho. */
  function degree(key: SkillKey): SkillProficiency {
    return draft.skills[key] ?? 'none';
  }

  /**
   * Perícias que o antecedente já fixa. Elas entram proficientes na ficha, e
   * escolhê-las de novo não é permitido: contá-las fecharia a escolha da
   * classe sozinha.
   */
  const backgroundSkills = $derived(
    new Set(matchedBackground ? (backgroundAutofill(matchedBackground).patch.skills ?? []) : []),
  );

  /** Pendência com a escolha de perícias já resolvida pelo rascunho. */
  interface PendingRow extends PendingChoice {
    /** Perícias que ainda podem ser escolhidas (sem antecedente e sem as já gastas). */
    skillOptions?: SkillKey[];
    /** Quantas já foram marcadas. */
    chosen?: number;
    /** Talento do catálogo que casa com o nome do antecedente. */
    featId?: string;
  }

  /**
   * Pendências que continuam abertas: a escolha de perícias sai da lista
   * assim que fecha a conta, em vez de ficar pedindo o que já foi escolhido.
   */
  const pendingRows = $derived.by<PendingRow[]>(() => {
    const rows: PendingRow[] = [];
    // Perícia escolhida uma vez não fecha duas pendências (classe e espécie
    // podem oferecer a mesma lista).
    const claimed = new Set<SkillKey>();
    // O que o jogador já escolheu fica reservado antes de qualquer inferência:
    // é a escolha registrada que fecha a pendência, não a contagem de marcas.
    for (const item of catalogPending) {
      if (item.source !== 'class' && item.source !== 'species') continue;
      for (const key of choices.skills?.[item.source] ?? []) claimed.add(key);
    }
    for (const item of catalogPending) {
      // Aviso que o jogador já marcou como resolvido.
      if (item.id !== undefined && dismissedIds.has(item.id)) continue;
      // Escolha A/B do equipamento: resolvida quando a escolha está registrada
      // na ficha (`autofill.choices.equipment`), não pelo texto do campo — o
      // equipamento inicial vira linha de equipamento, e o campo é prosa.
      if (item.equipment) {
        if (changingEquipment || !choices.equipment?.[item.equipment.key]) rows.push(item);
        continue;
      }
      // Resistência à escolha da espécie: resolvida quando o campo diz alguma
      // coisa (fixa ou escolhida). O campo é texto livre, como o de armas.
      if (item.id === 'species:resist') {
        if (draft.resistances.trim() === '') rows.push(item);
        continue;
      }
      // Aumento de atributo: a alocação gravada na ficha é a marca de resolvido.
      if (item.abilities) {
        if (Object.keys(draft.ability_increase).length === 0) rows.push(item);
        continue;
      }
      // Talento de origem: resolvido quando a linha já está em Talentos. O
      // vínculo com o catálogo fecha mesmo que o jogador tenha renomeado a
      // linha; o nome sem a variante cobre a linha criada antes do vínculo.
      if (item.feat) {
        const feat = featForName(item.feat.name, store.feats);
        const needle = fold(featBaseName(item.feat.name));
        const taken = featEntries.some(
          (entry) =>
            fold(featBaseName(entry.name)) === needle ||
            (feat !== null && entry.feat_id === feat.id),
        );
        if (!taken && !choices.feat?.background) rows.push({ ...item, featId: feat?.id });
        continue;
      }
      // Traços da espécie: resolvido quando todos já estão em Traços de
      // espécie. A linha só oferece o que falta, e sai quando não falta nada.
      if (item.traits) {
        const missing = missingTraits(item.traits);
        if (missing.length > 0) {
          rows.push({ ...item, traits: { ...item.traits, items: missing } });
        }
        continue;
      }
      const pick = item.pick;
      if (!pick) {
        rows.push(item);
        continue;
      }
      // Escolha registrada: ela é a verdade desta pendência. A perícia que o
      // jogador desmarcou depois sai da conta e a linha volta a pedir.
      const recorded =
        item.source === 'class' || item.source === 'species'
          ? choices.skills?.[item.source]
          : undefined;
      if (recorded) {
        // O que outra pendência já gastou some da lista: a mesma proficiência
        // não fecha classe e espécie, e um chip não pode aparecer ligado sem
        // contar para esta linha.
        const own = new Set(recorded);
        const skillOptions = pick.options.filter(
          (key) => !backgroundSkills.has(key) && (own.has(key) || !claimed.has(key)),
        );
        const chosen = recorded.filter((key) => degree(key) !== 'none');
        if (chosen.length >= pick.count) continue;
        rows.push({ ...item, skillOptions, chosen: chosen.length });
        continue;
      }
      // Ficha antiga (sem escolha registrada): a conta sai do que está marcado,
      // como antes. A primeira escolha passa a ser registrada no clique.
      const skillOptions = pick.options.filter(
        (key) => !backgroundSkills.has(key) && !claimed.has(key),
      );
      const marked = skillOptions.filter((key) => degree(key) !== 'none');
      // A pendência consome só o que ela pede: o excedente (perícia marcada
      // além do que a classe dá, por exemplo) fica livre para a próxima.
      for (const key of marked.slice(0, pick.count)) claimed.add(key);
      if (marked.length >= pick.count) continue;
      rows.push({ ...item, skillOptions, chosen: marked.length });
    }
    return rows;
  });

  /**
   * Vínculos com o catálogo que mudaram no rascunho.
   *
   * Entram na gravação junto do resto: escolher a classe em leitura grava o id
   * no mesmo PATCH, senão o vínculo se perderia ao reabrir a ficha.
   */
  function linkPatch(): Partial<Draft> {
    const patch: Partial<Draft> = {};
    if (!character) return patch;
    if (draft.class_id !== character.class_id) patch.class_id = draft.class_id;
    if (draft.subclass_key !== character.subclass_key) patch.subclass_key = draft.subclass_key;
    if (draft.species_id !== character.species_id) patch.species_id = draft.species_id;
    if (draft.background_id !== character.background_id) patch.background_id = draft.background_id;
    return patch;
  }

  /** Memória do autofill no formato que o servidor guarda. */
  function autofillState(snapshot: AppliedSnapshot): NonNullable<UpdateCharacter['autofill']> {
    return {
      ...(character?.autofill ?? {}),
      version: 1,
      hp_mode: hpMode,
      applied: snapshot,
      choices,
    };
  }

  /**
   * Aplica um patch no rascunho e, em leitura, grava na hora.
   *
   * Em edição quem grava é o Salvar: o rascunho já carrega a memória do
   * autofill, e `payload()` a envia junto.
   */
  async function applyPatch(patch: Partial<Draft>, extra: Partial<UpdateCharacter> = {}) {
    const hasPatch = Object.keys(patch).length > 0;
    if (!hasPatch && Object.keys(extra).length === 0) return;
    if (hasPatch) draft = { ...draft, ...patch };
    if (mode === 'view' && character) {
      await store.updateCharacter(character.id, { ...patch, ...extra } as UpdateCharacter);
    }
  }

  /** Grava só os vínculos, na hora, quando a ficha está em leitura. */
  async function saveLinks() {
    if (mode !== 'view' || !character) return;
    const patch = linkPatch();
    if (Object.keys(patch).length === 0) return;
    await store.updateCharacter(character.id, patch as UpdateCharacter);
  }

  /**
   * O que o livro quer nesta ficha, no nível e nos vínculos de agora.
   *
   * Puro: depende só do catálogo e do que o jogador escolheu, nunca do que a
   * ficha já tem — é o `reconcile` logo abaixo que decide o que sobrescrever.
   */
  const projection = $derived(
    deriveSheet({
      cls: matchedClass,
      species: matchedSpecies,
      background: matchedBackground,
      level: draft.level,
      subclassKey: draft.subclass_key,
      conMod: abilityModifier(draft.constitution),
      hpMode,
    }),
  );

  /** O que o livro deixa para o jogador, visível na ficha. */
  const catalogPending = $derived(projection.pending);

  /**
   * Fontes que resolveram no catálogo.
   *
   * Campo de fonte que não resolveu (classe caseira, item apagado do catálogo)
   * não é limpo pelo reconcile: "não há livro" não é "o livro deixou de dizer".
   */
  const projectionSources = $derived({
    class: draft.class.trim() === '' || matchedClass !== null,
    background: draft.background.trim() === '' || matchedBackground !== null,
    species: draft.species.trim() === '' || matchedSpecies !== null,
  });

  /**
   * O catálogo da ficha já carregou?
   *
   * Sem isso a projeção sairia vazia e o reconcile limparia os campos da ficha.
   * Enquanto as listas não chegam, nada de recalcular.
   */
  function catalogsLoaded(): boolean {
    if (draft.class.trim() !== '' && store.classes.length === 0) return false;
    if (draft.species.trim() !== '' && store.species.length === 0) return false;
    if (draft.background.trim() !== '' && store.backgrounds.length === 0) return false;
    return true;
  }

  /**
   * O que aplicar na ficha agora, e o que o jogador já tinha editado.
   *
   * Merge de três vias (`sheet/apply.ts`): campo intocado acompanha o livro,
   * campo editado fica como está e aparece em `overrides`.
   */
  const reconciled = $derived(
    reconcile(draft, projection.derived, applied, { sources: projectionSources }),
  );

  /** Campos em que a ficha tem valor próprio, diferente do livro. */
  const overrides = $derived(reconciled.overrides);

  /** Nome do campo no aviso de divergência ("PV máximo", "Espaços de 3º"). */
  function overrideLabel(field: string): string {
    if (field.startsWith('spell_slots.')) return `Espaços de ${field.split('.')[1]}º`;
    const labels: Record<string, string> = {
      size: 'Tamanho',
      speed: 'Deslocamento',
      weapon_profs: 'Armas',
      tool_profs: 'Ferramentas',
      spellcasting_ability: 'Habilidade de conjuração',
      hp_max: 'PV máximo',
      saving_throws: 'Resistências',
      armor_training: 'Treinamento de armadura',
      skills: 'Perícias',
    };
    return labels[field] ?? field;
  }

  /** Os conflitos com o livro, já com nome legível. */
  const overrideLabels = $derived(overrides.map(overrideLabel));

  $effect(() => {
    if (!catalogsLoaded()) return;
    const result = reconciled;
    const changed = Object.keys(result.patch).length > 0;
    const sameSnapshot = stable(result.applied) === stable(applied);
    if (!changed && sameSnapshot) return;
    applied = result.applied;
    void applyPatch(result.patch, { autofill: autofillState(result.applied) });
  });

  /** Nome traduzido de uma característica de classe ou de subclasse. */
  function featureNameOf(cls: DndClass, book: string): string {
    const own = cls.features.findIndex((item) => item.name === book);
    if (own >= 0) return classFeatures(cls)[own]?.name ?? book;
    const subclasses = classSubclasses(cls);
    for (const [index, subclass] of cls.subclasses.entries()) {
      const inside = subclass.features.findIndex((item) => item.name === book);
      if (inside >= 0) return subclasses[index]?.features[inside]?.name ?? book;
    }
    return book;
  }

  /**
   * Texto do livro da linha derivada, para o botão "trazer o texto".
   *
   * Característica de classe e de subclasse saem do `ClassModal` (a classe já
   * está carregada na ficha); traço de espécie sai da própria espécie.
   */
  function featureBook(entry: CharacterEntry): string {
    const ref = parseOriginKey(entry.origin_key ?? '');
    if (ref?.origin === 'species' && matchedSpecies) {
      const trait = speciesTraits(matchedSpecies).find((item) => item.name === entry.name);
      return trait?.body ?? '';
    }
    return featureBookText(matchedClass, entry.origin_key ?? '', entry.name);
  }

  /** Abre a origem da linha no catálogo (classe com a característica em foco). */
  function openOrigin(entry: CharacterEntry): void {
    const ref = parseOriginKey(entry.origin_key ?? '');
    if (!ref) return;
    if (ref.origin === 'species') {
      void store.openSpecies(ref.id);
      return;
    }
    void store.openClass(ref.id, ref.subclassKey, ref.name);
  }

  /** Nome traduzido de uma subclasse a partir do nome do livro. */
  function subclassLabel(bookName: string): string {
    if (!matchedClass) return bookName;
    const index = matchedClass.subclasses.findIndex((item) => item.name === bookName);
    return classSubclasses(matchedClass)[index]?.name ?? bookName;
  }

  /** Nome traduzido de um traço de espécie. */
  function traitNameOf(species: DndSpecies, book: string): string {
    const index = species.traits.findIndex((item) => item.name === book);
    return index >= 0 ? (speciesTraits(species)[index]?.name ?? book) : book;
  }

  /**
   * Características e traços que o livro pede para esta ficha.
   *
   * `desired` é o nível atual; `catalog` é o livro inteiro (nível 20) e serve
   * para reconhecer uma linha de nível anterior como intocada.
   */
  const entryProjection = $derived.by(() => {
    const base = {
      cls: matchedClass,
      species: matchedSpecies,
      subclassKey: draft.subclass_key,
      featureName: featureNameOf,
      traitName: traitNameOf,
    };

    // Equipamento inicial: cada alternativa escolhida vira linha de
    // equipamento com `item_id`, como se o jogador as tivesse adicionado à mão.
    const sources = equipmentSourceList;
    const rowsOf = (source: (typeof sources)[number], option: (typeof source.choice.options)[number]) =>
      equipmentOptionRows(source, option, {
        itemId: (book) => findCatalogItem(store.items, book)?.id ?? null,
        itemName: (book, fallback) => {
          const item = findCatalogItem(store.items, book);
          return item ? itemName(item) : fallback;
        },
        split: splitEquipmentItem,
      });
    const chosen = sources.flatMap((source) => {
      const label = choices.equipment?.[source.key];
      if (!label) return [];
      const option = source.choice.options.find((item) => item.label === label);
      return option ? rowsOf(source, option) : [];
    });
    // O catálogo leva todas as alternativas: é por ele que o reconcile sabe que
    // uma linha da alternativa antiga está intocada e pode sair.
    const everyOption = sources.flatMap((source) =>
      source.choice.options.flatMap((option) => rowsOf(source, option)),
    );

    // Magias concedidas pela subclasse: entram como linha de magia vinculada,
    // resolvidas pelo nome do livro no servidor (`spell_name`).
    const picks = choices.subclassSpells ?? {};
    const granted = subclassSpellRows(matchedClass, draft.subclass_key, draft.level, picks);

    return {
      desired: {
        rows: [
          ...deriveEntries({ ...base, level: draft.level }).rows,
          ...granted,
          ...chosen,
        ],
      },
      catalog: {
        rows: [
          ...deriveEntries({ ...base, level: 20 }).rows,
          ...subclassSpellCatalog(matchedClass, draft.subclass_key),
          ...everyOption,
        ],
      },
    };
  });

  /**
   * Texto que a linha criada leva.
   *
   * Só traço de espécie traz o corpo do livro (é curto e a ficha o mostra); a
   * característica de classe entra só com o nome e abre no card da classe —
   * vinte e três características com o texto inteiro pesariam em toda abertura.
   */
  function entryNotes(row: DerivedEntryInput): string {
    if (row.kind !== 'trait' || !matchedSpecies) return '';
    const index = matchedSpecies.traits.findIndex(
      (trait) => speciesTraitKey(matchedSpecies.id, trait.name) === row.origin_key,
    );
    return index >= 0 ? (speciesTraits(matchedSpecies)[index]?.body ?? '') : '';
  }

  /** Alternativas de equipamento inicial que a ficha tem (classe e antecedente). */
  const equipmentSourceList = $derived(equipmentSources(matchedClass, matchedBackground));

  /** Alternativas já escolhidas, para o aviso de "trocar". */
  const equipmentChosen = $derived(
    equipmentSourceList.flatMap((source) => {
      const label = choices.equipment?.[source.key];
      return label ? [{ key: source.key, source: source.choice.source, label }] : [];
    }),
  );

  /** Reabrir a pendência do equipamento para trocar a alternativa escolhida. */
  let changingEquipment = $state(false);

  /** Avisos que o jogador já resolveu por fora, e a lista de reabrir. */
  const dismissedIds = $derived(new Set(choices.dismissed ?? []));
  let showDismissed = $state(false);

  /** Avisos dispensados (continuam computáveis; só saem da lista). */
  const dismissedRows = $derived(
    catalogPending.filter((item) => item.id !== undefined && dismissedIds.has(item.id)),
  );

  /** Marca o aviso como resolvido — e ele para de aparecer. */
  function dismissPending(id: string): void {
    choices = { ...choices, dismissed: [...new Set([...(choices.dismissed ?? []), id])] };
    void applyPatch({}, { autofill: autofillState(applied) });
  }

  /** Devolve o aviso à lista. */
  function restorePending(id: string): void {
    choices = { ...choices, dismissed: (choices.dismissed ?? []).filter((item) => item !== id) };
    void applyPatch({}, { autofill: autofillState(applied) });
  }

  /**
   * Trocar a fonte invalida as dispensas dela.
   *
   * Uma classe nova não herda "ferramentas resolvidas" da anterior: o aviso
   * volta a pedir o que é da fonte de agora.
   */
  function releaseDismissed(prefixes: string[]): void {
    const list = choices.dismissed ?? [];
    const next = list.filter((id) => !prefixes.some((prefix) => id.startsWith(prefix)));
    if (next.length === list.length) return;
    choices = { ...choices, dismissed: next };
  }

  /** Recursos que se gastam: os da classe e os da subclasse (dado de energia). */
  const classResources = $derived([
    ...deriveResources(matchedClass, draft.level),
    ...subclassResources(matchedClass, draft.subclass_key, draft.level),
  ]);

  /** Marca (ou desmarca) usos de um recurso: o teto é do livro, o gasto é seu. */
  function setResource(key: string, count: number, max: number): void {
    const current = usedOf(draft.resources[key], max);
    const next = current === count ? count - 1 : count;
    draft.resources = { ...draft.resources, [key]: Math.max(0, Math.min(max, next)) };
    autosave({ resources: draft.resources });
  }

  /** O que criar e o que apagar nos blocos da ficha, agora. */
  const entryPlan = $derived(
    planEntryReconcile(store.characterEntries, entryProjection.desired, entryProjection.catalog, {
      notesFor: entryNotes,
    }),
  );

  /** Linhas de nível anterior mantidas por edição: a lista mostra "antiga". */
  const staleEntryIds = $derived(new Set(entryPlan.stale.map((entry) => entry.id)));

  /** Último plano já enviado ao servidor, para não repetir a cada render. */
  let entriesSynced = $state<string | null>(null);

  $effect(() => {
    if (!character || !catalogsLoaded()) return;
    const plan = entryPlan;
    if (plan.upsert.length === 0 && plan.remove.length === 0) return;
    // A chave é o próprio plano: depois que o servidor responde, a lista chega
    // e o plano fica vazio. Repetir o mesmo plano (servidor fora, por exemplo)
    // não vira laço — só a próxima mudança de nível/classe tenta de novo.
    const key = stable({ upsert: plan.upsert, remove: plan.remove });
    if (entriesSynced === key) return;
    entriesSynced = key;
    void store.reconcileCharacterEntries({ upsert: plan.upsert, remove: plan.remove });
  });

  /**
   * "Usar o livro": a ficha assume a projeção por inteiro, inclusive nos
   * campos que o jogador tinha editado. O que o livro não define não é tocado.
   */
  /** Última aplicação de "Usar o livro", para poder desfazer. */
  let recalcUndo = $state<{ before: Partial<Draft> } | null>(null);

  async function recalcFromBook() {
    const result = reconcile(draft, projection.derived, applied, {
      force: true,
      sources: projectionSources,
    });
    // O que a ficha tinha nos campos que vão ser sobrescritos: é o desfazer.
    const before: Partial<Draft> = {};
    for (const key of Object.keys(result.patch) as (keyof Draft)[]) {
      before[key] = draft[key] as never;
    }
    applied = result.applied;
    await applyPatch(result.patch, { autofill: autofillState(result.applied) });
    recalcUndo = Object.keys(before).length > 0 ? { before } : null;
  }

  /**
   * Desfaz o "Usar o livro".
   *
   * Devolve os valores que a ficha tinha; como `applied` continua com os do
   * livro, eles voltam a aparecer como divergência — exatamente o estado de
   * antes, sem que o recálculo tente reaplicar por conta própria.
   */
  async function undoRecalc() {
    const undo = recalcUndo;
    if (!undo) return;
    recalcUndo = null;
    await applyPatch(undo.before, { autofill: autofillState(applied) });
  }

  /**
   * Modo de PV: média do livro ou o que o jogador rolou.
   *
   * Escolher a média assume a conta do livro na hora — é o que o jogador está
   * pedindo ao trocar o modo. Com `rolled`, a projeção solta o PV e o número
   * da ficha passa a ser só dele.
   */
  async function setHpMode(next: HpMode) {
    if (hpMode === next) return;
    hpMode = next;
    const max = projection.derived.hp_max;
    if (next !== 'average' || max === undefined) {
      await applyPatch({}, { autofill: autofillState(applied) });
      return;
    }
    applied = { ...applied, hp_max: max };
    await applyPatch({ hp_max: max }, { autofill: autofillState(applied) });
  }

  /**
   * Solta a escolha de perícia de uma fonte que mudou.
   *
   * A perícia volta a "nenhuma" só quando ainda é o que a fonte marcou — a que
   * o jogador subiu para especialista (ou marcou por conta própria) fica. Sem
   * isso, trocar de classe deixaria perícias da classe antiga marcadas.
   */
  function releaseSkills(source: 'class' | 'species'): void {
    const recorded = choices.skills?.[source] ?? [];
    if (recorded.length === 0) return;
    const skills = { ...draft.skills };
    for (const key of recorded) {
      if (skills[key] === 'prof') skills[key] = 'none';
    }
    draft.skills = skills;
    choices = { ...choices, skills: { ...(choices.skills ?? {}), [source]: [] } };
  }

  /**
   * Escolher a classe no catálogo grava o vínculo junto do texto.
   *
   * Trocar de classe apaga a subclasse: ela era da classe anterior, e deixá-la
   * resolvida mostraria "Caminho do Berserker" num Bruxo. O texto some junto
   * porque a escolha é do jogador, e ele a refaz na nova classe.
   */
  function fillFromClass(name: string) {
    const item = matchClass(name);
    if (!item) return;
    const changed = draft.class_id !== null && draft.class_id !== item.id;
    draft.class_id = item.id;
    if (changed) {
      releaseSkills('class');
      releaseDismissed(['class:', 'subclass:']);
      draft.subclass = '';
      draft.subclass_key = '';
    }
    void applyPatch({
      ...linkPatch(),
      ...(changed ? { subclass: '', subclass_key: '', skills: draft.skills } : {}),
    });
  }

  function fillFromBackground(name: string) {
    const item = matchBackground(name);
    if (!item) return;
    const changed = draft.background_id !== null && draft.background_id !== item.id;
    draft.background_id = item.id;
    // O talento de origem é do antecedente: trocar de antecedente devolve a
    // pendência (a linha do talento antigo continua em Talentos, à vista).
    if (changed) {
      choices = { ...choices, feat: {} };
      releaseDismissed(['background:feat']);
    }
    void applyPatch(linkPatch());
  }

  function fillFromSpecies(name: string) {
    const item = matchSpecies(name);
    if (!item) return;
    const changed = draft.species_id !== null && draft.species_id !== item.id;
    draft.species_id = item.id;
    if (changed) {
      releaseSkills('species');
      releaseDismissed(['species:']);
    }
    void applyPatch({ ...linkPatch(), ...(changed ? { skills: draft.skills } : {}) });
    void dropForeignTraits(item.id);
  }

  /** Subclasse escolhida no catálogo: guarda o nome do livro, que é o vínculo. */
  function fillFromSubclass(name: string) {
    const item = subclassByText(name);
    const changed = item !== null && item.key !== draft.subclass_key;
    draft.subclass_key = item?.key ?? '';
    // A variante de magias concedidas era da subclasse anterior.
    if (changed) choices = { ...choices, subclassSpells: {} };
    void saveLinks();
  }

  /**
   * Escolher a subclasse pela pendência.
   *
   * Grava o texto traduzido (o que a ficha mostra) e o nome do livro (o
   * vínculo, que sobrevive à tradução); a projeção faz o resto — características,
   * magias concedidas, conjuração própria e recursos.
   */
  function pickSubclass(bookName: string) {
    if (!matchedClass) return;
    const index = matchedClass.subclasses.findIndex((item) => item.name === bookName);
    if (index < 0) return;
    const translated = classSubclasses(matchedClass)[index]?.name ?? bookName;
    draft.subclass = translated;
    draft.subclass_key = bookName;
    choices = { ...choices, subclassSpells: {} };
    void applyPatch(
      { subclass: translated, subclass_key: bookName },
      { autofill: autofillState(applied) },
    );
  }

  /** Variante de magias concedidas (tipo de terreno do Círculo da Terra). */
  function pickVariant(key: string, option: string) {
    choices = {
      ...choices,
      subclassSpells: { ...(choices.subclassSpells ?? {}), [key]: option },
    };
    void applyPatch({}, { autofill: autofillState(applied) });
  }

  /**
   * Nome livre no campo: a ficha deixa de apontar para o catálogo.
   *
   * Sem isso o id antigo continuaria mandando no preenchimento automático,
   * mesmo com o campo dizendo outra coisa — a ficha mostraria os dados da
   * classe que ficou para trás.
   */
  function clearLink(field: 'class' | 'background' | 'species' | 'subclass') {
    if (field === 'class') draft.class_id = null;
    else if (field === 'background') draft.background_id = null;
    else if (field === 'species') draft.species_id = null;
    else draft.subclass_key = '';
    void saveLinks();
  }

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

  /** Chips do catálogo já adicionados à ficha. */
  const equipmentEntries = $derived(entriesOf(store.characterEntries, 'equipment'));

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
      const slot = slotOf(level);
      if (slot.total > 0 || slot.expended > 0) slots[String(level)] = slot;
    }
    out.spell_slots = slots;
    // A memória do autofill é do servidor: vai junto com a ficha salva.
    out.autofill = autofillState(applied);
    out.resources = draft.resources;
    return out as UpdateCharacter;
  }

  /** Se um campo pode ser editado agora (modo edição ou duplo clique nele). */
  function canEdit(key: string): boolean {
    return mode === 'edit' || fieldEditing === key;
  }

  /** Abre a edição de um único campo, com o foco e o texto selecionado. */
  async function beginField(key: string, node?: HTMLElement) {
    if (mode === 'edit') return;
    fieldEditing = key;
    // Espera o campo ficar editável (readonly sai) antes de focar.
    await tick();
    // `node` é o campo clicado: um grupo (moedas, espaços de magia) repete a
    // mesma chave em vários campos, e a busca acharia sempre o primeiro.
    const el = node ?? modalEl?.querySelector<HTMLElement>(`[data-field="${key}"]`);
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
   * Grava o rascunho inteiro. `false` = não deu para gravar (ficha fechando ou
   * sem nome): aí ninguém sai da tela, para não perder o preenchimento.
   */
  async function persist(): Promise<boolean> {
    if (!character) return false;
    const name = draft.name.trim();
    if (!name) {
      // Sem nome não há o que gravar: leva o cursor ao título, em vez de sair.
      modalEl?.querySelector<HTMLInputElement>('[data-field="name"]')?.focus();
      return false;
    }
    await store.updateCharacter(character.id, { ...payload(), name });
    return true;
  }

  /** Salvar (e sair por Esc, × ou fundo em edição) grava e fecha. */
  async function save() {
    if (await persist()) store.closeCharacter();
  }

  /** "Ver" com edição em andamento grava antes de voltar para a leitura. */
  async function backToView() {
    if (mode === 'view') return;
    if (!(await persist())) return;
    mode = 'view';
    fieldEditing = null;
    skillEditing = null;
  }

  /** Fechar pelo × ou pelo fundo: em edição grava antes de sair. */
  function requestClose() {
    if (mode === 'edit') {
      void save();
      return;
    }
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

  /** Grava na hora o que a ficha em leitura mexe direto (sem Salvar). */
  function autosave(patch: Partial<Draft> & Partial<UpdateCharacter>) {
    if (mode === 'view' && character) {
      void store.updateCharacter(character.id, patch as UpdateCharacter);
    }
  }

  function stepSkill(key: SkillKey, delta: number) {
    const current = Math.max(0, SKILL_DEGREES.indexOf(draft.skills[key] ?? 'none'));
    const next = Math.min(SKILL_DEGREES.length - 1, Math.max(0, current + delta));
    if (next === current) return;
    draft.skills = { ...draft.skills, [key]: SKILL_DEGREES[next] };
    // Em leitura não existe Salvar: grava as perícias na hora.
    autosave({ skills: draft.skills });
  }

  /**
   * Clique numa perícia da pendência do livro: marca proficiente; clicar de
   * novo na mesma desmarca, para a escolha poder ser refeita.
   */
  /**
   * Perícia da pendência do livro: marca (ou desmarca) e registra a escolha.
   *
   * A escolha vai para `autofill.choices.skills`, na fonte que a pediu: é ela
   * que fecha a pendência e que a troca de classe/espécie sabe limpar. Sem o
   * registro, a ficha voltaria a adivinhar pela contagem de marcas.
   */
  function pickSkill(key: SkillKey, source?: PendingChoice['source']) {
    const next: SkillProficiency = degree(key) === 'none' ? 'prof' : 'none';
    draft.skills = { ...draft.skills, [key]: next };
    if (source === 'class' || source === 'species') {
      const current = choices.skills?.[source] ?? [];
      const list = next === 'prof' ? [...current, key] : current.filter((item) => item !== key);
      choices = {
        ...choices,
        skills: { ...(choices.skills ?? {}), [source]: [...new Set(list)] },
      };
    }
    autosave({ skills: draft.skills, autofill: autofillState(applied) });
  }

  /**
   * Talento de origem entra como linha do grupo Talentos.
   *
   * O nome é o do antecedente, com a variante que o livro imprime ("Iniciado
   * em Magia (Clérigo)"): é ela que diz qual lista de magias foi escolhida.
   * Quando o catálogo tem o talento, a linha nasce vinculada e o card do livro
   * abre pela própria ficha.
   */
  async function addFeat(item: PendingRow) {
    if (!item.feat) return;
    await store.createCharacterEntry('feat', item.feat.name, {
      feat_id: item.featId ?? null,
    });
    choices = {
      ...choices,
      feat: { ...(choices.feat ?? {}), background: item.featId ?? item.feat.name },
    };
    // Em leitura a pendência fecha na hora; em edição, vai com o Salvar.
    await applyPatch({}, { autofill: autofillState(applied) });
  }

  /**
   * Traços da espécie entram como linhas do grupo Traços de espécie.
   *
   * Cada linha é um retrato do livro — nome e corpo nas notas, que a ficha
   * pode editar — e nasce vinculada à espécie (`species_id`): é o vínculo que
   * abre o card da espécie pelo próprio traço e que deixa a troca de espécie
   * limpar o que veio do livro. Só entra o que falta, então clicar duas vezes
   * (ou depois de apagar um traço) não duplica linha.
   */
  async function addSpeciesTraits(choice: TraitsChoice) {
    for (const trait of missingTraits(choice)) {
      // A chave vem do nome do livro, para o recálculo reconhecer a linha como
      // derivada (e não como traço escrito à mão).
      const book = matchedSpecies?.traits.find(
        (item, index) => speciesTraits(matchedSpecies)[index]?.name === trait.name,
      );
      await store.createCharacterEntry('trait', trait.name, {
        notes: trait.body,
        species_id: choice.speciesId,
        origin: 'species',
        origin_key: book ? speciesTraitKey(choice.speciesId, book.name) : null,
      });
    }
  }

  /**
   * Troca de espécie: saem os traços que vieram do livro de outra espécie.
   *
   * A linha escrita à mão (`species_id` nulo) e a da espécie escolhida ficam.
   * Sem isso, escolher Anão depois de Elfo deixaria os dois conjuntos na ficha.
   */
  async function dropForeignTraits(speciesId: string) {
    const foreign = traitEntries.filter(
      (entry) => entry.species_id !== null && entry.species_id !== speciesId,
    );
    for (const entry of foreign) await store.deleteCharacterEntry(entry.id);
  }

  /**
   * Escolha A/B do equipamento inicial.
   *
   * A escolha fica registrada em `autofill.choices.equipment` (é ela que fecha
   * a pendência) e as moedas da alternativa entram na carteira uma vez só.
   *
   * Os itens não são criados aqui: a projeção do nível lê a escolha e monta as
   * linhas de equipamento com `item_id`, que o reconcile cria em transação —
   * mesmo caminho das características. Trocar a alternativa deixa as chaves
   * antigas fora da projeção, e o reconcile apaga só as linhas intocadas.
   */
  async function pickEquipment(choice: EquipmentChoice, option: EquipmentOption) {
    if (!store.itemsLoaded) await store.loadItems();

    const previous = choice.options.find(
      (item) => item.label === choices.equipment?.[choice.key],
    );
    choices = {
      ...choices,
      equipment: { ...(choices.equipment ?? {}), [choice.key]: option.label },
    };
    changingEquipment = false;

    // O ouro entra pela diferença entre a alternativa nova e a anterior: trocar
    // de A para B e voltar não multiplica as moedas. O que já foi gasto não é
    // devolvido — a carteira nunca fica negativa.
    const coins = { ...draft.coins };
    for (const { key, amount } of option.coins) coins[key] = int(coins[key]) + amount;
    for (const { key, amount } of previous?.coins ?? []) {
      coins[key] = Math.max(0, int(coins[key]) - amount);
    }
    draft = { ...draft, coins };
    // Grava na hora mesmo em edição: as linhas de equipamento vão para o
    // servidor em seguida, e a escolha não pode ficar esperando o Salvar.
    if (character) {
      await store.updateCharacter(
        character.id,
        { coins, autofill: autofillState(applied) } as UpdateCharacter,
      );
    }
  }

  /** "Armas simples, Escudo, 15 PO" — a alternativa como a ficha a mostra. */
  function equipmentOptionText(option: EquipmentOption): string {
    const coins = option.coins.map(({ key, amount }) => {
      const label = COINS.find((coin) => coin.key === key)?.label ?? key;
      return `${amount} ${label}`;
    });
    return [...option.items, ...coins].join(', ');
  }

  /** Bloco do antecedente em uso (índice no livro); `null` = nenhum escolhido. */
  let abilityBlock = $state<number | null>(null);
  /** Atributos já escolhidos no bloco, na ordem dos pesos (+2, depois +1). */
  let abilityPicks = $state<Ability[]>([]);

  function startAbilityBlock(index: number) {
    abilityBlock = index;
    abilityPicks = [];
  }

  /**
   * Clique num atributo do bloco: ocupa o próximo peso, e o último fecha a
   * escolha. Atributo já escolhido não entra duas vezes.
   */
  function pickAbility(choice: AbilityChoice, ability: Ability) {
    const block = abilityBlock === null ? null : choice.blocks[abilityBlock];
    if (!block || abilityPicks.includes(ability)) return;
    const picks = [...abilityPicks, ability];
    if (picks.length < block.weights.length) {
      abilityPicks = picks;
      return;
    }
    abilityPicks = [];
    abilityBlock = null;
    applyAbilityIncrease(block, picks);
  }

  /**
   * Aumento de atributo aplicado: soma nos atributos e grava a alocação.
   *
   * Os atributos são números soltos, então a alocação é o único registro de
   * que a escolha já foi feita — é ela que tira a pendência da lista.
   */
  function applyAbilityIncrease(block: AbilityBlock, picks: Ability[]) {
    const increase = { ...draft.ability_increase };
    const patch: Partial<Draft> = {};
    picks.forEach((ability, index) => {
      const current = int(draft[ability], 10);
      const next = Math.min(20, current + (block.weights[index] ?? 0));
      if (next === current) return;
      draft[ability] = next;
      patch[ability] = next;
      increase[ability] = (increase[ability] ?? 0) + (next - current);
    });
    draft.ability_increase = increase;
    autosave({ ...patch, ability_increase: increase } as Partial<Draft>);
  }

  /** "+2/+1" — os pesos do bloco, como o card do antecedente escreve. */
  function abilityWeightsText(block: AbilityBlock): string {
    return block.weights.map((weight) => `+${weight}`).join('/');
  }

  /** Peso que o atributo já ocupa no bloco (`null` = ainda não escolhido). */
  function abilityWeightOf(block: AbilityBlock, ability: Ability): number | null {
    const index = abilityPicks.indexOf(ability);
    return index < 0 ? null : (block.weights[index] ?? null);
  }

  /** Dados de vida: total pela ficha, gastos limitados a ele. */
  const diceMax = $derived(Math.min(20, Math.max(0, int(draft.hit_dice_max))));
  const diceSpent = $derived(Math.min(diceMax, Math.max(0, int(draft.hit_dice_spent))));
  const savesSuccesses = $derived(Math.max(0, Math.min(3, int(draft.death_saves_successes))));
  const savesFailures = $derived(Math.max(0, Math.min(3, int(draft.death_saves_failures))));

  /**
   * Clique numa marca (dado gasto, sucesso ou falha de morte): define o total
   * até aquela marca; clicar na última marcada desfaz uma.
   */
  function setPip(
    field: 'hit_dice_spent' | 'death_saves_successes' | 'death_saves_failures',
    count: number,
  ) {
    const current = int(draft[field]);
    const next = current === count ? count - 1 : count;
    if (next === current) return;
    draft[field] = next;
    autosave({ [field]: next } as Partial<Draft>);
  }

  /**
   * Espaços de um nível como a ficha os mostra: gastos presos entre 0 e o total.
   *
   * O total vem do campo e o gasto das caixinhas; baixar o total abaixo do que
   * já foi gasto não pode deixar a ficha com mais riscos do que espaços.
   */
  function slotOf(level: number): SpellSlot {
    const slot = draft.spell_slots[String(level)] ?? { total: 0, expended: 0 };
    const total = Math.min(20, Math.max(0, int(slot.total)));
    return { total, expended: Math.min(total, Math.max(0, int(slot.expended))) };
  }

  /**
   * Clique numa caixinha de espaço de magia: marca até aquela; clicar na última
   * marcada devolve uma. Grava na hora também em leitura, que é quando se gasta
   * espaço no meio da rodada.
   */
  function setSlotPip(level: number, count: number) {
    const key = String(level);
    const slot = slotOf(level);
    const next = slot.expended === count ? count - 1 : count;
    const value = Math.max(0, Math.min(slot.total, next));
    if (value === slot.expended) return;
    draft.spell_slots = { ...draft.spell_slots, [key]: { ...slot, expended: value } };
    autosave({ spell_slots: payload().spell_slots });
  }

  function toggleArmor(key: ArmorTraining) {
    draft.armor_training = { ...draft.armor_training, [key]: !draft.armor_training[key] };
  }

  /** Cancela a edição em andamento e volta a ficha para leitura. */
  function cancelEdit() {
    if (character) draft = draftOf(character);
    fieldEditing = null;
    skillEditing = null;
    equipmentAdding = false;
    mode = 'view';
  }

  $effect(() => {
    if (!character) return;
    // Card do catálogo aberto por cima responde antes: a pilha de camadas cuida
    // disso (ver `lib/escape.ts`).
    return escapeLayer(ESCAPE.sheet, () => {
      if (fieldEditing) {
        endField(fieldEditing);
        return;
      }
      if (mode === 'edit') {
        // Editando, Esc grava e volta para a leitura — não fecha a ficha. Sair
        // da ficha no meio do preenchimento é um passo a mais para quem só
        // queria largar o teclado; quem quer fechar usa × ou o fundo.
        void backToView();
        return;
      }
      store.closeCharacter();
    });
  });
</script>

{#if character && preview}
  <!-- No modo inline não há fundo escurecido: o card cresce no lugar da lista. -->
  <div class="overlay" class:inline>
    {#if !inline}
      <button class="backdrop" aria-label="Fechar" onclick={requestClose}></button>
    {/if}

    <div
      class="modal"
      class:inline
      role={inline ? 'region' : 'dialog'}
      aria-modal={inline ? undefined : 'true'}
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
            onclick={() => void backToView()}>Ver</button
          >
          <button
            class:active={mode === 'edit'}
            aria-pressed={mode === 'edit'}
            onclick={() => (mode = 'edit')}>Editar</button
          >
        </div>
        <button class="ghost" onclick={requestClose} title={inline ? 'Voltar para a lista' : 'Fechar'}>
          {inline ? 'Voltar' : '×'}
        </button>
      </header>

      <div class="body">
        <section class="identity">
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
            <NumberField label="Nível" bind:value={draft.level} fieldKey="level" ariaLabel="Nível" editable={canEdit('level')} onStart={() => beginField('level')} onEnd={() => endField('level')} clickStep={mode === 'view' && fieldEditing === 'level'} min={1} max={20} />
            <label>
              <span class="field-head">
                Classe
                {#if matchedClass}
                  <button
                    type="button"
                    class="open"
                    title="Abrir {className(matchedClass)} no catálogo"
                    onclick={(event) => {
                      event.preventDefault();
                      void store.openClass(matchedClass.id);
                    }}>abrir</button
                  >
                {/if}
              </span>
              <FuzzyField
                bind:value={draft.class}
                suggestions={classOptions}
                fieldKey="class"
                placeholder="Bardo, Guerreiro…"
                emptyText="Nenhuma classe no catálogo"
                editable={canEdit('class')}
                onStart={() => beginField('class')}
                onEnd={() => endField('class')}
                onPick={fillFromClass}
                onFreeText={() => clearLink('class')}
              />
            </label>
            <label>
              <span class="field-head">
                Subclasse
                {#if matchedSubclass}
                  <button
                    type="button"
                    class="open"
                    title="Abrir {matchedSubclass.name} no card da classe"
                    onclick={(event) => {
                      event.preventDefault();
                      void store.openClass(matchedSubclass.cls.id, matchedSubclass.name);
                    }}>abrir</button
                  >
                {/if}
              </span>
              <FuzzyField
                bind:value={draft.subclass}
                suggestions={subclassOptions}
                fieldKey="subclass"
                placeholder="Colégio do Conhecimento…"
                emptyText="Nenhuma subclasse no catálogo"
                editable={canEdit('subclass')}
                onStart={() => beginField('subclass')}
                onEnd={() => endField('subclass')}
                onPick={fillFromSubclass}
                onFreeText={() => clearLink('subclass')}
              />
            </label>
            <label>
              <span class="field-head">
                Espécie
                {#if matchedSpecies}
                  <button
                    type="button"
                    class="open"
                    title="Abrir {speciesName(matchedSpecies)} no catálogo"
                    onclick={(event) => {
                      event.preventDefault();
                      void store.openSpecies(matchedSpecies.id);
                    }}>abrir</button
                  >
                {/if}
              </span>
              <FuzzyField
                bind:value={draft.species}
                suggestions={speciesOptions}
                fieldKey="species"
                placeholder="Anão, Elfo…"
                emptyText="Nenhuma espécie no catálogo"
                editable={canEdit('species')}
                onStart={() => beginField('species')}
                onEnd={() => endField('species')}
                onPick={fillFromSpecies}
                onFreeText={() => clearLink('species')}
              />
            </label>
            <label>
              <span class="field-head">
                Antecedente
                {#if matchedBackground}
                  <button
                    type="button"
                    class="open"
                    title="Abrir {backgroundName(matchedBackground)} no catálogo"
                    onclick={(event) => {
                      event.preventDefault();
                      void store.openBackground(matchedBackground.id);
                    }}>abrir</button
                  >
                {/if}
              </span>
              <FuzzyField
                bind:value={draft.background}
                suggestions={backgroundOptions}
                fieldKey="background"
                placeholder="Acólito, Soldado…"
                emptyText="Nenhum antecedente no catálogo"
                editable={canEdit('background')}
                onStart={() => beginField('background')}
                onEnd={() => endField('background')}
                onPick={fillFromBackground}
                onFreeText={() => clearLink('background')}
              />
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

          {#if overrides.length > 0}
            <!-- Recalcular não sobrescreve o que o jogador escreveu: os campos
                 em conflito aparecem aqui, com a saída de assumir o livro. -->
            <div class="pending">
              <span class="pending-title">Do livro, diferente do que você preencheu</span>
              <ul>
                <li>
                  <span class="pending-line" title={overrideLabels.join(', ')}>
                    {overrideLabels.length === 1
                      ? `${overrideLabels[0]} está diferente do livro`
                      : `${overrideLabels.length} campos diferentes do livro: ${overrideLabels.join(', ')}`}
                  </span>
                  <span class="pick">
                    <button
                      type="button"
                      class="chip"
                      title="Assumir os valores do livro nos campos que ele define"
                      onclick={() => void recalcFromBook()}
                    >Usar o livro</button>
                  </span>
                </li>
              </ul>
            </div>
          {/if}

          {#if pendingRows.length > 0}
            <div class="pending">
              <span class="pending-title">Do livro, para preencher à mão</span>
              <ul>
                {#each pendingRows as item, index (item.label + index)}
                  <li>
                    {#if item.skillOptions}
                      <!-- Escolha de perícia: o detalhe do livro fica no title e
                           as opções viram botões, sem repetir a lista em texto. -->
                      <span class="pending-line" title={item.detail}>
                        <b>{item.label}:</b>
                        <span class="pick-count">{item.chosen}/{item.pick?.count}</span>
                      </span>
                      <span class="pick">
                        {#each item.skillOptions as key (key)}
                          <button
                            type="button"
                            class="chip"
                            class:on={degree(key) !== 'none'}
                            aria-pressed={degree(key) !== 'none'}
                            title={degree(key) === 'none'
                              ? `Marcar ${skillLabel(key)} como proficiente`
                              : `Desmarcar ${skillLabel(key)}`}
                            onclick={() => pickSkill(key, item.source)}
                          >{skillLabel(key)}</button>
                        {/each}
                      </span>
                    {:else if item.variants}
                      <!-- Variante de magia concedida (Círculo da Terra): o
                           clique grava a escolha e as magias dela entram. -->
                      <span class="pending-line" title={item.detail}>
                        <b>{item.label}:</b>
                        {item.detail}
                      </span>
                      <span class="pick">
                        {#each item.variants.options as option (option)}
                          <button
                            type="button"
                            class="chip"
                            class:on={choices.subclassSpells?.[item.variants!.key] === option}
                            aria-pressed={choices.subclassSpells?.[item.variants!.key] === option}
                            title="Usar as magias de {option}"
                            onclick={() => pickVariant(item.variants!.key, option)}
                          >{option}</button>
                        {/each}
                      </span>
                    {:else if item.options}
                      <!-- Escolha de nome do catálogo (subclasse): o chip grava
                           o texto na ficha e o vínculo com o livro. -->
                      <span class="pending-line" title={item.detail}>
                        <b>{item.label}:</b>
                        {item.detail}
                      </span>
                      <span class="pick">
                        {#each item.options as book (book)}
                          <button
                            type="button"
                            class="chip"
                            title="Escolher {subclassLabel(book)}"
                            onclick={() => pickSubclass(book)}
                          >{subclassLabel(book)}</button>
                        {/each}
                      </span>
                    {:else if item.equipment}
                      <!-- Escolha A/B do livro: cada alternativa é um botão com
                           os itens dela. Escolher registra a marca, soma as
                           moedas na carteira e deixa a projeção criar as linhas
                           de equipamento (com o item do catálogo). -->
                      <span class="pending-line" title={item.detail}>
                        <b>{item.label} ({item.equipment.source}):</b>
                        escolha {equipmentOptionLetters(item.equipment)}
                      </span>
                      <span class="pick options">
                        {#each item.equipment.options as option (option.label)}
                          <button
                            type="button"
                            class="option"
                            title={`Usar a alternativa ${option.label}`}
                            onclick={() => void pickEquipment(item.equipment!, option)}
                          >
                            <span class="option-label">{option.label}</span>
                            <span class="option-items">{equipmentOptionText(option)}</span>
                          </button>
                        {/each}
                      </span>
                    {:else if item.abilities}
                      <!-- Aumento de atributo do antecedente: escolhe-se o bloco
                           (+2/+1 ou +1/+1/+1) e, nele, os atributos na ordem dos
                           pesos; a última escolha aplica e fecha a pendência. -->
                      <span class="pending-line" title={item.detail}>
                        <b>{item.label}:</b>
                        {#if abilityBlock === null}
                          escolha {item.abilities.blocks.map(abilityWeightsText).join(' ou ')}
                        {:else}
                          {abilityWeightsText(item.abilities.blocks[abilityBlock])} em
                          {abilityPicks.length}/{item.abilities.blocks[abilityBlock].weights.length}
                        {/if}
                      </span>
                      <span class="pick">
                        {#if abilityBlock === null}
                          {#each item.abilities.blocks as block, index (index)}
                            <button
                              type="button"
                              class="chip"
                              title={`Gastar ${abilityWeightsText(block)}`}
                              onclick={() => startAbilityBlock(index)}
                            >{abilityWeightsText(block)}</button>
                          {/each}
                        {:else}
                          {@const block = item.abilities.blocks[abilityBlock]}
                          {#each block.options as key (key)}
                            {@const weight = abilityWeightOf(block, key) ?? block.weights[abilityPicks.length]}
                            <button
                              type="button"
                              class="chip"
                              class:on={abilityWeightOf(block, key) !== null}
                              aria-pressed={abilityWeightOf(block, key) !== null}
                              title={`${abilityShort(key)} +${weight}`}
                              onclick={() => pickAbility(item.abilities!, key)}
                            >{abilityShort(key)}{weight === undefined ? '' : ` +${weight}`}</button>
                          {/each}
                          <button
                            type="button"
                            class="chip"
                            title="Recomeçar a escolha do bloco"
                            onclick={() => startAbilityBlock(abilityBlock!)}
                          >limpar</button>
                        {/if}
                      </span>
                    {:else if item.feat}
                      <!-- Talento de origem: o clique cria a linha no grupo
                           Talentos, com o vínculo ao talento do livro quando o
                           catálogo o tem. É a linha que fecha a pendência. -->
                      <span class="pending-line" title={item.detail}>
                        <b>{item.label}:</b>
                        {item.feat.name}
                      </span>
                      <span class="pick">
                        <button
                          type="button"
                          class="chip"
                          title={item.featId
                            ? 'Adicionar aos talentos, com o texto do livro'
                            : 'Adicionar aos talentos'}
                          onclick={() => void addFeat(item)}
                        >Adicionar aos talentos</button>
                      </span>
                    {:else if item.traits}
                      <!-- Traços da espécie: o clique cria as linhas do grupo
                           Traços de espécie, com o texto do livro nas notas. -->
                      <span class="pending-line" title={item.traits.items.map((trait) => trait.name).join(', ')}>
                        <b>{item.label}:</b>
                        {item.traits.items.length === 1
                          ? 'falta 1 traço'
                          : `faltam ${item.traits.items.length} traços`}
                      </span>
                      <span class="pick">
                        <button
                          type="button"
                          class="chip"
                          title="Adicionar aos traços de espécie, com o texto do livro"
                          onclick={() => void addSpeciesTraits(item.traits!)}
                        >Adicionar aos traços</button>
                      </span>
                    {:else}
                      <span class="pending-line"><b>{item.label}:</b> {item.detail}</span>
                    {/if}
                    {#if item.id}
                      <!-- Vale também para o equipamento inicial: quem já
                           comprou o equipamento por outro caminho encerra o
                           aviso, e a escolha A/B continua disponível em
                           "resolvidos" se precisar voltar. -->
                      <button
                        type="button"
                        class="chip done"
                        title="Marcar como resolvido — não avisar de novo"
                        aria-label="Marcar {item.label} como resolvido"
                        onclick={() => dismissPending(item.id!)}
                      >✓</button>
                    {/if}
                  </li>
                {/each}
              </ul>
            </div>
          {/if}

          {#if dismissedRows.length > 0 && mode === 'edit'}
            <!-- Aviso resolvido por fora (ferramenta comprada, resistência
                 anotada): sai da lista, mas continua aqui para voltar. Só na
                 edição: na leitura a ficha fica limpa, sem o histórico de aviso
                 que não pede mais nada. -->
            <div class="pending dismissed">
              <span class="pending-title">
                <button
                  type="button"
                  class="link"
                  title="Mostrar ou esconder os avisos que você marcou como resolvidos"
                  onclick={() => (showDismissed = !showDismissed)}
                >{dismissedRows.length} resolvido{dismissedRows.length > 1 ? 's' : ''} {showDismissed ? '−' : '+'}</button>
              </span>
              {#if showDismissed}
                <ul>
                  {#each dismissedRows as item (item.id)}
                    <li>
                      <span class="pending-line"><b>{item.label}:</b> {item.detail}</span>
                      <span class="pick">
                        <button
                          type="button"
                          class="chip"
                          title="Voltar a mostrar este aviso"
                          onclick={() => restorePending(item.id!)}
                        >Voltar a avisar</button>
                      </span>
                    </li>
                  {/each}
                </ul>
              {/if}
            </div>
          {/if}

          {#if recalcUndo}
            <!-- "Usar o livro" não é via de mão única: o estado anterior fica
                 aqui até a próxima mudança de ficha. -->
            <div class="pending">
              <span class="pending-title">Valores do livro aplicados</span>
              <span class="pending-line">A ficha assumiu o que o catálogo define.</span>
              <span class="pick">
                <button
                  type="button"
                  class="chip"
                  title="Voltar aos valores que a ficha tinha antes"
                  onclick={() => void undoRecalc()}
                >Desfazer</button>
              </span>
            </div>
          {/if}

          {#if equipmentChosen.length > 0 && !changingEquipment}
            <!-- O equipamento inicial escolhido pode ser trocado: reabrir a
                 pendência e escolher outra alternativa ajusta as moedas pela
                 diferença e o recálculo troca as linhas de equipamento. -->
            <div class="pending">
              <span class="pending-title">Equipamento inicial</span>
              <span class="pending-line">
                {equipmentChosen.map((item) => `${item.source}: ${item.label}`).join(' · ')}
              </span>
              <span class="pick">
                <button
                  type="button"
                  class="chip"
                  title="Escolher outra alternativa do livro"
                  onclick={() => (changingEquipment = true)}
                >Trocar</button>
              </span>
            </div>
          {/if}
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
          <!-- Recursos que se gastam na rodada. Ficam numa linha compacta, com
               marcas clicáveis no lugar de campos grandes de 0 a 3. -->
          <div class="resources">
            <div
              class="resource"
              title={matchedClass ? hitDieHint(matchedClass) : 'Dados de vida'}
            >
              <span class="resource-label">DV</span>
              {#if matchedClass}<span class="die">d{matchedClass.hit_die}</span>{/if}
              <span class="pips" role="group" aria-label="Dados de vida gastos">
                {#each Array(diceMax) as _, index (index)}
                  <button
                    type="button"
                    class="pip mark"
                    class:on={index < diceSpent}
                    aria-pressed={index < diceSpent}
                    aria-label="Marcar {index + 1} de {diceMax} dados de vida como gastos"
                    title="Dados de vida gastos: {index + 1}"
                    onclick={() => setPip('hit_dice_spent', index + 1)}
                  ></button>
                {/each}
              </span>
              <span class="resource-sep">/</span>
              <div class="resource-max">
                <NumberField
                  bare
                  variant="compact"
                  min={0}
                  max={20}
                  bind:value={draft.hit_dice_max}
                  fieldKey="hit_dice_max"
                  ariaLabel="Dados de vida máx"
                  editable={canEdit('hit_dice_max')}
                  onStart={() => beginField('hit_dice_max')}
                  onEnd={() => endField('hit_dice_max')}
                  clickStep={mode === 'view' && fieldEditing === 'hit_dice_max'}
                />
              </div>
            </div>

            <!-- Testes de morte: o mesmo par da ficha oficial (3 de cada). -->
            <div class="resource" title="Testes de morte: sucessos e falhas">
              <span class="resource-label">Morte</span>
              <span class="pip-tag">S</span>
              <span class="pips" role="group" aria-label="Testes de morte: sucessos">
                {#each Array(3) as _, index (index)}
                  <button
                    type="button"
                    class="pip ok"
                    class:on={index < savesSuccesses}
                    aria-pressed={index < savesSuccesses}
                    aria-label="Marcar {index + 1} sucesso(s) nos testes de morte"
                    title="Sucessos: {index + 1}"
                    onclick={() => setPip('death_saves_successes', index + 1)}
                  ></button>
                {/each}
              </span>
              <span class="pip-tag">F</span>
              <span class="pips" role="group" aria-label="Testes de morte: falhas">
                {#each Array(3) as _, index (index)}
                  <button
                    type="button"
                    class="pip bad"
                    class:on={index < savesFailures}
                    aria-pressed={index < savesFailures}
                    aria-label="Marcar {index + 1} falha(s) nos testes de morte"
                    title="Falhas: {index + 1}"
                    onclick={() => setPip('death_saves_failures', index + 1)}
                  ></button>
                {/each}
              </span>
            </div>

            <!-- Recursos de classe que se gastam na mesa. O teto vem da tabela
                 de níveis do livro; o que está marcado é o que já foi usado. -->
            {#each classResources as resource (resource.key)}
              {@const max = resourceMax(resource)}
              {#if max !== null}
                {@const used = usedOf(draft.resources[resource.key], max)}
                <div
                  class="resource"
                  title="{resource.label}: {used} de {max} usados (máximo do nível {draft.level})"
                >
                  <span class="resource-label">{resource.label}</span>
                  <span class="pips" role="group" aria-label="{resource.label} gastos">
                    {#each Array(max) as _, index (index)}
                      <button
                        type="button"
                        class="pip mark"
                        class:on={index < used}
                        aria-pressed={index < used}
                        aria-label="Marcar {index + 1} de {max} {resource.label} como usados"
                        title="{resource.label} usados: {index + 1}"
                        onclick={() => setResource(resource.key, index + 1, max)}
                      ></button>
                    {/each}
                  </span>
                </div>
              {:else}
                <div class="resource" title="{resource.label} no nível {draft.level}">
                  <span class="resource-label">{resource.label}</span>
                  <span class="die">{resource.value}</span>
                </div>
              {/if}
            {/each}
          </div>
          <!-- Como o PV é mantido: a média impressa no livro ou o que foi
               rolado na mesa. É escolha do jogador, por personagem. -->
          <button
            type="button"
            class="hp-mode"
            title={hpMode === 'average'
              ? 'PV pela média do livro. Clique para manter o valor rolado na mesa.'
              : 'PV rolado na mesa: a ficha não recalcula. Clique para usar a média do livro.'}
            onclick={() => void setHpMode(hpMode === 'average' ? 'rolled' : 'average')}
          >
            PV: {hpMode === 'average' ? 'média do livro' : 'rolado'}
          </button>
          {#if projection.table.length > 0 || projection.notes.length > 0}
            <!-- A tabela da classe no nível: o que se consulta toda rodada
                 (Fúrias, Truques, Invocações) sem abrir o card do livro. -->
            <div class="from-book">
              <span class="from-book-title">
                Do livro no nível {draft.level}
                {#if matchedClass}· {className(matchedClass)}{/if}
              </span>
              <ul>
                {#each projection.table as hint (hint.label)}
                  <li><b>{hint.label}</b> {hint.value}</li>
                {/each}
                {#each projection.notes as note (note.label)}
                  <li title={note.value}><b>{note.label}</b> {note.value}</li>
                {/each}
              </ul>
            </div>
          {/if}
          <div class="grid">
            <NumberField label="CA base" bind:value={draft.ac} fieldKey="ac" ariaLabel="CA base" editable={canEdit('ac')} onStart={() => beginField('ac')} onEnd={() => endField('ac')} clickStep={mode === 'view' && fieldEditing === 'ac'} min={0} />
            <NumberField label="Escudo" bind:value={draft.shield_bonus} fieldKey="shield_bonus" ariaLabel="Escudo" editable={canEdit('shield_bonus')} onStart={() => beginField('shield_bonus')} onEnd={() => endField('shield_bonus')} clickStep={mode === 'view' && fieldEditing === 'shield_bonus'} />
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
          {#if mode === 'edit'}
            <p class="legend">Use + e − para mudar a proficiência.</p>
          {/if}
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
            <!-- Resistência a dano: a fixa da espécie entra sozinha; a que o
                 livro deixa escolher o jogador escreve aqui. -->
            <label class="wide">
              Resistências
              <input bind:value={draft.resistances} use:sheetField={{ key: 'resistances', editable: canEdit('resistances'), onStart: () => beginField('resistances'), onEnd: () => endField('resistances') }} placeholder="veneno, fogo" />
            </label>
            <!-- Idiomas e tendência na mesma linha: a tendência é um texto
                 curto e não precisa de um campo inteiro só para ela. -->
            <div class="pair">
              <label>
                Idiomas
                <input bind:value={draft.languages} use:sheetField={{ key: 'languages', editable: canEdit('languages'), onStart: () => beginField('languages'), onEnd: () => endField('languages') }} placeholder="Comum, élfico" />
              </label>
              <label>
                Tendência
                <input bind:value={draft.alignment} use:sheetField={{ key: 'alignment', editable: canEdit('alignment'), onStart: () => beginField('alignment'), onEnd: () => endField('alignment') }} placeholder="Neutro e bom" />
              </label>
            </div>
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
            <!-- Uma linha por nível, como o DV: as caixinhas são o que se gasta.
                 O total fica no fim da linha (duplo clique libera o campo) e é
                 ele que cria as caixinhas. -->
            <div class="slot-grid">
              {#each SPELL_LEVELS as level (level)}
                {@const slot = slotOf(level)}
                <div
                  class="slot"
                  title="Espaços de nível {level}: {slot.expended} de {slot.total} usados"
                >
                  <span class="slot-level">{level}º</span>
                  {#if slot.total > 0}
                    <span class="pips" role="group" aria-label="Espaços de nível {level} usados">
                      {#each Array(slot.total) as _, index (index)}
                        <button
                          type="button"
                          class="pip mark slot-pip"
                          class:on={index < slot.expended}
                          aria-pressed={index < slot.expended}
                          aria-label="Marcar {index + 1} de {slot.total} espaços de nível {level} como usados"
                          title="Espaços de nível {level} usados: {index + 1}"
                          onclick={() => setSlotPip(level, index + 1)}
                        ></button>
                      {/each}
                    </span>
                    <span class="resource-sep">/</span>
                  {/if}
                  <div class="slot-total">
                    <NumberField
                      bare
                      variant="compact"
                      min={0}
                      max={20}
                      bind:value={draft.spell_slots[String(level)].total}
                      fieldKey="spell_slots"
                      ariaLabel="Espaços totais de nível {level}"
                      editable={canEdit('spell_slots')}
                      onStart={(node) => beginField('spell_slots', node)}
                      onEnd={() => endField('spell_slots')}
                      clickStep={mode === 'view' && fieldEditing === 'spell_slots'}
                    />
                  </div>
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
            staleIds={staleEntryIds}
            bookText={featureBook}
            openOrigin={openOrigin}
          />
        {/each}

        <section>
          <h3>Moedas</h3>
          <!-- Carteira numa linha só: a sigla da moeda fica dentro da caixa,
               ao lado do número, em vez de um rótulo acima de cada campo. -->
          <div class="coins">
            {#each COINS as coin (coin.key)}
              <label class="coin" title="Moedas em {coin.label}">
                <span class="coin-label">{coin.label}</span>
                <NumberField
                  bare
                  variant="coin"
                  min={0}
                  bind:value={draft.coins[coin.key]}
                  fieldKey="coins"
                  ariaLabel="Moedas em {coin.label}"
                  editable={canEdit('coins')}
                  onStart={() => beginField('coins')}
                  onEnd={() => endField('coins')}
                  clickStep={mode === 'view' && fieldEditing === 'coins'}
                />
              </label>
            {/each}
          </div>
        </section>

        <!-- Equipamento em chips do catálogo. O livro só entra pelos chips:
             a alternativa A/B escolhida vira item da ficha (ou ouro). -->
        {#if mode === 'edit' || equipmentEntries.length > 0 || equipmentAdding}
          <section>
            <h3 class="with-action">
              Equipamento
              {#if mode === 'view'}
                <button
                  type="button"
                  class="ghost mini add-equipment"
                  title="Adicionar item do equipamento"
                  aria-label="Adicionar item do equipamento"
                  aria-expanded={equipmentAdding}
                  onclick={() => (equipmentAdding = !equipmentAdding)}
                >
                  {equipmentAdding ? '×' : '+'}
                </button>
              {/if}
            </h3>
            <EquipmentChips editable={mode === 'edit'} adding={equipmentAdding} />
          </section>
        {/if}

        <section>
          <h3>Aparência, história e notas</h3>
          <label>
            Aparência
            <textarea rows="2" bind:value={draft.appearance} use:autoGrow={draft.appearance} use:sheetField={{ key: 'appearance', editable: canEdit('appearance'), onStart: () => beginField('appearance'), onEnd: () => endField('appearance') }}></textarea>
          </label>
          <label>
            História e personalidade
            <textarea rows="3" bind:value={draft.backstory} use:autoGrow={draft.backstory} use:sheetField={{ key: 'backstory', editable: canEdit('backstory'), onStart: () => beginField('backstory'), onEnd: () => endField('backstory') }}></textarea>
          </label>
          <label>
            Notas
            <textarea rows="2" bind:value={draft.notes} use:autoGrow={draft.notes} use:sheetField={{ key: 'notes', editable: canEdit('notes'), onStart: () => beginField('notes'), onEnd: () => endField('notes') }}></textarea>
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
        {#if mode === 'edit'}
          <button class="ghost" onclick={cancelEdit}>Cancelar</button>
          <button class="primary" onclick={save} disabled={!draft.name.trim()}>Salvar</button>
        {:else}
          <button class="ghost" onclick={() => store.closeCharacter()}>
            {inline ? 'Voltar' : 'Fechar'}
          </button>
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
    z-index: var(--z-sheet);
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding: 32px 16px;
    overflow-y: auto;
  }

  /* Card maximizado: sai da tela e ocupa o espaço que a lista tinha. */
  .overlay.inline {
    position: static;
    inset: auto;
    z-index: auto;
    flex: 1 1 auto;
    min-height: 0;
    padding: 0;
    overflow: hidden;
    /* O card estica na altura disponível; quem rola é o corpo da ficha. */
    align-items: stretch;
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

  /* Cabeçalho do campo: o nome e o atalho para o catálogo. */
  .field-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 6px;
  }

  .open {
    padding: 0;
    border: none;
    background: none;
    color: var(--accent);
    font-size: 10px;
    line-height: 1;
  }

  .open:hover {
    background: none;
    border-color: transparent;
    text-decoration: underline;
  }

  /* Aviso resolvido: fora da lista, em cinza, com o botão de reabrir. */
  .pending.dismissed {
    border-left-color: color-mix(in srgb, var(--muted) 40%, transparent);
    background: color-mix(in srgb, var(--muted) 6%, transparent);
  }

  .pending.dismissed .pending-title {
    color: var(--muted);
  }

  .pending.dismissed .link {
    padding: 0;
    border: none;
    background: none;
    color: var(--muted);
    font: inherit;
    letter-spacing: inherit;
    text-transform: inherit;
  }

  .pending.dismissed .link:hover {
    color: var(--text);
    text-decoration: underline;
  }

  /* O "✓ resolvido" fica no canto da linha, discreto. */
  .pending li {
    position: relative;
    padding-right: 20px;
  }

  .chip.done {
    position: absolute;
    top: 0;
    right: 0;
    padding: 0 5px;
    color: var(--muted);
  }

  .chip.done:hover {
    --btn-fg: var(--accent);
    --btn-border-hover: var(--accent);
  }

  /* Tabela da classe no nível: linha compacta, para consultar na rodada. */
  .from-book {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 6px 10px;
    border-left: 2px solid color-mix(in srgb, var(--accent) 55%, transparent);
    border-radius: 0 6px 6px 0;
    background: color-mix(in srgb, var(--accent) 6%, transparent);
    color: var(--muted);
    font-size: 11px;
  }

  .from-book-title {
    color: var(--accent);
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .from-book ul {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 12px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .from-book b {
    color: var(--text);
    font-weight: 600;
  }

  /* Modo de PV: botão de estado, do lado do bloco de recursos. */
  .hp-mode {
    --btn-bg: transparent;
    --btn-bg-hover: color-mix(in srgb, var(--accent) 14%, transparent);
    --btn-border: color-mix(in srgb, var(--text) 18%, transparent);
    --btn-border-hover: var(--accent);
    --btn-fg: var(--muted);
    align-self: flex-start;
    padding: 1px 8px;
    border-radius: 999px;
    font-size: 10px;
    line-height: 1.6;
  }

  /* Pendências do livro: o que o catálogo não tem como preencher sozinho. */
  .pending {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 6px 10px;
    border-left: 2px solid var(--warn);
    border-radius: 0 6px 6px 0;
    background: color-mix(in srgb, var(--warn) 7%, transparent);
    color: var(--muted);
    font-size: 11px;
  }

  .pending-title {
    color: var(--warn);
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .pending ul {
    margin: 0;
    padding-left: 14px;
  }

  .pending li + li {
    margin-top: 4px;
  }

  .pending-line {
    display: block;
  }

  /* Escolha de perícia do livro: cada opção é um botão; o que já foi marcado
     conta para fechar a pendência e sai da lista. */
  .pick {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 3px;
    margin-top: 3px;
  }

  .pick-count {
    margin-right: 2px;
    color: var(--warn);
    font-variant-numeric: tabular-nums;
    font-weight: 600;
  }

  .chip {
    --btn-bg: transparent;
    --btn-bg-hover: color-mix(in srgb, var(--accent) 16%, transparent);
    --btn-border: color-mix(in srgb, var(--text) 22%, transparent);
    --btn-border-hover: var(--accent);
    --btn-fg: var(--muted);
    padding: 1px 6px;
    border-radius: 999px;
    font-size: 10px;
    line-height: 1.5;
  }

  .chip.on {
    --btn-bg: color-mix(in srgb, var(--accent) 22%, transparent);
    --btn-border: var(--accent);
    --btn-fg: var(--text);
    font-weight: 600;
  }

  /* Escolha A/B do equipamento: uma alternativa por linha, com o marcador numa
     coluna fixa e os itens correndo ao lado (o texto quebra, o botão não). */
  .pick.options {
    flex-direction: column;
    align-items: stretch;
    gap: 2px;
  }

  .option {
    --btn-bg: transparent;
    --btn-bg-hover: color-mix(in srgb, var(--accent) 12%, transparent);
    --btn-border: transparent;
    --btn-border-hover: var(--accent);
    --btn-fg: var(--muted);
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: start;
    gap: 2px 8px;
    padding: 2px 6px;
    border-radius: 6px;
    font-size: 11px;
    white-space: normal;
    text-align: left;
  }

  .option-label {
    margin-top: 1px;
    padding: 0 5px;
    border: 1px solid var(--border);
    border-radius: 999px;
    color: var(--muted);
    font-size: 10px;
    font-weight: 600;
    line-height: 1.5;
  }

  .option:hover .option-label {
    border-color: var(--accent);
    color: var(--text);
  }

  .option-items {
    line-height: 1.45;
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

  /* Na lista, o card usa a largura e a altura disponíveis (a rolagem é do
     corpo da ficha, como no modal). */
  .modal.inline {
    flex: 1 1 auto;
    max-width: none;
    max-height: none;
    min-height: 0;
    box-shadow: none;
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

  /* Identidade: retrato e botão da imagem numa coluna, os campos na outra.
     Em tela estreita o retrato volta para cima. */
  .identity {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 6px 12px;
    align-items: start;
  }

  .identity > h3,
  .identity > .pending {
    grid-column: 1 / -1;
  }

  @media (max-width: 560px) {
    .identity {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  /* Cabeçalho com ação à direita do texto (o "+" do equipamento). */
  .with-action {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  /* "+" do equipamento na leitura: abre a busca do catálogo sem entrar na
     edição. Vira "×" enquanto o campo está aberto. */
  .add-equipment {
    padding: 0 6px;
    border-color: transparent;
    background: transparent;
    color: var(--muted);
    font-size: 13px;
    line-height: 1.2;
  }

  .add-equipment:hover {
    color: var(--accent);
    background: var(--accent-soft);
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

  /* Foco visível: o anel padrão do app (2px chapados sobre a borda), no lugar
     do halo suave que ficava fora da caixa. */
  .vital.steppable:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
    border-color: var(--accent);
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

  /* Recursos de rodada (dados de vida, testes de morte): uma linha só, com
     marcas em vez de campos grandes. */
  .resources {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
    gap: 6px;
  }

  .resource {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    padding: 2px 8px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel-2);
    font-size: 11px;
  }

  .resource-label {
    color: var(--muted);
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.08em;
  }

  /* Dado de vida da classe, do catálogo. */
  .die {
    padding: 0 4px;
    border-radius: 5px;
    background: color-mix(in srgb, var(--accent) 18%, transparent);
    color: var(--accent);
    font-size: 10px;
    font-weight: 700;
  }

  .pips {
    display: flex;
    align-items: center;
    gap: 3px;
  }

  /* Uma marca por dado/sucesso/falha: o mesmo alvo pequeno do resto da ficha. */
  .pip {
    --btn-bg: transparent;
    --btn-bg-hover: color-mix(in srgb, var(--text) 14%, transparent);
    --btn-border: color-mix(in srgb, var(--text) 28%, transparent);
    --btn-border-hover: color-mix(in srgb, var(--text) 45%, transparent);
    --btn-fg: transparent;
    flex: 0 0 auto;
    width: 10px;
    height: 10px;
    padding: 0;
    border-radius: 3px;
  }

  .pip.on.mark {
    background: var(--accent);
    border-color: var(--accent);
  }

  .pip.on.ok {
    background: var(--ok);
    border-color: var(--ok);
  }

  .pip.on.bad {
    background: var(--danger);
    border-color: var(--danger);
  }

  .resource-sep {
    color: var(--muted);
  }

  .resource-max {
    flex: 0 0 auto;
    width: 34px;
  }

  /* Letra do grupo de testes de morte (S de sucesso, F de falha). */
  .pip-tag {
    color: var(--muted);
    font-size: 9px;
    font-weight: 700;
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

  /* Espaços de magia: o desenho compacto do DV — caixinhas de gasto antes do
     total, uma linha por nível. Em tela larga cabem os nove níveis numa linha
     só; estreito, o grid quebra em duas colunas em vez de esticar. */
  .slot-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(104px, 1fr));
    gap: 4px;
  }

  .slot {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 2px 6px;
    border: 1px solid var(--border);
    border-radius: 7px;
    background: var(--panel-2);
    min-width: 0;
  }

  .slot-level {
    color: var(--text);
    font-size: 11px;
    font-weight: 600;
    min-width: 17px;
  }

  .slot .pips {
    flex-wrap: wrap;
    gap: 2px;
  }

  /* Alvo menor que o do DV: são até quatro caixinhas por nível. */
  .slot-pip {
    width: 9px;
    height: 9px;
    border-radius: 2px;
  }

  .slot .resource-sep {
    font-size: 11px;
  }

  .slot-total {
    flex: 0 0 auto;
    width: 34px;
    margin-left: auto;
  }

  /* Idiomas e tendência na mesma linha, com mais espaço para a lista de
     idiomas, que é mais longa. */
  .pair {
    grid-column: 1 / -1;
    display: grid;
    grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr);
    gap: 6px 8px;
  }

  .coins {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(62px, 1fr));
    gap: 4px;
  }

  /* Cada moeda é uma caixa só: a sigla à esquerda e o número logo ao lado. */
  .coin {
    flex-direction: row;
    align-items: center;
    gap: 4px;
    min-width: 0;
    padding: 0 3px 0 6px;
    border: 1px solid var(--border);
    border-radius: 7px;
    background: var(--panel-2);
  }

  .coin:focus-within {
    border-color: var(--accent);
  }

  .coin-label {
    flex: 0 0 auto;
    color: var(--muted);
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.04em;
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
