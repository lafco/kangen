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
  /** Abre a busca da nota; `prefill` substitui o termo atual. */
  openFind(prefill?: string): boolean;
  /** Fecha a busca e devolve o foco para o texto. */
  closeFind(): void;
  /** Foca o texto na posição do último clique em leitura (ou na informada). */
  focusAt(pos?: number): void;
  /** Rola a nota (leitura sem cursor): linhas negativas sobem. */
  scrollBy(lines: number): void;
  /** Marca/desmarca a linha atual como bookmark; devolve o total. */
  toggleBookmark(): number;
  /** Pula para o bookmark seguinte (1) ou anterior (-1); `null` sem bookmarks. */
  jumpBookmark(direction: 1 | -1): number | null;
  /** Pula para o bookmark da linha da posição dada. */
  jumpBookmarkTo(pos: number): void;
  /** Bookmarks com o texto da linha, para a lista da barra. */
  bookmarkList(): { pos: number; line: string; active: boolean }[];
  getValue(): string;
  getSelection(): string;
  getCurrentLine(): string;
  cursorContext(): NoteEditorCursor | null;
  /** Substitui um trecho e devolve o texto novo (mesmo que o autosave use). */
  replaceRange(from: number, to: number, text: string): string;
  /** Insere um embutido numa linha própria, no cursor. */
  insertBlock(text: string): string;
  /**
   * Põe os marcadores em volta da seleção; sem seleção, deixa o cursor entre
   * eles para digitar o texto formatado. Devolve o texto novo.
   */
  wrapSelection(before: string, after: string): string;
  /** Troca o texto sem disparar o autosave do editor. */
  setValue(text: string): void;
}
