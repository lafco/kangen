/// <reference types="vite/client" />

/** Carimbo do build, injetado pelo `define` do vite.config.ts. */
declare const __KANGEN_BUILD__: string;

/**
 * Ponte da janela própria (`kangen --janela`), injetada pelo servidor antes de
 * a página carregar (ver `PONTE_JS` em `crates/server/src/janela.rs`). Só existe
 * dentro da janela: no navegador `window.kangen` é `undefined`.
 */
interface KangenJanela {
  /** Arrasta a janela (a janela não tem barra do sistema). */
  mover(): void;
  /** Maximiza ou restaura. */
  maximizar(): void;
  /** Redimensiona pela borda indicada. */
  redimensionar(direcao: 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'): void;
}

interface Window {
  kangen?: KangenJanela;
}
