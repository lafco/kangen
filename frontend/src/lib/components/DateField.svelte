<script lang="ts">
  import { untrack } from 'svelte';
  import Icon from './Icon.svelte';

  let {
    value = null,
    onchange,
    ariaLabel = 'Data',
    compact = false,
    tabbable = true,
  }: {
    /** Data em ISO (`yyyy-mm-dd`) ou `null` (sem data). */
    value: string | null;
    /** Chamado com a nova ISO (`null` quando dia e mês são apagados). */
    onchange?: (iso: string | null) => void;
    ariaLabel?: string;
    /** Versão menor, para cabeçalhos e formulários compactos. */
    compact?: boolean;
    /**
     * Se `false`, a data sai da sequência de Tab (continua clicável): o Tab do
     * cabeçalho pula direto para o texto, como na sessão da Mesa.
     */
    tabbable?: boolean;
  } = $props();

  /** Ano padrão: usado quando o ano não é informado. */
  const currentYear = new Date().getFullYear();

  /** `-1` tira os campos do Tab sem tirar o clique. */
  const tabindex = $derived(tabbable ? undefined : -1);

  let day = $state('');
  let month = $state('');
  let year = $state(String(currentYear));
  let monthEl = $state<HTMLInputElement | null>(null);
  let yearEl = $state<HTMLInputElement | null>(null);
  let datePickerEl = $state<HTMLInputElement | null>(null);

  /** Monta a data ISO (`yyyy-mm-dd`) a partir dos campos; `null` se inválida. */
  function buildIso(): string | null {
    if (day === '' && month === '') return null;
    if (day === '' || month === '' || year.length !== 4) return null;
    const d = Number(day);
    const m = Number(month);
    const y = Number(year);
    const date = new Date(y, m - 1, d);
    if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) {
      return null;
    }
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${y}-${pad(m)}-${pad(d)}`;
  }

  /** Mantém apenas dígitos, limitando ao número de caracteres do campo. */
  function onlyDigits(text: string, max: number): string {
    return text.replace(/\D/g, '').slice(0, max);
  }

  // Sincroniza os campos com o valor externo; `untrack` evita sobrescrever a
  // digitação em andamento (o efeito só roda quando `value` muda).
  $effect(() => {
    const incoming = value;
    untrack(() => {
      if (incoming === buildIso()) return;
      if (incoming) {
        const [y, m, d] = incoming.split('-');
        day = d ?? '';
        month = m ?? '';
        year = y ?? String(currentYear);
      } else {
        day = '';
        month = '';
        year = String(currentYear);
      }
    });
  });

  /** Emite quando a data está completa (ou dia+mês vazios = limpar). */
  function emitIfComplete() {
    const iso = buildIso();
    if (iso !== null || (day === '' && month === '')) onchange?.(iso);
  }

  function onDayInput(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const v = onlyDigits(input.value, 2);
    day = v;
    input.value = v;
    // Avança para o mês ao completar 2 dígitos (ou ao digitar 4-9).
    if (v.length === 2 || Number(v[0]) > 3) monthEl?.focus();
    emitIfComplete();
  }

  function onMonthInput(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const v = onlyDigits(input.value, 2);
    month = v;
    input.value = v;
    // Avança para o ano ao completar 2 dígitos (ou ao digitar 2-9).
    if (v.length === 2 || Number(v[0]) > 1) yearEl?.focus();
    emitIfComplete();
  }

  function onYearInput(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const v = onlyDigits(input.value, 4);
    year = v;
    input.value = v;
    emitIfComplete();
  }

  /** Abre o seletor de calendário nativo. */
  function openCalendar() {
    const el = datePickerEl;
    if (!el) return;
    if (typeof el.showPicker === 'function') {
      try {
        el.showPicker();
        return;
      } catch {
        // Alguns navegadores exigem que o gatilho seja um clique direto.
      }
    }
    el.focus();
    el.click();
  }

  /** Ao escolher no calendário nativo, distribui a data nos três campos. */
  function onPickDate(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    if (!input.value) {
      day = '';
      month = '';
      year = String(currentYear);
      onchange?.(null);
      return;
    }
    const [y, m, d] = input.value.split('-');
    day = d ?? '';
    month = m ?? '';
    year = y ?? String(currentYear);
    onchange?.(buildIso());
  }
</script>

<div class="date-field" class:compact>
  <div class="due-row">
    <input
      class="due-part"
      type="text"
      inputmode="numeric"
      maxlength="2"
      placeholder="dd"
      aria-label={`${ariaLabel} (dia)`}
      {tabindex}
      value={day}
      oninput={onDayInput}
    />
    <span class="sep">/</span>
    <input
      class="due-part"
      type="text"
      inputmode="numeric"
      maxlength="2"
      placeholder="mm"
      aria-label={`${ariaLabel} (mês)`}
      {tabindex}
      bind:this={monthEl}
      value={month}
      oninput={onMonthInput}
    />
    <span class="sep">/</span>
    <input
      class="due-part year"
      type="text"
      inputmode="numeric"
      maxlength="4"
      placeholder="aaaa"
      aria-label={`${ariaLabel} (ano)`}
      {tabindex}
      bind:this={yearEl}
      value={year}
      oninput={onYearInput}
    />
    <button
      type="button"
      class="calendar-btn"
      title="Escolher no calendário"
      aria-label="Escolher no calendário"
      {tabindex}
      onclick={openCalendar}
    >
      <Icon name="calendar" size="1.05em" />
    </button>
    <!-- Input nativo mantido renderizado (para `showPicker()`), mas invisível. -->
    <input
      class="calendar-input"
      type="date"
      tabindex="-1"
      aria-hidden="true"
      bind:this={datePickerEl}
      value={value ?? ''}
      onchange={onPickDate}
    />
  </div>
</div>

<style>
  .date-field {
    display: inline-flex;
  }

  .due-row {
    display: flex;
    align-items: center;
    gap: 6px;
    position: relative;
  }

  .due-part {
    width: 46px;
    text-align: center;
    padding: 6px 8px;
  }

  .due-part.year {
    width: 64px;
  }

  .sep {
    color: var(--muted);
  }

  .calendar-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 6px 8px;
    color: var(--muted);
  }

  .calendar-btn:hover {
    color: var(--text);
  }

  /* Versão compacta (cabeçalhos/formulários pequenos). */
  .date-field.compact .due-part {
    width: 30px;
    padding: 2px 4px;
    font-size: 12px;
  }

  .date-field.compact .due-part.year {
    width: 48px;
  }

  .date-field.compact .due-row {
    gap: 3px;
  }

  .date-field.compact .calendar-btn {
    padding: 2px 4px;
  }

  /* Input nativo mantido renderizado (para `showPicker()`), mas invisível. */
  .calendar-input {
    position: absolute;
    left: 0;
    bottom: 0;
    width: 1px;
    height: 1px;
    padding: 0;
    border: none;
    opacity: 0;
    pointer-events: none;
  }
</style>
