<script lang="ts">
  import { store } from '../store.svelte.js';
  import { FONTS } from '../fonts';
  import {
    ACCENT_PRESETS,
    CALENDAR_DENSITIES,
    SECTION_WIDTHS,
    SIDEBAR_WIDTHS,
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

  const widths = [
    { id: 'compact', label: 'Compacta' },
    { id: 'normal', label: 'Normal' },
    { id: 'wide', label: 'Larga' },
  ].filter((width) => width.id in SECTION_WIDTHS);

  const surfaces = [
    { id: 'panel', label: 'Com fundo (painel)' },
    { id: 'transparent', label: 'Sem fundo (minimal)' },
  ];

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
      <details class="group" open>
        <summary>Tipografia</summary>
        <div class="group-body">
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
        </div>
      </details>

      <details class="group">
        <summary>Board (seções e cards)</summary>
        <div class="group-body">
          <label>
            Tamanho do card
            <select bind:value={store.boardCardSize}>
              {#each sizes as size (size.id)}
                <option value={size.id}>{size.label}</option>
              {/each}
            </select>
          </label>

          <label>
            Largura das seções
            <select bind:value={store.sectionWidth}>
              {#each widths as width (width.id)}
                <option value={width.id}>{width.label}</option>
              {/each}
            </select>
          </label>

          <label>
            Fundo das seções
            <select bind:value={store.sectionSurface}>
              {#each surfaces as surface (surface.id)}
                <option value={surface.id}>{surface.label}</option>
              {/each}
            </select>
          </label>
        </div>
      </details>

      <details class="group">
        <summary>Barra lateral</summary>
        <div class="group-body">
          <label>
            Largura
            <select bind:value={store.sidebarWidth}>
              {#each widths as width (width.id)}
                <option value={width.id}>{width.label}</option>
              {/each}
            </select>
          </label>

          <label>
            Fundo
            <select bind:value={store.sidebarSurface}>
              {#each surfaces as surface (surface.id)}
                <option value={surface.id}>{surface.label}</option>
              {/each}
            </select>
          </label>
        </div>
      </details>

      <details class="group">
        <summary>Calendário</summary>
        <div class="group-body">
          <label>
            Tamanho do card
            <select bind:value={store.agendaCardSize}>
              {#each sizes as size (size.id)}
                <option value={size.id}>{size.label}</option>
              {/each}
            </select>
          </label>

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

          <label class="inline">
            <input type="checkbox" bind:checked={store.showProjectOnAgenda} />
            Nome do projeto no card
          </label>
        </div>
      </details>

      <details class="group">
        <summary>Balões</summary>
        <div class="group-body">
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
        </div>
      </details>

      <details class="group">
        <summary>Cores</summary>
        <div class="group-body">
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
        </div>
      </details>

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
    gap: 8px;
    padding: 14px 16px 16px;
    overflow-y: auto;
  }

  .group {
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 0 12px;
  }

  .group > summary {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 10px 0;
    color: var(--text);
    font-size: 13px;
    font-weight: 600;
    list-style: none;
    cursor: pointer;
  }

  .group > summary::-webkit-details-marker {
    display: none;
  }

  .group > summary::after {
    content: '▸';
    margin-left: auto;
    color: var(--muted);
  }

  .group[open] > summary::after {
    content: '▾';
  }

  .group > summary:hover {
    color: var(--accent);
  }

  .group-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding-bottom: 12px;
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
