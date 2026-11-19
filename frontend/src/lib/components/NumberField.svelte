<script lang="ts">
  import { sheetField } from '../actions';

  /**
   * Campo numérico da ficha com os botões − e + no lado direito, no lugar das
   * setinhas nativas. Eles aparecem ao passar o mouse em leitura e só funcionam
   * com o campo liberado (modo edição ou duplo clique). Com o campo liberado
   * por duplo clique, clicar no número soma 1 e o botão direito subtrai 1.
   */
  let {
    label,
    value = $bindable(),
    min,
    max,
    step = 1,
    editable = false,
    /** `true` quando o campo foi liberado pelo duplo clique (não pelo modo). */
    clickStep = false,
    fieldKey,
    ariaLabel,
    onStart,
    onEnd,
    bare = false,
    /** `lg` para o número do atributo; `compact` para espaços de magia. */
    variant = 'default',
  }: {
    label?: string;
    value: number;
    min?: number;
    max?: number;
    step?: number;
    editable?: boolean;
    clickStep?: boolean;
    fieldKey: string;
    ariaLabel: string;
    onStart?: () => void;
    onEnd?: () => void;
    bare?: boolean;
    variant?: 'default' | 'lg' | 'compact';
  } = $props();

  function clamp(next: number): number {
    if (min !== undefined && next < min) return min;
    if (max !== undefined && next > max) return max;
    return next;
  }

  function bump(delta: number) {
    if (!editable) return;
    const base = Number.isFinite(value) ? value : (min ?? 0);
    const next = clamp(base + delta * step);
    if (next === value) return;
    value = next;
  }

  function onStepClick(delta: number) {
    bump(delta);
  }

  /** Clicar no número soma 1; botão direito no número subtrai 1. */
  function onNumberClick() {
    if (clickStep) bump(1);
  }

  function onNumberContextMenu(event: MouseEvent) {
    if (!clickStep) return;
    event.preventDefault();
    bump(-1);
  }
</script>

<div
  class="number-field"
  class:readonly={!editable}
  class:bare
  class:variant-lg={variant === 'lg'}
  class:variant-compact={variant === 'compact'}
>
  {#if label}<span class="label">{label}</span>{/if}
  <div class="stepper">
    <input
      type="number"
      bind:value
      {min}
      {max}
      {step}
      aria-label={ariaLabel}
      use:sheetField={{ key: fieldKey, editable, onStart, onEnd }}
      onclick={onNumberClick}
      oncontextmenu={onNumberContextMenu}
    />
    <button
      type="button"
      class="step"
      tabindex="-1"
      disabled={!editable}
      title="Diminuir"
      aria-label="Diminuir {ariaLabel}"
      onmousedown={(event) => event.preventDefault()}
      onclick={() => onStepClick(-1)}>−</button
    >
    <button
      type="button"
      class="step"
      tabindex="-1"
      disabled={!editable}
      title="Aumentar"
      aria-label="Aumentar {ariaLabel}"
      onmousedown={(event) => event.preventDefault()}
      onclick={() => onStepClick(1)}>+</button
    >
  </div>
</div>

<style>
  .number-field {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .label {
    color: var(--muted);
    font-size: 11px;
  }

  .bare .label {
    display: none;
  }

  .stepper {
    display: flex;
    align-items: center;
    gap: 2px;
  }

  .stepper input {
    flex: 1;
    min-width: 0;
    text-align: center;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    /* Sem as setinhas nativas: os botões ao lado fazem esse papel. */
    appearance: textfield;
    -moz-appearance: textfield;
  }

  .stepper input::-webkit-outer-spin-button,
  .stepper input::-webkit-inner-spin-button {
    -webkit-appearance: none;
    margin: 0;
  }

  /*
   * Leitura: o número é o destaque do campo — centralizado, maior e sem
   * moldura. Os botões flutuam à direita para não tirar o número do centro.
   */
  .number-field.readonly .stepper {
    position: relative;
  }

  .number-field.readonly .stepper input {
    border-color: transparent;
    background: transparent;
    padding: 1px 0;
    color: var(--text);
    cursor: default;
    text-align: center;
    font-size: 17px;
    font-weight: 600;
    letter-spacing: -0.01em;
    line-height: 1.3;
  }

  .number-field.readonly .step {
    position: absolute;
    top: 50%;
    transform: translateY(-50%);
  }

  .number-field.readonly .step:first-of-type {
    right: 22px;
  }

  .number-field.readonly .step:last-of-type {
    right: 0;
  }

  .step {
    --btn-bg: transparent;
    --btn-bg-hover: color-mix(in srgb, var(--text) 12%, transparent);
    --btn-border: var(--border);
    --btn-border-hover: color-mix(in srgb, var(--text) 25%, transparent);
    --btn-fg: var(--muted);
    flex: 0 0 auto;
    width: 20px;
    height: 20px;
    padding: 0;
    justify-content: center;
    border-radius: 5px;
    font-size: 13px;
    font-weight: 600;
    line-height: 1;
    opacity: 0;
    transition: opacity 0.1s ease;
  }

  .step:disabled {
    cursor: default;
    opacity: 0;
  }

  /* Aparecem só quando o campo está sob o mouse (ou liberado para edição). */
  .number-field:hover .step:not(:disabled),
  .number-field:focus-within .step:not(:disabled),
  .number-field:not(.readonly) .step {
    opacity: 1;
  }

  /* Espaços de magia são estreitos: em leitura os botões não aparecem por
     cima do número, só com o campo liberado para edição. */
  .number-field.variant-compact.readonly:hover .step,
  .number-field.variant-compact.readonly:focus-within .step {
    opacity: 0;
  }

  /* Número do atributo: grande e centrado. */
  .variant-lg .stepper input {
    font-size: 16px;
    font-weight: 600;
    padding: 4px;
  }

  .variant-lg.readonly .stepper input {
    font-size: 21px;
    font-weight: 700;
    padding: 0;
    text-align: center;
  }

  /* Espaços de magia: linha apertada. */
  .variant-compact .stepper {
    gap: 1px;
  }

  .variant-compact .stepper input {
    font-size: 12px;
    padding: 3px 2px;
  }

  .variant-compact.readonly .stepper input {
    padding: 1px 0;
    text-align: center;
    font-size: 14px;
    font-weight: 600;
  }

  .variant-compact .step {
    width: 16px;
    height: 16px;
    font-size: 11px;
  }
</style>
