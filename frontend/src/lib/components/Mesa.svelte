<script lang="ts">
  import { tick } from 'svelte';
  import { store } from '../store.svelte.js';
  import { autofocus, composerKeys } from '../actions';
  import Icon from './Icon.svelte';
  import Select from './Select.svelte';
  import CharacterModal from './CharacterModal.svelte';
  import { armorClass, classLabel, initiative, passivePerception, signed } from '../dnd';
  import type { Character } from '../types';

  let adding = $state(false);
  let saving = $state(false);
  let name = $state('');
  let className = $state('');

  const campaign = $derived(store.mesaCampaign);
  const campaigns = $derived(store.campaigns);
  const characters = $derived(store.campaignCharacters);

  const campaignOptions = $derived(
    campaigns.map((project) => ({ value: project.id, label: project.name })),
  );

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const value = name.trim();
    if (!value || saving) return;
    saving = true;
    const created = await store.createCharacter(value, className);
    saving = false;
    name = '';
    className = '';
    adding = false;
    if (created) void store.openCharacter(created.id);
  }

  function cancel() {
    adding = false;
    name = '';
    className = '';
  }

  async function openComposer() {
    adding = true;
    await tick();
  }

  /** Iniciais do nome, usadas como retrato enquanto não há imagem. */
  function initials(character: Character): string {
    return character.name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('');
  }
</script>

<div class="mesa">
  <header>
    <h1>Mesa</h1>
    {#if campaigns.length > 1}
      <Select
        value={campaign?.id ?? null}
        options={campaignOptions}
        ariaLabel="Campanha"
        onchange={(id) => id && store.selectCampaign(id)}
      />
    {:else if campaign}
      <span class="campaign">{campaign.name}</span>
    {/if}
    <div class="spacer"></div>
    <button class="primary" onclick={openComposer} disabled={!campaign}>
      <Icon name="plus" size="1em" />
      <span>Nova ficha</span>
    </button>
  </header>

  {#if !campaign}
    <div class="empty">
      <p>Nenhuma campanha neste perfil.</p>
      <p class="hint">Crie uma campanha na barra lateral: no perfil Mesa todo projeto novo é uma campanha.</p>
    </div>
  {:else}
    {#if adding}
      <form class="composer" onsubmit={submit}>
        <input
          bind:value={name}
          placeholder="Nome do personagem"
          use:autofocus
          use:composerKeys={cancel}
        />
        <input
          bind:value={className}
          placeholder="Classe (opcional)"
          use:composerKeys={cancel}
        />
        <button type="submit" class="primary" disabled={!name.trim() || saving}>Criar</button>
        <button type="button" class="ghost" onclick={cancel}>Cancelar</button>
      </form>
    {/if}

    {#if characters.length === 0}
      <div class="empty">
        <p>Nenhuma ficha em {campaign.name}.</p>
        <p class="hint">Cada ficha guarda a página 1 da ficha de DnD 2024.</p>
      </div>
    {:else}
      <div class="grid">
        {#each characters as character (character.id)}
          <button
            class="sheet"
            class:archived={character.archived}
            onclick={() => void store.openCharacter(character.id)}
          >
            <span class="top">
              <span class="portrait">
                {#if character.portrait_url}
                  <img src={character.portrait_url} alt="" />
                {:else}
                  {initials(character)}
                {/if}
              </span>
              <span class="identity">
                <span class="name">
                  {character.name}
                  {#if character.heroic_inspiration}
                    <span class="inspiration" title="Inspiração heroica">★</span>
                  {/if}
                </span>
                <span class="meta">{classLabel(character)}</span>
                {#if character.species || character.subclass}
                  <span class="meta">
                    {[character.species, character.subclass].filter(Boolean).join(' · ')}
                  </span>
                {/if}
              </span>
            </span>

            <span class="stats">
              <span class="stat">
                <b>{armorClass(character)}</b>
                <small>CA</small>
              </span>
              <span class="stat">
                <b>{character.hp_current}/{character.hp_max}</b>
                <small>PV</small>
              </span>
              <span class="stat">
                <b>{signed(initiative(character))}</b>
                <small>iniciativa</small>
              </span>
              <span class="stat">
                <b>{passivePerception(character)}</b>
                <small>perc. passiva</small>
              </span>
            </span>
          </button>
        {/each}
      </div>
    {/if}
  {/if}
</div>

<CharacterModal />

<style>
  .mesa {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  header {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  header h1 {
    margin: 0;
    font-size: 18px;
  }

  .campaign {
    color: var(--muted);
    font-size: 13px;
  }

  header :global(.select) {
    width: 200px;
  }

  .spacer {
    flex: 1;
  }

  .composer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 10px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--panel-2);
  }

  .composer input:first-child {
    flex: 2 1 200px;
  }

  .composer input:nth-child(2) {
    flex: 1 1 140px;
  }

  .empty {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 24px;
    border: 1px dashed var(--border);
    border-radius: 12px;
    color: var(--muted);
    text-align: center;
  }

  .empty p {
    margin: 0;
  }

  .hint {
    font-size: 12px;
    opacity: 0.75;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
    gap: 10px;
  }

  .sheet {
    --btn-bg: var(--panel);
    --btn-bg-hover: var(--panel-2);
    --btn-border: var(--border);
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px;
    white-space: normal;
    font-weight: 400;
    text-align: left;
  }

  .sheet.archived {
    opacity: 0.55;
  }

  .top {
    display: flex;
    align-items: flex-start;
    gap: 10px;
  }

  .portrait {
    display: flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    width: 42px;
    height: 42px;
    border-radius: 50%;
    background: var(--panel-2);
    border: 1px solid var(--border);
    color: var(--muted);
    font-size: 14px;
    font-weight: 600;
    overflow: hidden;
  }

  .portrait img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .identity {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .name {
    display: flex;
    align-items: center;
    gap: 4px;
    color: var(--text);
    font-size: 14px;
    font-weight: 600;
    line-height: 1.25;
  }

  .inspiration {
    color: var(--accent);
    font-size: 12px;
  }

  .meta {
    color: var(--muted);
    font-size: 12px;
  }

  .stats {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
    padding-top: 8px;
    border-top: 1px solid var(--border);
  }

  .stat {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1px;
  }

  .stat b {
    color: var(--text);
    font-size: 13px;
    font-weight: 600;
  }

  .stat small {
    color: var(--muted);
    font-size: 10px;
    line-height: 1.1;
    text-align: center;
  }
</style>
