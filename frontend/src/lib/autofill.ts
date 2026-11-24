/**
 * Preenchimento da ficha a partir do catálogo.
 *
 * O código vive em `./sheet/` (uma responsabilidade por arquivo); este módulo
 * continua sendo a porta de entrada para não espalhar import novo pelos
 * componentes. O cabeçalho da regra fica lá: só entra o que o livro fixa, e o
 * que ele deixa para o jogador sai como pendência, nunca como valor adivinhado.
 */
export * from './sheet/index.js';
