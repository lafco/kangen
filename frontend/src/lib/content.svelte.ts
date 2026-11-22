/**
 * Idioma do conteúdo do RPG — e o único lugar que decide qual texto aparece.
 *
 * Isto **não** é i18n da interface: a interface do kangen é em português,
 * ponto. O que alterna é o conteúdo do livro, que existe nos dois idiomas: o
 * banco guarda o original em inglês (é o que o import lê) e a tradução em
 * `translation`, com a mesma forma.
 *
 * Com `pt` (o padrão) a tela mostra a tradução e cai no inglês no que ainda não
 * foi traduzido; com `en` mostra sempre o texto do livro. Todo texto de catálogo
 * passa por `pick`/`mergeBlocks`, então o interruptor vale de uma vez para
 * monstro, magia, item, talento, classe, espécie e antecedente.
 *
 * O estado é por dispositivo: `settings.svelte.ts` grava e restaura junto das
 * outras preferências, no localStorage.
 */

export type ContentLang = 'pt' | 'en';

/** Opções do seletor em Configurações. */
export const CONTENT_LANGS: { value: ContentLang; label: string }[] = [
  { value: 'pt', label: 'Português' },
  { value: 'en', label: 'Inglês (original do livro)' },
];

// Módulo com `$state`: por isso a extensão `.svelte.ts`. Quem lê dentro de um
// `$derived` de componente vira dependência e re-renderiza ao trocar.
let lang = $state<ContentLang>('pt');

/** Idioma escolhido para o conteúdo. */
export function contentLang(): ContentLang {
  return lang;
}

/** Troca o idioma do conteúdo (o chamador persiste a preferência). */
export function setContentLang(value: ContentLang): void {
  lang = value === 'en' ? 'en' : 'pt';
}

/**
 * Primeiro texto não vazio: a tradução, senão o original.
 *
 * Com o idioma em inglês devolve sempre o original. `''` na tradução também cai
 * no original: parcial é normal (o nome pode estar traduzido e o corpo não).
 */
export function pick(translated: string | undefined | null, original: string): string {
  const value = (translated ?? '').trim();
  if (lang === 'en' || value === '') return original;
  return value;
}

/**
 * `[{name, body}]` traduzido, bloco por bloco, na ordem do original.
 *
 * Índice que não existe na tradução fica com o inglês — o servidor confere o
 * alinhamento, mas edição manual no `jsonb` pode deixar buraco.
 */
export function mergeBlocks<T extends { name: string; body: string }>(
  blocks: T[],
  translated: { name?: string; body?: string }[] | undefined,
): T[] {
  if (lang === 'en' || !translated || translated.length === 0) return blocks;
  return blocks.map((block, index) => {
    const pt = translated[index];
    if (!pt) return block;
    return { ...block, name: pick(pt.name, block.name), body: pick(pt.body, block.body) };
  });
}
