/** Contexto do cursor para o menu de `/` e `@` das notas. */
export interface NoteEditorCursor {
  pos: number;
  lineStart: number;
  /** Texto da linha desde o começo até o cursor. */
  line: string;
  /** Coordenadas do cursor na viewport (o menu é `position: fixed`). */
  top: number;
  left: number;
}

/** O que o `Journal` e a sessão precisam do editor para os botões e o menu. */
export interface NoteEditorHandle {
  focus(end?: boolean): void;
  blur(): void;
  getValue(): string;
  getSelection(): string;
  getCurrentLine(): string;
  cursorContext(): NoteEditorCursor | null;
  /** Substitui um trecho e devolve o texto novo (mesmo que o autosave use). */
  replaceRange(from: number, to: number, text: string): string;
  /** Insere um embutido numa linha própria, no cursor. */
  insertBlock(text: string): string;
  /** Troca o texto sem disparar o autosave do editor. */
  setValue(text: string): void;
}
