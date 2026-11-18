<script lang="ts">
  import { sheetField } from '../actions';

  /**
   * Campo numérico da ficha com botões − e + em volta, no lugar das setinhas
   * nativas. Em leitura os botões aparecem só ao passar o mouse; cada clique
   * avisa o pai (`onStep`) para ele decidir se grava.
   */
  let {
    label,
    value = $bindable(),
    min,
    max,
    step = 1,
    editable = false,
    fieldKey,
    ariaLabel,
    onStart,
    onEnd,
    onStep,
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
    fieldKey: string;
    ariaLabel: string;
    onStart?: () => void;
    onEnd?: () => void;
    onStep?: (value: number) => void;
    /** Sem rótulo: só o campo e os botões (células de atributo, espaços). */
    bare?: boolean;
    variant?: 'default' | 'lg' | 'compact';
  } = $props();

  function clamp(next: number): number {
    if (min !== undefined && next < min) return min;
    if (max !== undefined && next > max) return max;
    return next;
  }

  function bump(delta: number) {
    const base = Number.isFinite(value) ? value : (min ?? 0);
    const next = clamp(base + delta * step);
    if (next === value) return;
    value = next;
    onStep?.(next);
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
    <button
      type="button"
      class="step"
      tabindex="-1"
      title="Diminuir"
      aria-label="Diminuir {ariaLabel}"
      onclick={() => bump(-1)}>−</button
    >
    <input
      type="number"
      bind:value
      {min}
      {max}
      {step}
      aria-label={ariaLabel}
      use:sheetField={{ key: fieldKey, editable, onStart, onEnd }}
    />
    <button
      type="button"
      class="step"
      tabindex="-1"
      title="Aumentar"
      aria-label="Aumentar {ariaLabel}"
      onclick={() => bump(1)}>+</button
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
    /* Sem as setinhas nativas: os botões ao lado fazem esse papel. */
    appearance: textfield;
    -moz-appearance: textfield;
  }

  .stepper input::-webkit-outer-spin-button,
  .stepper input::-webkit-inner-spin-button {
    -webkit-appearance: none;
    margin: 0;
  }

  /* Leitura: o número vira texto, sem moldura. */
  .number-field.readonly .stepper input {
    border-color: transparent;
    background: transparent;
    padding: 1px 0;
    color: var(--text);
    cursor: default;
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

  /* Aparecem só quando o campo está sob o mouse (ou em edição). */
  .number-field:hover .step,
  .number-field:focus-within .step,
  .number-field:not(.readonly) .step {
    opacity: 1;
  }

  /* Número do atributo: grande e centrado. */
  .variant-lg .stepper input {
    font-size: 16px;
    font-weight: 600;
    padding: 4px;
  }

  .variant-lg.readonly .stepper input {
    font-size: 15px;
    padding: 0;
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
  }

  .variant-compact .step {
    width: 16px;
    height: 16px;
    font-size: 11px;
  }
</style>
