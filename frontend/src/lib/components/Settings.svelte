<script lang="ts">
  import { store } from '../store.svelte.js';
  import { FONTS } from '../fonts';
  import {
    ACCENT_PRESETS,
    CALENDAR_DENSITIES,
    SECTION_DISPLAYS,
    SIDEBAR_DISPLAYS,
    THEMES,
  } from '../preferences';
  import BadgeIcon from './BadgeIcon.svelte';

  const sizes = [
    { id: 'compact', label: 'Compacto' },
    { id: 'normal', label: 'Normal' },
    { id: 'comfortable', label: 'Confortável' },
  ];

  const badgeStyles = [
    { id: 'outline', label: 'Contorno (cor na borda/texto)' },
    { id: 'soft', label: 'Suave (fundo claro)' },
    { id: 'solid', label: 'Sólido (fundo cheio)' },
    { id: 'ghost', label: 'Minimal (só texto)' },
  ];

  const badgeRadii = [
    { id: 'pill', label: 'Pílula' },
    { id: 'rounded', label: 'Arredondado' },
    { id: 'square', label: 'Quadrado' },
  ];

  const badgePlacements = [
    { id: 'below', label: 'Abaixo do título' },
    { id: 'side', label: 'Ao lado do título (card mais baixo)' },
  ];

  const badgeIcons = [
    { id: 'line', label: 'Traço (limpo)' },
    { id: 'emoji', label: 'Emoji' },
    { id: 'none', label: 'Sem ícone' },
  ];

  const sectionDisplays = [
    { id: 'columns', label: 'Colunas (padrão)' },
    { id: 'compact', label: 'Colunas estreitas' },
    { id: 'wide', label: 'Colunas largas' },
    { id: 'plain', label: 'Colunas sem fundo' },
  ].filter((display) => display.id in SECTION_DISPLAYS);

  const sidebarDisplays = [
    { id: 'default', label: 'Padrão' },
    { id: 'compact', label: 'Compacta' },
    { id: 'wide', label: 'Larga' },
    { id: 'minimal', label: 'Minimal (sem fundo)' },
  ].filter((display) => display.id in SIDEBAR_DISPLAYS);

  const calendarDensities = [
    { id: 'compact', label: 'Compacto' },
    { id: 'normal', label: 'Normal' },
    { id: 'comfortable', label: 'Confortável' },
  ].filter((density) => density.id in CALENDAR_DENSITIES);

  function close() {
    store.settingsOpen = false;
  }

  function reset() {
    if (confirm('Restaurar todas as preferências de exibição para o padrão?')) {
      store.resetPreferences();
    }
  }

  $effect(() => {
    if (!store.settingsOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
</script>

{#if store.settingsOpen}
  <div class="panel" role="dialog" aria-label="Configurações">
    <header>
      <h2>Configurações</h2>
      <button class="ghost" onclick={close} aria-label="Fechar">×</button>
    </header>

    <div class="body">
      <label>
        Fonte
        <select bind:value={store.fontFamily}>
          {#each FONTS as font (font.id)}
            <option value={font.id}>{font.label}</option>
          {/each}
        </select>
      </label>

      <label>
        Tamanho da fonte: {store.fontSize}px
        <input type="range" min="12" max="20" step="1" bind:value={store.fontSize} />
      </label>

      <label>
        Peso da fonte
        <select bind:value={store.fontWeight}>
          <option value={300}>Leve (300)</option>
          <option value={400}>Normal (400)</option>
          <option value={500}>Médio (500)</option>
          <option value={600}>Semi-negrito (600)</option>
          <option value={700}>Negrito (700)</option>
        </select>
      </label>

      <label>
        Tamanho do card — Board
        <select bind:value={store.boardCardSize}>
          {#each sizes as size (size.id)}
            <option value={size.id}>{size.label}</option>
          {/each}
        </select>
      </label>

      <label>
        Tamanho do card — Agenda
        <select bind:value={store.agendaCardSize}>
          {#each sizes as size (size.id)}
            <option value={size.id}>{size.label}</option>
          {/each}
        </select>
      </label>

      <label class="inline">
        <input type="checkbox" bind:checked={store.showProjectOnAgenda} />
        Nome do projeto no card
      </label>

      <fieldset>
        <legend>Balões (data, checklist, prioridade, repetição)</legend>

        <div class="preview">
          <span class="badge due"><BadgeIcon type="due" />12/07/2026</span>
          <span class="badge prio"><BadgeIcon type="prio" />Alta</span>
          <span class="badge repeat"><BadgeIcon type="repeat" />semanal</span>
          <span class="badge sub"><BadgeIcon type="sub" />2/5</span>
        </div>

        <label>
          Estilo
          <select bind:value={store.badgeStyle}>
            {#each badgeStyles as style (style.id)}
              <option value={style.id}>{style.label}</option>
            {/each}
          </select>
        </label>

        <label>
          Posição
          <select bind:value={store.badgePlacement}>
            {#each badgePlacements as placement (placement.id)}
              <option value={placement.id}>{placement.label}</option>
            {/each}
          </select>
        </label>

        <label>
          Raio da borda
          <select bind:value={store.badgeRadius}>
            {#each badgeRadii as radius (radius.id)}
              <option value={radius.id}>{radius.label}</option>
            {/each}
          </select>
        </label>

        <label>
          Ícones
          <select bind:value={store.badgeIcon}>
            {#each badgeIcons as icon (icon.id)}
              <option value={icon.id}>{icon.label}</option>
            {/each}
          </select>
        </label>
      </fieldset>

      <fieldset>
        <legend>Seções (Board)</legend>
        <label>
          Exibição das seções
          <select bind:value={store.sectionDisplay}>
            {#each sectionDisplays as display (display.id)}
              <option value={display.id}>{display.label}</option>
            {/each}
          </select>
        </label>
      </fieldset>

      <fieldset>
        <legend>Barra lateral</legend>
        <label>
          Exibição
          <select bind:value={store.sidebarDisplay}>
            {#each sidebarDisplays as display (display.id)}
              <option value={display.id}>{display.label}</option>
            {/each}
          </select>
        </label>
      </fieldset>

      <fieldset>
        <legend>Calendário</legend>
        <label>
          Densidade das células
          <select bind:value={store.calendarDensity}>
            {#each calendarDensities as density (density.id)}
              <option value={density.id}>{density.label}</option>
            {/each}
          </select>
        </label>
        <label class="inline">
          <input type="checkbox" bind:checked={store.calendarShowWeekends} />
          Mostrar fins de semana
        </label>
      </fieldset>

      <fieldset>
        <legend>Cores</legend>
        <label>
          Tema
          <select bind:value={store.theme}>
            {#each THEMES as theme (theme.id)}
              <option value={theme.id}>{theme.label}</option>
            {/each}
          </select>
        </label>
        <div class="field">
          <span class="field-label">Cor de destaque</span>
          <div class="swatches">
            {#each ACCENT_PRESETS as preset (preset.id)}
              <button
                type="button"
                class="swatch"
                class:active={store.accentColor.toLowerCase() === preset.color.toLowerCase()}
                style="--sw: {preset.color}"
                title={preset.label}
                aria-label={preset.label}
                onclick={() => (store.accentColor = preset.color)}
              ></button>
            {/each}
            <input
              type="color"
              class="accent-input"
              bind:value={store.accentColor}
              title="Cor personalizada"
              aria-label="Cor personalizada"
            />
          </div>
        </div>
      </fieldset>

      <button class="ghost reset" onclick={reset}>Restaurar padrão</button>
    </div>
  </div>
{/if}

<style>
  .panel {
    position: fixed;
    top: 16px;
    right: 16px;
    z-index: 1500;
    width: 320px;
    max-height: calc(100vh - 32px);
    display: flex;
    flex-direction: column;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--panel);
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5);
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 14px 16px 0;
  }

  header h2 {
    margin: 0;
    font-size: 15px;
  }

  .body {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px 16px 16px;
    overflow-y: auto;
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

  label input[type='range'] {
    width: 100%;
    padding: 0;
    background: transparent;
    border: none;
    accent-color: var(--accent);
  }

  fieldset {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin: 0;
    padding: 10px 12px 12px;
    border: 1px solid var(--border);
    border-radius: 10px;
  }

  legend {
    padding: 0 6px;
    color: var(--muted);
    font-size: 12px;
  }

  .preview {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 8px;
    border-radius: 8px;
    background: var(--panel-2);
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .field-label {
    color: var(--muted);
    font-size: 12px;
  }

  .swatches {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }

  .swatch {
    width: 22px;
    height: 22px;
    min-width: 22px;
    padding: 0;
    border: 2px solid transparent;
    border-radius: 50%;
    background: var(--sw);
    box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.25);
  }

  .swatch:hover {
    border-color: var(--border);
  }

  .swatch.active {
    border-color: var(--text);
  }

  .accent-input {
    width: 28px;
    height: 28px;
    min-width: 28px;
    padding: 2px;
    border-radius: 50%;
    cursor: pointer;
  }

  .accent-input::-webkit-color-swatch-wrapper {
    padding: 0;
  }

  .accent-input::-webkit-color-swatch {
    border: none;
    border-radius: 50%;
  }

  .accent-input::-moz-color-swatch {
    border: none;
    border-radius: 50%;
  }

  .reset {
    margin-top: 4px;
    border-color: var(--border);
  }
</style>
