<script lang="ts">
  import { store } from '../store.svelte.js';
  import type { MonsterEntry, MonsterSense, MonsterSource } from '../types';

  const monster = $derived(store.monsterInView);

  const SIZES: Record<string, string> = {
    T: 'Tiny',
    S: 'Small',
    M: 'Medium',
    L: 'Large',
    H: 'Huge',
    G: 'Gargantuan',
  };

  const ALIGNMENTS: Record<string, string> = {
    L: 'Lawful',
    N: 'Neutral',
    C: 'Chaotic',
    G: 'Good',
    E: 'Evil',
    U: 'Unaligned',
    A: 'Any',
  };

  const ABILITIES: [string, string][] = [
    ['strength', 'STR'],
    ['dexterity', 'DEX'],
    ['constitution', 'CON'],
    ['intelligence', 'INT'],
    ['wisdom', 'WIS'],
    ['charisma', 'CHA'],
  ];

  /** "S/M" vira "Small or Medium"; senão a palavra do tamanho. */
  const sizeLabel = $derived(
    (monster?.size ?? '')
      .split('/')
      .map((part) => SIZES[part.trim()] ?? part.trim())
      .filter(Boolean)
      .join(' or '),
  );

  const kindLabel = $derived(
    (monster?.kind ?? '').replace(/^\w/, (char) => char.toUpperCase()),
  );

  const alignmentLabel = $derived(
    (monster?.alignment ?? []).map((code) => ALIGNMENTS[code] ?? code).join(' '),
  );

  const typeTags = $derived((monster?.type_tags ?? []).join(', '));

  /** Deslocamento em pés, como o livro imprime. */
  const speedLabel = $derived.by(() => {
    if (!monster) return '';
    const speed = monster.speed ?? {};
    const parts: string[] = [];
    const walk = speed.walk;
    if (typeof walk === 'number' && walk > 0) parts.push(`${walk} ft.`);
    for (const key of ['fly', 'swim', 'climb', 'burrow']) {
      const value = speed[key];
      if (typeof value === 'number' && value > 0) parts.push(`${key} ${value} ft.`);
    }
    if (typeof speed.hover === 'string' || typeof speed.hover === 'number') {
      parts.push(`hover (${speed.hover})`);
    }
    if (typeof speed.note === 'string' && speed.note.trim() !== '') parts.push(speed.note);
    return parts.join(', ');
  });

  /** Atributos com o bônus de resistência, quando o monstro é proficiente. */
  const abilities = $derived.by(() => {
    if (!monster) return [];
    const scores = monster as unknown as Record<string, number>;
    return ABILITIES.map(([key, label]) => ({
      key,
      label,
      score: Number(scores[key] ?? 0),
      save: monster.saves?.[key.slice(0, 3)],
    }));
  });

  /** Tradução parcial do stat block: o que estiver traduzido vence o inglês. */
  const translated = $derived(monster?.translation ?? {});

  /** Bloco traduzido quando existir; senão o original do import. */
  function blocks(key: 'traits' | 'actions' | 'bonus_actions' | 'reactions'): MonsterEntry[] {
    const pt = translated[key];
    if (pt && pt.length > 0) return pt;
    return (monster?.[key] as MonsterEntry[] | undefined) ?? [];
  }

  /** Texto corrido traduzido quando existir (covil, efeitos regionais). */
  function prose(key: 'lair_actions' | 'regional_effects'): string {
    const pt = translated[key];
    return (pt && pt.trim() !== '' ? pt : monster?.[key]) ?? '';
  }

  /** Blocos de texto do stat block, na ordem em que o livro imprime. */
  const entries = $derived<[string, MonsterEntry[]][]>(
    monster
      ? [
          ['Traits', blocks('traits')],
          ['Actions', blocks('actions')],
          ['Bonus Actions', blocks('bonus_actions')],
          ['Reactions', blocks('reactions')],
        ]
      : [],
  );

  /** Ficha já tem pelo menos um trecho em português? */
  const isTranslated = $derived(monster?.translated_at !== null && monster?.translated_at !== undefined);

  function modifier(score: number): string {
    const value = Math.floor((score - 10) / 2);
    return value >= 0 ? `+${value}` : String(value);
  }

  function senseLabel(sense: MonsterSense): string {
    const name = sense.type.replace(/^\w/, (char) => char.toUpperCase());
    const note = sense.note ? ` (${sense.note})` : '';
    return `${name} ${sense.range} ft.${note}`;
  }

  function sourceLabel(source: MonsterSource): string {
    return source.note ? `${source.kind} (${source.note})` : source.kind;
  }

  function sources(list: MonsterSource[] | undefined): string {
    return (list ?? []).map(sourceLabel).join(', ');
  }

  /** Markdown mínimo do livro: `**negrito**` e `*itálico*`, sem HTML solto. */
  function html(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>');
  }
</script>

{#if monster}
  <div class="overlay">
    <button class="backdrop" aria-label="Fechar" onclick={() => store.closeMonster()}></button>

    <div
      class="modal"
      role="dialog"
      aria-modal="true"
      aria-label="Ficha de {monster.name}"
      style="--m-color: {monster.color || 'var(--accent)'}"
    >
      <header>
        <div class="titles">
          <h2>{monster.name}</h2>
          <p class="sub">
            {sizeLabel}{#if kindLabel} {kindLabel.toLowerCase()}{/if}{#if typeTags}
              ({typeTags}){/if}{#if alignmentLabel} · {alignmentLabel}{/if}
            {#if isTranslated}<span class="translated">traduzido</span>{/if}
          </p>
        </div>
        <button class="ghost" title="Fechar" onclick={() => store.closeMonster()}>×</button>
      </header>

      <div class="rule"></div>

      <dl class="core">
        <div>
          <dt>AC</dt>
          <dd>
            {monster.ac}{#if monster.ac_note}<small> ({monster.ac_note})</small>{/if}
          </dd>
        </div>
        <div>
          <dt>HP</dt>
          <dd>{monster.hp_average} <small>({monster.hp_formula})</small></dd>
        </div>
        <div>
          <dt>Speed</dt>
          <dd>{speedLabel}</dd>
        </div>
        <div>
          <dt>Initiative</dt>
          <dd>
            {monster.initiative_bonus >= 0 ? `+${monster.initiative_bonus}` : monster.initiative_bonus}
            <small>({10 + monster.initiative_bonus})</small>
          </dd>
        </div>
        <div>
          <dt>CR</dt>
          <dd>{monster.cr} <small>({monster.xp} XP · PB +{monster.proficiency_bonus})</small></dd>
        </div>
        <div>
          <dt>Passive Perception</dt>
          <dd>{monster.passive_perception}</dd>
        </div>
      </dl>

      <div class="abilities">
        {#each abilities as ability (ability.key)}
          <div class="ability">
            <span class="label">{ability.label}</span>
            <span class="score">{ability.score}</span>
            <span class="mod">{modifier(ability.score)}</span>
            {#if ability.save !== undefined}
              <span class="save">save {ability.save >= 0 ? '+' : ''}{ability.save}</span>
            {/if}
          </div>
        {/each}
      </div>

      {#if monster.skills && Object.keys(monster.skills).length > 0}
        <p class="line">
          <b>Skills</b>
          {Object.entries(monster.skills)
            .map(([skill, value]) => `${skill} ${value >= 0 ? '+' : ''}${value}`)
            .join(', ')}
        </p>
      {/if}
      {#if sources(monster.resistances)}
        <p class="line"><b>Resistances</b> {sources(monster.resistances)}</p>
      {/if}
      {#if sources(monster.immunities)}
        <p class="line"><b>Immunities</b> {sources(monster.immunities)}</p>
      {/if}
      {#if sources(monster.vulnerabilities)}
        <p class="line"><b>Vulnerabilities</b> {sources(monster.vulnerabilities)}</p>
      {/if}
      {#if sources(monster.condition_immunities)}
        <p class="line">
          <b>Condition Immunities</b>
          {sources(monster.condition_immunities)}
        </p>
      {/if}
      {#if monster.senses && monster.senses.length > 0}
        <p class="line">
          <b>Senses</b>
          {monster.senses.map(senseLabel).join(', ')}
        </p>
      {/if}
      {#if monster.languages && monster.languages.length > 0}
        <p class="line"><b>Languages</b> {monster.languages.join(', ')}</p>
      {/if}
      {#if monster.gear && monster.gear.length > 0}
        <p class="line"><b>Gear</b> {monster.gear.join(', ')}</p>
      {/if}

      {#each entries as [heading, list] (heading)}
        {#if list && list.length > 0}
          <section>
            <h3>{heading}</h3>
            {#each list as entry (entry.name)}
              <p><b>{entry.name}.</b> {@html html(entry.body)}</p>
            {/each}
          </section>
        {/if}
      {/each}

      {#if monster.legendary_actions && monster.legendary_actions.length > 0}
        <section>
          <h3>Legendary Actions</h3>
          <p class="hint">
            {monster.legendary_uses} per round, one at a time after another creature's turn.
          </p>
          {#each monster.legendary_actions as entry (entry.name)}
            <p><b>{entry.name}.</b> {@html html(entry.body)}</p>
          {/each}
        </section>
      {/if}

      {#if prose('lair_actions')}
        <section>
          <h3>Lair Actions</h3>
          <p>{@html html(prose('lair_actions'))}</p>
        </section>
      {/if}

      {#if prose('regional_effects')}
        <section>
          <h3>Regional Effects</h3>
          <p>{@html html(prose('regional_effects'))}</p>
        </section>
      {/if}

      {#if monster.notes}
        <section>
          <h3>Notes</h3>
          <p>{@html html(monster.notes)}</p>
        </section>
      {/if}

      <footer>
        <span>{monster.source}{#if monster.source_page} p. {monster.source_page}{/if}</span>
        {#if monster.family}<span>· {monster.family}</span>{/if}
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

  /* Ficha no papel do livro: fundo próprio, tipografia de stat block. */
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
    color: var(--text);
    font-size: 22px;
    line-height: 1.15;
    letter-spacing: 0.01em;
  }

  .sub {
    margin: 2px 0 0;
    color: var(--muted);
    font-size: 12px;
    font-style: italic;
  }

  /* Selo de ficha com trechos em português. */
  .translated {
    margin-left: 6px;
    padding: 0 5px;
    border: 1px solid color-mix(in srgb, var(--accent) 50%, transparent);
    border-radius: 999px;
    color: var(--accent);
    font-size: 10px;
    font-style: normal;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .rule {
    height: 2px;
    background: color-mix(in srgb, var(--m-color, var(--accent)) 60%, transparent);
  }

  .core {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
    gap: 6px 16px;
    margin: 0;
  }

  .core div {
    display: flex;
    gap: 6px;
    min-width: 0;
  }

  .core dt {
    flex: none;
    color: var(--m-color, var(--accent));
    font-weight: 700;
  }

  .core dd {
    margin: 0;
    min-width: 0;
  }

  .core small {
    color: var(--muted);
    font-size: 11px;
  }

  .abilities {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 4px;
    padding: 8px 0;
    border-top: 1px solid var(--border);
    border-bottom: 1px solid var(--border);
  }

  .ability {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1px;
  }

  .ability .label {
    color: var(--m-color, var(--accent));
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.06em;
  }

  .ability .score {
    font-size: 15px;
    font-weight: 600;
  }

  .ability .mod {
    color: var(--muted);
    font-size: 11px;
  }

  .ability .save {
    color: var(--muted);
    font-size: 9px;
  }

  .line {
    margin: 0;
  }

  .line b {
    color: var(--m-color, var(--accent));
  }

  section {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  section h3 {
    margin: 6px 0 0;
    padding-bottom: 2px;
    border-bottom: 1px solid var(--border);
    color: var(--m-color, var(--accent));
    font-size: 14px;
  }

  section p {
    margin: 0;
  }

  section p :global(strong) {
    color: var(--text);
  }

  .hint {
    color: var(--muted);
    font-size: 11px;
    font-style: italic;
  }

  footer {
    display: flex;
    gap: 6px;
    padding-top: 8px;
    border-top: 1px solid var(--border);
    color: var(--muted);
    font-size: 11px;
  }
</style>
