<script lang="ts">
  import { onMount, mount, unmount } from 'svelte';
  import { EditorState, Prec, RangeSetBuilder, StateField } from '@codemirror/state';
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
  import type { NoteEditorCursor, NoteEditorHandle } from '../noteEditor';
  import type { JournalLink } from '../types';

  let {
    value,
    entryId,
    placeholder = '',
    ariaLabel = 'Texto da nota',
    class: className = '',
    onchange,
    onblur,
    onkeydown,
    onready,
    ondestroy,
  }: {
    value: string;
    entryId: string;
    placeholder?: string;
    ariaLabel?: string;
    class?: string;
    onchange?: (value: string) => void;
    onblur?: (value: string) => void;
    /** Retorne `true` para o editor não tratar a tecla (menu, atalhos). */
    onkeydown?: (event: KeyboardEvent) => boolean;
    onready?: (handle: NoteEditorHandle) => void;
    ondestroy?: (handle: NoteEditorHandle) => void;
  } = $props();

  let host: HTMLDivElement;
  let view: EditorView | null = null;
  let ready = $state(false);
  /** Distingue troca de texto externa (troca de nota) de digitação. */
  let applyingExternal = false;
  /** Alvos que tinham embutido no último texto observado. */
  let previousKeys = new Set<string>();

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
    const ranges = state.selection.ranges;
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
      // Mover o cursor troca a linha crua: o campo precisa refazer junto.
      update: (decorations, transaction) =>
        transaction.docChanged || transaction.selection !== undefined
          ? buildDecorations(transaction.state)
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
    setValue(text) {
      if (!view) return;
      applyingExternal = true;
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
      applyingExternal = false;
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
          keymap.of([...defaultKeymap, ...historyKeymap]),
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
                onblur?.(instance.state.doc.toString());
                return false;
              },
            }),
          ),
          field,
          EditorView.atomicRanges.of((editor) => editor.state.field(field)),
          EditorView.updateListener.of((update) => {
            if (!update.docChanged || applyingExternal) return;
            const next = update.state.doc.toString();
            previousKeys = syncLinks(next, previousKeys);
            onchange?.(next);
          }),
        ],
      }),
    });
    view = instance;
    previousKeys = keysOf(value);
    ready = true;
    onready?.(handle);
    return () => {
      instance.destroy();
      view = null;
      ready = false;
      ondestroy?.(handle);
    };
  });

  // Troca de nota/dia: aplica o texto novo sem tratar como digitação.
  $effect(() => {
    if (!ready) return;
    const instance = view;
    if (!instance) return;
    const next = value;
    if (next === instance.state.doc.toString()) return;
    applyingExternal = true;
    instance.dispatch({ changes: { from: 0, to: instance.state.doc.length, insert: next } });
    applyingExternal = false;
    previousKeys = keysOf(next);
  });
</script>

<div class="note-editor {className}" bind:this={host}></div>

<style>
  .note-editor {
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel-2);
    overflow: hidden;
  }

  /* Sem realce de foco na moldura: o cursor do texto já marca onde se escreve. */

  :global(.note-editor .cm-editor) {
    height: 100%;
    background: transparent;
    font-family: ui-monospace, monospace;
    font-size: 13px;
    line-height: 1.6;
  }

  :global(.note-editor .cm-editor.cm-focused) {
    outline: none;
  }

  :global(.note-editor .cm-scroller) {
    overflow: auto;
  }

  :global(.note-editor .cm-content) {
    padding: 7px 9px;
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

  :global(.note-editor .cm-placeholder) {
    color: var(--muted);
  }

  :global(.note-embed-host) {
    display: inline;
  }
</style>
