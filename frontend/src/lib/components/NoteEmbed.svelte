<script lang="ts">
  import { store } from '../store.svelte.js';
  import Icon from './Icon.svelte';
  import { className, spellcastingText } from '../classes';
  import { speciesSize, speedLabel } from '../species';
  import { backgroundFeat } from '../backgrounds';
  import { featCategoryLabel } from '../feats';
  import {
    kindIcon,
    kindLabel,
    linkKind,
    linkLabel,
    linkTargetId,
    type NoteTargetKind,
  } from '../noteTokens';

  let {
    kind,
    id,
    label,
    entryId,
    onremove,
  }: {
    kind: NoteTargetKind;
    id: string;
    label: string;
    entryId: string;
    onremove?: () => void;
  } = $props();

  const link = $derived(
    store
      .linksOfEntry(entryId)
      .find((candidate) => linkKind(candidate) === kind && linkTargetId(candidate) === id) ?? null,
  );
  const visible = $derived(store.isTargetVisible(kind, id, entryId));

  const task = $derived(kind === 'card' ? store.taskById(id) : null);
  const character = $derived(
    kind === 'ficha' ? (store.characters.find((candidate) => candidate.id === id) ?? null) : null,
  );
  const monster = $derived(
    kind === 'monstro' ? (store.bestiary.find((candidate) => candidate.id === id) ?? null) : null,
  );
  const spell = $derived(
    kind === 'magia' ? (store.spells.find((candidate) => candidate.id === id) ?? null) : null,
  );
  const item = $derived(
    kind === 'item' ? (store.items.find((candidate) => candidate.id === id) ?? null) : null,
  );
  const dndClass = $derived(
    kind === 'classe' ? (store.classes.find((candidate) => candidate.id === id) ?? null) : null,
  );
  const dndSpecies = $derived(
    kind === 'especie' ? (store.species.find((candidate) => candidate.id === id) ?? null) : null,
  );
  const background = $derived(
    kind === 'antecedente'
      ? (store.backgrounds.find((candidate) => candidate.id === id) ?? null)
      : null,
  );
  const feat = $derived(
    kind === 'talento' ? (store.feats.find((candidate) => candidate.id === id) ?? null) : null,
  );

  const title = $derived(
    store.noteTargetTitle(kind, id, (link ? linkLabel(link) : '') || label) || kindLabel(kind),
  );

  const project = $derived(
    task ? (store.projects.find((candidate) => candidate.id === task.project_id) ?? null) : null,
  );

  const color = $derived(
    task
      ? (project?.color || 'var(--accent)')
      : character
        ? (character.color || 'var(--accent)')
        : spell
          ? (spell.color || 'var(--accent)')
          : item
            ? (item.color || 'var(--accent)')
            : (dndClass?.color ?? dndSpecies?.color ?? background?.color ?? feat?.color) ||
              'var(--accent)',
  );

  /** Linha de apoio: projeto, seção, classe, nível, ND, tipo do item… */
  const meta = $derived.by(() => {
    if (task) {
      const parts = [project?.name ?? ''];
      if (task.completed) parts.push('concluído');
      else {
        const section = store
          .sectionsOf(task.project_id)
          .find((candidate) => candidate.id === task.section_id);
        if (section) parts.push(section.name);
      }
      return parts.filter(Boolean).join(' · ');
    }
    if (character) {
      return [character.class, character.level ? `nível ${character.level}` : '']
        .filter(Boolean)
        .join(' · ');
    }
    if (monster) return `ND ${monster.cr}`;
    if (spell) return spell.level === 0 ? 'Truque' : `${spell.level}º nível`;
    if (item) return item.rarity || item.item_type;
    if (dndClass) {
      const spell = spellcastingText(dndClass.spellcasting);
      return [`d${dndClass.hit_die}`, spell ? `Conjuração: ${spell}` : '']
        .filter(Boolean)
        .join(' · ');
    }
    if (dndSpecies) {
      return [speciesSize(dndSpecies.size), speedLabel(dndSpecies.speed)]
        .filter(Boolean)
        .join(' · ');
    }
    if (background) return backgroundFeat(background);
    if (feat) return featCategoryLabel(feat.category) || feat.prerequisite;
    return '';
  });

  /** O tipo e a linha de apoio só aparecem ao passar o mouse. */
  const hint = $derived(
    [kindLabel(kind), meta].filter(Boolean).join(' · ') || kindLabel(kind),
  );

  function open() {
    if (kind === 'card') void store.openTask(id);
    else if (kind === 'ficha') void store.openCharacter(id);
    else if (kind === 'monstro') void store.openMonster(id);
    else if (kind === 'magia') void store.openSpell(id);
    else if (kind === 'item') void store.openItem(id);
    else if (kind === 'classe') void store.openClass(id);
    else if (kind === 'especie') void store.openSpecies(id);
    else if (kind === 'antecedente') void store.openBackground(id);
    else void store.openFeat(id);
  }
</script>

{#if !visible}
  <span class="embed missing" title="{kindLabel(kind)} de outro perfil (escondido neste perfil)">
    <span class="icon"><Icon name={kindIcon(kind)} size="0.85em" /></span>
    <span class="title">{kindLabel(kind)} de outro perfil</span>
  </span>
{:else}
  <span class="embed" class:done={task?.completed} style="--embed-color: {color}">
    <button class="open" title="{hint} — clique para abrir" onclick={open}>
      <span class="icon"><Icon name={kindIcon(kind)} size="0.85em" /></span>
      <span class="title">{title}</span>
    </button>
    {#if onremove}
      <button
        class="remove"
        title="Remover da nota"
        aria-label="Remover {title} da nota"
        onclick={(event) => {
          event.stopPropagation();
          onremove();
        }}
      >
        ×
      </button>
    {/if}
  </span>
{/if}

<style>
  /* O embutido é uma palavra no texto da nota: mesmo tamanho e fonte, com um
     sublinhado pontilhado e o ícone do tipo dizendo que dá para abrir. */
  .embed {
    position: relative;
    display: inline-flex;
    align-items: baseline;
    gap: 0.15em;
    max-width: 100%;
    margin: 0;
    vertical-align: baseline;
    font: inherit;
    line-height: inherit;
  }

  .embed.done .title {
    color: var(--muted);
    text-decoration: line-through;
  }

  .embed.missing {
    color: var(--muted);
    font-style: italic;
  }

  .open {
    display: inline-flex;
    align-items: baseline;
    gap: 0.25em;
    max-width: 100%;
    min-width: 0;
    padding: 0 0.1em;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: inherit;
    font: inherit;
    line-height: inherit;
    text-align: left;
    text-decoration: underline dotted;
    text-decoration-color: color-mix(in srgb, var(--embed-color, var(--accent)) 55%, transparent);
    text-underline-offset: 3px;
    cursor: pointer;
  }

  .open:hover {
    background: color-mix(in srgb, var(--embed-color, var(--accent)) 14%, transparent);
    text-decoration-style: solid;
    text-decoration-color: var(--embed-color, var(--accent));
  }

  .icon {
    display: inline-flex;
    align-self: center;
    flex: none;
    color: var(--embed-color, var(--accent));
  }

  .missing .icon {
    color: inherit;
  }

  .title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* O `×` fica fora do fluxo (o embutido precisa terminar junto do texto) e
     aparece só com o mouse ou o teclado sobre ele. */
  .remove {
    position: absolute;
    top: 50%;
    left: 100%;
    transform: translateY(-50%);
    padding: 0 0.25em;
    border: none;
    border-radius: 4px;
    background: var(--panel);
    color: var(--muted);
    font-size: 0.95em;
    line-height: 1;
    opacity: 0;
    cursor: pointer;
  }

  .embed:hover .remove,
  .remove:focus-visible {
    opacity: 1;
  }

  .remove:hover {
    background: color-mix(in srgb, var(--danger) 16%, var(--panel));
    color: var(--danger);
  }
</style>
