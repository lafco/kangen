<script lang="ts">
  import { store } from '../store.svelte.js';
  import { autofocus, autoGrow } from '../actions';
  import { attitudeLabel, npcIdentityLine, statusLabel } from '../npc.js';
  import Icon from './Icon.svelte';
  import FuzzySelect from './FuzzySelect.svelte';
  import Select from './Select.svelte';

  /** Foca o título ao abrir; no mobile passa `false` para o teclado não subir
      sozinho ao tocar num card. */
  let { focusTitle = true }: { focusTitle?: boolean } = $props();

  /** Ano padrão do vencimento: usado quando o ano não é informado. */
  const currentYear = new Date().getFullYear();

  let title = $state('');
  let notes = $state('');
  let dueDay = $state('');
  let dueMonth = $state('');
  let dueYear = $state(String(currentYear));
  let sectionId = $state<string | null>(null);
  let plantId = $state<string | null>(null);
  /** Local do encontro (`place_id`); `null` = encontro sem local. */
  let placeId = $state<string | null>(null);
  /**
   * Campanha do card (`project_id`). Diferente da campanha atual = migração: o
   * encontro muda de acervo ao salvar (vai para a coluna Encontros de destino).
   */
  let campaignId = $state<string | null>(null);
  let completed = $state(false);
  let recurrenceFreq = $state('');
  let recurrenceInterval = $state(1);

  let newChecklist = $state('');

  let modalEl = $state<HTMLDivElement | null>(null);
  let monthEl = $state<HTMLInputElement | null>(null);
  let yearEl = $state<HTMLInputElement | null>(null);
  let datePickerEl = $state<HTMLInputElement | null>(null);

  const task = $derived(store.editingTask);
  /** Cards de cultivo têm dia, planta e repetição fixos (definidos no template). */
  const isCultivo = $derived(task?.plant_origin === 'cultivo');
  const sections = $derived(
    store.selectedProject ? store.sectionsFor(store.selectedProject.id) : [],
  );
  const plantas = $derived(store.plantas);
  /** Só mostra o seletor de planta em cards do projeto Plantas. */
  const isPlantasTask = $derived(
    task !== null && store.plantasProject !== null && task.project_id === store.plantasProject.id,
  );
  const checklist = $derived(task ? store.checklistOfTask(task.id) : []);
  const categories = $derived(task ? store.categoriesForProject(task.project_id) : []);
  const children = $derived(task ? store.childrenOfTask(task.id) : []);
  const parentTask = $derived(
    task && task.parent_id ? (store.tasks.find((t) => t.id === task.parent_id) ?? null) : null,
  );
  const sectionBlocked = $derived(task !== null && store.completionBlockedId === task.id);
  /** Encontro: modal com poucos campos (título, monstros, loot e notas). */
  const encounter = $derived(task !== null && store.isEncounter(task));
  /** Campanhas do perfil dnd: destinos possíveis de um encontro migrado. */
  const campaigns = $derived(store.campaigns);
  /** Encontro marcado para outra campanha (o local sai na migração). */
  const movingCampaign = $derived(
    task !== null && campaignId !== null && campaignId !== task.project_id,
  );
  /** Card da coluna NPCs: tem ficha própria (resumo, história e stat block). */
  const npcCard = $derived(task !== null && store.isNpcCard(task));
  const npc = $derived(npcCard && task ? store.npcSheetOf(task.id) : null);
  /**
   * Card do acervo (local, facção, equipamento…): mostra os NPCs que apontam
   * para ele. É o outro lado do vínculo da ficha.
   */
  const linkedNpcs = $derived(
    store.profile === 'dnd' && !npcCard && !encounter && task ? store.npcsLinkedTo(task.id) : [],
  );
  /** Seção do card aberto: separa um local ("NPCs aqui") de uma facção. */
  const cardSectionName = $derived(
    task ? (store.sections.find((s) => s.id === task.section_id)?.name ?? '') : '',
  );
  const linkedTitle = $derived(
    cardSectionName.toLowerCase().startsWith('misc') ? 'Quem responde a esta facção' : 'NPCs aqui',
  );
  /** Itens no loot do encontro (soma das quantidades). */
  const lootTotal = $derived(
    store.lootItems.reduce((sum, item) => sum + item.quantity, 0),
  );

  /** Cards abertos que podem virar filhos: raízes, exceto o próprio card. */
  const linkableTasks = $derived(
    task
      ? store.tasks.filter((t) => t.id !== task.id && t.parent_id === null && !t.completed)
      : [],
  );

  /** Opções do seletor de vínculo, no formato esperado pelo `FuzzySelect`. */
  const childOptions = $derived(linkableTasks.map((t) => ({ id: t.id, label: t.title })));

  /**
   * Local do encontro: os cards da coluna "Locais e regiões" da campanha, mais
   * a opção de ficar sem local.
   */
  const placeOptions = $derived([
    { value: null, label: 'Sem local' },
    ...store.placeCards.map((place) => ({ value: place.id, label: place.title })),
  ]);

  /** Card do local escolhido no modal. */
  const selectedPlace = $derived(
    placeId ? (store.tasks.find((item) => item.id === placeId) ?? null) : null,
  );

  /** Região do local escolhido: o card pai dele, quando houver. */
  const selectedRegion = $derived(
    selectedPlace?.parent_id
      ? (store.tasks.find((item) => item.id === selectedPlace.parent_id) ?? null)
      : null,
  );

  /**
   * Bestiário no formato do `FuzzySelect`, com CR para diferenciar nomes iguais
   * e a quantidade que já está no encontro à direita (o retorno do Enter).
   */
  const monsterOptions = $derived(
    store.bestiary.map((monster) => {
      const inEncounter = encounterMonsters.find((item) => item.monster_id === monster.id);
      return {
        id: monster.id,
        label: `${monster.name} (CR ${monster.cr})`,
        meta: inEncounter ? `${inEncounter.quantity} no encontro` : '',
      };
    }),
  );

  /** Monstros do encontro e o total que entra no combate. */
  const encounterMonsters = $derived(store.encounterMonsters);

  /**
   * Cards de equipamento no formato do `FuzzySelect`, com a quantidade que já
   * está no loot à direita (o retorno do Enter).
   */
  const lootOptions = $derived(
    store.equipmentCards.map((item) => {
      const inLoot = store.lootItems.find((row) => row.item_id === item.id);
      return {
        id: item.id,
        label: item.title,
        meta: inLoot ? `${inLoot.quantity} no loot` : '',
      };
    }),
  );

  /** Shift+Enter na lista do loot: tira um; com um só, sai do loot. */
  async function removeOneLootItem(itemId: string) {
    const current = store.lootItems.find((row) => row.item_id === itemId);
    if (!current) return;
    if (current.quantity > 1) {
      await store.updateLootItemQuantity(current.id, current.quantity - 1);
    } else {
      await store.removeLootItem(current.id);
    }
  }

  /** Ouro disponível: grava direto (o modal não espera o Salvar). */
  function saveGold(event: Event) {
    const value = Number.parseInt((event.currentTarget as HTMLInputElement).value, 10);
    if (!task || !Number.isFinite(value) || value < 0) return;
    if (value === task.loot_gold) return;
    void store.updateTask(task.id, { loot_gold: value });
  }

  /**
   * Shift+Enter na lista: tira um do encontro. Com um só, a linha sai do card.
   */
  async function removeOneMonster(monsterId: string) {
    const current = store.encounterMonsters.find((item) => item.monster_id === monsterId);
    if (!current) return;
    if (current.quantity > 1) {
      await store.updateEncounterMonsterQuantity(current.id, current.quantity - 1);
    } else {
      await store.removeEncounterMonster(current.id);
    }
  }

  /**
   * Abre o combate do encontro. O combate entra na sessão mais próxima a jogar
   * (é de onde vêm os PCs vinculados); sem sessão, os monstros entram sozinhos.
   */
  async function startCombat() {
    if (!task) return;
    if (store.sessions.length === 0) await store.loadSessions();
    const session = store.nextSession;
    await store.startCombat(task.id, session?.id ?? null);
    store.closeTask();
  }
  const monsterTotal = $derived(
    encounterMonsters.reduce((sum, monster) => sum + monster.quantity, 0),
  );

  // O encontro carrega o bestiário e os monstros dele ao abrir o card.
  let loadedFor: string | null = null;
  $effect(() => {
    const current = task;
    if (!current || !encounter) return;
    if (loadedFor === current.id) return;
    loadedFor = current.id;
    void store.loadBestiary();
    void store.loadEncounterMonsters(current.id);
    void store.loadLootItems(current.id);
  });

  /** Vencimento efetivo em ISO (`yyyy-mm-dd`); `null` se o dia/mês estão vazios. */
  const dueDateIso = $derived(buildIso());

  /** Unidade textual da repetição por frequência: [singular, plural]. */
  const recurrenceUnits: Record<string, [string, string]> = {
    daily: ['dia', 'dias'],
    weekly: ['semana', 'semanas'],
    monthly: ['mês', 'meses'],
    yearly: ['ano', 'anos'],
  };

  /** Unidade da repetição, singular/plural conforme o intervalo selecionado. */
  const recurrenceUnit = $derived.by(() => {
    const unit = recurrenceUnits[recurrenceFreq];
    if (!unit) return '';
    return (recurrenceInterval || 1) === 1 ? unit[0] : unit[1];
  });

  /** Se algum campo principal foi alterado em relação à tarefa salva. */
  const dirty = $derived(
    task !== null &&
      (title !== task.title ||
        notes !== task.notes ||
        dueDateIso !== task.due_date ||
        sectionId !== task.section_id ||
        plantId !== task.plant_id ||
        placeId !== task.place_id ||
        campaignId !== task.project_id ||
        completed !== task.completed ||
        (recurrenceFreq === '' ? null : recurrenceFreq) !== task.recurrence_freq ||
        recurrenceInterval !== task.recurrence_interval),
  );

  // Sincroniza os campos locais só ao abrir outra tarefa. Comparar por `id`
  // evita que um refresh vindo do WebSocket (ex.: ao criar um item de checklist)
  // sobrescreva edições ainda não salvas no modal.
  let syncedTaskId: string | null = null;
  $effect(() => {
    const current = task;
    if (!current) {
      syncedTaskId = null;
      return;
    }
    if (current.id === syncedTaskId) return;
    syncedTaskId = current.id;
    title = current.title;
    notes = current.notes;
    const due = current.due_date;
    if (due) {
      const [year, month, day] = due.split('-');
      dueDay = day ?? '';
      dueMonth = month ?? '';
      dueYear = year ?? String(currentYear);
    } else {
      dueDay = '';
      dueMonth = '';
      dueYear = String(currentYear);
    }
    sectionId = current.section_id;
    plantId = current.plant_id;
    placeId = current.place_id;
    campaignId = current.project_id;
    completed = current.completed;
    recurrenceFreq = current.recurrence_freq ?? '';
    recurrenceInterval = current.recurrence_interval;
    newChecklist = '';
  });

  async function save() {
    if (!task) return;
    await store.updateTask(task.id, {
      title,
      notes,
      due_date: dueDay === '' && dueMonth === '' ? null : (dueDateIso ?? task.due_date),
      // Cards do projeto Plantas não usam colunas: nem envia section_id.
      ...(isPlantasTask ? {} : { section_id: sectionId }),
      plant_id: plantId,
      ...(encounter ? { place_id: placeId } : {}),
      // Migração de campanha (só encontro por enquanto): o servidor leva o
      // card para a coluna de mesmo nome no destino (Encontros -> Encontros).
      ...(encounter && campaignId && campaignId !== task.project_id
        ? { project_id: campaignId }
        : {}),
      completed,
      recurrence_freq: recurrenceFreq === '' ? null : recurrenceFreq,
      recurrence_interval: recurrenceInterval,
    });
    store.closeTask();
  }

  async function remove() {
    if (!task) return;
    await store.deleteTask(task.id);
    store.closeTask();
  }

  async function addChecklistItem(event: SubmitEvent) {
    event.preventDefault();
    const value = newChecklist.trim();
    if (!value) return;
    await store.createChecklistItem(value);
    newChecklist = '';
  }

  /** Vincula um card existente como filho do card em edição. */
  async function linkChild(id: string) {
    if (task) await store.setTaskParent(id, task.id);
  }

  /** Cria um novo card já como filho do card em edição. */
  async function createChild(title: string) {
    if (task) await store.createChildCard(task.id, title);
  }

  /** Marca/desmarca; bloqueia concluir um card com filhos ainda abertos. */
  function toggleCompleted(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    if (input.checked && task && store.openChildren(task.id).length > 0) {
      input.checked = false;
      store.blockCompletion(task.id);
      return;
    }
    completed = input.checked;
  }

  /** Fecha salvando se algo mudou; senão apenas fecha. */
  function saveAndClose() {
    if (dirty) void save();
    else store.closeTask();
  }

  /**
   * Campos de digitação do modal em ordem de documento (ignora botões e
   * checkboxes), usados para navegar com Enter / Ctrl+Enter.
   */
  function editableFields(): HTMLElement[] {
    if (!modalEl) return [];
    return Array.from(
      modalEl.querySelectorAll<HTMLElement>(
        'input:not([type="checkbox"]):not([type="radio"]), select, textarea, [data-select-control]',
      ),
    ).filter((el) => !el.hasAttribute('disabled') && el.tabIndex >= 0 && el.offsetParent !== null);
  }

  /** Foca o campo seguinte (`1`) ou o anterior (`-1`) ao campo atual. */
  function focusAdjacentField(current: Element, direction: 1 | -1) {
    const fields = editableFields();
    const next =
      direction === 1
        ? fields.find(
            (el) =>
              current.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING,
          )
        : fields
            .filter(
              (el) =>
                el.compareDocumentPosition(current) & Node.DOCUMENT_POSITION_FOLLOWING,
            )
            .pop();
    next?.focus();
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key !== 'Enter') return;

    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (!target.matches('input, select, textarea, [data-select-control]')) return;

    // Ctrl/Cmd + Enter volta para o campo anterior.
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      focusAdjacentField(target, -1);
      return;
    }

    // Nos formulários inline (checklist) o Enter continua
    // confirmando o item em vez de avançar.
    if (target.closest('form')) return;
    // Em <textarea>, Shift+Enter quebra linha em vez de avançar.
    if (target instanceof HTMLTextAreaElement && event.shiftKey) return;

    event.preventDefault();
    focusAdjacentField(target, 1);
  }

  // Enter navega entre os campos enquanto o foco está dentro do modal.
  $effect(() => {
    const el = modalEl;
    if (!el) return;
    el.addEventListener('keydown', onKeydown);
    return () => el.removeEventListener('keydown', onKeydown);
  });

  // Esc fecha o modal mesmo com o foco fora dele (ex.: aberto pela visão de
  // calendário). Fica no `window` para garantir o fechamento em qualquer caso.
  $effect(() => {
    if (!task) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      saveAndClose();
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  });

  /** Monta a data ISO (`yyyy-mm-dd`) a partir dos campos; `null` se inválida. */
  function buildIso(): string | null {
    if (dueDay === '' || dueMonth === '' || dueYear.length !== 4) return null;
    const day = Number(dueDay);
    const month = Number(dueMonth);
    const year = Number(dueYear);
    const date = new Date(year, month - 1, day);
    if (
      date.getFullYear() !== year ||
      date.getMonth() !== month - 1 ||
      date.getDate() !== day
    ) {
      return null;
    }
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${year}-${pad(month)}-${pad(day)}`;
  }

  /** Mantém apenas dígitos, limitando ao número de caracteres do campo. */
  function onlyDigits(value: string, max: number): string {
    return value.replace(/\D/g, '').slice(0, max);
  }

  function onDayInput(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const value = onlyDigits(input.value, 2);
    dueDay = value;
    input.value = value;
    // Avança para o mês ao completar 2 dígitos (ou ao digitar 4-9).
    if (value.length === 2 || Number(value[0]) > 3) monthEl?.focus();
  }

  function onMonthInput(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const value = onlyDigits(input.value, 2);
    dueMonth = value;
    input.value = value;
    // Avança para o ano ao completar 2 dígitos (ou ao digitar 2-9).
    if (value.length === 2 || Number(value[0]) > 1) yearEl?.focus();
  }

  function onYearInput(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const value = onlyDigits(input.value, 4);
    dueYear = value;
    input.value = value;
  }

  /** Abre o seletor de calendário nativo. */
  function openCalendar() {
    const el = datePickerEl;
    if (!el) return;
    if (typeof el.showPicker === 'function') {
      try {
        el.showPicker();
        return;
      } catch {
        // Alguns navegadores exigem que o gatilho seja um clique direto.
      }
    }
    el.focus();
    el.click();
  }

  /** Ao escolher no calendário nativo, distribui a data nos três campos. */
  function onPickDate(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    if (!input.value) {
      dueDay = '';
      dueMonth = '';
      dueYear = String(currentYear);
      return;
    }
    const [year, month, day] = input.value.split('-');
    dueDay = day ?? '';
    dueMonth = month ?? '';
    dueYear = year ?? String(currentYear);
  }

</script>

{#if task}
  <div class="overlay">
    <button class="backdrop" aria-label="Fechar" onclick={() => store.closeTask()}></button>

    <div class="modal" role="dialog" aria-modal="true" aria-label="Editar tarefa" bind:this={modalEl}>
      <header>
        <h2>{encounter ? 'Editar encontro' : npcCard ? 'Editar NPC' : 'Editar tarefa'}</h2>
        <button class="ghost" onclick={() => store.closeTask()}>×</button>
      </header>

      <div class="body">
        {#if !isPlantasTask && parentTask}
          <button
            type="button"
            class="parent-link"
            title="Abrir card pai"
            onclick={() => store.openTask(parentTask.id)}
          >
            <Icon name="children" size="1em" />
            <span>Card pai: {parentTask.title}</span>
          </button>
        {/if}

        {#if !isPlantasTask && !encounter}
          <label>
            Coluna
            <Select
              bind:value={sectionId}
              ariaLabel="Coluna"
              options={[
                { value: null, label: 'Inbox' },
                ...sections.map((section) => ({ value: section.id, label: section.name })),
              ]}
            />
          </label>
        {/if}

        {#if isPlantasTask}
          <label>
            Planta
            <Select
              bind:value={plantId}
              ariaLabel="Planta"
              disabled={isCultivo}
              options={[
                { value: null, label: 'Sem planta' },
                ...plantas.map((planta) => ({ value: planta.id, label: planta.name })),
              ]}
            />
            {#if isCultivo}
              <small class="hint">Definida pelo cultivo da planta.</small>
            {/if}
          </label>
        {/if}

        <div class="title-row">
          <label>
            Título
            <input bind:value={title} use:autofocus={focusTitle} />
          </label>
          {#if store.profile !== 'dnd'}
            <label class="inline">
              <input type="checkbox" checked={completed} onchange={toggleCompleted} />
              Concluída
            </label>
          {/if}
        </div>

        {#if npcCard && task}
          <section class="npc-summary">
            <h3>
              NPC
              <button
                type="button"
                class="ghost mini"
                title="Abrir a ficha do NPC"
                onclick={() => store.openNpcSheet(task.id)}
              >
                Abrir ficha
              </button>
            </h3>
            {#if npc}
              <div class="npc-line">
                <span class="attitude {npc.attitude}" title="Atitude: {attitudeLabel(npc.attitude)}"
                  >{attitudeLabel(npc.attitude)}</span
                >
                {#if npc.status !== 'alive'}
                  <span class="status" title="Situação">{statusLabel(npc.status)}</span>
                {/if}
                {#if npcIdentityLine(npc)}
                  <span class="npc-role">{npcIdentityLine(npc)}</span>
                {/if}
              </div>
              {#if npc.summary.trim()}
                <p class="npc-resume">{npc.summary}</p>
              {:else}
                <p class="npc-resume empty">Sem resumo: a primeira linha da ficha aparece no card.</p>
              {/if}
            {:else}
              <p class="npc-resume empty">
                Sem ficha ainda. O que você escrever nela aparece no card da aba NPCs.
              </p>
            {/if}
          </section>
        {/if}

        {#if encounter}
          {#if campaigns.length > 1}
            <section class="encounter-place">
              <h3>Campanha</h3>
              <label>
                Onde o encontro mora
                <Select
                  bind:value={campaignId}
                  ariaLabel="Campanha do encontro"
                  options={campaigns.map((campaign) => ({
                    value: campaign.id,
                    label: campaign.name,
                  }))}
                />
              </label>
              {#if movingCampaign}
                <small class="hint">
                  Ao salvar, o encontro vai para a coluna Encontros da campanha escolhida. O
                  local acompanha quando a campanha de destino tem um local com o mesmo nome.
                </small>
              {/if}
            </section>
          {/if}

          <section class="encounter-place">
            <h3>Local</h3>
            <label>
              Onde acontece
              <Select
                bind:value={placeId}
                ariaLabel="Local do encontro"
                disabled={movingCampaign}
                options={placeOptions}
              />
            </label>
            {#if movingCampaign}
              <small class="hint">
                Na migração, o local é reaproveitado pelo título: sem um local com o mesmo
                nome na campanha de destino, o encontro fica sem local.
              </small>
            {:else if selectedRegion}
              <small class="hint">Região: {selectedRegion.title}</small>
            {:else if selectedPlace}
              <small class="hint">
                Sem região: abra o local e vincule a região como card pai.
              </small>
            {/if}
          </section>

          <section class="encounter-monsters">
            <h3>
              Monstros ({monsterTotal})
              <button
                type="button"
                class="ghost mini start-combat"
                title={store.activeCombat
                  ? 'Já existe um combate ativo nesta campanha'
                  : 'Abrir o combate deste encontro na sessão mais próxima'}
                disabled={monsterTotal === 0 || !!store.activeCombat}
                onclick={() => void startCombat()}
              >
                Iniciar combate
              </button>
            </h3>
            <ul>
              {#each encounterMonsters as monster (monster.id)}
                <li>
                  <button
                    type="button"
                    class="monster-name"
                    title="Abrir a ficha de {monster.name}"
                    onclick={() => void store.openMonster(monster.monster_id)}
                  >
                    {monster.name}
                  </button>
                  <span class="monster-meta">CR {monster.cr} · {monster.hp_average} PV</span>
                  <div class="qty">
                    <button
                      type="button"
                      class="ghost mini"
                      title="Um a menos"
                      aria-label="Um {monster.name} a menos"
                      disabled={monster.quantity <= 1}
                      onclick={() =>
                        void store.updateEncounterMonsterQuantity(monster.id, monster.quantity - 1)}
                    >
                      −
                    </button>
                    <span class="count">{monster.quantity}</span>
                    <button
                      type="button"
                      class="ghost mini"
                      title="Um a mais"
                      aria-label="Um {monster.name} a mais"
                      onclick={() =>
                        void store.updateEncounterMonsterQuantity(monster.id, monster.quantity + 1)}
                    >
                      +
                    </button>
                  </div>
                  <button
                    type="button"
                    class="ghost danger"
                    title="Tirar do encontro"
                    aria-label="Tirar {monster.name} do encontro"
                    onclick={() => void store.removeEncounterMonster(monster.id)}
                  >
                    ×
                  </button>
                </li>
              {:else}
                <li class="empty">Nenhum monstro no encontro</li>
              {/each}
            </ul>
            <FuzzySelect
              options={monsterOptions}
              placeholder="Adicionar monstro do bestiário"
              emptyText="Nenhum monstro encontrado"
              keepOpen
              onSelect={(id) => void store.addEncounterMonster(task.id, id)}
              onRemove={(id) => void removeOneMonster(id)}
            />
          </section>

          <section class="encounter-monsters encounter-loot">
            <h3>
              Loot ({lootTotal} {lootTotal === 1 ? 'item' : 'itens'})
              <label class="gold">
                Ouro
                <input
                  type="number"
                  min="0"
                  value={task.loot_gold}
                  aria-label="Ouro disponível no encontro (peças de ouro)"
                  onchange={saveGold}
                />
                PO
              </label>
            </h3>
            <ul>
              {#each store.lootItems as item (item.id)}
                <li>
                  <button
                    type="button"
                    class="item-name"
                    title="Abrir o card de {item.name}"
                    onclick={() => void store.openTask(item.item_id)}
                  >
                    {item.name}
                  </button>
                  <div class="qty">
                    <button
                      type="button"
                      class="ghost mini"
                      title="Um a menos"
                      aria-label="Um {item.name} a menos"
                      disabled={item.quantity <= 1}
                      onclick={() => void store.updateLootItemQuantity(item.id, item.quantity - 1)}
                    >
                      −
                    </button>
                    <span class="count">{item.quantity}</span>
                    <button
                      type="button"
                      class="ghost mini"
                      title="Um a mais"
                      aria-label="Um {item.name} a mais"
                      onclick={() => void store.updateLootItemQuantity(item.id, item.quantity + 1)}
                    >
                      +
                    </button>
                  </div>
                  <button
                    type="button"
                    class="ghost danger"
                    title="Tirar do loot"
                    aria-label="Tirar {item.name} do loot"
                    onclick={() => void store.removeLootItem(item.id)}
                  >
                    ×
                  </button>
                </li>
              {:else}
                <li class="empty">Nenhum item no loot</li>
              {/each}
            </ul>
            <FuzzySelect
              options={lootOptions}
              placeholder="Adicionar item do acervo (Equipment)"
              emptyText="Nenhum equipamento encontrado"
              keepOpen
              onSelect={(id) => void store.addLootItem(task.id, id)}
              onRemove={(id) => void removeOneLootItem(id)}
            />
          </section>
        {/if}

        {#if store.profile !== 'dnd'}
        <label>
          Vencimento
          <div class="due-row">
            <input
              class="due-part"
              type="text"
              inputmode="numeric"
              maxlength="2"
              placeholder="dd"
              aria-label="Dia"
              value={dueDay}
              disabled={isCultivo}
              oninput={onDayInput}
            />
            <span class="sep">/</span>
            <input
              class="due-part"
              type="text"
              inputmode="numeric"
              maxlength="2"
              placeholder="mm"
              aria-label="Mês"
              bind:this={monthEl}
              value={dueMonth}
              disabled={isCultivo}
              oninput={onMonthInput}
            />
            <span class="sep">/</span>
            <input
              class="due-part year"
              type="text"
              inputmode="numeric"
              maxlength="4"
              placeholder="aaaa"
              aria-label="Ano"
              bind:this={yearEl}
              value={dueYear}
              disabled={isCultivo}
              oninput={onYearInput}
            />
            <button
              type="button"
              class="calendar-btn"
              title="Escolher no calendário"
              aria-label="Escolher no calendário"
              disabled={isCultivo}
              onclick={openCalendar}
            >
              <Icon name="calendar" size="1.05em" />
            </button>
            <input
              class="calendar-input"
              type="date"
              tabindex="-1"
              aria-hidden="true"
              bind:this={datePickerEl}
              value={dueDateIso ?? ''}
              onchange={onPickDate}
            />
          </div>
          {#if isCultivo}
            <small class="hint">O dia vem do template de cultivo; edite o template para mudar.</small>
          {/if}
        </label>

        {#if !isCultivo}
          <label>
            Repetição
            <div class="repeat">
              <Select
                class="auto"
                bind:value={recurrenceFreq}
                ariaLabel="Repetição"
                options={[
                  { value: '', label: 'Nunca' },
                  { value: 'daily', label: 'Diária' },
                  { value: 'weekly', label: 'Semanal' },
                  { value: 'monthly', label: 'Mensal' },
                  { value: 'yearly', label: 'Anual' },
                ]}
              />
              {#if recurrenceFreq}
                <span class="every">a cada</span>
                <input
                  class="interval"
                  type="number"
                  min="1"
                  bind:value={recurrenceInterval}
                />
                <span class="unit">{recurrenceUnit}</span>
              {/if}
            </div>
            {#if recurrenceFreq}
              <small class="hint"
                >Ao concluir, este card é encerrado e um novo é criado para a próxima
                ocorrência.</small
              >
            {/if}
          </label>
        {/if}
        {/if}

        {#if store.profile !== 'dnd' || (!npcCard && !encounter)}
          <label>
            Notas
            <textarea
              bind:value={notes}
              rows="3"
              use:autoGrow={notes}
            ></textarea>
          </label>
        {/if}

        {#if linkedNpcs.length > 0}
          <section>
            <h3>{linkedTitle} ({linkedNpcs.length})</h3>
            <ul>
              {#each linkedNpcs as linked (linked.id)}
                <li>
                  <button
                    type="button"
                    class="check-row"
                    title="Abrir a ficha"
                    onclick={() => store.openNpcSheet(linked.id)}
                  >
                    <span class="check-label">{linked.title}</span>
                  </button>
                </li>
              {/each}
            </ul>
            <small class="hint">
              Vem do vínculo da ficha do NPC: local é o card de "Locais e regiões" e facção é o
              card da coluna Misc.
            </small>
          </section>
        {/if}

        {#if store.profile !== 'dnd'}
          <div class="categories-field">
            <span class="field-label">Categorias</span>
            {#if categories.length > 0 && task}
              <div class="category-chips">
                {#each categories as category (category.id)}
                  <button
                    type="button"
                    class="cat-chip"
                    class:active={store.hasCategory(task.id, category.id)}
                    style="--c: {category.color}"
                    onclick={() => store.toggleTaskCategory(task.id, category.id)}
                  >
                    <span class="cat-dot"></span>{category.name}
                  </button>
                {/each}
              </div>
            {:else}
              <small class="hint">
                Crie categorias no menu do projeto (botão direito na barra lateral).
              </small>
            {/if}
          </div>
        {/if}

        {#if !isPlantasTask && !encounter && store.profile !== 'dnd'}
          <section>
            <h3>Checklist</h3>
            <ul>
              {#each checklist as item (item.id)}
                <li class:done={item.done}>
                  <button
                    class="check-row"
                    class:done={item.done}
                    title={item.done ? 'Desmarcar' : 'Marcar como concluído'}
                    onclick={() => store.updateChecklistItem(item.id, { done: !item.done })}
                  >
                    <span class="check" class:done={item.done}>{item.done ? '✓' : ''}</span>
                    <span class="check-label">{item.content}</span>
                  </button>
                  <button class="ghost danger" onclick={() => store.deleteChecklistItem(item.id)}>
                    ×
                  </button>
                </li>
              {:else}
                <li class="empty">Sem itens</li>
              {/each}
            </ul>
            <form class="inline-form" onsubmit={addChecklistItem}>
              <input bind:value={newChecklist} placeholder="Novo item" />
              <button type="submit" class="primary">Adicionar</button>
            </form>
          </section>

          <section class:blocked={sectionBlocked}>
            <h3>Cards filhos</h3>
            <ul>
              {#each children as child (child.id)}
                <li class:done={child.completed}>
                  <button
                    class="check-row"
                    class:done={child.completed}
                    title="Abrir card"
                    onclick={() => store.openTask(child.id)}
                  >
                    <span class="check" class:done={child.completed}>
                      {child.completed ? '✓' : ''}
                    </span>
                    <span class="check-label">{child.title}</span>
                  </button>
                  <button
                    class="ghost"
                    title="Desvincular (tornar raiz)"
                    onclick={() => store.setTaskParent(child.id, null)}
                  >
                    ×
                  </button>
                </li>
              {:else}
                <li class="empty">Sem cards filhos</li>
              {/each}
            </ul>
            {#key store.editingTaskId}
              <!-- Busca fuzzy entre os cards abertos: cria um novo ou vincula um existente. -->
              <FuzzySelect
                options={childOptions}
                placeholder="Criar ou vincular card filho"
                emptyText="Nenhum card aberto encontrado"
                createLabel={(q) => `Criar card "${q}"`}
                onSelect={linkChild}
                onCreate={createChild}
              />
            {/key}
          </section>
        {/if}
      </div>

      <footer>
        <button class="ghost danger" onclick={remove}>Remover</button>
        <div class="spacer"></div>
        <button class="ghost" onclick={() => store.closeTask()}>Cancelar</button>
        <button class="primary" onclick={save}>Salvar</button>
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
    max-width: 560px;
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
    justify-content: space-between;
    padding: 16px 18px 0;
  }

  header h2 {
    margin: 0;
    font-size: 16px;
  }

  .body {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px 18px;
    overflow-y: auto;
  }

  /* Ficha de NPC: resumo curto e o atalho para a ficha completa. */
  .npc-summary {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px 10px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--panel-2);
  }

  .npc-summary h3 {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0;
    color: var(--muted);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .npc-summary h3 .ghost {
    margin-left: auto;
    padding: 2px 8px;
    font-size: 11px;
    text-transform: none;
    letter-spacing: 0;
  }

  .npc-line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    font-size: 12px;
  }

  .npc-line .attitude,
  .npc-line .status {
    padding: 1px 7px;
    border: 1px solid var(--border);
    border-radius: 999px;
    font-size: 11px;
  }

  .npc-line .attitude.ally {
    border-color: color-mix(in srgb, var(--ok) 45%, transparent);
    color: var(--ok);
  }

  .npc-line .attitude.friendly {
    border-color: color-mix(in srgb, var(--warn) 45%, transparent);
    color: var(--warn);
  }

  .npc-line .attitude.hostile,
  .npc-line .status {
    border-color: color-mix(in srgb, var(--danger) 45%, transparent);
    color: var(--danger);
  }

  .npc-role {
    color: var(--muted);
  }

  .npc-resume {
    margin: 0;
    font-size: 12px;
    line-height: 1.45;
  }

  .npc-resume.empty {
    color: var(--muted);
    font-size: 11px;
  }

  /* Aviso do card pai: linha fina e clicável no topo do modal. */
  .parent-link {
    display: inline-flex;
    align-items: center;
    align-self: flex-start;
    gap: 6px;
    max-width: 100%;
    padding: 3px 8px;
    border-color: transparent;
    border-radius: 6px;
    background: var(--panel-2);
    color: var(--muted);
    font-size: 12px;
    text-align: left;
  }

  .parent-link:hover {
    color: var(--text);
    border-color: var(--border);
  }

  .parent-link span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  label {
    display: flex;
    flex-direction: column;
    gap: 4px;
    color: var(--muted);
    font-size: 12px;
  }

  label.inline {
    flex-direction: row;
    align-items: center;
    gap: 8px;
    color: var(--text);
    font-size: 14px;
  }

  label.inline input {
    width: auto;
  }

  /* Local do encontro: um select só, acima dos monstros. */
  .encounter-place {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  /* Encontro: lista dos monstros que entram no combate. */
  .encounter-monsters ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .encounter-monsters li {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 4px 6px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel-2);
  }

  .encounter-monsters li.empty {
    justify-content: center;
    border-style: dashed;
    color: var(--muted);
    font-size: 12px;
  }

  .monster-name {
    flex: 1;
    min-width: 0;
    padding: 0;
    border: none;
    background: transparent;
    color: var(--text);
    font-size: 13px;
    text-align: left;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .monster-name:hover {
    color: var(--accent);
    background: transparent;
  }

  .monster-meta {
    flex: none;
    color: var(--muted);
    font-size: 11px;
  }

  .qty {
    flex: none;
    display: flex;
    align-items: center;
    gap: 2px;
  }

  .qty .count {
    min-width: 18px;
    text-align: center;
    font-size: 13px;
  }

  .qty .mini {
    padding: 1px 6px;
    line-height: 1.2;
  }

  .encounter-monsters h3 {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .start-combat {
    font-weight: 500;
  }

  /* Ouro do loot: rótulo curto no cabeçalho da seção. */
  .encounter-loot .gold {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: var(--muted);
    font-size: 11px;
    font-weight: 500;
    text-transform: none;
    letter-spacing: 0;
  }

  .encounter-loot .gold input {
    width: 78px;
    padding: 3px 6px;
    font-size: 12px;
  }


  .encounter-monsters :global(.fuzzy) {
    margin-top: 6px;
  }

  .title-row {
    display: flex;
    align-items: flex-end;
    gap: 12px;
  }

  .title-row > label:first-child {
    flex: 1;
  }

  /* Alinha o checkbox com a linha de texto do input (padding vertical de 7px). */
  .title-row .inline {
    padding-bottom: 7px;
  }

  .repeat {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  /* Dropdown compacto: ocupa só o necessário e libera espaço para "a cada N". */
  .repeat :global(.select) {
    flex: 0 0 auto;
  }

  .repeat .every {
    color: var(--muted);
  }

  .repeat .interval {
    flex: 1 1 auto;
    min-width: 72px;
    max-width: 160px;
  }

  .repeat .unit {
    color: var(--muted);
  }

  .hint {
    margin-top: 2px;
    color: var(--muted);
  }

  .categories-field {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .field-label {
    color: var(--muted);
    font-size: 12px;
  }

  .category-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .cat-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 9px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: transparent;
    font-size: 12px;
  }

  .cat-chip:hover {
    border-color: var(--c);
  }

  .cat-chip.active {
    border-color: var(--c);
    background: color-mix(in srgb, var(--c) 22%, transparent);
  }

  .cat-dot {
    width: 8px;
    height: 8px;
    flex: 0 0 auto;
    border-radius: 50%;
    background: var(--c);
  }

  .due-row {
    display: flex;
    align-items: center;
    gap: 6px;
    position: relative;
  }

  .due-part {
    width: 46px;
    text-align: center;
  }

  .due-part.year {
    width: 64px;
  }

  .sep {
    color: var(--muted);
  }

  .calendar-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 6px 8px;
    color: var(--muted);
  }

  .calendar-btn:hover {
    color: var(--text);
  }

  /* Input nativo mantido renderizado (para `showPicker()`), mas invisível. */
  .calendar-input {
    position: absolute;
    left: 0;
    bottom: 0;
    width: 1px;
    height: 1px;
    padding: 0;
    border: none;
    opacity: 0;
    pointer-events: none;
  }

  section h3 {
    margin: 0 0 6px;
    font-size: 13px;
  }

  /* Realça a seção de filhos quando a conclusão do pai é bloqueada. */
  section.blocked {
    padding: 8px;
    border: 1px solid var(--danger);
    border-radius: 8px;
  }

  section ul {
    list-style: none;
    margin: 0 0 8px;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  section li {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .check-row {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 4px 6px;
    background: transparent;
    border-color: transparent;
    border-radius: 6px;
    text-align: left;
  }

  .check-row:hover {
    background: var(--panel-2);
    border-color: var(--border);
  }

  .check-label {
    flex: 1;
    word-break: break-word;
  }

  .check-row.done .check-label {
    color: var(--muted);
    text-decoration: line-through;
  }

  section li.empty,
  .empty {
    color: var(--muted);
    font-size: 13px;
  }

  .inline-form {
    display: flex;
    gap: 6px;
  }

  .check {
    flex: 0 0 auto;
    width: 18px;
    height: 18px;
    padding: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 5px;
    background: transparent;
    border: 1px solid var(--border);
    font-size: 12px;
    line-height: 1;
  }

  .check.done {
    background: var(--ok);
    border-color: var(--ok);
    color: #05130b;
  }

  footer {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 12px 18px;
    border-top: 1px solid var(--border);
  }

  .spacer {
    flex: 1;
  }
</style>
