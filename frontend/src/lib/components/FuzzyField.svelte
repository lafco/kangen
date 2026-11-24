<script lang="ts">
  import { rankFuzzy, type FuzzyRow } from '../fuzzy.js';
  import { sheetField } from '../actions';
  import FuzzyMenu from './FuzzyMenu.svelte';

  /**
   * Campo de texto com sugestões "fuzzy" de um catálogo.
   *
   * Diferente do `FuzzySelect`, o texto do campo é o valor: escolher uma
   * sugestão escreve o nome dela, e o que não está no catálogo (uma classe
   * caseira, por exemplo) continua valendo como texto livre. É o que a ficha
   * precisa, onde classe e subclasse são texto e não vínculo.
   */
  interface Suggestion {
    /** Texto que vai para o campo ao escolher. */
    label: string;
    /** Contexto à direita (ex.: a classe de uma subclasse). */
    meta?: string;
    /** Nome alternativo que casa a busca (o do livro em inglês). */
    alt?: string;
  }

  let {
    value = $bindable(''),
    suggestions,
    placeholder = '',
    emptyText = 'Nada encontrado',
    editable = true,
    fieldKey,
    onStart,
    onEnd,
    onPick,
    onFreeText,
  }: {
    value?: string;
    suggestions: Suggestion[];
    placeholder?: string;
    emptyText?: string;
    /** Falso deixa o campo só de leitura e não abre a lista. */
    editable?: boolean;
    /** Chave do campo para a action `sheetField` (`data-field`). */
    fieldKey: string;
    onStart?: () => void;
    onEnd?: () => void;
    /** Chamado ao escolher uma sugestão (não no texto livre). */
    onPick?: (label: string) => void;
    /**
     * Chamado ao escolher o texto livre ("Usar ...").
     *
     * É o que permite à ficha distinguir "escolhi no catálogo" de "digitei algo
     * que o catálogo não tem": o vínculo com o item do catálogo só vale no
     * primeiro caso, e o segundo zera o vínculo.
     */
    onFreeText?: (text: string) => void;
  } = $props();

  const menuId = $props.id();

  let inputEl = $state<HTMLInputElement | null>(null);
  let open = $state(false);
  let active = $state(0);
  /** O que está digitado agora; o menu filtra por ele, não pelo valor antigo. */
  let typed = $state('');

  const matches = $derived(
    rankFuzzy(typed, suggestions, (suggestion) => suggestion.label, 0, (suggestion) => suggestion.alt),
  );

  /** Texto livre: o que foi digitado e não é o nome exato de uma sugestão. */
  const freeText = $derived.by(() => {
    const typedValue = typed.trim();
    if (typedValue === '') return null;
    const known = suggestions.some(
      (suggestion) => suggestion.label.toLowerCase() === typedValue.toLowerCase(),
    );
    return known ? null : typedValue;
  });

  /** Linhas da lista: as sugestões e, por último, "usar o que digitei". */
  type Row = { kind: 'match'; index: number } | { kind: 'free'; text: string };

  const rows = $derived.by<Row[]>(() => {
    const list: Row[] = matches.map((_, index) => ({ kind: 'match', index }));
    if (freeText !== null) list.push({ kind: 'free', text: freeText });
    return list;
  });

  /** As mesmas linhas no formato que o `FuzzyMenu` desenha. */
  const menuRows = $derived.by<FuzzyRow[]>(() =>
    rows.map((row) =>
      row.kind === 'match'
        ? {
            key: matches[row.index].item.label,
            label: matches[row.index].item.label,
            hits: matches[row.index].indices,
            meta: matches[row.index].item.meta,
          }
        : { key: '__free__', label: '', hits: [], action: `Usar "${row.text}"` },
    ),
  );

  function choose(index: number) {
    const row = rows[index];
    if (!row) return;
    const label = row.kind === 'match' ? matches[row.index].item.label : row.text;
    value = label;
    typed = '';
    open = false;
    // Só a escolha do catálogo avisa o pai com o item; texto livre avisa que
    // não é do catálogo, para o pai desfazer o vínculo.
    if (row.kind === 'match') onPick?.(label);
    else onFreeText?.(row.text);
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!editable) return;
      event.preventDefault();
      event.stopPropagation();
      if (!open) {
        // Abrir com a lista inteira: é o jeito de ver o catálogo sem digitar.
        open = true;
        typed = '';
        active = 0;
        return;
      }
      const size = rows.length;
      if (size === 0) return;
      active = (active + (event.key === 'ArrowDown' ? 1 : -1) + size) % size;
      return;
    }

    if (event.key === 'Enter' && open) {
      const row = rows[active];
      if (row) {
        // Enter é da lista: sem isso o campo só seria gravado pela saída.
        event.preventDefault();
        event.stopPropagation();
        choose(active);
      }
      return;
    }

    // Escape só fecha a lista; fechada, o atalho continua sendo da ficha.
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      open = false;
    }
  }

</script>

<div class="fuzzy">
  <input
    bind:this={inputEl}
    bind:value
    use:sheetField={{ key: fieldKey, editable, onStart, onEnd }}
    {placeholder}
    role="combobox"
    aria-expanded={open}
    aria-controls={menuId}
    aria-autocomplete="list"
    autocomplete="off"
    spellcheck="false"
    oninput={() => {
      typed = inputEl?.value ?? '';
      open = editable && typed.trim() !== '';
      active = 0;
    }}
    onblur={() => (open = false)}
    {onkeydown}
  />

  <FuzzyMenu
    anchor={inputEl}
    {open}
    rows={menuRows}
    {active}
    listId={menuId}
    {emptyText}
    onPick={choose}
    onHover={(index) => (active = index)}
  />
</div>

<style>
  .fuzzy input {
    width: 100%;
  }
</style>
