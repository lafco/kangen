<script lang="ts">
  import { tick } from 'svelte';
  import { store } from '../store.svelte.js';
  import BadgeIcon from './BadgeIcon.svelte';
  import Icon from './Icon.svelte';
  import Portrait from './Portrait.svelte';
  import type { Task } from '../types';
  import { attitudeLabel, npcIdentityLine, statusLabel } from '../npc.js';

  let { task, mode = 'board', global = false, showProject = false, doneTarget = false, draggable = true, showNotes = false, sheetInline = false }: {
    task: Task;
    mode?: 'board' | 'calendar';
    global?: boolean;
    showProject?: boolean;
    /** Coluna Done: soltar um card aqui o conclui. */
    doneTarget?: boolean;
    /** Desabilita arrastar (ex.: cards de cultivo, que têm dia fixo). */
    draggable?: boolean;
    /** Mostra a nota do card truncada (timeline das plantas). */
    showNotes?: boolean;
    /** Abre a ficha do NPC maximizada na lista, em vez de numa modal. */
    sheetInline?: boolean;
  } = $props();

  let dragOver = $state(false);
  /** Onde o card solto entra em relação a este: acima ou abaixo. */
  let dropPlace = $state<'before' | 'after'>('before');
  let showChecklist = $state(false);
  let popLeft = $state(0);
  let popTop = $state(0);
  let newItem = $state('');
  let badgeEl = $state<HTMLButtonElement | null>(null);
  let cardEl = $state<HTMLElement | null>(null);
  let popEl = $state<HTMLDivElement | null>(null);
  let addInputEl = $state<HTMLInputElement | null>(null);
  let showChildren = $state(false);
  let kidsLeft = $state(0);
  let kidsTop = $state(0);

  // Balão de categorias (aberto pelo menu de botão direito).
  let showCategories = $state(false);
  let catsLeft = $state(0);
  let catsTop = $state(0);
  let newCategory = $state('');

  // Menu de contexto (botão direito).
  let menuOpen = $state(false);
  let menuLeft = $state(0);
  let menuTop = $state(0);

  const project = $derived(store.projects.find((p) => p.id === task.project_id) ?? null);
  /** Cards do projeto Plantas não usam checklist nem cards filhos. */
  const isPlantas = $derived(
    store.plantasProject !== null && task.project_id === store.plantasProject.id,
  );

  /** Cor do projeto (definida pelo usuário), usada para diferenciar os cards. */
  const projectColor = $derived(project?.color ?? 'var(--accent)');
  /** Rótulo do projeto no card: o nome da planta, quando o card tem planta. */
  const projectLabel = $derived(
    task.plant_id
      ? (store.plantas.find((p) => p.id === task.plant_id)?.name ?? 'Sem planta')
      : (project?.name ?? ''),
  );
  const checklist = $derived(store.checklistOfTask(task.id));
  const doneChecklist = $derived(checklist.filter((i) => i.done).length);
  const children = $derived(store.childrenOfTask(task.id));
  const kidsBlocked = $derived(store.completionBlockedId === task.id);

  /** Categorias aplicadas ao card e as disponíveis no projeto. */
  const categories = $derived(store.categoriesOfTask(task.id));
  const projectCategories = $derived(store.categoriesForProject(task.project_id));
  /** Mostra no máximo três chips; o restante vira um contador. */
  const shownCategories = $derived(categories.slice(0, 3));
  const extraCategories = $derived(categories.length - shownCategories.length);

  const recurrenceLabels: Record<string, string> = {
    daily: 'diária',
    weekly: 'semanal',
    monthly: 'mensal',
    yearly: 'anual',
  };
  const recurrenceLabel = $derived(
    task.recurrence_freq ? (recurrenceLabels[task.recurrence_freq] ?? '') : '',
  );

  /**
   * Card de campanha (perfil dnd): mostra só o título. O acervo é uma lista de
   * referência, não uma tarefa com prazo, repetição ou categoria.
   */
  const lean = $derived(store.profile === 'dnd');
  /** Encontro de combate: mostra o resumo dos monstros e o local na lista. */
  const encounter = $derived(store.isEncounter(task));
  /** Local e região do encontro (o local é um card de "Locais" ou "Regiões"). */
  const place = $derived(encounter ? store.encounterPlace(task) : null);
  /** Ficha de NPC do card (vazia enquanto o card não tiver ficha). */
  const npc = $derived(store.npcSheetOf(task.id));
  /** Card da coluna NPCs: tem ficha própria, então a nota não aparece. */
  const npcCard = $derived(store.isNpcCard(task));
  /** Espécie e classe vinculadas à ficha do NPC (catálogos do PHB 2024). */
  const npcSpecies = $derived(
    npc?.species_id ? (store.species.find((item) => item.id === npc.species_id) ?? null) : null,
  );
  const npcClass = $derived(
    npc?.class_id ? (store.classes.find((item) => item.id === npc.class_id) ?? null) : null,
  );

  /**
   * Texto do card no preview do board. As notas do acervo começam pela
   * referência do livro (`Livro: Ghosts of Saltmarsh, p. 13`), que não descreve
   * o card: ela sai do preview (o texto completo fica no `title` do parágrafo).
   */
  function notesPreview(text: string): string {
    return text.replace(/^\s*Livro:[^\n]*\n+/, '').trim();
  }

  /** Se há algum balão (data, repetição, checklist, filhos) a exibir. */
  const hasMeta = $derived(
    !lean &&
      ((mode !== 'calendar' && !!task.due_date) ||
        !!task.recurrence_freq ||
        (!isPlantas && checklist.length > 0) ||
        (!isPlantas && children.length > 0)),
  );

  function onDragStart(event: DragEvent) {
    if (!draggable) {
      event.preventDefault();
      return;
    }
    if (event.dataTransfer) {
      event.dataTransfer.setData('text/plain', task.id);
      event.dataTransfer.effectAllowed = 'move';
    }
  }

  function onDragOver(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    // Metade superior = insere antes; inferior = insere depois.
    dropPlace = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
    dragOver = true;
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    dragOver = false;
    const draggedId = event.dataTransfer?.getData('text/plain');
    if (!draggedId || draggedId === task.id) return;

    if (mode === 'calendar') {
      if (!task.due_date) return;
      store.moveTaskToDay(draggedId, task.due_date, task.id, dropPlace);
    } else if (doneTarget) {
      store.moveTaskToDone(draggedId, task.id, dropPlace);
    } else {
      store.moveTaskRelative(draggedId, task.section_id, task.id, dropPlace);
    }
  }

  /** Abre o balão do checklist já posicionado (coordenadas de tela). */
  function openChecklistAt(x: number, y: number) {
    const width = 240;
    const height = 280;
    popLeft = Math.max(8, Math.min(x, window.innerWidth - width - 8));
    popTop = Math.max(8, Math.min(y, window.innerHeight - height - 8));
    showChecklist = true;
    store.checklistTaskId = task.id;
  }

  /** Posiciona o balão do checklist logo abaixo do elemento âncora. */
  function placeChecklist(anchor: HTMLElement) {
    const rect = anchor.getBoundingClientRect();
    openChecklistAt(rect.left, rect.bottom + 6);
  }

  /** Abre/echa o balão do checklist sem abrir a edição. */
  function toggleChecklist(event: MouseEvent) {
    event.stopPropagation();
    if (showChecklist) {
      showChecklist = false;
      return;
    }
    placeChecklist(event.currentTarget as HTMLElement);
  }

  function closeChecklist() {
    showChecklist = false;
    if (store.checklistTaskId === task.id) store.checklistTaskId = null;
  }

  // --- Menu de contexto (botão direito) --------------------------------------

  /** Dimensões aproximadas do menu, para mantê-lo dentro da viewport. */
  const MENU_WIDTH = 168;
  /** Card de campanha não tem categorias nem checklist: o menu fica com duas ações. */
  const MENU_HEIGHT = $derived(lean ? 96 : 168);

  function openMenu(event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    closeChecklist();
    closeChildren();
    closeCategories();
    store.selectTask(task.id);
    menuLeft = Math.max(8, Math.min(event.clientX, window.innerWidth - MENU_WIDTH - 8));
    menuTop = Math.max(8, Math.min(event.clientY, window.innerHeight - MENU_HEIGHT - 8));
    menuOpen = true;
  }

  function closeMenu() {
    menuOpen = false;
  }

  function menuEdit() {
    closeMenu();
    if (global) void store.openTaskInProject(task.project_id, task.id);
    else store.openTask(task.id);
  }

  function menuDelete() {
    closeMenu();
    void store.deleteTask(task.id);
  }

  /** Abre o checklist (criando um novo item se estiver vazio) na posição do menu. */
  function menuChecklist() {
    const x = menuLeft;
    const y = menuTop;
    closeMenu();
    openChecklistAt(x, y);
  }

  // --- Categorias do card -----------------------------------------------------

  function openCategoriesAt(x: number, y: number) {
    const width = 230;
    const height = 300;
    catsLeft = Math.max(8, Math.min(x, window.innerWidth - width - 8));
    catsTop = Math.max(8, Math.min(y, window.innerHeight - height - 8));
    showCategories = true;
  }

  function menuCategories() {
    const x = menuLeft;
    const y = menuTop;
    closeMenu();
    openCategoriesAt(x, y);
  }

  function closeCategories() {
    showCategories = false;
  }

  async function addCategory(event: SubmitEvent) {
    event.preventDefault();
    const value = newCategory.trim();
    if (!value) return;
    const category = await store.createCategory(task.project_id, value);
    if (!category) return;
    newCategory = '';
    if (!store.hasCategory(task.id, category.id)) {
      await store.toggleTaskCategory(task.id, category.id);
    }
  }

  // Fecha o balão de categorias ao apertar Esc, rolar a página ou redimensionar.
  $effect(() => {
    if (!showCategories) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeCategories();
    };
    const close = () => closeCategories();
    window.addEventListener('keydown', onEscape);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('keydown', onEscape);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  });

  // Fecha o menu ao apertar Esc, rolar a página ou redimensionar a janela.
  $effect(() => {
    if (!menuOpen) return;
    const close = () => (menuOpen = false);
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', onEscape);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('keydown', onEscape);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  });

  /** Itens de marcar/desmarcar do balão, na ordem exibida. */
  function checkRows(): HTMLButtonElement[] {
    return popEl ? Array.from(popEl.querySelectorAll<HTMLButtonElement>('.check-row')) : [];
  }

  /** Foca o item de índice `i` (limitado à lista), mantendo-o visível. */
  function focusRow(i: number): void {
    const rows = checkRows();
    if (rows.length === 0) return;
    const row = rows[Math.max(0, Math.min(i, rows.length - 1))];
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: 'nearest' });
  }

  /** Move o foco entre os itens com `j`/`k`, a partir do item atual. */
  function moveRow(delta: number): void {
    const rows = checkRows();
    if (rows.length === 0) return;
    const current = rows.indexOf(document.activeElement as HTMLButtonElement);
    if (current === -1) {
      focusRow(delta > 0 ? 0 : rows.length - 1);
      return;
    }
    focusRow(current + delta);
  }

  /** Foca o campo de novo item (atalho `a`). */
  function focusAddInput(): void {
    addInputEl?.focus();
    addInputEl?.select();
  }

  /** Marca/desmarca o item focado (atalho `x`). */
  function toggleActiveRow(): void {
    const idx = checkRows().indexOf(document.activeElement as HTMLButtonElement);
    const item = idx >= 0 ? checklist[idx] : undefined;
    if (item) void store.updateChecklistItem(item.id, { done: !item.done });
  }

  async function addChecklistItem(event: SubmitEvent) {
    event.preventDefault();
    const value = newItem.trim();
    if (!value) return;
    await store.addChecklistItem(task.id, value);
    newItem = '';
  }

  // Atalhos do balão de checklist, que tem o foco enquanto está aberto.
  $effect(() => {
    if (!showChecklist) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const el = event.target instanceof HTMLElement ? event.target : null;
      const typing =
        !!el && (el.isContentEditable || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA');

      if (event.key === 'Escape') {
        // No campo de novo item, Esc volta para a lista em vez de fechar.
        if (typing && el === addInputEl) {
          event.preventDefault();
          el.blur();
          focusRow(0);
        } else if (!typing) {
          event.preventDefault();
          closeChecklist();
        }
        return;
      }
      if (typing) return; // digitando: deixa o campo tratar as teclas

      switch (event.key) {
        case 'j':
        case 'ArrowDown':
          event.preventDefault();
          moveRow(1);
          break;
        case 'k':
        case 'ArrowUp':
          event.preventDefault();
          moveRow(-1);
          break;
        case 'a':
          event.preventDefault();
          focusAddInput();
          break;
        case 'x':
          event.preventDefault();
          toggleActiveRow();
          break;
        case 't':
          event.preventDefault();
          closeChecklist();
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Ao abrir, foca o primeiro item para permitir navegar com j/k de imediato
  // (ou o campo de texto, se ainda não há itens).
  $effect(() => {
    if (!showChecklist) return;
    void tick().then(() => (checkRows().length > 0 ? focusRow(0) : focusAddInput()));
  });

  // Ao desmontar o card, libera o keymap global se este balão estava aberto.
  $effect(() => () => {
    if (store.checklistTaskId === task.id) store.checklistTaskId = null;
  });

  $effect(() => {
    if (store.editingTaskId === task.id) closeChecklist();
  });

  // Atalho `t`: abre o checklist do card selecionado.
  $effect(() => {
    if (store.pendingChecklist && store.selectedTaskId === task.id) {
      store.pendingChecklist = false;
      if (badgeEl) placeChecklist(badgeEl);
    }
  });

  // Mantém o card selecionado visível ao navegar por teclado.
  let wasSelected = false;
  $effect(() => {
    const selected = store.selectedTaskId === task.id;
    if (selected && !wasSelected) {
      cardEl?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    wasSelected = selected;
  });

  function formatDue(date: string | null): string {
    if (!date) return '';
    const [year, month, day] = date.split('-');
    return `${day}/${month}/${year}`;
  }

  function placeChildren(anchor: HTMLElement) {
    const rect = anchor.getBoundingClientRect();
    const width = 260;
    const height = 280;
    kidsLeft = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    kidsTop = Math.max(8, Math.min(rect.bottom + 6, window.innerHeight - height - 8));
    showChildren = true;
  }

  function toggleChildren(event: MouseEvent) {
    event.stopPropagation();
    if (showChildren) {
      showChildren = false;
      return;
    }
    placeChildren(event.currentTarget as HTMLElement);
  }

  function closeChildren() {
    showChildren = false;
  }

  $effect(() => {
    if (!showChildren) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') showChildren = false;
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  $effect(() => {
    if (store.editingTaskId === task.id) showChildren = false;
  });
</script>

<!-- O card é um contêiner com elementos interativos aninhados; a seleção por clique
     é um extra e toda a operação por teclado é tratada globalmente em Shortcuts. -->
{#snippet metaBadges()}
  <div class="meta" class:side={store.badgePlacement === 'side'}>
    {#if mode !== 'calendar' && task.due_date}
      <span class="badge due"><BadgeIcon type="due" />{formatDue(task.due_date)}</span>
    {/if}
    {#if task.recurrence_freq}
      <span class="badge repeat"><BadgeIcon type="repeat" />{recurrenceLabel}</span>
    {/if}
    {#if !isPlantas && checklist.length > 0}
      <button
        class="badge sub"
        bind:this={badgeEl}
        title="Ver checklist"
        onclick={toggleChecklist}
        ondblclick={(event) => event.stopPropagation()}
      >
        <BadgeIcon type="sub" />{doneChecklist}/{checklist.length}
      </button>
    {/if}
    {#if !isPlantas && children.length > 0}
      <button
        class="badge kids"
        class:blocked={kidsBlocked}
        title="Ver cards filhos"
        onclick={toggleChildren}
        ondblclick={(event) => event.stopPropagation()}
      >
        <BadgeIcon type="kids" />{children.length}
      </button>
    {/if}
  </div>
{/snippet}
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<article
  class="card"
  class:compact={mode === 'calendar'}
  class:completed={task.completed}
  class:lean
  class:npc-dead={npc?.status === 'dead'}
  class:dragover={dragOver}
  class:drop-before={dragOver && dropPlace === 'before'}
  class:drop-after={dragOver && dropPlace === 'after'}
  class:selected={store.selectedTaskId === task.id ||
    (store.showMesa && store.mesaActiveId === task.id)}
  class:project-colored={global}
  style="--card-color: {projectColor}"
  data-task-id={task.id}
  data-mesa-item={store.showMesa ? task.id : undefined}
  bind:this={cardEl}
  draggable={draggable}
  ondragstart={onDragStart}
  ondragover={onDragOver}
  ondragleave={() => (dragOver = false)}
  ondrop={onDrop}
  onclick={() => store.selectTask(task.id)}
  ondblclick={() =>
    global ? store.openTaskInProject(task.project_id, task.id, sheetInline) : store.openTask(task.id, sheetInline)}
  oncontextmenu={openMenu}
>
  <div class="top">
    {#if !lean}
      <button
        class="check"
        class:done={task.completed}
        title={task.completed ? 'Reabrir' : 'Concluir'}
        onclick={() => store.toggleComplete(task)}
      >
        {task.completed ? '✓' : ''}
      </button>
    {/if}
    <span class="title">{task.title}</span>
    {#if !lean && categories.length > 0}
      <div
        class="cats"
        title={categories.map((category) => category.name).join(', ')}
      >
        {#each shownCategories as category (category.id)}
          <span class="cat" style="--c: {category.color}">{category.name}</span>
        {/each}
        {#if extraCategories > 0}
          <span class="cat more">+{extraCategories}</span>
        {/if}
      </div>
    {/if}
    {#if hasMeta && store.badgePlacement === 'side'}
      {@render metaBadges()}
    {/if}
  </div>

  {#if encounter && (task.encounter_summary || place)}
    <div class="encounter">
      {#if task.encounter_summary}
        <p class="monsters" title={task.encounter_summary}>{task.encounter_summary}</p>
      {/if}
      {#if place}
        {@const region = place.region}
        <div class="places">
          <button
            type="button"
            class="place"
            title="Abrir o local {place.place.title}"
            onclick={(event) => {
              event.stopPropagation();
              void store.openTask(place.place.id);
            }}
          >
            {place.place.title}
          </button>
          {#if region}
            <button
              type="button"
              class="place region"
              title="Abrir a região {region.title}"
              onclick={(event) => {
                event.stopPropagation();
                void store.openTask(region.id);
              }}
            >
              {region.title}
            </button>
          {/if}
        </div>
      {/if}
    </div>
  {/if}

  {#if npc}
    <div class="npc">
      {#if npc.portrait_url}
        <Portrait url={npc.portrait_url} name={task.title} color={npc.color} size={20} />
      {/if}
      <span
        class="npc-attitude {npc.attitude}"
        title="Atitude: {attitudeLabel(npc.attitude)}"
      ></span>
      {#if npcIdentityLine(npc)}
        <span class="npc-role" title={npcIdentityLine(npc)}>{npcIdentityLine(npc)}</span>
      {/if}
      {#if npc.status !== 'alive'}
        <span class="npc-status" title="Situação: {statusLabel(npc.status)}"
          >{statusLabel(npc.status)}</span
        >
      {/if}
    </div>
    {#if npcSpecies || npcClass || npc.faction_id}
      <div class="npc-origin">
        {#if npc.faction_id}
          <button
            type="button"
            class="npc-link faction"
            title="Abrir a facção {npc.faction_title ?? ''}"
            onclick={(event) => {
              event.stopPropagation();
              void store.openTask(npc.faction_id!);
            }}
          >
            {npc.faction_title ?? 'Facção'}
          </button>
        {/if}
        {#if npcSpecies}
          <button
            type="button"
            class="npc-link"
            title="Abrir a espécie {npcSpecies.name}"
            onclick={(event) => {
              event.stopPropagation();
              void store.openSpecies(npcSpecies.id);
            }}
          >
            {npcSpecies.name}
          </button>
        {/if}
        {#if npcClass}
          <button
            type="button"
            class="npc-link"
            title="Abrir a classe {npcClass.name}"
            onclick={(event) => {
              event.stopPropagation();
              void store.openClass(npcClass.id);
            }}
          >
            {npcClass.name}{#if npc.class_level} {npc.class_level}{/if}
          </button>
        {/if}
      </div>
    {/if}
    {#if npc.summary.trim()}
      <p class="npc-summary" title={npc.summary}>{npc.summary}</p>
    {/if}
    {#if npc.place_id || npc.monster_id}
      <div class="npc-meta">
        {#if npc.place_id}
          <button
            type="button"
            class="npc-place"
            title="Abrir o local {npc.place_title ?? ''}"
            onclick={(event) => {
              event.stopPropagation();
              void store.openTask(npc.place_id!);
            }}
          >
            <Icon name="map" size="0.95em" />{npc.place_title ?? 'Local'}
          </button>
        {/if}
        {#if npc.monster_id}
          <button
            type="button"
            class="npc-link"
            title="Abrir o stat block {npc.monster_name ?? ''}"
            onclick={(event) => {
              event.stopPropagation();
              void store.openMonster(npc.monster_id!);
            }}
          >
            {npc.monster_name ?? 'Combatente'}{#if npc.monster_cr}
              · CR {npc.monster_cr}{/if}
          </button>
        {/if}
      </div>
    {/if}
  {/if}

  {#if showProject && project && !lean}
    <span class="project" style="--c: {projectColor}">{projectLabel}</span>
  {/if}

  {#if showNotes && task.notes.trim()}
    <p class="notes" title={task.notes}>{task.notes}</p>
  {:else if lean && !npcCard && !encounter && task.notes.trim()}
    <!-- Acervo da campanha: a nota é a descrição do card (facção, local…). -->
    <p class="notes" title={task.notes}>{notesPreview(task.notes)}</p>
  {/if}

  {#if hasMeta && store.badgePlacement === 'below'}
    {@render metaBadges()}
  {/if}
</article>

{#if menuOpen}
  <button
    class="menu-backdrop"
    aria-label="Fechar menu"
    onclick={closeMenu}
    oncontextmenu={(event) => {
      event.preventDefault();
      closeMenu();
    }}
  ></button>
  <div
    class="context-menu"
    style="left: {menuLeft}px; top: {menuTop}px"
    role="menu"
    aria-label="Ações do card"
  >
    <button role="menuitem" onclick={menuEdit}>
      <Icon name="pencil" size="1em" /> Editar
    </button>
    {#if !lean}
      <button role="menuitem" onclick={menuCategories}>
        <Icon name="tag" size="1em" /> Categorias
      </button>
      <button role="menuitem" onclick={menuChecklist}>
        <Icon name="checklist" size="1em" /> Checklist
      </button>
    {/if}
    <button role="menuitem" class="danger" onclick={menuDelete}>
      <Icon name="trash" size="1em" /> Excluir
    </button>
  </div>
{/if}

{#if showCategories}
  <button
    class="pop-backdrop"
    aria-label="Fechar categorias"
    onclick={closeCategories}
  ></button>
  <div
    class="cat-pop"
    style="left: {catsLeft}px; top: {catsTop}px"
    role="dialog"
    aria-label="Categorias do card"
  >
    <span class="pop-head">Categorias</span>
    <ul>
      {#each projectCategories as category (category.id)}
        <li>
          <button
            class="cat-row"
            class:active={store.hasCategory(task.id, category.id)}
            title="Aplicar/remover categoria"
            onclick={() => store.toggleTaskCategory(task.id, category.id)}
          >
            <span class="cat-dot" style="--c: {category.color}"></span>
            <span class="cat-label">{category.name}</span>
            {#if store.hasCategory(task.id, category.id)}
              <span class="cat-check">✓</span>
            {/if}
          </button>
        </li>
      {:else}
        <li class="cat-empty">Nenhuma categoria neste projeto</li>
      {/each}
    </ul>
    <form class="pop-add" onsubmit={addCategory}>
      <input bind:value={newCategory} placeholder="Nova categoria" />
      <button type="submit" class="primary" title="Criar categoria" aria-label="Criar categoria">
        +
      </button>
    </form>
  </div>
{/if}

{#if showChecklist}
  <button class="pop-backdrop" aria-label="Fechar checklist" onclick={closeChecklist}></button>
  <div
    class="checklist-pop"
    style="left: {popLeft}px; top: {popTop}px"
    role="dialog"
    aria-label="Checklist"
    bind:this={popEl}
  >
    <span class="pop-head">Checklist</span>
    <ul>
      {#each checklist as item (item.id)}
        <li>
          <button
            class="check-row"
            class:done={item.done}
            title={item.done ? 'Desmarcar' : 'Marcar como concluído'}
            onclick={() => store.updateChecklistItem(item.id, { done: !item.done })}
          >
            <span class="check" class:done={item.done}>{item.done ? '✓' : ''}</span>
            <span class="check-label">{item.content}</span>
          </button>
        </li>
      {/each}
    </ul>
    <form class="pop-add" onsubmit={addChecklistItem}>
      <input bind:value={newItem} bind:this={addInputEl} placeholder="Novo item" />
      <button type="submit" class="primary" title="Adicionar item" aria-label="Adicionar item">
        +
      </button>
    </form>
  </div>
{/if}

{#if showChildren}
  <button class="pop-backdrop" aria-label="Fechar cards filhos" onclick={closeChildren}></button>
  <div
    class="checklist-pop"
    class:blocked={kidsBlocked}
    style="left: {kidsLeft}px; top: {kidsTop}px"
    role="dialog"
    aria-label="Cards filhos"
  >
    <span class="pop-head">Cards filhos</span>
    <ul>
      {#each children as child (child.id)}
        <li>
          <button
            class="check-row"
            class:done={child.completed}
            title="Abrir card"
            onclick={() => store.openTask(child.id)}
          >
            <span class="check" class:done={child.completed}>{child.completed ? '✓' : ''}</span>
            <span class="check-label">{child.title}</span>
          </button>
        </li>
      {/each}
    </ul>
  </div>
{/if}

<style>
  .card {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: var(--board-card-gap, 8px);
    padding: var(--board-card-pad, 10px);
    font-size: var(--board-card-font, 14px);
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel-2);
    cursor: grab;
  }

  .card:active {
    cursor: grabbing;
  }

  /* Card de campanha: só o título, sem checklist, balões nem chips. */
  .card.lean {
    gap: 0;
    padding: 8px 10px;
  }

  /* No calendário o card fica mais enxuto: a data já é a sua posição no grid. */
  .card.compact {
    gap: var(--agenda-card-gap, 2px);
    padding: var(--agenda-card-pad, 3px 6px);
    font-size: var(--agenda-card-font, 12px);
    border-radius: 6px;
  }

  .card.compact .top {
    gap: 6px;
  }

  .card.compact .check {
    width: 14px;
    height: 14px;
    font-size: 10px;
    border-radius: 4px;
  }

  .card.compact .meta {
    gap: 4px;
  }

  .card.compact .badge {
    font-size: 10px;
    padding: 0 5px;
  }

  .card.compact .badge {
    gap: 3px;
  }

  .card.compact .project {
    font-size: 10px;
    padding-left: 5px;
  }

  .card.dragover {
    border-color: var(--accent);
  }

  /* Linha de inserção: mostra se o card solto entra acima ou abaixo. */
  .card.drop-before::after,
  .card.drop-after::after {
    content: '';
    position: absolute;
    left: 4px;
    right: 4px;
    height: 2px;
    border-radius: 2px;
    background: var(--accent);
    pointer-events: none;
  }

  .card.drop-before::after {
    top: -1px;
  }

  .card.drop-after::after {
    bottom: -1px;
  }

  /* Borda vermelha no balão dos filhos quando a conclusão do pai é bloqueada. */
  .badge.blocked {
    box-shadow: 0 0 0 1.5px var(--danger);
  }

  .checklist-pop.blocked {
    border-color: var(--danger);
    box-shadow: 0 0 0 1px var(--danger);
  }

  /* Na Agenda (calendário global) o card recebe a cor do projeto para
     diferenciar visualmente a qual projeto cada tarefa pertence. */
  .card.project-colored {
    background: color-mix(in srgb, var(--card-color) 16%, var(--panel-2));
  }

  /* Seleção (clique ou teclado): o mesmo anel de foco do app, chapado sobre
     a borda. O `box-shadow` por fora era cortado pela rolagem da coluna. */
  .card.selected {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .card.completed .title {
    color: var(--muted);
    text-decoration: line-through;
  }

  /* NPC: atitude e identificação à vista, sem abrir a ficha. */
  .npc {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 4px;
    color: var(--muted);
    font-size: 11px;
  }

  .npc-attitude {
    flex: none;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--muted);
  }

  .npc-attitude.ally {
    background: var(--ok);
  }

  .npc-attitude.friendly {
    background: var(--warn);
  }

  .npc-attitude.hostile {
    background: var(--danger);
  }

  .npc-role {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .npc-status {
    flex: none;
    padding: 0 6px;
    border: 1px solid color-mix(in srgb, var(--danger) 45%, transparent);
    border-radius: 999px;
    color: var(--danger);
    font-size: 10px;
  }

  .npc-origin {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-top: 4px;
  }

  .npc-link {
    --btn-bg: color-mix(in srgb, var(--accent) 12%, transparent);
    --btn-bg-hover: color-mix(in srgb, var(--accent) 20%, transparent);
    --btn-border: transparent;
    --btn-fg: var(--accent);
    padding: 0 7px;
    border-radius: 999px;
    font-size: 10px;
    font-weight: 600;
  }

  .npc-summary {
    margin: 4px 2px 0;
    color: var(--muted);
    font-size: 11px;
    line-height: 1.45;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    white-space: normal;
  }

  /* Local e combatente: o que o mestre precisa ter à mão sem abrir a ficha. */
  .npc-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-top: 4px;
    color: var(--muted);
    font-size: 10px;
  }

  .npc-place {
    --btn-bg: transparent;
    --btn-bg-hover: color-mix(in srgb, var(--muted) 16%, transparent);
    --btn-fg: var(--muted);
    --btn-border: transparent;
    --btn-border-hover: transparent;
    display: inline-flex;
    align-items: center;
    gap: 3px;
    min-width: 0;
    padding: 0 4px 0 0;
    border-radius: 4px;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  /* Chip da facção: mesma pílula da espécie e da classe, em cor de destaque. */
  .npc-link.faction {
    --btn-bg: color-mix(in srgb, var(--warning, var(--accent)) 14%, transparent);
    --btn-bg-hover: color-mix(in srgb, var(--warning, var(--accent)) 24%, transparent);
    --btn-fg: var(--warning, var(--accent));
  }

  /* NPC morto: mesmo traço do card concluído, sem mexer no `completed`. */
  .card.npc-dead .title {
    color: var(--muted);
    text-decoration: line-through;
  }

  .notes {
    margin: 6px 2px 2px;
    color: var(--muted);
    font-size: 11px;
    line-height: 1.45;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    white-space: normal;
  }

  .top {
    display: flex;
    align-items: flex-start;
    gap: 8px;
  }

  /* Encontro: resumo dos monstros e o local à vista, sem abrir o card. */
  .encounter {
    display: flex;
    flex-direction: column;
    gap: 3px;
    margin-top: 4px;
    color: var(--muted);
    font-size: 11px;
  }

  /* Resumo dos monstros ("3x Goblin, 1x Ogre"): no máximo duas linhas. */
  .encounter .monsters {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    margin: 0;
    color: var(--text);
    overflow: hidden;
  }

  .encounter .places {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .encounter .place {
    max-width: 100%;
    padding: 0 7px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: transparent;
    color: var(--muted);
    font-size: 10px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .encounter .place:hover {
    border-color: var(--accent);
    color: var(--accent);
  }

  /* A região fica depois do local, com peso menor: é o contexto dele. */
  .encounter .place.region {
    border-style: dashed;
    font-style: italic;
  }

  .title {
    flex: 1;
    word-break: break-word;
  }

  /* Categorias ao lado direito do título, em tamanho menor. O visual de cada
     chip (estilo/raio) é global e configurável em `app.css`/Configurações. */
  .cats {
    display: flex;
    flex: 0 1 auto;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 3px;
    max-width: 52%;
  }

  .card.compact .cats {
    gap: 2px;
    max-width: 46%;
  }

  .card.compact .cat {
    max-width: 64px;
    padding: 0 4px;
    font-size: 8.5px;
  }

  /* Balão de categorias aberto pelo menu de contexto. */
  .cat-pop {
    position: fixed;
    z-index: 1001;
    width: 230px;
    max-height: 300px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--panel);
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.5);
    overflow: hidden;
  }

  .cat-pop ul {
    list-style: none;
    margin: 0;
    padding: 0;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .cat-row {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 5px 6px;
    background: transparent;
    border-color: transparent;
    border-radius: 6px;
    text-align: left;
  }

  .cat-row:hover,
  .cat-row:focus {
    background: var(--panel-2);
    border-color: var(--border);
  }

  .cat-row.active {
    background: var(--accent-soft);
  }

  .cat-dot {
    flex: 0 0 auto;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: var(--c);
  }

  .cat-label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .cat-check {
    color: var(--accent);
  }

  .cat-empty {
    padding: 4px 6px;
    color: var(--muted);
    font-size: 12px;
  }

  .project {
    align-self: flex-start;
    max-width: 100%;
    padding-left: 6px;
    border-left: 3px solid var(--c, var(--border));
    color: var(--muted);
    font-size: 11px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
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
    /* Fundo opaco e borda clara, independentes da cor do projeto: o checkbox
       fica sempre visível (não some sobre o fundo colorido do card). */
    background: var(--panel);
    border: 1px solid var(--muted);
    color: var(--muted);
    font-size: 12px;
    line-height: 1;
  }

  .check.done {
    background: var(--ok);
    border-color: var(--ok);
    color: #05130b;
  }

  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  /* Balões ao lado do título: mesma linha, encostados à direita. Limitamos a
     largura para o título não sumir e permitimos quebra em cards estreitos. */
  .meta.side {
    flex: 0 1 auto;
    justify-content: flex-end;
    max-width: 60%;
  }

  /* Menu de contexto (botão direito no card). */
  .menu-backdrop {
    position: fixed;
    inset: 0;
    z-index: 1090;
    padding: 0;
    border: none;
    border-radius: 0;
    background: transparent;
    cursor: default;
  }

  .menu-backdrop:hover {
    border: none;
  }

  .context-menu {
    position: fixed;
    z-index: 1100;
    min-width: 168px;
    display: flex;
    flex-direction: column;
    padding: 4px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--panel);
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.5);
  }

  .context-menu button {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 7px 9px;
    background: transparent;
    border: none;
    border-radius: 7px;
    text-align: left;
  }

  .context-menu button:hover,
  .context-menu button:focus {
    background: var(--panel-2);
    border: none;
  }

  .context-menu button.danger {
    color: var(--danger);
  }

  .pop-backdrop {
    position: fixed;
    inset: 0;
    z-index: 1000;
    padding: 0;
    border: none;
    border-radius: 0;
    background: transparent;
    cursor: default;
  }

  .pop-backdrop:hover {
    border: none;
  }

  .checklist-pop {
    position: fixed;
    z-index: 1001;
    width: 240px;
    max-height: 280px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--panel);
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.5);
    overflow: hidden;
  }

  .pop-head {
    font-size: 12px;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .checklist-pop ul {
    list-style: none;
    margin: 0;
    padding: 0;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .check-row {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 4px 6px;
    background: transparent;
    border-color: transparent;
    border-radius: 6px;
    text-align: left;
  }

  /* Hover e foco trocam o fundo; o anel de foco é o padrão do app
     (`button:focus-visible` em app.css), inclusive na navegação j/k. */
  .check-row:hover,
  .check-row:focus {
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

  .pop-add {
    display: flex;
    gap: 6px;
  }

  .pop-add input {
    flex: 1;
    min-width: 0;
    padding: 5px 7px;
  }

  .pop-add button {
    flex: 0 0 auto;
    padding: 5px 10px;
  }

  .checklist-pop .check {
    flex: 0 0 auto;
    width: 18px;
    height: 18px;
    padding: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 5px;
    background: var(--panel);
    border: 1px solid var(--muted);
    color: var(--muted);
    font-size: 12px;
    line-height: 1;
  }

  .checklist-pop .check.done {
    background: var(--ok);
    border-color: var(--ok);
    color: #05130b;
  }
</style>
