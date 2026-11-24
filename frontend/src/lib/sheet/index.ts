/**
 * Ficha derivada do catálogo — porta de entrada.
 *
 * O módulo é dividido por responsabilidade, e esta é a cara pública:
 *
 * - `codes`: códigos do livro (`str`, `light`, "Herbalism Kit") -> chaves da ficha;
 * - `equipment`: parser do equipamento inicial e aplicação da escolha A/B;
 * - `numbers`: PV e dados de vida a partir do nível;
 * - `sources`: o que classe, antecedente e espécie fixam e o que deixam pendente;
 * - `derive`: projeção por nível (campos, números, tabela e pendências);
 * - `entries`: características e traços que o livro cria por nível;
 * - `resources`: recursos de classe que se gastam (Fúrias, Focus, Invocações…);
 * - `subclass`: magias concedidas, conjuração própria e recursos da subclasse;
 * - `apply`: reconcile de três vias entre ficha, projeção e snapshot aplicado;
 * - `labels`: textos curtos das prévias;
 * - `types`: as formas que circulam entre eles.
 *
 * O `lib/autofill.ts` continua sendo o barril antigo, para os componentes não
 * mudarem de import.
 */
export type * from './types';
export * from './apply';
export * from './codes';
export * from './derive';
export * from './entries';
export * from './equipment';
export * from './labels';
export * from './numbers';
export * from './resources';
export * from './subclass';
export * from './sources';
