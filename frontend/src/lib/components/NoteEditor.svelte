<script lang="ts">
  import { onMount, mount, unmount } from 'svelte';
  import {
    Compartment,
    EditorState,
    Prec,
    RangeSetBuilder,
    StateEffect,
    StateField,
    type Range,
  } from '@codemirror/state';
  import {
    Decoration,
    EditorView,
    WidgetType,
    drawSelection,
    keymap,
    placeholder as placeholderExtension,
    type DecorationSet,
  } from '@codemirror/view';
  import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
  import { store } from '../store.svelte.js';
  import NoteEmbed from './NoteEmbed.svelte';
  import {
    linkKind,
    linkTargetId,
    parseNoteTokens,
    tokenKey,
    type NoteToken,
  } from '../noteTokens';
  import { parseBold } from '../noteMarkup';
  import type { NoteEditorCursor, NoteEditorHandle } from '../noteEditor';
  import type { JournalLink } from '../types';

  let {
    value,
    entryId,
    placeholder = '',
    ariaLabel = 'Texto da nota',
    readonly = false,
    bookmarks = [],
    class: className = '',
    onchange,
    onblur,
    onkeydown,
    onbookmarks,
    onready,
    ondestroy,
  }: {
    value: string;
    entryId: string;
    placeholder?: string;
    ariaLabel?: string;
    /** Modo leitura: sem caret e sem digitação; embutidos sempre renderizados. */
    readonly?: boolean;
    /** Posições (em caracteres) dos bookmarks salvos da nota. */
    bookmarks?: number[];
    class?: string;
    onchange?: (value: string) => void;
    onblur?: (value: string) => void;
    /** Retorne `true` para o editor não tratar a tecla (menu, atalhos). */
    onkeydown?: (event: KeyboardEvent) => boolean;
    /** Bookmark marcado, desmarcado ou deslocado por uma edição. */
    onbookmarks?: (positions: number[]) => void;
    onready?: (handle: NoteEditorHandle) => void;
    ondestroy?: (handle: NoteEditorHandle) => void;
  } = $props();

  let host: HTMLDivElement;
  let view: EditorView | null = null;
  let ready = $state(false);

  // --- Modo leitura ---------------------------------------------------------

  /** Compartimento do modo: trocar leitura/edição reconfigura sem recriar a view. */
  const modeCompartment = new Compartment();

  /** Posição do último clique em leitura: onde o editor abre ao voltar a editar. */
  let readPos = 0;
  /** Pedido de foco feito em leitura: aplicado quando o modo edição volta. */
  let pendingFocus: number | null = null;

  /**
   * Espelho do modo no estado do editor: os embutidos são decorados a partir
   * dele (em leitura tudo aparece renderizado, mesmo com a seleção em cima).
   */
  const readOnlyField = StateField.define<boolean>({
    create: (state) => !state.facet(EditorView.editable),
    update: (_, transaction) => !transaction.state.facet(EditorView.editable),
  });

  // --- Bookmarks ------------------------------------------------------------

  /** Pontos de retorno da nota: posições ordenadas e o último visitado. */
  interface BookmarkState {
    positions: readonly number[];
    active: number | null;
  }

  const setBookmarksEffect = StateEffect.define<BookmarkState>();

  const bookmarkField = StateField.define<BookmarkState>({
    create: () => ({ positions: normalize(bookmarks), active: null }),
    update: (state, transaction) => {
      for (const effect of transaction.effects) {
        if (effect.is(setBookmarksEffect)) return effect.value;
      }
      if (!transaction.docChanged) return state;
      // Nota apagada inteira: não sobra linha para onde voltar.
      if (transaction.newDoc.length === 0) return { positions: [], active: null };
      // Editar texto antes de um bookmark empurra a marca junto: ela aponta
      // para o mesmo trecho da nota, não para o mesmo número de caractere.
      return {
        positions: state.positions
          .map((pos) => transaction.changes.mapPos(pos, 1))
          .sort((a, b) => a - b),
        active:
          state.active === null ? null : transaction.changes.mapPos(state.active, 1),
      };
    },
  });

  /** Posições válidas, sem repetição e em ordem. */
  function normalize(positions: readonly number[]): number[] {
    return [...new Set(positions.filter((pos) => Number.isFinite(pos) && pos >= 0))].sort(
      (a, b) => a - b,
    );
  }

  /** A linha de cada bookmark, com uma faixa na margem do texto. */
  const bookmarkDecorations = EditorView.decorations.compute(
    [bookmarkField, 'doc'],
    (state) => {
      const { positions, active } = state.field(bookmarkField);
      const marks: Range<Decoration>[] = [];
      for (const pos of positions) {
        const line = state.doc.lineAt(Math.min(pos, state.doc.length));
        marks.push(
          Decoration.line({
            class:
              pos === active ? 'cm-bookmark-line cm-bookmark-active' : 'cm-bookmark-line',
          }).range(line.from),
        );
      }
      return Decoration.set(marks, true);
    },
  );

  /**
   * Marca do bookmark: uma seta na margem direita da linha, desenhada por CSS a
   * partir da classe posta na decoração (`::after`), sem widget nem gutter.
   */

  /** Grava o que o editor mostra: o conteúdo e as posições atuais dos bookmarks. */
  let bookmarkTimer: ReturnType<typeof setTimeout> | null = null;
  /** Último estado enviado ao servidor (evita PATCH sem mudança). */
  let savedBookmarks = '';

  function flushBookmarks() {
    if (bookmarkTimer) clearTimeout(bookmarkTimer);
    bookmarkTimer = null;
    if (!view) return;
    const positions = [...view.state.field(bookmarkField).positions];
    const serialized = JSON.stringify(positions);
    if (serialized === savedBookmarks) return;
    savedBookmarks = serialized;
    onbookmarks?.(positions);
  }

  function scheduleBookmarks() {
    if (bookmarkTimer) clearTimeout(bookmarkTimer);
    bookmarkTimer = setTimeout(flushBookmarks, 800);
  }

  /** Onde o leitor está: o cursor na edição, o último clique na leitura. */
  function bookmarkAnchor(instance: EditorView): number {
    const raw = instance.state.facet(EditorView.editable)
      ? instance.state.selection.main.head
      : readPos;
    return Math.min(raw, instance.state.doc.length);
  }

  /** Lista dos bookmarks com o texto da linha, para escolher onde pular. */
  function bookmarkList(): { pos: number; line: string; active: boolean }[] {
    const instance = view;
    if (!instance) return [];
    const { positions, active } = instance.state.field(bookmarkField);
    return positions.map((pos) => {
      const line = instance.state.doc.lineAt(Math.min(pos, instance.state.doc.length));
      return { pos: line.from, line: line.text.trim(), active: pos === active };
    });
  }

  /** Pula direto para o bookmark de uma posição (a lista da barra). */
  function jumpBookmarkTo(pos: number) {
    const instance = view;
    if (!instance) return;
    const state = instance.state.field(bookmarkField);
    const line = instance.state.doc.lineAt(Math.min(pos, instance.state.doc.length));
    if (!state.positions.some((candidate) => instance.state.doc.lineAt(Math.min(candidate, instance.state.doc.length)).from === line.from)) {
      return;
    }
    readPos = line.from;
    instance.dispatch({
      effects: [
        setBookmarksEffect.of({ positions: state.positions, active: line.from }),
        EditorView.scrollIntoView(line.from, { y: 'center' }),
      ],
    });
  }

  /** Marca/desmarca a linha do leitor; devolve quantos bookmarks sobraram. */
  function toggleBookmark(): number {
    const instance = view;
    if (!instance) return 0;
    const state = instance.state.field(bookmarkField);
    const line = instance.state.doc.lineAt(bookmarkAnchor(instance));
    const existing = state.positions.find(
      (pos) => instance.state.doc.lineAt(Math.min(pos, instance.state.doc.length)).from === line.from,
    );
    const positions =
      existing === undefined
        ? normalize([...state.positions, line.from])
        : state.positions.filter((pos) => pos !== existing);
    instance.dispatch({
      effects: setBookmarksEffect.of({
        positions,
        active: existing === undefined ? line.from : null,
      }),
    });
    flushBookmarks();
    return positions.length;
  }

  /**
   * Pula para o bookmark seguinte (1) ou anterior (-1), em ciclo. Sai do
   * último salto feito, não do cursor: dois toques na tecla andam dois pontos.
   */
  function jumpBookmark(direction: 1 | -1): number | null {
    const instance = view;
    if (!instance) return null;
    const state = instance.state.field(bookmarkField);
    if (state.positions.length === 0) return null;
    const from = state.active ?? bookmarkAnchor(instance);
    const target =
      direction > 0
        ? (state.positions.find((pos) => pos > from) ?? state.positions[0])
        : ([...state.positions].reverse().find((pos) => pos < from) ??
          state.positions[state.positions.length - 1]);
    // Na leitura não há cursor: o ponto do salto vira a posição do leitor.
    readPos = target;
    instance.dispatch({
      effects: [
        setBookmarksEffect.of({ positions: state.positions, active: target }),
        EditorView.scrollIntoView(target, { y: 'center' }),
      ],
    });
    return target;
  }

  // --- Busca na nota (`/` em leitura, `Ctrl+F` no editor) --------------------

  /** Um trecho que casa o termo da busca, na ordem do texto. */
  interface Found {
    from: number;
    to: number;
  }

  let findOpen = $state(false);
  let findQuery = $state('');
  let findMatches = $state<Found[]>([]);
  let findIndex = $state(0);
  let findInput = $state<HTMLInputElement | null>(null);

  /** Termo e ocorrência em foco vivem no estado do editor: o destaque é
   * recalculado a cada edição, sem o componente redesenhar a cada tecla. */
  const setFindEffect = StateEffect.define<{ query: string; current: number }>();

  const findField = StateField.define<{ query: string; current: number }>({
    create: () => ({ query: '', current: 0 }),
    update: (state, transaction) => {
      for (const effect of transaction.effects) {
        if (effect.is(setFindEffect)) return effect.value;
      }
      return state;
    },
  });

  /** Ocorrências do termo, sem distinguir maiúsculas e sem sobreposição. */
  function matchesOf(state: EditorState, query: string): Found[] {
    const needle = query.trim().toLowerCase();
    if (!needle) return [];
    const haystack = state.doc.toString().toLowerCase();
    const matches: Found[] = [];
    let at = haystack.indexOf(needle);
    while (at !== -1) {
      matches.push({ from: at, to: at + needle.length });
      at = haystack.indexOf(needle, at + needle.length);
    }
    return matches;
  }

  /** Todas as ocorrências realçadas; a do índice em foco ganha o accent cheio. */
  const findDecorations = EditorView.decorations.compute(
    [findField, 'doc'],
    (state) => {
      const { query, current } = state.field(findField);
      const builder = new RangeSetBuilder<Decoration>();
      matchesOf(state, query).forEach((match, index) => {
        builder.add(
          match.from,
          match.to,
          Decoration.mark({ class: index === current ? 'cm-find-current' : 'cm-find' }),
        );
      });
      return builder.finish();
    },
  );
  /** Distingue troca de texto externa (troca de nota) de digitação. */
  let applyingExternal = false;
  /**
   * Último texto digitado aqui que o servidor ainda não devolveu. Enquanto ele
   * existir, um valor externo diferente é eco atrasado: a recarga que o
   * WebSocket dispara depois de cada autosave traz o que estava salvo antes da
   * última tecla. Aplicar isso reescreve a nota e joga a tela para o topo.
   */
  let localText: string | null = null;
  /** Alvos que tinham embutido no último texto observado. */
  let previousKeys = new Set<string>();

  /**
   * Troca o texto mexendo só no trecho que mudou. Substituir o documento
   * inteiro perde o cursor e leva a viewport para o começo da nota.
   */
  function replaceDoc(instance: EditorView, text: string): void {
    const current = instance.state.doc.toString();
    const max = Math.min(current.length, text.length);
    let from = 0;
    while (from < max && current.charCodeAt(from) === text.charCodeAt(from)) from += 1;
    let toCurrent = current.length;
    let toText = text.length;
    while (
      toCurrent > from &&
      toText > from &&
      current.charCodeAt(toCurrent - 1) === text.charCodeAt(toText - 1)
    ) {
      toCurrent -= 1;
      toText -= 1;
    }
    instance.dispatch({
      changes: { from, to: toCurrent, insert: text.slice(from, toText) },
    });
  }

  function keysOf(text: string): Set<string> {
    return new Set(parseNoteTokens(text).map((token) => tokenKey(token.kind, token.id)));
  }

  function keyOfLink(link: JournalLink): string {
    const kind = linkKind(link);
    const id = linkTargetId(link);
    return kind ? tokenKey(kind, id) : '';
  }

  /** Remove o vínculo dos embutidos que desapareceram do texto. */
  function syncLinks(next: string, previous: Set<string>): Set<string> {
    const current = keysOf(next);
    for (const key of previous) {
      if (current.has(key)) continue;
      const link = store.linksOfEntry(entryId).find((candidate) => keyOfLink(candidate) === key);
      if (link) void store.unlinkEntry(link.id);
    }
    return current;
  }

  /**
   * Recalcula as ocorrências e leva o destaque ao índice pedido, sem mexer no
   * cursor (sair da busca devolve quem procurava exatamente onde estava).
   */
  function syncFind(index = findIndex, scroll = true) {
    const instance = view;
    if (!instance) return;
    const matches = matchesOf(instance.state, findQuery);
    findMatches = matches;
    findIndex =
      matches.length === 0
        ? 0
        : ((index % matches.length) + matches.length) % matches.length;
    const effects: StateEffect<unknown>[] = [
      setFindEffect.of({ query: findQuery, current: findIndex }),
    ];
    if (scroll && matches[findIndex]) {
      effects.push(EditorView.scrollIntoView(matches[findIndex].from, { y: 'center' }));
    }
    instance.dispatch({ effects });
  }

  /** Abre a barra de busca (e já leva o termo atual, se houver seleção). */
  function openFind(prefill?: string) {
    if (!view) return false;
    findOpen = true;
    if (prefill !== undefined) findQuery = prefill;
    else if (!findQuery) findQuery = view.state.sliceDoc(
      view.state.selection.main.from,
      view.state.selection.main.to,
    );
    syncFind(0);
    // O input nasce no mesmo ciclo do `{#if}`: o foco espera ele existir.
    queueMicrotask(() => {
      findInput?.focus();
      findInput?.select();
    });
    return true;
  }

  /** Fecha a busca e devolve o foco para a nota. */
  function closeFind() {
    findOpen = false;
    findMatches = [];
    findIndex = 0;
    view?.dispatch({ effects: setFindEffect.of({ query: '', current: 0 }) });
    view?.focus();
  }

  /** Teclas dentro da barra: Enter anda, Esc fecha sem chegar ao editor. */
  function onFindKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeFind();
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      syncFind(findIndex + (event.shiftKey ? -1 : 1));
      return;
    }
    if (event.key === 'F3') {
      event.preventDefault();
      syncFind(findIndex + (event.shiftKey ? -1 : 1));
      return;
    }
    // Com o foco na busca, as teclas da nota são do editor: sem isto o
    // `Ctrl+D` abriria o bookmark do navegador.
    if (event.metaKey || event.ctrlKey) {
      const key = event.key.toLowerCase();
      if (key === 'd') {
        event.preventDefault();
        toggleBookmark();
      } else if (key === 'f') {
        event.preventDefault();
      }
    }
  }

  function removeToken(instance: EditorView, token: NoteToken) {
    const text = instance.state.doc.toString();
    const candidates = parseNoteTokens(text).filter(
      (candidate) => candidate.kind === token.kind && candidate.id === token.id,
    );
    if (candidates.length === 0) return;
    // Os deslocamentos do widget podem estar defasados; apaga o token mais
    // próximo da posição original.
    const found = candidates.reduce((best, candidate) =>
      Math.abs(candidate.from - token.from) < Math.abs(best.from - token.from) ? candidate : best,
    );
    const line = instance.state.doc.lineAt(found.from);
    const alone = line.text.trim() === found.raw;
    let from = found.from;
    let to = found.to;
    if (alone) {
      to = line.to;
      if (to < instance.state.doc.length) to += 1;
      else if (line.from > 0) from = line.from - 1;
    } else if (
      text.slice(to, to + 1) === ' ' &&
      (from === 0 || /\s/.test(text.slice(from - 1, from)))
    ) {
      // Embutido no meio do texto: sai junto o espaço que sobraria de um lado.
      to += 1;
    }
    instance.dispatch({
      changes: { from, to, insert: '' },
      selection: { anchor: Math.min(from, instance.state.doc.length) },
    });
    instance.focus();
  }

  class EmbedWidget extends WidgetType {
    readonly owner: string;
    readonly token: NoteToken;

    constructor(owner: string, token: NoteToken) {
      super();
      this.owner = owner;
      this.token = token;
    }

    eq(other: WidgetType): boolean {
      return (
        other instanceof EmbedWidget &&
        other.owner === this.owner &&
        other.token.kind === this.token.kind &&
        other.token.id === this.token.id
      );
    }

    toDOM(instance: EditorView): HTMLElement {
      const dom = document.createElement('span');
      dom.className = 'note-embed-host';
      const app = mount(NoteEmbed, {
        target: dom,
        props: {
          kind: this.token.kind,
          id: this.token.id,
          label: this.token.label,
          entryId: this.owner,
          onremove: () => removeToken(instance, this.token),
        },
      });
      (dom as HTMLElement & { __noteApp?: ReturnType<typeof mount> }).__noteApp = app;
      return dom;
    }

    destroy(dom: HTMLElement): void {
      const app = (dom as HTMLElement & { __noteApp?: ReturnType<typeof mount> }).__noteApp;
      if (app) unmount(app);
    }

    /** O clique nos botões do embutido não deve mover o cursor do editor. */
    ignoreEvent(): boolean {
      return true;
    }
  }

  function buildDecorations(state: EditorState): DecorationSet {
    const builder = new RangeSetBuilder<Decoration>();
    // Em leitura não há cursor: nada de revelar o texto cru do embutido.
    const ranges = state.field(readOnlyField) ? [] : state.selection.ranges;
    for (const token of parseNoteTokens(state.doc.toString())) {
      // Como no Obsidian, o texto cru (`![[card:…]]`) aparece para editar: aqui
      // ele volta quando o cursor encosta no embutido — é onde as setas param,
      // já que o embutido é atômico — ou quando a seleção o cobre. A linha com o
      // cursor mas longe do embutido continua renderizada: o token carrega o
      // uuid e revelá-lo a cada clique na linha empurraria o texto.
      const touching = ranges.some(
        (range) => range.from <= token.to && range.to >= token.from,
      );
      if (touching) continue;
      builder.add(
        token.from,
        token.to,
        // Inline: o embutido é uma palavra no meio do texto da nota.
        Decoration.replace({ widget: new EmbedWidget(entryId, token) }),
      );
    }
    return builder.finish();
  }

  function tokenField(): StateField<DecorationSet> {
    return StateField.define<DecorationSet>({
      create: (state) => buildDecorations(state),
      // Mover o cursor troca a linha crua: o campo precisa refazer junto. Trocar
      // de modo também (o cru volta a aparecer ao entrar em edição).
      update: (decorations, transaction) =>
        transaction.docChanged ||
        transaction.selection !== undefined ||
        transaction.startState.field(readOnlyField) !== transaction.state.field(readOnlyField)
          ? buildDecorations(transaction.state)
          : decorations,
      provide: (field) => EditorView.decorations.from(field),
    });
  }

  /**
   * Negrito: o texto de `**trecho**` aparece em negrito e os marcadores somem.
   * Ao encostar o cursor (ou a seleção) no trecho, o cru volta — é ali que se
   * apaga o negrito, do mesmo jeito que no embutido.
   */
  function buildBold(state: EditorState): DecorationSet {
    // Em leitura não há cursor: os marcadores ficam sempre escondidos.
    const ranges = state.field(readOnlyField) ? [] : state.selection.ranges;
    const marks: Range<Decoration>[] = [];
    for (const span of parseBold(state.doc.toString())) {
      const touching = ranges.some(
        (range) => range.from <= span.closeTo && range.to >= span.openFrom,
      );
      if (touching) {
        // Marcador à vista, em tom secundário: dá para apagar o `**` no texto.
        const marker = Decoration.mark({ class: 'cm-bold-marker' });
        marks.push(marker.range(span.openFrom, span.openTo));
        marks.push(Decoration.mark({ class: 'cm-bold' }).range(span.from, span.to));
        marks.push(marker.range(span.closeFrom, span.closeTo));
        continue;
      }
      marks.push(Decoration.replace({}).range(span.openFrom, span.openTo));
      marks.push(Decoration.mark({ class: 'cm-bold' }).range(span.from, span.to));
      marks.push(Decoration.replace({}).range(span.closeFrom, span.closeTo));
    }
    return Decoration.set(marks, true);
  }

  function boldField(): StateField<DecorationSet> {
    return StateField.define<DecorationSet>({
      create: (state) => buildBold(state),
      update: (decorations, transaction) =>
        transaction.docChanged ||
        transaction.selection !== undefined ||
        transaction.startState.field(readOnlyField) !== transaction.state.field(readOnlyField)
          ? buildBold(transaction.state)
          : decorations,
      provide: (field) => EditorView.decorations.from(field),
    });
  }

  function cursorContext(): NoteEditorCursor | null {
    if (!view) return null;
    const head = view.state.selection.main.head;
    const line = view.state.doc.lineAt(head);
    const coords = view.coordsAtPos(head);
    return {
      pos: head,
      lineStart: line.from,
      line: view.state.sliceDoc(line.from, head),
      top: coords?.top ?? 0,
      left: coords?.left ?? 0,
    };
  }

  const handle: NoteEditorHandle = {
    focus(end = false) {
      if (!view) return;
      view.focus();
      if (end) {
        const length = view.state.doc.length;
        view.dispatch({ selection: { anchor: length } });
      }
    },
    openFind(prefill) {
      return openFind(prefill);
    },
    closeFind,
    focusAt(pos) {
      if (!view) return;
      const target = Math.max(0, Math.min(pos ?? readPos, view.state.doc.length));
      // Em leitura o texto não recebe foco: o pedido espera a edição voltar.
      if (!view.state.facet(EditorView.editable)) {
        readPos = target;
        pendingFocus = target;
        return;
      }
      view.dispatch({
        selection: { anchor: target },
        effects: EditorView.scrollIntoView(target, { y: 'center' }),
      });
      view.focus();
    },
    scrollBy(lines) {
      if (!view) return;
      view.scrollDOM.scrollBy({ top: lines * view.defaultLineHeight, behavior: 'auto' });
    },
    toggleBookmark,
    jumpBookmark,
    jumpBookmarkTo,
    bookmarkList,
    blur() {
      view?.contentDOM.blur();
    },
    getValue() {
      return view?.state.doc.toString() ?? value;
    },
    getSelection() {
      if (!view) return '';
      const range = view.state.selection.main;
      return view.state.sliceDoc(range.from, range.to);
    },
    getCurrentLine() {
      if (!view) return '';
      return view.state.doc.lineAt(view.state.selection.main.head).text;
    },
    cursorContext,
    replaceRange(from, to, text) {
      if (!view) return value;
      view.dispatch({
        changes: { from, to, insert: text },
        selection: { anchor: from + text.length },
      });
      view.focus();
      return view.state.doc.toString();
    },
    insertBlock(text) {
      if (!view) return value;
      const pos = view.state.selection.main.head;
      const before = pos > 0 ? view.state.sliceDoc(pos - 1, pos) : '\n';
      const after = pos < view.state.doc.length ? view.state.sliceDoc(pos, pos + 1) : '';
      const prefix = before === '\n' ? '' : '\n';
      const suffix = after === '\n' ? '' : '\n';
      const inserted = `${prefix}${text}${suffix}`;
      view.dispatch({
        changes: { from: pos, to: pos, insert: inserted },
        selection: { anchor: pos + inserted.length },
      });
      view.focus();
      return view.state.doc.toString();
    },
    wrapSelection(before, after) {
      if (!view) return value;
      const range = view.state.selection.main;
      const selected = view.state.sliceDoc(range.from, range.to);
      view.dispatch({
        changes: { from: range.from, to: range.to, insert: `${before}${selected}${after}` },
        // Sem seleção, o cursor fica entre os marcadores, pronto para digitar.
        selection: selected
          ? {
              anchor: range.from + before.length,
              head: range.from + before.length + selected.length,
            }
          : { anchor: range.from + before.length },
      });
      view.focus();
      return view.state.doc.toString();
    },
    setValue(text) {
      if (!view) return;
      applyingExternal = true;
      replaceDoc(view, text);
      applyingExternal = false;
      localText = text;
      previousKeys = keysOf(text);
    },
  };

  onMount(() => {
    const field = tokenField();
    const instance = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: value,
        extensions: [
          history(),
          drawSelection(),
          // Sem isto o CodeMirror desenha cursor e seleção com as cores do tema
          // claro dele (caret preto, seleção lavanda) por cima do tema escuro.
          EditorView.darkTheme.of(true),
          EditorView.lineWrapping,
          placeholderExtension(placeholder),
          EditorView.contentAttributes.of({ 'aria-label': ariaLabel, spellcheck: 'false' }),
          modeCompartment.of([
            EditorState.readOnly.of(readonly),
            EditorView.editable.of(!readonly),
          ]),
          // Em leitura o texto não recebe cursor: o clique só registra o ponto
          // para onde o editor abre ao voltar a editar.
          EditorView.domEventHandlers({
            mousedown(event, editor) {
              if (!editor.state.field(readOnlyField)) return false;
              const pos = editor.posAtCoords({ x: event.clientX, y: event.clientY });
              if (pos !== null) readPos = pos;
              return false;
            },
          }),
          keymap.of([
            // `Ctrl+F` é da busca da nota: em vez da do navegador.
            {
              key: 'Mod-f',
              run: () => {
                openFind();
                return true;
              },
              preventDefault: true,
            },
            ...defaultKeymap,
            ...historyKeymap,
          ]),
          // Antes do keymap: com o menu aberto, as setas e o Enter são dele.
          Prec.highest(
            EditorView.domEventHandlers({
              keydown(event) {
                const handled = onkeydown?.(event) ?? false;
                if (handled) event.preventDefault();
                else if (event.key === 'Escape') {
                  event.preventDefault();
                  instance.contentDOM.blur();
                  return true;
                }
                return handled;
              },
              blur() {
                flushBookmarks();
                onblur?.(instance.state.doc.toString());
                return false;
              },
            }),
          ),
          field,
          boldField(),
          readOnlyField,
          bookmarkField,
          bookmarkDecorations,
          findField,
          findDecorations,
          EditorView.atomicRanges.of((editor) => editor.state.field(field)),
          EditorView.updateListener.of((update) => {
            if (!update.docChanged || applyingExternal) return;
            const next = update.state.doc.toString();
            localText = next;
            previousKeys = syncLinks(next, previousKeys);
            onchange?.(next);
            // A nota mudou debaixo da busca (embutido removido, troca externa
            // de nota): a contagem acompanha.
            if (findOpen) findMatches = matchesOf(update.state, findQuery);
            // Edição antes de um bookmark desloca a marca: salva em seguida.
            if (
              update.startState.field(bookmarkField) !== update.state.field(bookmarkField)
            ) {
              scheduleBookmarks();
            }
          }),
        ],
      }),
    });
    view = instance;
    // Em leitura o clique registra a posição; sem clique, o cursor é o ponto.
    readPos = instance.state.selection.main.head;
    savedBookmarks = JSON.stringify(normalize(bookmarks));
    previousKeys = keysOf(value);
    ready = true;
    onready?.(handle);
    return () => {
      flushBookmarks();
      instance.destroy();
      view = null;
      ready = false;
      ondestroy?.(handle);
    };
  });

  // Bookmarks vindos de fora (outro aparelho, recarga): aplica só quando o
  // valor é novo de verdade. O eco do que nós gravamos, e a lista antiga que
  // chega enquanto a edição corre, não podem desfazer as posições já mapeadas
  // pelo texto.
  $effect(() => {
    if (!ready) return;
    const instance = view;
    if (!instance) return;
    const incoming = JSON.stringify(normalize(bookmarks));
    if (incoming === savedBookmarks) return;
    const current = JSON.stringify(instance.state.field(bookmarkField).positions);
    savedBookmarks = incoming;
    if (incoming === current) return;
    instance.dispatch({
      effects: setBookmarksEffect.of({ positions: JSON.parse(incoming), active: null }),
    });
  });

  // Troca de modo: reconfigura o compartimento e esconde o caret em leitura.
  $effect(() => {
    if (!ready) return;
    const instance = view;
    if (!instance) return;
    const mode = readonly;
    if (!instance.state.facet(EditorView.editable) === mode) return;
    instance.dispatch({
      effects: modeCompartment.reconfigure([
        EditorState.readOnly.of(mode),
        EditorView.editable.of(!mode),
      ]),
    });
    // Voltou a editar: o foco pedido em leitura (Enter, `e` ou o botão) entra
    // aqui, no ponto do último clique.
    if (!mode && pendingFocus !== null) {
      const target = Math.min(pendingFocus, instance.state.doc.length);
      pendingFocus = null;
      instance.dispatch({
        selection: { anchor: target },
        effects: EditorView.scrollIntoView(target, { y: 'center' }),
      });
      instance.focus();
    }
  });

  // Troca de nota/dia: aplica o texto novo sem tratar como digitação.
  $effect(() => {
    if (!ready) return;
    const instance = view;
    if (!instance) return;
    const next = value;
    if (next === instance.state.doc.toString()) {
      // O servidor alcançou o que foi digitado: não há mais eco atrasado pendente.
      localText = null;
      return;
    }
    // Texto digitado aqui que ainda não voltou do servidor: o valor de fora é
    // mais velho e não pode desfazer a edição nem mexer na tela.
    if (localText !== null) return;
    // Com o foco no texto, quem manda é quem digita. A recarga do WebSocket
    // pode chegar depois que o eco confirmou o texto (GET lento) e mesmo assim
    // trazer uma versão anterior ao que já foi digitado.
    if (instance.hasFocus) return;
    applyingExternal = true;
    replaceDoc(instance, next);
    applyingExternal = false;
    previousKeys = keysOf(next);
  });
</script>

<div class="note-editor {className}" class:reading={readonly} class:finding={findOpen} bind:this={host}>
  {#if findOpen}
    <div class="find-bar" role="search">
      <input
        bind:this={findInput}
        class="find-input"
        value={findQuery}
        placeholder="Buscar na nota…"
        aria-label="Buscar na nota"
        spellcheck="false"
        oninput={(event) => {
          findQuery = event.currentTarget.value;
          syncFind(0);
        }}
        onkeydown={onFindKeydown}
      />
      <span class="find-count" aria-live="polite">
        {findMatches.length ? `${findIndex + 1}/${findMatches.length}` : '0/0'}
      </span>
      <button
        class="find-step"
        title="Ocorrência anterior (Shift+Enter)"
        aria-label="Ocorrência anterior"
        disabled={findMatches.length === 0}
        onclick={() => syncFind(findIndex - 1)}
      >
        ‹
      </button>
      <button
        class="find-step"
        title="Próxima ocorrência (Enter)"
        aria-label="Próxima ocorrência"
        disabled={findMatches.length === 0}
        onclick={() => syncFind(findIndex + 1)}
      >
        ›
      </button>
      <button class="find-step" title="Fechar (Esc)" aria-label="Fechar a busca" onclick={closeFind}>
        ×
      </button>
    </div>
  {/if}
</div>

<style>
  .note-editor {
    position: relative;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel-2);
    overflow: hidden;
    /* Seta do bookmark (máscara; a cor vem do accent do tema). */
    --bookmark-arrow: url("data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M7 5l9 7-9 7' fill='none' stroke='black' stroke-width='5.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
  }

  /* Busca flutuante no canto: não empurra o texto que se está lendo. */
  .find-bar {
    position: absolute;
    top: 4px;
    right: 6px;
    z-index: 10;
    display: flex;
    align-items: center;
    gap: 3px;
    padding: 2px 4px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--panel);
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
  }

  .find-input {
    width: 168px;
    padding: 2px 4px;
    border: 0;
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: 12px;
  }

  .find-input:focus {
    outline: none;
  }

  .find-count {
    flex: none;
    min-width: 34px;
    color: var(--muted);
    font-size: 11px;
    text-align: right;
  }

  .find-step {
    flex: none;
    padding: 0 4px;
    border: 0;
    background: transparent;
    color: var(--muted);
    font: inherit;
    font-size: 14px;
    line-height: 1.4;
    cursor: pointer;
  }

  .find-step:hover:not(:disabled) {
    color: var(--text);
  }

  .find-step:disabled {
    opacity: 0.4;
    cursor: default;
  }

  /* Livro marcado: seta na margem direita da linha, fora do texto. */
  :global(.note-editor .cm-bookmark-line) {
    position: relative;
  }

  :global(.note-editor .cm-bookmark-line::after) {
    content: '';
    position: absolute;
    right: -17px;
    top: 0.32em;
    width: 13px;
    height: 13px;
    background: color-mix(in srgb, var(--accent) 60%, transparent);
    /* Seta gordinha de pontas arredondadas; a cor vem do accent do tema. */
    -webkit-mask: var(--bookmark-arrow) no-repeat center / contain;
    mask: var(--bookmark-arrow) no-repeat center / contain;
    pointer-events: none;
  }

  :global(.note-editor .cm-bookmark-line.cm-bookmark-active) {
    background: color-mix(in srgb, var(--accent) 8%, transparent);
  }

  :global(.note-editor .cm-bookmark-line.cm-bookmark-active::after) {
    background: var(--accent);
    filter: drop-shadow(0 0 5px color-mix(in srgb, var(--accent) 75%, transparent));
  }

  /* Ocorrências da busca: todas marcadas, a atual com o accent cheio. */
  :global(.note-editor .cm-find) {
    background: color-mix(in srgb, var(--accent) 22%, transparent);
    border-radius: 2px;
  }

  :global(.note-editor .cm-find-current) {
    background: color-mix(in srgb, var(--accent) 45%, transparent);
    box-shadow: 0 0 0 1px var(--accent);
    border-radius: 2px;
  }

  /* Foco na moldura: o CodeMirror esconde o contorno dele, então o anel padrão
     do app é desenhado aqui — mesmo traço de 2px sobre a borda. */
  .note-editor:focus-within {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  :global(.note-editor .cm-editor) {
    height: 100%;
    background: transparent;
    font-family: ui-monospace, monospace;
    font-size: 13px;
    line-height: 1.6;
  }

  /* A barra flutua no alto: com a busca aberta o texto desce para não ficar
     debaixo dela na primeira linha. */
  .note-editor.finding :global(.cm-content) {
    padding-top: 30px;
  }

  /* Leitura: sem caret nem seleção desenhada pelo CodeMirror; o texto se
     seleciona e se copia como numa página. */
  .note-editor.reading :global(.cm-cursor),
  .note-editor.reading :global(.cm-dropCursor) {
    display: none;
  }

  :global(.note-editor .cm-editor.cm-focused) {
    outline: none;
  }

  :global(.note-editor .cm-scroller) {
    overflow: auto;
  }

  /* Margem direita reservada para a seta do bookmark: ela fica ao lado do
     texto, sem cobrir a última palavra de uma linha comprida. */
  :global(.note-editor .cm-content) {
    padding: 7px 26px 7px 9px;
  }

  /* O CodeMirror desenha o cursor e a seleção com as cores do tema claro
     (caret preto, seleção lavanda): no tema escuro o cursor some. Daqui saem
     um caret de 2px na cor do texto e uma seleção no tom do accent. */
  :global(.note-editor .cm-cursor),
  :global(.note-editor .cm-dropCursor) {
    border-left: 2px solid var(--text) !important;
    margin-left: -1px;
  }

  :global(.note-editor .cm-selectionBackground) {
    background: color-mix(in srgb, var(--accent) 32%, transparent) !important;
  }

  :global(.note-editor .cm-line) {
    padding: 0;
  }

  /* Negrito da nota: `**trecho**` aparece como negrito, com os marcadores
     escondidos; encostar o cursor devolve o cru, em tom secundário. */
  :global(.note-editor .cm-bold) {
    font-weight: 700;
  }

  :global(.note-editor .cm-bold-marker) {
    color: var(--muted);
  }

  :global(.note-editor .cm-placeholder) {
    color: var(--muted);
  }

  :global(.note-embed-host) {
    display: inline;
  }
</style>
