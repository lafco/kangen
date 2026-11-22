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
  import { pick } from '../content.svelte.js';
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
  /** Nome e textos no idioma escolhido para o conteúdo (pt-BR ou o do livro). */
  const ptName = $derived(spell ? spellName(spell) : '');
  const body = $derived(pick(translated.body, spell?.body ?? ''));
  const higher = $derived(pick(translated.higher_level, spell?.higher_level ?? ''));

  /** Nome da magia como o livro imprime: "V, S, M (…)". */
  const components = $derived(spell?.components ?? '');

  /** Esc fecha a ficha. */
  $effect(() => {
    if (!spell) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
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
      role="dialog"
      aria-modal="true"
      aria-label="Ficha de {spell.name}"
      style="--m-color: {spell.color || 'var(--accent)'}"
    >
      <header>
        <div class="titles">
          <h2>{ptName}</h2>
          {#if ptName !== spell.name}
            <p class="native">{spell.name}</p>
          {/if}
          <p class="sub">
            {levelText(spell.level)}{#if spell.school} · {schoolText(spell.school)}{/if}
            {#if spell.ritual}· ritual{/if}
          </p>
        </div>
        <div class="head-actions">
          <button class="ghost" title="Fechar" onclick={() => store.closeSpell()}>×</button>
        </div>
      </header>

      <div class="rule"></div>

      {#if spell.combat?.length}
        <section class="combat">
          <CombatStrip
            stats={spell.combat}
            showRange={false}
            label="Combate de {ptName}"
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

      <section>
        <p>{@html html(body)}</p>
      </section>
      {#if higher}
        <section class="higher">
          <p>{@html html(higher)}</p>
        </section>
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
