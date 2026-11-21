<script lang="ts">
  import { autoGrow } from '../actions';
  import { store } from '../store.svelte.js';
  import { richText } from '../bestiary.js';
  import {
    castingTimeText,
    castingTimeTrigger,
    classesText,
    conditionsText,
    durationText,
    levelText,
    rangeText,
    schoolText,
    spellName,
    subclassesText,
  } from '../spells.js';
  import type { SpellTranslation } from '../types';
  import CombatStrip from './CombatStrip.svelte';

  const spell = $derived(store.spellInView);

  /**
   * O livro imprime a condição de conjuração colada no tempo ("1 reação, que
   * você usa quando…"); a ficha mostra o tempo no campo e a condição à parte,
   * senão o campo vira uma frase inteira.
   */
  const trigger = $derived(spell ? castingTimeTrigger(spell.casting_time) : null);

  /**
   * Palavras-chave da ficha, na ordem em que o DM as procura.
   *
   * Ataque, resistência e dano não entram aqui: eles vivem no resumo de
   * combate, com os dados e o alcance no mesmo lugar.
   */
  const keywords = $derived.by(() => {
    if (!spell) return [];
    const items: { label: string; value: string }[] = [];
    if (spell.concentration) items.push({ label: 'Concentração', value: '' });
    if (spell.ritual) items.push({ label: 'Ritual', value: '' });
    if (spell.conditions.length > 0) {
      items.push({ label: 'Condições', value: conditionsText(spell.conditions) });
    }
    return items;
  });

  /** HTML mínimo do livro (negrito, itálico, listas), já escapado. */
  const html = richText;

  /** Tradução parcial: o que estiver traduzido vence o inglês. */
  const translated = $derived(spell?.translation ?? {});
  const ptName = $derived(translated.name?.trim() ?? '');
  const body = $derived(translated.body?.trim() || (spell?.body ?? ''));
  const higher = $derived(translated.higher_level?.trim() || (spell?.higher_level ?? ''));
  const isTranslated = $derived(!!spell?.translated_at);

  /** Nome da magia como o livro imprime: "V, S, M (…)". */
  const components = $derived(spell?.components ?? '');

  // --- Revisão da tradução --------------------------------------------------

  let reviewing = $state(false);
  let draft = $state<SpellTranslation>({});
  let saving = $state(false);
  let translating = $state(false);

  function startReview() {
    const current = spell;
    if (!current) return;
    draft = {
      name: current.translation?.name ?? '',
      body: current.translation?.body ?? current.body,
      higher_level: current.translation?.higher_level ?? current.higher_level,
    };
    reviewing = true;
  }

  /** Envia só o que foi realmente traduzido (o resto volta a ser inglês). */
  async function saveReview() {
    const current = spell;
    if (!current) return;
    const payload: SpellTranslation = {};
    if (draft.name && draft.name.trim() !== current.name) payload.name = draft.name.trim();
    if (draft.body && draft.body.trim() !== current.body) payload.body = draft.body.trim();
    if (draft.higher_level && draft.higher_level.trim() !== current.higher_level) {
      payload.higher_level = draft.higher_level.trim();
    }
    saving = true;
    await store.saveSpellTranslation(current.id, payload);
    saving = false;
    reviewing = false;
  }

  /** Pede a tradução à IA e joga no rascunho, sem salvar. */
  async function autoTranslate() {
    const current = spell;
    if (!current) return;
    translating = true;
    const result = await store.translateSpell(current.id);
    translating = false;
    if (!result) return;
    if (!reviewing) startReview();
    draft = {
      name: result.name?.trim() || draft.name || '',
      body: result.body?.trim() || draft.body || current.body,
      higher_level: result.higher_level?.trim() || draft.higher_level || current.higher_level,
    };
    reviewing = true;
  }

  /** Esc fecha a ficha; com a revisão aberta, primeiro sai da revisão. */
  $effect(() => {
    if (!spell) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      if (reviewing) {
        reviewing = false;
        return;
      }
      store.closeSpell();
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  });

  /** Notas do mestre: como a magia funciona nesta mesa. */
  let notes = $state('');
  let savingNotes = $state(false);
  let notesSyncedId: string | null = null;

  $effect(() => {
    const current = spell;
    if (!current || current.id === notesSyncedId) return;
    notesSyncedId = current.id;
    notes = current.notes;
  });

  async function saveNotes() {
    const current = spell;
    if (!current) return;
    savingNotes = true;
    await store.saveSpellNotes(current.id, notes);
    savingNotes = false;
  }
</script>

{#if spell}
  <div class="overlay">
    <button class="backdrop" aria-label="Fechar" onclick={() => store.closeSpell()}></button>

    <div
      class="modal"
      class:reviewing
      role="dialog"
      aria-modal="true"
      aria-label="Ficha de {spell.name}"
      style="--m-color: {spell.color || 'var(--accent)'}"
    >
      <header>
        <div class="titles">
          <h2>{ptName || spell.name}</h2>
          {#if ptName}
            <p class="native">{spell.name}</p>
          {/if}
          <p class="sub">
            {levelText(spell.level)}{#if spell.school} · {schoolText(spell.school)}{/if}
            {#if spell.ritual}· ritual{/if}
            {#if isTranslated}<span class="translated">traduzida</span>{/if}
          </p>
        </div>
        <div class="head-actions">
          {#if reviewing}
            <button class="ghost" onclick={() => (reviewing = false)}>Cancelar</button>
            <button
              class="ghost"
              disabled={translating}
              title="Preenche o rascunho com a tradução da IA (substitui o que não foi salvo)"
              onclick={() => void autoTranslate()}
            >
              {translating ? 'Traduzindo…' : 'Traduzir'}
            </button>
            <button class="primary" disabled={saving} onclick={() => void saveReview()}>
              {saving ? 'Salvando…' : 'Salvar revisão'}
            </button>
          {:else}
            <button class="ghost" disabled={translating} onclick={() => void autoTranslate()}>
              {translating ? 'Traduzindo…' : 'Traduzir'}
            </button>
            <button class="ghost" onclick={startReview}>Revisar tradução</button>
          {/if}
          <button class="ghost" title="Fechar" onclick={() => store.closeSpell()}>×</button>
        </div>
      </header>

      <div class="rule"></div>

      {#if spell.combat?.length}
        <section class="combat">
          <CombatStrip
            stats={spell.combat}
            showRange={false}
            label="Combate de {ptName || spell.name}"
          />
        </section>
      {/if}

      <dl class="core">
        <div>
          <dt>Tempo</dt>
          <dd>{castingTimeText(spell.casting_time) || '—'}</dd>
        </div>
        <div>
          <dt>Alcance</dt>
          <dd>{rangeText(spell.range) || '—'}</dd>
        </div>
        <div>
          <dt>Duração</dt>
          <dd>{durationText(spell.duration) || '—'}</dd>
        </div>
        {#if components}
          <div class="wide">
            <dt>Componentes</dt>
            <dd>{components}</dd>
          </div>
        {/if}
      </dl>

      {#if trigger}
        <p class="line"><b>Gatilho</b> {trigger.text}</p>
      {/if}
      {#if keywords.length > 0}
        <p class="line">
          {#each keywords as item, index}{#if index > 0} · {/if}<b>{item.label}</b>{#if item.value}
              {item.value}{/if}{/each}
        </p>
      {/if}

      {#if reviewing}
        <section class="review">
          <h3>Nome</h3>
          <div class="pair">
            <div class="en"><b>{spell.name}</b></div>
            <div class="pt">
              <input aria-label="Nome da magia em português" bind:value={draft.name} />
            </div>
          </div>
        </section>
        <section class="review">
          <h3>Efeito</h3>
          <div class="pair">
            <div class="en">{@html html(spell.body)}</div>
            <div class="pt">
              <textarea rows="8" bind:value={draft.body} use:autoGrow={draft.body}></textarea>
            </div>
          </div>
        </section>
        {#if spell.higher_level}
          <section class="review">
            <h3>Nível superior</h3>
            <div class="pair">
              <div class="en">{@html html(spell.higher_level)}</div>
              <div class="pt">
                <textarea
                  rows="3"
                  bind:value={draft.higher_level}
                  use:autoGrow={draft.higher_level}
                ></textarea>
              </div>
            </div>
          </section>
        {/if}
      {:else}
        <section>
          <p>{@html html(body)}</p>
        </section>
        {#if higher}
          <section class="higher">
            <p>{@html html(higher)}</p>
          </section>
        {/if}
      {/if}

      <section class="notes">
        <h3>Notas do mestre</h3>
        <textarea
          rows="3"
          bind:value={notes}
          use:autoGrow={notes}
          placeholder="Como a magia funciona nesta mesa, ajustes, ganchos…"
          aria-label="Notas do mestre sobre {spell.name}"
        ></textarea>
        {#if notes !== spell.notes}
          <button class="primary" onclick={saveNotes} disabled={savingNotes}>
            {savingNotes ? 'Salvando…' : 'Salvar notas'}
          </button>
        {/if}
      </section>

      <footer>
        <span>{spell.source}{#if spell.source_page} p. {spell.source_page}{/if}</span>
        {#if spell.classes.length > 0}<span>· {classesText(spell.classes)}</span>{/if}
        {#if spell.subclasses.length > 0}
          <span title="Subclasses com a magia na lista">· {subclassesText(spell.subclasses)}</span>
        {/if}
        {#if spell.project_id === null && store.mesaCampaign}
          <span class="spacer"></span>
          <button
            class="ghost"
            title="Copia para {store.mesaCampaign.name} e deixa editar à vontade"
            onclick={() => void store.duplicateSpellToCampaign(spell.id)}
          >
            Usar nesta campanha
          </button>
        {/if}
      </footer>
    </div>
  </div>
{/if}

<style>
  .overlay {
    position: fixed;
    inset: 0;
    z-index: 1900;
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding: 40px 16px;
    overflow-y: auto;
  }

  .backdrop {
    position: fixed;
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
    max-width: 620px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 18px 20px 16px;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--panel);
    box-shadow: 0 24px 70px rgba(0, 0, 0, 0.6);
    font-size: 13px;
    line-height: 1.45;
  }

  .modal.reviewing {
    max-width: 980px;
  }

  header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }

  .titles {
    min-width: 0;
  }

  h2 {
    margin: 0;
    color: var(--m-color, var(--text));
    font-size: 22px;
    line-height: 1.15;
    letter-spacing: 0.01em;
  }

  .native {
    margin: 2px 0 0;
    color: var(--muted);
    font-size: 12px;
  }

  .sub {
    margin: 4px 0 0;
    color: var(--muted);
    font-size: 12px;
  }

  .translated {
    margin-left: 6px;
    padding: 0 4px;
    border-radius: 3px;
    background: color-mix(in srgb, var(--accent) 18%, transparent);
    color: var(--accent);
    font-size: 9px;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .head-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    flex: none;
  }

  .rule {
    height: 3px;
    margin: 0 0 4px;
    border-radius: 2px;
    background: color-mix(in srgb, var(--m-color, var(--accent)) 55%, transparent);
  }

  .core {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
    gap: 8px 14px;
    margin: 0;
  }

  .core div {
    min-width: 0;
  }

  .core .wide {
    grid-column: 1 / -1;
  }

  dt {
    color: var(--muted);
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  dd {
    margin: 1px 0 0;
    color: var(--text);
    font-size: 13px;
  }

  .line {
    margin: 0;
    color: var(--muted);
    font-size: 12px;
  }

  .line b {
    color: var(--text);
  }

  section {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  /* Resumo de combate: o atalho da ficha, com o dano e a resistência juntos. */
  section.combat {
    padding: 6px 9px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: color-mix(in srgb, var(--m-color, var(--accent)) 6%, transparent);
  }

  section p {
    margin: 0;
  }

  .higher {
    padding-top: 6px;
    border-top: 1px dashed var(--border);
  }

  h3 {
    margin: 0;
    color: var(--muted);
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .review .pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }

  .review .en {
    color: var(--muted);
    font-size: 12px;
  }

  .review .pt {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .review input,
  .review textarea {
    width: 100%;
    font-size: 12px;
  }

  .notes {
    margin-top: 4px;
    padding-top: 10px;
    border-top: 1px solid var(--border);
  }

  .notes textarea {
    width: 100%;
    font-size: 12px;
  }

  .notes button {
    align-self: flex-start;
  }

  footer {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--muted);
    font-size: 11px;
  }

  .spacer {
    flex: 1;
  }
</style>
