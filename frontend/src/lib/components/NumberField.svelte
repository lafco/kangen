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
    /**
     * `lg` para o número do atributo; `hero` para CA e PV; `compact` para
     * espaços de magia; `coin` para a carteira, que já desenha a caixa.
     */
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
    /** Recebe o campo clicado: grupos repetem a chave em vários campos. */
    onStart?: (node: HTMLElement) => void;
    onEnd?: () => void;
    bare?: boolean;
    variant?: 'default' | 'lg' | 'hero' | 'compact' | 'coin';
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
  class:variant-hero={variant === 'hero'}
  class:variant-compact={variant === 'compact'}
  class:variant-coin={variant === 'coin'}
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
    gap: 3px;
    min-width: 0;
  }

  .label {
    color: var(--muted);
    font-size: 11px;
  }

  .bare .label {
    display: none;
  }

  /* O número e os botões −/+ formam uma caixa só: os botões ficam dentro
     dela, à direita, em vez de soltos ao lado do campo. */
  .stepper {
    position: relative;
    display: flex;
    align-items: center;
    gap: 1px;
    min-width: 0;
    padding: 0 2px 0 0;
    border: 1px solid var(--border);
    border-radius: 7px;
    background: var(--panel-2);
  }

  .stepper:focus-within {
    border-color: var(--accent);
  }

  .stepper input {
    flex: 1;
    min-width: 0;
    padding: 4px 2px;
    border: 0;
    border-radius: 7px 0 0 7px;
    background: transparent;
    text-align: center;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    /* Sem as setinhas nativas: os botões dentro da caixa fazem esse papel. */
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
   * moldura. Os botões ficam dentro da caixa, à direita, sem deslocar o
   * número do centro.
   */
  .number-field.readonly .stepper {
    border-color: transparent;
    background: transparent;
  }

  .number-field.readonly .stepper input {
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
    --btn-border: transparent;
    --btn-border-hover: transparent;
    --btn-fg: var(--muted);
    flex: 0 0 auto;
    width: 18px;
    height: 18px;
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

  /* Número do atributo: grande e centrado. O card do atributo já é a caixa,
     então o campo não repete a moldura. */
  .variant-lg .stepper {
    border-color: transparent;
    background: transparent;
  }

  .variant-lg .stepper input {
    font-size: 16px;
    font-weight: 600;
    padding: 4px;
  }

  .variant-lg .step {
    width: 20px;
    height: 20px;
  }

  .variant-lg.readonly .stepper input {
    font-size: 21px;
    font-weight: 700;
    padding: 0;
    text-align: center;
  }

  /* Número em destaque, o maior da ficha: CA e PV atual. */
  .variant-hero.readonly .stepper {
    border-color: transparent;
    background: transparent;
  }

  /* Em edição a caixa do número precisa aparecer dentro do card tingido. */
  .variant-hero:not(.readonly) .stepper {
    border-color: color-mix(in srgb, var(--text) 24%, transparent);
    background: var(--bg);
  }

  .variant-hero .stepper input {
    flex: 0 0 auto;
    /* Largura própria: sem isso o input herda os ~20 caracteres padrão e
       estica o card inteiro, jogando o número para o meio do nada. */
    width: 3ch;
    min-width: 2ch;
    padding: 0 4px;
    font-size: 19px;
    font-weight: 600;
    line-height: 1.3;
  }

  .variant-hero.readonly .stepper input {
    font-size: 26px;
    font-weight: 700;
    letter-spacing: -0.02em;
  }

  .variant-hero .step {
    width: 18px;
    height: 18px;
  }

  /* Espaços de magia: linha apertada. */
  .variant-compact .stepper {
    padding: 0 1px 0 0;
  }

  .variant-compact .stepper input {
    font-size: 12px;
    padding: 2px;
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

  /* Moeda: a caixa quem desenha é o campo da carteira, então aqui não há
     moldura e o número fica à esquerda, encostado na sigla. */
  .variant-coin .stepper {
    padding: 0;
    border-color: transparent;
    background: transparent;
  }

  .variant-coin .stepper input,
  .variant-coin.readonly .stepper input {
    padding: 3px 0;
    text-align: left;
    font-size: 13px;
    font-weight: 500;
  }

  .variant-coin.readonly .stepper input {
    color: var(--text);
    font-size: 14px;
    font-weight: 600;
  }

  .variant-coin .step {
    width: 16px;
    height: 16px;
    font-size: 11px;
  }
</style>
