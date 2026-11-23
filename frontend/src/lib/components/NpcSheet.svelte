<script lang="ts">
  import { store } from '../store.svelte.js';
  import { autoGrow } from '../actions';
  import { ESCAPE, escapeLayer } from '../escape';
  import Icon from './Icon.svelte';
  import Select from './Select.svelte';
  import FuzzySelect from './FuzzySelect.svelte';
  import { crText, hpShort } from '../bestiary.js';
  import Portrait from './Portrait.svelte';
  import ImageCropper from './ImageCropper.svelte';
  import type { NpcSheet, UpdateNpcSheet } from '../types';
  import { NPC_ATTITUDES, NPC_STATUSES } from '../npc.js';
  import { speciesSize, speedLabel } from '../species.js';
  import { levelShort, schoolText, usageText } from '../spells.js';
  import { pick } from '../content.svelte.js';

  /** Rótulos das atitudes: é o que o mestre lê no card. */
  const ATTITUDES = NPC_ATTITUDES;

  /** Rótulos da situação na ficção. */
  const STATUSES = NPC_STATUSES;

  /** Ficha vazia: o card abre antes de existir linha em `npc_sheets`. */
  function emptySheet(taskId: string): NpcSheet {
    return {
      id: '',
      task_id: taskId,
      alias: '',
      portrait_url: '',
      color: '',
      occupation: '',
      faction_id: null,
      faction_title: null,
      place_id: null,
      place_title: null,
      attitude: 'unknown',
      status: 'alive',
      summary: '',
      appearance: '',
      personality: '',
      motivation: '',
      history: '',
      hooks: '',
      monster_id: null,
      monster_name: null,
      monster_cr: null,
      species_id: null,
      class_id: null,
      class_level: null,
      created_at: '',
      updated_at: '',
    };
  }

  /**
   * `true` = card maximizado na lista da Mesa: ocupa o lugar da grade e o
   * "Voltar" a devolve. `false` (padrão) = modal por cima da tela.
   */
  let { inline = false }: { inline?: boolean } = $props();

  const task = $derived(store.editingNpcTask);
  const sheet = $derived(store.editingNpcSheet);

  let draft = $state<NpcSheet>(emptySheet(''));
  let title = $state('');
  /** Coluna do card: o NPC continua sendo um card do board. */
  let sectionId = $state<string | null>(null);
  /** Card da última sincronização: trocar de NPC recarrega o rascunho. */
  let syncedTaskId: string | null = null;
  /** Ficha da última sincronização: a lista pode chegar depois da ficha abrir. */
  let syncedSheetId: string | null = null;
  /**
   * `edit` = rascunho: nada vai para o servidor até o Salvar, e o Cancelar
   * devolve a ficha (e as magias) ao que era quando a edição começou.
   */
  let mode = $state<'view' | 'edit'>('view');
  /** Magias da ficha no começo da edição: é a lista que o Cancelar devolve. */
  let spellSnapshot: { spell_id: string; usage: string }[] = [];
  /** Se as magias foram mexidas na edição: sem isso o Cancelar não as toca. */
  let spellsTouched = $state(false);

  /** Seletor de arquivo do retrato e a imagem em recorte (URL local). */
  let portraitInput = $state<HTMLInputElement | null>(null);
  let cropSource = $state<string | null>(null);
  let uploading = $state(false);
  /** Envio do NPC para o combate ativo. */
  let addingToCombat = $state(false);

  $effect(() => {
    const current = task;
    const currentSheet = sheet;
    if (!current) {
      syncedTaskId = null;
      syncedSheetId = null;
      mode = 'view';
      spellSnapshot = [];
      return;
    }
    const sheetId = currentSheet?.id ?? null;
    if (current.id !== syncedTaskId) {
      syncedTaskId = current.id;
      syncedSheetId = sheetId;
      title = current.title;
      sectionId = current.section_id;
      draft = currentSheet ? { ...currentSheet } : emptySheet(current.id);
      // Ficha que ainda não existe abre pronta para preencher; as demais
      // abrem em leitura.
      mode = currentSheet ? 'view' : 'edit';
      spellSnapshot = [];
      return;
    }
    // A ficha chega do servidor depois de a ficha abrir (lista carregando):
    // adota o que veio, sem tocar no que já está sendo editado.
    if (sheetId !== syncedSheetId) {
      syncedSheetId = sheetId;
      if (currentSheet && (mode === 'view' || draft.id === '')) draft = { ...currentSheet };
    }
  });

  const sectionOptions = $derived([
    { value: null, label: 'Inbox' },
    ...store.sections.map((section) => ({ value: section.id as string, label: section.name })),
  ]);

  // A lista de monstros só é carregada quando a ficha abre (o bestiário é
  // grande e nem toda campanha tem NPC). Os catálogos de espécies e classes
  // são pequenos e alimentam os vínculos de origem.
  let loadedCatalogs = false;
  $effect(() => {
    if (!task || loadedCatalogs) return;
    loadedCatalogs = true;
    void store.loadBestiary();
    void store.loadClasses();
    void store.loadSpecies();
    void store.loadSpells();
  });

  const speciesOptions = $derived(
    store.species.map((species) => ({ id: species.id, label: species.name })),
  );
  const classOptions = $derived(
    store.classes.map((item) => ({ id: item.id, label: item.name })),
  );
  const linkedSpecies = $derived(
    draft.species_id ? (store.species.find((item) => item.id === draft.species_id) ?? null) : null,
  );
  const linkedClass = $derived(
    draft.class_id ? (store.classes.find((item) => item.id === draft.class_id) ?? null) : null,
  );

  /**
   * Local e facção são vínculos a cards do acervo da campanha etiquetada no
   * card: o local sai das colunas "Locais" e "Regiões" e a facção, da coluna
   * Misc (onde elas moram). NPC sem campanha não tem de onde escolher.
   */
  const campaignId = $derived(task?.campaign_id ?? '');
  const placeOptions = $derived(
    campaignId
      ? store.placeCardsOfProject(campaignId).map((card) => ({ id: card.id, label: card.title }))
      : [],
  );
  const factionOptions = $derived(
    campaignId
      ? store
          .cardsOfSectionNamed(campaignId, 'Misc')
          .map((card) => ({ id: card.id, label: card.title }))
      : [],
  );
  const linkedPlace = $derived(
    draft.place_id ? (store.tasks.find((item) => item.id === draft.place_id) ?? null) : null,
  );
  const linkedFaction = $derived(
    draft.faction_id ? (store.tasks.find((item) => item.id === draft.faction_id) ?? null) : null,
  );

  function setPlace(id: string) {
    draft.place_id = id;
    save('place_id', id);
  }

  function clearPlace() {
    draft.place_id = null;
    save('place_id', null);
  }

  function setFaction(id: string) {
    draft.faction_id = id;
    save('faction_id', id);
  }

  function clearFaction() {
    draft.faction_id = null;
    save('faction_id', null);
  }

  function setSpecies(id: string) {
    draft.species_id = id;
    save('species_id', id);
  }

  function clearSpecies() {
    draft.species_id = null;
    save('species_id', null);
  }

  function setClass(id: string) {
    draft.class_id = id;
    save('class_id', id);
  }

  function clearClass() {
    draft.class_id = null;
    draft.class_level = null;
    save('class_id', null);
  }

  /** Nível na classe: vazio desfaz o nível, sem tirar a classe. */
  function saveClassLevel(event: Event) {
    const raw = (event.currentTarget as HTMLInputElement).value.trim();
    const value = raw === '' ? null : Number(raw);
    draft.class_level = value;
    save('class_level', value);
  }

  const monsterOptions = $derived(
    store.bestiary.map((monster) => ({
      id: monster.id,
      label: `${monster.name} (CR ${monster.cr})`,
    })),
  );
  const monster = $derived(
    draft.monster_id
      ? (store.bestiary.find((item) => item.id === draft.monster_id) ?? null)
      : null,
  );

  /** Grava o campo que saiu de foco; a ficha nasce na primeira gravação. */
  function save<K extends keyof UpdateNpcSheet>(key: K, value: UpdateNpcSheet[K]) {
    if (!task) return;
    // Em edição quem grava é o Salvar: até lá o rascunho só existe na tela.
    if (mode === 'edit') return;
    void store.updateNpcSheet({ [key]: value } as UpdateNpcSheet, task.id);
  }

  function saveTitle() {
    if (!task) return;
    const value = title.trim();
    if (value === '') {
      title = task.title;
      return;
    }
    if (mode === 'edit' || value === task.title) return;
    void store.updateTask(task.id, { title: value });
  }

  /** O rascunho inteiro, como o Salvar o manda para o servidor de uma vez. */
  function payload(): UpdateNpcSheet {
    return {
      alias: draft.alias,
      portrait_url: draft.portrait_url,
      color: draft.color,
      occupation: draft.occupation,
      faction_id: draft.faction_id,
      place_id: draft.place_id,
      attitude: draft.attitude,
      status: draft.status,
      summary: draft.summary,
      appearance: draft.appearance,
      personality: draft.personality,
      motivation: draft.motivation,
      history: draft.history,
      hooks: draft.hooks,
      monster_id: draft.monster_id,
      species_id: draft.species_id,
      class_id: draft.class_id,
      class_level: draft.class_level,
    };
  }

  /** Entra no modo edição guardando as magias de agora (o Cancelar as devolve). */
  function startEdit() {
    spellSnapshot = store.npcSpells.map((link) => ({
      spell_id: link.spell_id,
      usage: link.usage,
    }));
    spellsTouched = false;
    mode = 'edit';
  }

  /** Grava o rascunho inteiro (título do card incluso). */
  async function persist(): Promise<void> {
    if (!task) return;
    const value = title.trim();
    if (value !== '' && value !== task.title) await store.updateTask(task.id, { title: value });
    await store.updateNpcSheet(payload(), task.id);
  }

  /** Salvar: grava e volta a ficha para leitura. */
  async function saveEdit(): Promise<void> {
    if (mode !== 'edit') return;
    await persist();
    mode = 'view';
    spellsTouched = false;
  }

  /** Cancelar: descarta o rascunho e devolve as magias ao começo da edição. */
  async function cancelEdit(): Promise<void> {
    if (mode !== 'edit') return;
    if (task) title = task.title;
    draft = sheet ? { ...sheet } : emptySheet(task?.id ?? '');
    mode = 'view';
    if (!spellsTouched) return;
    spellsTouched = false;
    await restoreSpells();
  }

  /**
   * Volta a lista de magias ao instantâneo do começo da edição: tira as que
   * entraram e devolve as que saíram. Fora do rascunho, é o único pedaço da
   * ficha que o Cancelar precisa desfazer peça por peça.
   */
  async function restoreSpells(): Promise<void> {
    if (!task) return;
    const taskId = task.id;
    const key = (link: { spell_id: string; usage: string }) => `${link.spell_id}:${link.usage}`;
    const before = new Set(spellSnapshot.map(key));
    for (const link of [...store.npcSpells]) {
      if (!before.has(key(link))) await store.removeNpcSpell(taskId, link.id);
    }
    for (const snapshot of spellSnapshot) {
      if (!store.npcSpells.some((link) => key(link) === key(snapshot))) {
        await store.addNpcSpell(taskId, snapshot.spell_id, snapshot.usage);
      }
    }
  }

  /**
   * Fecha a ficha. O elemento em foco sai da tela sem disparar `blur`: por isso
   * a saída grava o campo antes, em vez de perder o que estava sendo digitado.
   */
  function close() {
    const active = document.activeElement;
    if (
      active instanceof HTMLInputElement ||
      active instanceof HTMLTextAreaElement ||
      active instanceof HTMLSelectElement
    ) {
      active.blur();
    }
    store.closeNpcSheet();
  }

  /**
   * Fechar (Voltar, ×, fundo ou Esc) em edição grava antes de sair, como na
   * ficha do PC: quem quer descartar o que mexeu usa o "Cancelar".
   */
  function requestClose() {
    if (mode === 'edit') {
      void saveEdit().then(close);
      return;
    }
    close();
  }

  /**
   * Move o card de coluna. Fora da coluna NPCs o card deixa de ter ficha, então
   * a ficha fecha para não continuar editando um card comum.
   */
  async function saveSection(value: string | null) {
    if (!task || value === task.section_id) return;
    const id = task.id;
    await store.updateTask(id, { section_id: value });
    const moved = store.tasks.find((item) => item.id === id);
    if (moved && !store.isNpcCard(moved)) close();
  }

  /** Remove o card do NPC (a remoção pode ser desfeita pelo aviso do rodapé). */
  async function removeCard() {
    if (!task) return;
    const id = task.id;
    close();
    await store.deleteTask(id);
  }

  function setMonster(id: string) {
    draft.monster_id = id;
    save('monster_id', id);
  }

  function clearMonster() {
    draft.monster_id = null;
    save('monster_id', null);
  }

  /**
   * Entra no combate ativo com o nome do NPC e os números do stat block: o
   * combatente fica ligado ao monstro, então ataques e PV vêm do bestiário.
   */
  async function addToCombat() {
    if (!draft.monster_id || addingToCombat) return;
    addingToCombat = true;
    await store.addCombatant({ monster_id: draft.monster_id, name: title.trim() || undefined });
    addingToCombat = false;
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

  /** Sobe o recorte e grava a URL na ficha. */
  async function confirmCrop(blob: Blob) {
    uploading = true;
    const url = await store.uploadImage(new File([blob], 'retrato', { type: blob.type }));
    uploading = false;
    if (!url) return;
    draft.portrait_url = url;
    save('portrait_url', url);
    dropCrop();
  }

  function removePortrait() {
    draft.portrait_url = '';
    save('portrait_url', '');
  }

  // --- Magias conhecidas ---------------------------------------------------

  /** Frequência que será aplicada à próxima magia adicionada. */
  let nextUsage = $state('Prepared');

  /** Frequências que um NPC costuma ter (o rótulo vem traduzido da UI). */
  const USAGE_OPTIONS = ['Prepared', 'At Will', '1/Day', '1/Day Each', '2/Day Each', '3/Day'];

  const spellOptions = $derived(
    store.spells.map((spell) => ({
      id: spell.id,
      label: `${spell.name} (${levelShort(spell.level)}${
        spell.school ? `, ${schoolText(spell.school)}` : ''
      })`,
    })),
  );

  /** Magias da ficha agrupadas pela frequência, na ordem em que foram salvas. */
  const spellGroups = $derived.by(() => {
    const groups: { usage: string; spells: typeof store.npcSpells }[] = [];
    for (const link of store.npcSpells) {
      const group = groups.find((item) => item.usage === link.usage);
      if (group) group.spells.push(link);
      else groups.push({ usage: link.usage, spells: [link] });
    }
    return groups;
  });

  function addSpell(id: string) {
    if (!task) return;
    if (mode === 'edit') spellsTouched = true;
    void store.addNpcSpell(task.id, id, nextUsage);
  }

  function removeSpell(id: string) {
    if (!task) return;
    if (mode === 'edit') spellsTouched = true;
    void store.removeNpcSpell(task.id, id);
  }

  /** Dica do chip: nome do livro, nível e escola. */
  function spellTitle(link: (typeof store.npcSpells)[number]): string {
    const parts = [levelShort(link.level)];
    if (link.school) parts.push(schoolText(link.school));
    return `${link.name} (${parts.join(', ')})`;
  }

  // Fechar a ficha no meio do recorte não deixa o arquivo preso na memória.
  $effect(() => () => dropCrop());

  // Esc fecha só a ficha: a pilha de camadas atende primeiro o card do catálogo
  // aberto por cima (ver `lib/escape.ts`).
  $effect(() => {
    if (!task) return;
    return escapeLayer(ESCAPE.sheetRaised, requestClose);
  });
</script>

{#if task}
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
      aria-label="Ficha de NPC"
    >
      <header>
        <div class="heading">
          <input
            class="title"
            bind:value={title}
            placeholder="Nome do NPC"
            aria-label="Nome do NPC"
            onblur={saveTitle}
            onkeydown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
            }}
          />
          <span class="hint">
            {draft.alias.trim() || 'Sem apelido'}
            {#if monster}· usa o stat block de {monster.name}{/if}
          </span>
        </div>
        <button
          class="ghost"
          aria-label={inline ? 'Voltar para a lista' : 'Fechar ficha'}
          onclick={requestClose}
        >
          {inline ? 'Voltar' : '×'}
        </button>
      </header>

      <div class="body">
        <section class="identity">
          <h3>Identidade</h3>
          <div class="portrait-row">
            <Portrait url={draft.portrait_url} name={title} color={draft.color} size={56} />
            <div class="portrait-actions">
              <button type="button" class="ghost mini" onclick={pickPortrait}>
                {draft.portrait_url ? 'Trocar imagem' : 'Escolher imagem'}
              </button>
              {#if draft.portrait_url}
                <button type="button" class="ghost mini danger" onclick={removePortrait}>
                  Remover
                </button>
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
            <!-- Classe do catálogo, com o nível na classe junto: a mesma dupla da
                 ficha de PC, ao lado do retrato. -->
            <div class="class-field">
              Classe
              {#if linkedClass}
                <div class="origin-item">
                  <button
                    type="button"
                    class="origin-name"
                    title="Abrir a classe"
                    onclick={() => void store.openClass(linkedClass.id)}
                  >
                    <span class="origin-title">{linkedClass.name}</span>
                  </button>
                  <label class="level-field">
                    nível
                    <input
                      type="number"
                      class="level"
                      min="1"
                      max="20"
                      value={draft.class_level ?? ''}
                      aria-label="Nível na classe"
                      onchange={saveClassLevel}
                    />
                  </label>
                  <button
                    type="button"
                    class="ghost danger"
                    title="Desfazer o vínculo com a classe"
                    onclick={clearClass}
                  >
                    ×
                  </button>
                </div>
              {:else}
                <FuzzySelect
                  options={classOptions}
                  placeholder="Classe (PHB 2024)"
                  emptyText="Nenhuma classe encontrada"
                  onSelect={setClass}
                />
              {/if}
            </div>
            <label>
              Apelido
              <input
                bind:value={draft.alias}
                placeholder="o Ferreiro, Capitã…"
                onblur={() => save('alias', draft.alias)}
              />
            </label>
            <label>
              Ocupação
              <input
                bind:value={draft.occupation}
                placeholder="Ferreiro, capitã da guarda…"
                onblur={() => save('occupation', draft.occupation)}
              />
            </label>
            <label>
              Atitude
              <Select
                bind:value={draft.attitude}
                ariaLabel="Atitude com o grupo"
                options={ATTITUDES}
                onchange={(value) => save('attitude', value)}
              />
            </label>
            <label>
              Situação
              <Select
                bind:value={draft.status}
                ariaLabel="Situação do NPC"
                options={STATUSES}
                onchange={(value) => save('status', value)}
              />
            </label>
            <label>
              Coluna
              <Select
                bind:value={sectionId}
                ariaLabel="Coluna do card"
                options={sectionOptions}
                onchange={(value) => void saveSection(value)}
              />
            </label>
            <label class="color-field">
              Cor
              <input
                type="color"
                class="swatch"
                value={draft.color || '#8f8f98'}
                aria-label="Cor do NPC"
                onchange={(event) => {
                  draft.color = event.currentTarget.value;
                  save('color', draft.color);
                }}
              />
            </label>
          </div>
        </section>

        <section>
          <h3>Onde e com quem</h3>
          <div class="origin">
            {#if linkedPlace}
              <div class="origin-item">
                <button
                  type="button"
                  class="origin-name"
                  title="Abrir o local"
                  onclick={() => void store.openTask(linkedPlace.id)}
                >
                  <span class="origin-title">{linkedPlace.title}</span>
                </button>
                <button
                  type="button"
                  class="ghost danger"
                  title="Desfazer o vínculo com o local"
                  onclick={clearPlace}
                >
                  ×
                </button>
              </div>
            {:else}
              <FuzzySelect
                options={placeOptions}
                placeholder="Onde é encontrado (Local 19: Casa Oweland…)"
                emptyText="Nenhum local na campanha"
                onSelect={setPlace}
              />
            {/if}

            {#if linkedFaction}
              <div class="origin-item">
                <button
                  type="button"
                  class="origin-name"
                  title="Abrir a facção"
                  onclick={() => void store.openTask(linkedFaction.id)}
                >
                  <span class="origin-title">{linkedFaction.title}</span>
                </button>
                <button
                  type="button"
                  class="ghost danger"
                  title="Desfazer o vínculo com a facção"
                  onclick={clearFaction}
                >
                  ×
                </button>
              </div>
            {:else}
              <FuzzySelect
                options={factionOptions}
                placeholder="Facção (cards da coluna Misc)"
                emptyText="Nenhuma facção na coluna Misc"
                onSelect={setFaction}
              />
            {/if}
          </div>
          <small class="hint">
            O local é um card das colunas "Locais" ou "Regiões" (a região vem do card pai); a
            facção é um card da coluna Misc.
          </small>
        </section>

        <section>
          <h3>Origem</h3>
          <div class="origin">
            {#if linkedSpecies}
              <div class="origin-item">
                <button
                  type="button"
                  class="origin-name"
                  title="Abrir a espécie"
                  onclick={() => void store.openSpecies(linkedSpecies.id)}
                >
                  <span class="origin-title">{linkedSpecies.name}</span>
                </button>
                <span class="origin-meta">
                  {speciesSize(linkedSpecies.size)}{#if linkedSpecies.speed}
                    · {speedLabel(linkedSpecies.speed)}{/if}
                </span>
                <button
                  type="button"
                  class="ghost danger"
                  title="Desfazer o vínculo com a espécie"
                  onclick={clearSpecies}
                >
                  ×
                </button>
              </div>
            {:else}
              <FuzzySelect
                options={speciesOptions}
                placeholder="Espécie (PHB 2024)"
                emptyText="Nenhuma espécie encontrada"
                onSelect={setSpecies}
              />
            {/if}
          </div>
          <small class="hint">
            A espécie vem do catálogo do PHB 2024.
          </small>
        </section>

        <section>
          <h3>Resumo</h3>
          <label>
            Quem é, em uma linha (aparece no card)
            <textarea
              rows="2"
              maxlength="200"
              bind:value={draft.summary}
              placeholder="O que o grupo precisa lembrar sobre ele"
              use:autoGrow={draft.summary}
              onblur={() => save('summary', draft.summary)}
            ></textarea>
          </label>
        </section>

        <section>
          <h3>História</h3>
          <label>
            Aparência e primeira impressão
            <textarea
              rows="2"
              bind:value={draft.appearance}
              use:autoGrow={draft.appearance}
              onblur={() => save('appearance', draft.appearance)}
            ></textarea>
          </label>
          <label>
            Personalidade e voz
            <textarea
              rows="2"
              bind:value={draft.personality}
              placeholder="Como fala, o que gesticula, o que evita"
              use:autoGrow={draft.personality}
              onblur={() => save('personality', draft.personality)}
            ></textarea>
          </label>
          <label>
            Motivação e medo
            <textarea
              rows="2"
              bind:value={draft.motivation}
              placeholder="O que ele quer e do que tem medo"
              use:autoGrow={draft.motivation}
              onblur={() => save('motivation', draft.motivation)}
            ></textarea>
          </label>
          <label>
            História
            <textarea
              rows="4"
              bind:value={draft.history}
              use:autoGrow={draft.history}
              onblur={() => save('history', draft.history)}
            ></textarea>
          </label>
          <label>
            Ganchos e notas do mestre
            <textarea
              rows="3"
              bind:value={draft.hooks}
              placeholder="Vínculos, segredos, o que só o mestre sabe"
              use:autoGrow={draft.hooks}
              onblur={() => save('hooks', draft.hooks)}
            ></textarea>
          </label>
        </section>

        <section>
          <h3>Combatente</h3>
          {#if monster}
            <div class="monster">
              <button
                type="button"
                class="monster-name"
                title="Abrir o stat block"
                onclick={() => void store.openMonster(monster.id)}
              >
                {monster.name}
              </button>
              <span class="monster-meta">{crText(monster.cr)} · {hpShort(monster)}</span>
              <button
                type="button"
                class="ghost danger"
                title="Desfazer o vínculo com o stat block"
                onclick={clearMonster}
              >
                ×
              </button>
            </div>
            <small class="hint">
              Quando este NPC entrar no combate, os números vêm deste monstro do bestiário.
            </small>
            <div class="combat-row">
              <button
                type="button"
                class="ghost mini"
                disabled={!store.activeCombat || addingToCombat}
                title={store.activeCombat
                  ? 'Adicionar este NPC ao combate ativo'
                  : 'Nenhum combate ativo'}
                onclick={() => void addToCombat()}
              >
                {addingToCombat ? 'Adicionando…' : 'Adicionar ao combate'}
              </button>
              {#if !store.activeCombat}
                <small class="hint">Sem combate ativo.</small>
              {/if}
            </div>
          {:else}
            <FuzzySelect
              options={monsterOptions}
              placeholder="Usar um monstro do bestiário como stat block"
              emptyText="Nenhum monstro encontrado"
              onSelect={setMonster}
            />
            <small class="hint">
              Opcional. O NPC não guarda CA, PV ou ataques próprios: a ficha aponta para o
              monstro que serve de base.
            </small>
          {/if}
        </section>

        <section>
          <h3>Magias</h3>
          {#if spellGroups.length > 0}
            {#each spellGroups as group (group.usage)}
              <div class="spell-group">
                <span class="spell-usage">{usageText(group.usage)}</span>
                <div class="chips">
                  {#each group.spells as link (link.id)}
                    <span class="chip">
                      <button
                        class="chip-name"
                        title={spellTitle(link)}
                        onclick={() => void store.openSpell(link.spell_id)}
                      >
                        {pick(link.translated_name, link.name)}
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
          {/if}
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
          <small class="hint">
            O catálogo de magias é único: o chip abre a ficha da magia que o monstro ou o PC
            também usa.
          </small>
        </section>
      </div>

      <footer>
        <Icon name="card" size="0.95em" />
        <span>
          {mode === 'edit'
            ? 'Rascunho · nada foi gravado ainda'
            : 'Mesmo card do board · salvo ao sair do campo'}
        </span>
        <span class="spacer"></span>
        <button type="button" class="ghost mini danger" onclick={() => void removeCard()}>
          Remover
        </button>
        {#if mode === 'edit'}
          <button type="button" class="ghost mini" onclick={() => void cancelEdit()}>
            Cancelar
          </button>
          <button
            type="button"
            class="primary mini"
            onclick={() => void saveEdit()}
            disabled={!title.trim()}
          >
            Salvar
          </button>
        {:else}
          <button type="button" class="ghost mini" onclick={startEdit}>Editar</button>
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
    z-index: var(--z-sheet-raised);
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

  .modal {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    width: 100%;
    max-width: 620px;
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
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
    padding: 16px 18px 0;
  }

  .heading {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .title {
    border-color: transparent;
    background: transparent;
    padding: 0;
    font-size: 17px;
    font-weight: 600;
  }

  .title:hover {
    border-color: var(--border);
  }

  .hint {
    color: var(--muted);
    font-size: 12px;
  }

  .body {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 14px 18px;
    overflow-y: auto;
  }

  section {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  section h3 {
    margin: 0;
    color: var(--muted);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  label {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 12px;
    color: var(--muted);
  }

  .origin {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .origin > :global(*) {
    flex: 1 1 220px;
  }

  /* O vínculo escolhido toma o lugar do campo de busca: mesma altura, mesmo
     padding lateral e mesmo corpo de texto do input, para a seção não pular de
     tamanho quando um local ou uma facção é escolhido. */
  .origin-item {
    display: flex;
    align-items: center;
    gap: 4px;
    min-height: 36px;
    padding: 3px 4px 3px 12px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel-2);
  }

  .origin-name {
    --btn-bg: transparent;
    --btn-bg-hover: transparent;
    --btn-border: transparent;
    --btn-fg: var(--text);
    flex: 1 1 auto;
    min-width: 0;
    justify-content: flex-start;
    padding: 2px 0;
    font-weight: 600;
    font-size: 13px;
  }

  /* Título longo corta com reticências em vez de empurrar o botão de remover. */
  .origin-title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* O × é um ícone dentro da pílula: sem o padding largo do botão padrão. */
  .origin-item > :global(.ghost) {
    padding: 2px 7px;
    font-size: 15px;
    line-height: 1.2;
  }

  .origin-meta {
    color: var(--muted);
    font-size: 12px;
  }

  .level-field {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-left: auto;
    color: var(--muted);
    font-size: 11px;
  }

  .level {
    width: 48px;
    padding: 2px 4px;
    font-size: 12px;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
    gap: 8px;
  }

  /* Classe e nível ocupam a linha inteira da grade: a pílula com o nome da
     classe e o nível precisa da largura toda, como no campo de busca. */
  .class-field {
    grid-column: 1 / -1;
    display: flex;
    flex-direction: column;
    gap: 4px;
    color: var(--muted);
    font-size: 12px;
  }

  /* Identidade: retrato e botão da imagem numa coluna, os campos na outra.
     Em tela estreita o retrato volta para cima. */
  .identity {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 8px 12px;
    align-items: start;
  }

  .identity > h3 {
    grid-column: 1 / -1;
  }

  @media (max-width: 560px) {
    .identity {
      grid-template-columns: minmax(0, 1fr);
    }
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

  .color-field {
    max-width: 90px;
  }

  .swatch {
    width: 100%;
    height: 30px;
    padding: 2px;
    cursor: pointer;
  }

  .monster {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel-2);
  }

  .combat-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .monster-name {
    --btn-bg: transparent;
    --btn-border: transparent;
    --btn-fg: var(--text);
    padding: 0;
    font-size: 13px;
    text-align: left;
  }

  .monster-name:hover {
    color: var(--accent);
  }

  .monster-meta {
    flex: 1;
    color: var(--muted);
    font-size: 11px;
  }

  .spell-group {
    display: flex;
    align-items: baseline;
    gap: 8px;
    flex-wrap: wrap;
  }

  .spell-usage {
    flex: none;
    color: var(--muted);
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .chip {
    display: inline-flex;
    align-items: center;
    border: 1px solid color-mix(in srgb, var(--accent) 30%, var(--border));
    border-radius: 999px;
    background: color-mix(in srgb, var(--accent) 12%, var(--panel-2));
    overflow: hidden;
  }

  .chip-name {
    --btn-bg: transparent;
    --btn-bg-hover: transparent;
    --btn-border: transparent;
    --btn-fg: var(--text);
    padding: 2px 4px 2px 8px;
    border-radius: 0;
    font-size: 11px;
    font-style: italic;
    font-weight: 400;
    white-space: nowrap;
  }

  .chip-remove {
    --btn-bg: transparent;
    --btn-bg-hover: color-mix(in srgb, var(--warning) 30%, transparent);
    --btn-border: transparent;
    --btn-fg: var(--muted);
    padding: 0 6px 1px 2px;
    border-radius: 0;
    font-size: 12px;
    line-height: 1.2;
  }

  .spell-add {
    display: flex;
    gap: 8px;
  }

  .spell-add > :global(*:first-child) {
    flex: 1 1 auto;
  }

  .spell-add > :global(*:last-child) {
    flex: none;
    max-width: 160px;
  }

  footer {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 8px 18px 12px;
    border-top: 1px solid var(--border);
    color: var(--muted);
    font-size: 11px;
  }

  .spacer {
    flex: 1;
  }
</style>
