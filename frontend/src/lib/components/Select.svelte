<script lang="ts" generics="T extends string | number | null">
  interface Option {
    value: T;
    label: string;
  }

  let {
    value = $bindable(),
    options,
    ariaLabel,
    placeholder = 'Selecionar…',
    disabled = false,
    compact = false,
    onchange,
    class: className = '',
  }: {
    value: T;
    options: Option[];
    ariaLabel?: string;
    placeholder?: string;
    disabled?: boolean;
    /** Versão menor, para selects embutidos em linhas de texto. */
    compact?: boolean;
    onchange?: (value: T) => void;
    class?: string;
  } = $props();

  const baseId = $props.id();

  let open = $state(false);
  let active = $state(0);
  let triggerEl = $state<HTMLButtonElement | null>(null);
  let menuEl = $state<HTMLDivElement | null>(null);
  let menuStyle = $state('');

  const selected = $derived(options.find((option) => option.value === value) ?? null);

  /**
   * O menu usa `position: fixed` calculado a partir do botão. Isso evita ser
   * cortado por contêineres com `overflow` (ex.: o corpo das Configurações).
   */
  function openMenu() {
    if (disabled || !triggerEl) return;

    const rect = triggerEl.getBoundingClientRect();
    const estimatedHeight = Math.min(options.length * 34 + 8, 260);
    const openUp =
      rect.bottom + estimatedHeight + 8 > window.innerHeight && rect.top > estimatedHeight + 8;
    const width = Math.min(Math.max(rect.width, 160), window.innerWidth - 16);
    const left = Math.min(Math.max(8, rect.left), window.innerWidth - width - 8);

    menuStyle = [
      `left:${left}px`,
      `width:${width}px`,
      openUp ? `bottom:${window.innerHeight - rect.top + 4}px` : `top:${rect.bottom + 4}px`,
    ].join(';');

    active = Math.max(
      0,
      options.findIndex((option) => option.value === value),
    );
    open = true;
  }

  function choose(index: number) {
    const option = options[index];
    if (!option) return;
    value = option.value;
    onchange?.(option.value);
    open = false;
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      open = false;
      return;
    }

    if (event.key === 'Tab') {
      open = false;
      return;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      if (!open) {
        openMenu();
        return;
      }
      const size = options.length;
      if (size === 0) return;
      active = (active + (event.key === 'ArrowDown' ? 1 : -1) + size) % size;
      return;
    }

    if ((event.key === 'Home' || event.key === 'End') && open) {
      event.preventDefault();
      event.stopPropagation();
      active = event.key === 'Home' ? 0 : options.length - 1;
      return;
    }

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      if (open) choose(active);
      else openMenu();
    }
  }

  // Mantém a opção destacada visível ao navegar com o teclado.
  $effect(() => {
    const index = active;
    if (!open || !menuEl) return;
    menuEl.querySelectorAll<HTMLElement>('.option')[index]?.scrollIntoView({ block: 'nearest' });
  });

  // Fecha ao rolar a página ou redimensionar (o menu é fixo no viewport).
  $effect(() => {
    if (!open) return;
    const onScroll = (event: Event) => {
      if (menuEl && event.target instanceof Node && menuEl.contains(event.target)) return;
      open = false;
    };
    const onResize = () => (open = false);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  });
</script>

<div class="select {className}" class:compact>
  <button
    type="button"
    class="control"
    data-select-control
    bind:this={triggerEl}
    aria-haspopup="listbox"
    aria-expanded={open}
    aria-label={ariaLabel}
    aria-controls={open ? `${baseId}-menu` : undefined}
    {disabled}
    onclick={() => (open ? (open = false) : openMenu())}
    onkeydown={onkeydown}
  >
    <span class="label" class:placeholder={!selected}>
      {selected ? selected.label : placeholder}
    </span>
    <span class="chevron" aria-hidden="true"></span>
  </button>

  {#if open}
    <button
      type="button"
      class="backdrop"
      tabindex="-1"
      aria-label="Fechar"
      onclick={(event) => {
        // Evita que um <label> em volta reenvie o clique ao gatilho (WebKitGTK),
        // o que reabriria o menu logo depois de fechá-lo.
        event.preventDefault();
        open = false;
      }}
    ></button>

    <div class="menu" role="listbox" id={`${baseId}-menu`} style={menuStyle} bind:this={menuEl}>
      {#each options as option, i (`${option.value}`)}
        <button
          type="button"
          class="option"
          class:active={i === active}
          class:selected={option.value === value}
          id={`${baseId}-opt-${i}`}
          role="option"
          aria-selected={option.value === value}
          onmousedown={(event) => event.preventDefault()}
          onmouseenter={() => (active = i)}
          onclick={(event) => {
            event.preventDefault();
            choose(i);
          }}
        >
          <span class="option-label">{option.label}</span>
          {#if option.value === value}
            <span class="check" aria-hidden="true">✓</span>
          {/if}
        </button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .select {
    position: relative;
    display: block;
  }

  /* Em barras de ferramentas, o select acompanha o conteúdo. */
  .select.auto {
    display: inline-block;
    width: auto;
  }

  .control {
    width: 100%;
    justify-content: space-between;
    gap: 8px;
    padding: 7px 9px;
    font-weight: 400;
  }

  .select.auto .control {
    width: auto;
  }

  .label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .label.placeholder {
    color: var(--muted);
  }

  .chevron {
    flex: none;
    width: 7px;
    height: 7px;
    margin-top: -3px;
    border-right: 1.5px solid currentColor;
    border-bottom: 1.5px solid currentColor;
    transform: rotate(45deg);
    opacity: 0.6;
    transition:
      transform 0.15s ease,
      opacity 0.15s ease;
  }

  .control[aria-expanded='true'] .chevron {
    transform: rotate(-135deg);
    margin-top: 3px;
    opacity: 1;
  }

  .menu {
    position: fixed;
    z-index: 2000;
    max-height: 260px;
    overflow-y: auto;
    padding: 4px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--panel);
    box-shadow: 0 16px 44px rgba(0, 0, 0, 0.5);
  }

  .option {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 7px 9px;
    border-color: transparent;
    border-radius: 7px;
    background: transparent;
    text-align: left;
    font-weight: 400;
  }

  .option:hover,
  .option.active {
    background: var(--accent-soft);
    border-color: transparent;
  }

  .option.selected {
    color: var(--text);
  }

  .option-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .check {
    flex: none;
    color: var(--accent);
    font-size: 12px;
  }

  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 1999;
    padding: 0;
    border: none;
    border-radius: 0;
    background: transparent;
    --btn-bg: transparent;
    --btn-bg-hover: transparent;
    --btn-border: transparent;
    --btn-border-hover: transparent;
    cursor: default;
  }

  .compact .control {
    padding: 3px 8px;
    font-size: 12px;
    font-weight: 400;
  }

  .compact .chevron {
    width: 6px;
    height: 6px;
  }
</style>
