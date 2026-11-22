<script lang="ts">
  import { store } from '../store.svelte.js';
  import { autofocus, autoGrow, composerKeys } from '../actions';
  import { rankFuzzy } from '../fuzzy.js';
  import { className } from '../classes.js';
  import { speciesName } from '../species.js';
  import { backgroundName } from '../backgrounds.js';
  import { featName } from '../feats.js';
  import TaskCard from './TaskCard.svelte';
  import ClassCard from './ClassCard.svelte';
  import SpeciesCard from './SpeciesCard.svelte';
  import BackgroundCard from './BackgroundCard.svelte';
  import FeatCard from './FeatCard.svelte';
  import type { Section } from '../types';

  let { section = null, done = false }: { section?: Section | null; done?: boolean } = $props();

  let adding = $state(false);
  let title = $state('');
  let dragOver = $state(false);

  const sectionId = $derived(section?.id ?? null);
  const tasks = $derived(done ? store.tasksInDone() : store.tasksInSection(sectionId));
  const label = $derived(done ? 'Done' : (section?.name ?? 'Inbox'));

  /** Campanha da coluna, para saber se ela mostra o catálogo do livro. */
  const project = $derived(
    section ? store.projects.find((item) => item.id === section.project_id) : null,
  );

  /**
   * A coluna mostra o catálogo do livro quando a campanha pede
   * (`show_catalogs`) — a do PHB 2024 pede, a do Ghost of Saltmarsh não, que
   * já tem os antecedentes do próprio livro. Cards criados à mão continuam
   * aparecendo abaixo do catálogo.
   */
  const catalogs = $derived(store.profile === 'dnd' && (project?.show_catalogs ?? true));

  const isClassSection = $derived(
    !!section && catalogs && section.name.trim().toLowerCase() === 'classes',
  );
  /** A coluna Species segue o mesmo desenho, com o catálogo de espécies. */
  const isSpeciesSection = $derived(
    !!section && catalogs && section.name.trim().toLowerCase() === 'species',
  );
  /** Background e Feats também: são dados do livro, não do acervo. */
  const isBackgroundSection = $derived(
    !!section && catalogs && section.name.trim().toLowerCase() === 'background',
  );
  const isFeatSection = $derived(
    !!section && catalogs && section.name.trim().toLowerCase() === 'feats',
  );
  /**
   * Catálogo do livro depois da busca do board. As colunas de catálogo não são
   * tarefas, então o servidor não as filtra: sem isto a busca não mexia nelas.
   * O termo vem de `boardSearch`, que já tirou o `/coluna` digitado na busca, e
   * o nome comparado é o que aparece no card (traduzido), não o do livro.
   */
  function filteredCatalog<T>(
    items: T[],
    name: (item: T) => string,
    alt?: (item: T) => string,
  ): T[] {
    const query = store.boardSearch.term;
    if (!query) return items;
    return rankFuzzy(query, items, name, 0, alt).map((match) => match.item);
  }

  // O segundo nome (o do livro, em inglês) também casa a busca: quem procura
  // "Wizard" acha "Mago" e vice-versa.
  const classesShown = $derived(filteredCatalog(store.classes, className, (item) => item.name));
  const speciesShown = $derived(filteredCatalog(store.species, speciesName, (item) => item.name));
  const backgroundsShown = $derived(
    filteredCatalog(store.backgrounds, backgroundName, (item) => item.name),
  );
  const featsShown = $derived(filteredCatalog(store.feats, featName, (item) => item.name));

  const catalogCount = $derived(
    isClassSection
      ? classesShown.length
      : isSpeciesSection
        ? speciesShown.length
        : isBackgroundSection
          ? backgroundsShown.length
          : isFeatSection
            ? featsShown.length
            : 0,
  );

  function onDragOver(event: DragEvent) {
    event.preventDefault();
    dragOver = true;
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    dragOver = false;
    const taskId = event.dataTransfer?.getData('text/plain');
    if (taskId) {
      // Soltar no fundo da coluna Done conclui o card; nas demais, vai para o fim.
      if (done) store.moveTaskToDone(taskId, null);
      else store.moveTaskBefore(taskId, sectionId, null);
    }
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const value = title.trim();
    if (!value) return;
    await store.createTask({ title: value, section_id: sectionId });
    title = '';
    // Mantém aberto para adicionar várias em sequência.
  }

  function rename(event: Event) {
    if (!section) return;
    const value = (event.currentTarget as HTMLInputElement).value.trim();
    if (value && value !== section.name) {
      store.renameSection(section.id, value);
    }
  }

  function remove() {
    if (section && confirm(`Remover a seção "${section.name}"? As tarefas vão para o Inbox.`)) {
      store.deleteSection(section.id);
    }
  }

  function cancel() {
    adding = false;
    title = '';
  }

  // Atalho `n`: abre o composer de nova tarefa. Pessoal usa o Inbox; no
  // acervo da campanha (sem Inbox) usa a seção pedida — a primeira.
  $effect(() => {
    if (done || !store.pendingNewTask) return;
    const target = store.pendingNewSectionId;
    const isTarget = sectionId === null ? target === null : sectionId === target;
    if (!isTarget) return;
    store.pendingNewTask = false;
    store.pendingNewSectionId = null;
    adding = true;
  });
</script>

<section
  class="column"
  class:dragover={dragOver}
  aria-label={label}
  ondragover={onDragOver}
  ondragleave={() => (dragOver = false)}
  ondrop={onDrop}
>
  <header class="column-header">
    <span class="count">{tasks.length + catalogCount}</span>
    {#if done}
      <span class="name static">Done</span>
    {:else if section && store.sectionsEditable}
      <input
        class="name"
        value={section.name}
        onchange={rename}
        aria-label="Nome da seção"
      />
      <button class="ghost danger" title="Remover seção" onclick={remove}>×</button>
    {:else if section}
      <span class="name static">{section.name}</span>
    {:else}
      <span class="name static">Inbox</span>
    {/if}
  </header>

  <div class="cards">
    {#if isClassSection}
      {#if store.classes.length === 0}
        <p class="catalog-empty">
          Nenhuma classe importada. Rode <code>scripts/import-classes.py</code> para carregar
          as 12 classes do PHB 2024.
        </p>
      {:else}
        {#each classesShown as item (item.id)}
          <ClassCard {item} />
        {/each}
      {/if}
    {:else if isSpeciesSection}
      {#if store.species.length === 0}
        <p class="catalog-empty">
          Nenhuma espécie importada. Rode <code>scripts/import-species.py</code> para carregar
          as 10 espécies do PHB 2024.
        </p>
      {:else}
        {#each speciesShown as item (item.id)}
          <SpeciesCard {item} />
        {/each}
      {/if}
    {:else if isBackgroundSection}
      {#if store.backgrounds.length === 0}
        <p class="catalog-empty">
          Nenhum antecedente importado. Rode <code>scripts/import-backgrounds.py</code> para
          carregar os 16 antecedentes do PHB 2024.
        </p>
      {:else}
        {#each backgroundsShown as item (item.id)}
          <BackgroundCard {item} />
        {/each}
      {/if}
    {:else if isFeatSection}
      {#if store.feats.length === 0}
        <p class="catalog-empty">
          Nenhum talento importado. Rode <code>scripts/import-feats.py</code> para carregar os
          77 talentos do PHB 2024.
        </p>
      {:else}
        {#each featsShown as item (item.id)}
          <FeatCard {item} />
        {/each}
      {/if}
    {/if}
    {#each tasks as task (task.id)}
      <TaskCard {task} doneTarget={done} />
    {/each}
  </div>

  {#if !done}
    {#if adding}
      <form class="composer" onsubmit={submit}>
        <textarea
          bind:value={title}
          placeholder="Título da tarefa"
          rows="2"
          use:autofocus
          use:autoGrow={title}
          use:composerKeys={cancel}
        ></textarea>
        <div class="row">
          <button type="submit" class="primary">Adicionar</button>
          <button type="button" class="ghost" onclick={cancel}>Fechar</button>
        </div>
        <small class="hint">Enter cria · Esc fecha</small>
      </form>
    {:else}
      <button class="ghost add-card" onclick={() => (adding = true)}>+ Adicionar tarefa</button>
    {/if}
  {/if}
</section>

<style>
  .column {
    flex: 0 0 var(--section-width, 280px);
    display: flex;
    flex-direction: column;
    gap: var(--section-gap, 8px);
    min-height: 0;
    padding: var(--section-pad, 10px);
    border: 1px solid var(--section-outline, var(--border));
    border-radius: 10px;
    background: var(--section-surface, var(--panel));
  }

  .column.dragover {
    border-color: var(--accent);
    background: var(--accent-soft);
  }

  .column-header {
    flex: none;
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .count {
    min-width: 22px;
    height: 22px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 999px;
    background: var(--panel-2);
    color: var(--muted);
    font-size: 12px;
  }

  .name {
    flex: 1;
    background: transparent;
    border-color: transparent;
    font-weight: 600;
    padding: 4px 6px;
  }

  .name:hover {
    border-color: var(--border);
  }

  .name.static {
    color: var(--muted);
  }

  .cards {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
    overflow-y: auto;
  }

  .row {
    display: flex;
    gap: 6px;
    margin-top: 6px;
  }

  .add-card {
    flex: none;
    text-align: left;
  }

  .catalog-empty {
    margin: 0;
    padding: 8px 4px;
    color: var(--muted);
    font-size: 11px;
    line-height: 1.4;
  }

  .catalog-empty code {
    font-size: 10px;
  }

  .composer .hint {
    display: block;
    margin-top: 4px;
    color: var(--muted);
    font-size: 10px;
  }

  .composer {
    flex: none;
  }
</style>
