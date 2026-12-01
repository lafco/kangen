<script lang="ts">
  import { store } from '../store.svelte.js';
  import { FONTS } from '../fonts';
  import {
    ACCENT_PRESETS,
    CALENDAR_DENSITIES,
    SECTION_COLUMN_GAPS,
    SECTION_WIDTHS,
    SIDEBAR_WIDTHS,
    THEMES,
    VIEW_SWITCH_STYLES,
  } from '../preferences';
  import BadgeIcon from './BadgeIcon.svelte';
  import ProfileAvatar from './ProfileAvatar.svelte';
  import Select from './Select.svelte';
  import { HER_AVATARS, ME_AVATARS } from '../profileAvatars';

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

  const columnGaps = [
    { id: 'none', label: 'Sem espaço' },
    { id: 'tight', label: 'Mínimo (4px)' },
    { id: 'compact', label: 'Pequeno (8px)' },
    { id: 'normal', label: 'Médio (14px)' },
    { id: 'wide', label: 'Grande (22px)' },
  ].filter((gap) => gap.id in SECTION_COLUMN_GAPS);

  const surfaces = [
    { id: 'panel', label: 'Com fundo (painel)' },
    { id: 'transparent', label: 'Sem fundo (minimal)' },
  ];

  const calendarDensities = [
    { id: 'compact', label: 'Compacto' },
    { id: 'normal', label: 'Normal' },
    { id: 'comfortable', label: 'Confortável' },
  ].filter((density) => density.id in CALENDAR_DENSITIES);

  const calendarViewModes = [
    { id: 'month', label: 'Mensal (padrão)' },
    { id: 'week', label: 'Semanal' },
  ];

  const monthLayouts = [
    { id: 'grid', label: 'Grade do mês (padrão)' },
    { id: 'scroll', label: 'Semanas com rolagem' },
  ];

  /** Alturas da semana na visão com rolagem (fração da altura da tela). */
  const weekHeights = [
    { id: '1.5x', label: '1,5x — cabem ~4 semanas' },
    { id: '1.75x', label: '1,75x — cabem ~3,5 semanas' },
    { id: '2x', label: '2x (padrão) — cabem ~3 semanas' },
    { id: '2.5x', label: '2,5x — cabem ~2,5 semanas' },
    { id: '3x', label: '3x — cabem ~2 semanas' },
    { id: 'focus', label: 'Foco — quase uma semana inteira' },
  ];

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
            <Select
              bind:value={store.fontFamily}
              ariaLabel="Fonte"
              options={FONTS.map((font) => ({ value: font.id, label: font.label }))}
            />
          </label>

          <label>
            Tamanho da fonte: {store.fontSize}px
            <input type="range" min="12" max="20" step="1" bind:value={store.fontSize} />
          </label>

          <label>
            Peso da fonte
            <Select
              bind:value={store.fontWeight}
              ariaLabel="Peso da fonte"
              options={[
                { value: 300, label: 'Leve (300)' },
                { value: 400, label: 'Normal (400)' },
                { value: 500, label: 'Médio (500)' },
                { value: 600, label: 'Semi-negrito (600)' },
                { value: 700, label: 'Negrito (700)' },
              ]}
            />
          </label>
        </div>
      </details>


      <details class="group" open>
        <summary>Perfis</summary>
        <div class="group-body">
          <div class="field">
            <span class="field-label">Avatar do Lindo</span>
            <div class="avatar-options">
              {#each ME_AVATARS as option (option.id)}
                <button
                  type="button"
                  class="avatar-option"
                  class:active={store.meAvatar === option.id}
                  title={option.label}
                  aria-label={option.label}
                  aria-pressed={store.meAvatar === option.id}
                  onclick={() => (store.meAvatar = option.id)}
                >
                  <ProfileAvatar icon={option.id} size="32px" />
                </button>
              {/each}
            </div>
          </div>

          <div class="field">
            <span class="field-label">Avatar da Linda</span>
            <div class="avatar-options">
              {#each HER_AVATARS as option (option.id)}
                <button
                  type="button"
                  class="avatar-option"
                  class:active={store.herAvatar === option.id}
                  title={option.label}
                  aria-label={option.label}
                  aria-pressed={store.herAvatar === option.id}
                  onclick={() => (store.herAvatar = option.id)}
                >
                  <ProfileAvatar icon={option.id} size="32px" />
                </button>
              {/each}
            </div>
          </div>

          <p class="hint">Clique no avatar da barra lateral para alternar entre os perfis.</p>
        </div>
      </details>

      <details class="group">
        <summary>Visualização (Board/Calendário)</summary>
        <div class="group-body">
          <label>
            Estilo do seletor
            <Select
              bind:value={store.viewSwitchStyle}
              ariaLabel="Estilo do seletor Board/Calendário"
              options={VIEW_SWITCH_STYLES.map((style) => ({
                value: style.id,
                label: style.label,
              }))}
            />
          </label>
        </div>
      </details>

      <details class="group">
        <summary>Board (seções e cards)</summary>
        <div class="group-body">
          <label>
            Tamanho do card
            <Select
              bind:value={store.boardCardSize}
              ariaLabel="Tamanho do card"
              options={sizes.map((size) => ({ value: size.id, label: size.label }))}
            />
          </label>

          <label>
            Largura das seções
            <Select
              bind:value={store.sectionWidth}
              ariaLabel="Largura das seções"
              options={widths.map((width) => ({ value: width.id, label: width.label }))}
            />
          </label>

          <label>
            Espaço entre colunas
            <Select
              bind:value={store.sectionColumnGap}
              ariaLabel="Espaço entre as colunas do board"
              options={columnGaps.map((gap) => ({ value: gap.id, label: gap.label }))}
            />
          </label>

          <label>
            Fundo das seções
            <Select
              bind:value={store.sectionSurface}
              ariaLabel="Fundo das seções"
              options={surfaces.map((surface) => ({ value: surface.id, label: surface.label }))}
            />
          </label>
        </div>
      </details>

      <details class="group">
        <summary>Barra lateral</summary>
        <div class="group-body">
          <label>
            Largura
            <Select
              bind:value={store.sidebarWidth}
              ariaLabel="Largura da barra lateral"
              options={widths.map((width) => ({ value: width.id, label: width.label }))}
            />
          </label>

          <label>
            Fundo
            <Select
              bind:value={store.sidebarSurface}
              ariaLabel="Fundo da barra lateral"
              options={surfaces.map((surface) => ({ value: surface.id, label: surface.label }))}
            />
          </label>
        </div>
      </details>

      <details class="group">
        <summary>Calendário</summary>
        <div class="group-body">
          <label>
            Tamanho do card
            <Select
              bind:value={store.agendaCardSize}
              ariaLabel="Tamanho do card na agenda"
              options={sizes.map((size) => ({ value: size.id, label: size.label }))}
            />
          </label>

          <label>
            Visão do calendário
            <Select
              bind:value={store.calendarViewMode}
              ariaLabel="Visão do calendário"
              options={calendarViewModes.map((mode) => ({
                value: mode.id,
                label: mode.label,
              }))}
            />
          </label>

          <label>
            Formato do mês
            <Select
              bind:value={store.calendarMonthLayout}
              ariaLabel="Formato do mês"
              options={monthLayouts.map((layout) => ({
                value: layout.id,
                label: layout.label,
              }))}
            />
          </label>

          {#if store.calendarMonthLayout === 'scroll'}
            <label>
              Altura da semana
              <Select
                bind:value={store.calendarWeekHeight}
                ariaLabel="Altura da semana na visão com rolagem"
                options={weekHeights.map((height) => ({
                  value: height.id,
                  label: height.label,
                }))}
              />
            </label>
            <p class="hint">
              Vale para o formato "Semanas com rolagem". Quanto mais alta a semana, mais espaço para
              os cards do dia e menos das semanas vizinhas aparecem.
            </p>
          {/if}

          <label>
            Densidade das células
            <Select
              bind:value={store.calendarDensity}
              ariaLabel="Densidade das células"
              options={calendarDensities.map((density) => ({
                value: density.id,
                label: density.label,
              }))}
            />
          </label>

          <label class="inline">
            <input type="checkbox" bind:checked={store.calendarShowWeekends} />
            Mostrar fins de semana
          </label>

          <label class="inline">
            <input
              type="checkbox"
              checked={store.calendarHideCompletedByDefault}
              onchange={(event) => {
                const checked = (event.currentTarget as HTMLInputElement).checked;
                store.calendarHideCompletedByDefault = checked;
                store.calendarHideCompleted = checked;
              }}
            />
            Ocultar concluídas por padrão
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
            <span class="badge repeat"><BadgeIcon type="repeat" />semanal</span>
            <span class="badge sub"><BadgeIcon type="sub" />2/5</span>
          </div>

          <label>
            Estilo
            <Select
              bind:value={store.badgeStyle}
              ariaLabel="Estilo do balão"
              options={badgeStyles.map((style) => ({ value: style.id, label: style.label }))}
            />
          </label>

          <label>
            Posição
            <Select
              bind:value={store.badgePlacement}
              ariaLabel="Posição do balão"
              options={badgePlacements.map((placement) => ({
                value: placement.id,
                label: placement.label,
              }))}
            />
          </label>

          <label>
            Raio da borda
            <Select
              bind:value={store.badgeRadius}
              ariaLabel="Raio da borda do balão"
              options={badgeRadii.map((radius) => ({ value: radius.id, label: radius.label }))}
            />
          </label>

          <label>
            Ícones
            <Select
              bind:value={store.badgeIcon}
              ariaLabel="Ícones dos balões"
              options={badgeIcons.map((icon) => ({ value: icon.id, label: icon.label }))}
            />
          </label>
        </div>
      </details>

      <details class="group">
        <summary>Categorias</summary>
        <div class="group-body">
          <div class="preview">
            <span class="cat" style="--c: var(--accent)">Pessoal</span>
            <span class="cat" style="--c: var(--ok)">Trabalho</span>
          </div>

          <label>
            Estilo
            <Select
              bind:value={store.categoryStyle}
              ariaLabel="Estilo do balão de categoria"
              options={badgeStyles.map((style) => ({ value: style.id, label: style.label }))}
            />
          </label>

          <label>
            Raio da borda
            <Select
              bind:value={store.categoryRadius}
              ariaLabel="Raio da borda do balão de categoria"
              options={badgeRadii.map((radius) => ({ value: radius.id, label: radius.label }))}
            />
          </label>
        </div>
      </details>

      <details class="group">
        <summary>Cores</summary>
        <div class="group-body">
          <label>
            Tema
            <Select
              bind:value={store.theme}
              ariaLabel="Tema"
              options={THEMES.map((theme) => ({ value: theme.id, label: theme.label }))}
            />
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

  .avatar-options {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .avatar-option {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 3px;
    border: 2px solid transparent;
    border-radius: 50%;
    background: var(--panel-2);
  }

  .avatar-option:hover {
    border-color: var(--border);
  }

  .avatar-option.active {
    border-color: var(--accent);
    box-shadow: 0 0 0 2px var(--accent-soft);
  }

  .hint {
    margin: 0;
    color: var(--muted);
    font-size: 11px;
    line-height: 1.4;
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
